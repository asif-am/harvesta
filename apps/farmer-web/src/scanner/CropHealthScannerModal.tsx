import { useState, useRef, useEffect, type ChangeEvent } from "react";
import { createPortal } from "react-dom";
import { Sprout, Square, Volume2, RefreshCw, X, AlertTriangle, Camera, Upload, Sparkles, Wheat } from "lucide-react";
import { api } from "../api";
import { useLanguage } from "../i18n";
import { speakNatural, stopNaturalSpeech } from "../voice/speechSynthesizer";
import { analyzeLeafChromaticsFromImage, type LeafBiomarkers, type LeafMorphology } from "./leafChromatics";
import { useCameraStream } from "./useCameraStream";
import { sharePrescriptionWhatsApp } from "./prescriptionShare";
import DiagnosisReportView, { type DiagnosisResult } from "./DiagnosisReportView";
import {
  buildChatFallbackDiagnosis,
  buildPrescriptionSpeechText,
  computeLocalFallbackDosage,
  mapApiDiagnosisToResult,
  normalizeLeafImageFile,
  splitDataUrl,
} from "./scannerHelpers";

interface CropHealthScannerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAskAI?: (prompt: string) => void;
  initialAcreage?: number;
  defaultCrop?: string;
  farmerName?: string;
  farmerLocation?: string;
}

export default function CropHealthScannerModal({
  isOpen,
  onClose,
  onAskAI,
  initialAcreage = 1.0,
  farmerName,
  farmerLocation,
}: CropHealthScannerModalProps) {
  const { language } = useLanguage();
  const isHindi = language === "hi";

  const [scanning, setScanning] = useState(false);
  const [uploadedImage, setUploadedImage] = useState<string | null>(null);
  const [diagnosis, setDiagnosis] = useState<DiagnosisResult | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);
  const [acreage, setAcreage] = useState<number>(initialAcreage);
  const [leafMorphology, setLeafMorphology] = useState<LeafMorphology | null>(null);
  const [showHeatmap, setShowHeatmap] = useState(false);
  const [biomarkers, setBiomarkers] = useState<LeafBiomarkers | null>(null);
  const [isSpeaking, setIsSpeaking] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const {
    isLiveCameraActive,
    cameraFacingMode,
    videoRef,
    startLiveCamera: streamStartCamera,
    stopLiveCamera,
    flipCamera: streamFlipCamera,
    captureFrame,
  } = useCameraStream();

  useEffect(() => {
    if (initialAcreage && initialAcreage > 0) setAcreage(initialAcreage);
  }, [initialAcreage]);

  useEffect(() => {
    return () => {
      stopLiveCamera();
      stopNaturalSpeech();
    };
  }, []);

  if (!isOpen) return null;

  const handleImageDiagnosis = async (
    base64Data: string,
    mimeType: string,
    filename?: string,
    fullDataUrl?: string
  ) => {
    stopLiveCamera();
    setScanning(true);
    setScanError(null);
    setDiagnosis(null);

    let currentBiomarkers: LeafBiomarkers | null = null;
    let currentMorphology: LeafMorphology | null = null;
    if (fullDataUrl) {
      try {
        const chromaticRes = await analyzeLeafChromaticsFromImage(fullDataUrl);
        currentBiomarkers = chromaticRes.biomarkers;
        currentMorphology = chromaticRes.morphology;
        setBiomarkers(currentBiomarkers);
        setLeafMorphology(currentMorphology);
      } catch (err) {
        console.warn("[CropScanner] Chromatic extraction notice:", err);
      }
    }

    try {
      try {
        const cleanQuery = filename ? filename.replace(/[-_]/g, " ").replace(/\.[a-zA-Z0-9]+$/, "") : "";
        const pathRes = await api.pathology.diagnose({
          query: cleanQuery || "crop leaf pathology",
          filename: filename || "leaf_upload.jpg",
          acreage,
          imageBase64: base64Data,
          imageMimeType: mimeType,
          biomarkers: currentBiomarkers || undefined,
          leafMorphology: currentMorphology || undefined,
        });
        if (pathRes.ok && pathRes.diagnosis) {
          setDiagnosis(mapApiDiagnosisToResult(pathRes.diagnosis, isHindi));
          return;
        }
      } catch (pathErr) {
        console.warn("[CropScanner] Dedicated pathology notice, cascading to multimodal vision:", pathErr);
      }

      const chatRes = await api.ai.chat({
        text: "Analyze this crop leaf for plant pathology diagnosis. Identify disease, scientific name, severity, and ICAR chemical and organic controls.",
        language,
        hasImage: true,
        imageBase64: base64Data,
        imageMimeType: mimeType,
        preferredModelMode: "cloud",
      });
      if (chatRes.answer) {
        setDiagnosis(buildChatFallbackDiagnosis(chatRes.answer, acreage, isHindi));
      }
    } catch (err) {
      console.error("[CropScanner] Diagnosis error:", err);
      setScanError(
        isHindi
          ? "एआई रोग विश्लेषण पूरा नहीं हो सका। कृपया इंटरनेट जांचें और पुनः प्रयास करें।"
          : "Unable to complete AI diagnosis. Please check internet connection and try again."
      );
    } finally {
      setScanning(false);
    }
  };

  const startLiveCamera = async (facing: "environment" | "user" = cameraFacingMode) => {
    setUploadedImage(null);
    setDiagnosis(null);
    setScanError(null);
    const ok = await streamStartCamera(facing);
    if (!ok) {
      setScanError(
        isHindi
          ? "कैमरा खोलने की अनुमति नहीं मिली या डिवाइस में कैमरा उपलब्ध नहीं है। कृपया फ़ाइल अपलोड करें।"
          : "Camera permission denied or camera device unavailable. Please use file upload."
      );
    }
  };

  const captureLiveFrame = async () => {
    const dataUrl = captureFrame();
    if (!dataUrl) return;
    setUploadedImage(dataUrl);
    await handleImageDiagnosis(splitDataUrl(dataUrl), "image/jpeg", "live_leaf_capture.jpg", dataUrl);
  };

  const handleAcreageChange = async (newAcreage: number) => {
    const validAcres = Math.max(0.1, Number(newAcreage) || 1.0);
    setAcreage(validAcres);
    if (!diagnosis) return;

    try {
      const res = await api.pathology.dosage(diagnosis.id, validAcres);
      if (res.ok && res.dosage) {
        const dosage = res.dosage;
        setDiagnosis((prev) =>
          prev
            ? {
                ...prev,
                totalChemical: dosage.totalChemical,
                totalWaterLiters: dosage.totalWaterLiters,
                sprayTanks16L: dosage.sprayTanks16L,
              }
            : null
        );
      }
    } catch (err) {
      console.warn("[Pathology] Dosage recalculation fallback to local formula:", err);
      const localDosage = computeLocalFallbackDosage(diagnosis, validAcres);
      setDiagnosis((prev) => (prev ? { ...prev, ...localDosage } : null));
    }
  };

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const normalized = await normalizeLeafImageFile(file);
    setUploadedImage(normalized.dataUrl);
    await handleImageDiagnosis(normalized.base64, normalized.mime, file.name, normalized.dataUrl);
  };

  const resetScan = () => {
    stopLiveCamera();
    stopNaturalSpeech();
    setIsSpeaking(false);
    setUploadedImage(null);
    setDiagnosis(null);
    setScanError(null);
    setScanning(false);
    setShowHeatmap(false);
    setBiomarkers(null);
    setLeafMorphology(null);
  };

  const handleToggleSpeech = async () => {
    if (isSpeaking) {
      stopNaturalSpeech();
      setIsSpeaking(false);
      return;
    }
    if (!diagnosis) return;

    setIsSpeaking(true);
    try {
      await speakNatural({
        text: buildPrescriptionSpeechText(diagnosis, isHindi),
        language: isHindi ? "hi" : "en",
        isOnline: navigator.onLine,
        onStart: () => setIsSpeaking(true),
        onEnd: () => setIsSpeaking(false),
        onError: () => setIsSpeaking(false),
      });
    } catch {
      setIsSpeaking(false);
    }
  };

  const reticleInstruction = scanning
    ? isHindi
      ? "AI पादप रोग विज़न विश्लेषण जारी है..."
      : "Running AI Plant Pathology Analysis..."
    : isLiveCameraActive
      ? isHindi
        ? "पत्ती को फ्रेम में रखें और कैप्चर करें"
        : "Position leaf in frame & click Capture"
      : isHindi
        ? "पत्ती को लक्षित फ्रेम के मध्य में रखें"
        : "Position leaf inside targeting reticle";

  const modalTree = (
    <div className="ref-scanner-backdrop" onMouseDown={onClose}>
      <div className="ref-scanner-modal" onMouseDown={(e) => e.stopPropagation()}>
        <div className="ref-scanner-header">
          <div className="ref-scanner-header-title">
            <strong style={{ display: "flex", alignItems: "center", gap: "6px" }}>
              <Sprout size={18} style={{ color: "#10b981" }} />
              <span>{isHindi ? "ICAR पादप रोग विज़न स्कैनर" : "ICAR Plant Pathology Scanner"}</span>
            </strong>
            <small>
              {isHindi
                ? "कंप्यूटर विज़न ऑटो-डिटेक्ट, पर्णीय बायोमार्कर व वैधानिक खुराक"
                : "Multimodal AI Vision, Foliar Biomarkers & Acreage Dosage"}
            </small>
          </div>
          <div className="ref-scanner-tools">
            {diagnosis && (
              <button
                className="ref-scanner-icon-btn"
                onClick={handleToggleSpeech}
                title={isSpeaking ? (isHindi ? "आवाज रोकें" : "Stop Speech") : isHindi ? "पर्चा सुनें" : "Listen to Prescription"}
                style={{
                  background: isSpeaking ? "#dc2626" : "rgba(255, 255, 255, 0.2)",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
                type="button"
              >
                {isSpeaking ? <Square size={14} /> : <Volume2 size={14} />}
              </button>
            )}
            {(uploadedImage || isLiveCameraActive || diagnosis) && (
              <button
                className="ref-scanner-icon-btn"
                onClick={resetScan}
                title={isHindi ? "नया स्कैन" : "New Scan"}
                type="button"
                style={{ display: "inline-flex", alignItems: "center", justifyContent: "center" }}
              >
                <RefreshCw size={14} />
              </button>
            )}
            <button
              className="ref-scanner-icon-btn"
              onClick={onClose}
              title={isHindi ? "बंद करें" : "Close"}
              type="button"
              style={{ display: "inline-flex", alignItems: "center", justifyContent: "center" }}
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {scanError && (
          <div
            style={{
              margin: "14px 20px 0",
              padding: "10px 14px",
              background: "#fee2e2",
              border: "1px solid #f87171",
              borderRadius: "10px",
              color: "#b91c1c",
              fontSize: "12.5px",
              display: "flex",
              alignItems: "center",
              gap: "8px",
            }}
          >
            <AlertTriangle size={15} style={{ color: "#dc2626", flexShrink: 0 }} />
            <span>{scanError}</span>
          </div>
        )}

        {!diagnosis ? (
          <div className="ref-viewfinder-container">
            <div className="ref-viewfinder-lens">
              {isLiveCameraActive ? (
                <video ref={videoRef} autoPlay playsInline muted style={{ width: "100%", height: "100%", objectFit: "cover" }} />
              ) : uploadedImage ? (
                <img src={uploadedImage} alt="Uploaded Leaf Preview" className="ref-viewfinder-img" />
              ) : (
                <div className="ref-viewfinder-placeholder">
                  <div className="placeholder-leaf-icon" style={{ display: "flex", justifyContent: "center", marginBottom: "8px" }}>
                    <Sprout size={36} style={{ color: "#10b981" }} />
                  </div>
                  <h4 style={{ margin: "0 0 6px", fontSize: "16px", color: "#f8fafc", fontWeight: 800 }}>
                    {isHindi ? "स्वतः फसल व पत्ती रोग पहचान" : "Auto-Detect Crop & Disease"}
                  </h4>
                  <p style={{ margin: "0 0 16px", fontSize: "12.5px", color: "#94a3b8", lineHeight: "1.45" }}>
                    {isHindi
                      ? "कैमरा पत्ती पर रखें या फ़ोटो अपलोड करें — AI स्वतः फसल और रोग पहचानेगा।"
                      : "Point camera at any diseased leaf or upload a photo. AI automatically identifies the host crop and diagnoses foliar disease."}
                  </p>
                </div>
              )}

              <div className="ref-reticle-box">
                <span className="reticle-corner top-left" />
                <span className="reticle-corner top-right" />
                <span className="reticle-corner bottom-left" />
                <span className="reticle-corner bottom-right" />
                {scanning && <div className="ref-scanner-laser active" />}
              </div>

              <div className="ref-reticle-instruction">
                <span className={`laser-dot ${scanning ? "pulsing" : ""}`} />
                <span>{reticleInstruction}</span>
              </div>
            </div>

            <div className="ref-scanner-actions-bar">
              {isLiveCameraActive ? (
                <>
                  <button onClick={captureLiveFrame} type="button" className="ref-btn-primary-emerald">
                    <Camera size={15} />
                    <span>{isHindi ? "पत्ती कैप्चर करें" : "Capture Leaf Frame"}</span>
                  </button>
                  <button
                    onClick={() => void streamFlipCamera()}
                    type="button"
                    className="ref-btn-secondary-slate"
                    title={isHindi ? "कैमरा बदलें" : "Flip Camera"}
                  >
                    <RefreshCw size={14} />
                    <span>{isHindi ? "कैमरा बदलें" : "Flip Camera"}</span>
                  </button>
                  <button
                    onClick={stopLiveCamera}
                    type="button"
                    style={{
                      background: "#ef4444",
                      color: "#ffffff",
                      border: "none",
                      padding: "10px 16px",
                      borderRadius: "12px",
                      fontSize: "13px",
                      fontWeight: 700,
                      cursor: "pointer",
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "5px",
                    }}
                  >
                    <X size={14} />
                    <span>{isHindi ? "बंद करें" : "Cancel"}</span>
                  </button>
                </>
              ) : (
                <>
                  <button
                    className="ref-btn-primary-emerald"
                    onClick={() => startLiveCamera("environment")}
                    disabled={scanning}
                    type="button"
                  >
                    <Camera size={15} />
                    <span>{scanning ? (isHindi ? "विश्लेषण जारी है..." : "Analyzing Leaf...") : isHindi ? "लाइव कैमरा शुरू करें" : "Open Live Camera"}</span>
                  </button>
                  <button
                    className="ref-btn-secondary-slate"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={scanning}
                    type="button"
                  >
                    <Upload size={15} />
                    <span>{isHindi ? "पत्ती की तस्वीर चुनें" : "Upload Leaf Photo"}</span>
                  </button>
                </>
              )}
            </div>

            <small style={{ color: "#64748b", fontSize: "11px", marginTop: "12px", textAlign: "center", display: "flex", alignItems: "center", justifyContent: "center", gap: "4px" }}>
              <Sparkles size={12} />
              <span>
                {isHindi
                  ? "सुझाव: पत्ती को अच्छी रोशनी में रखें और प्रभावित हिस्से को फ्रेम के बीच में रखें।"
                  : "Tip: Position leaf under good lighting and keep the infected area centered for highest accuracy."}
              </span>
            </small>

            <input ref={fileInputRef} type="file" accept="image/*" style={{ display: "none" }} onChange={(e) => void handleFileChange(e)} />
          </div>
        ) : (
          <DiagnosisReportView
            diagnosis={diagnosis}
            uploadedImage={uploadedImage}
            showHeatmap={showHeatmap}
            setShowHeatmap={setShowHeatmap}
            biomarkers={biomarkers}
            leafMorphology={leafMorphology}
            acreage={acreage}
            handleAcreageChange={handleAcreageChange}
            resetScan={resetScan}
            handleShareWhatsApp={() =>
              sharePrescriptionWhatsApp({ ...diagnosis, acreage, farmerName, farmerLocation, isHindi })
            }
            handlePrintPrescription={() => window.print()}
            isHindi={isHindi}
          />
        )}

        <div className="ref-scanner-footer">
          {diagnosis ? (
            <>
              <button
                className="ref-scanner-ai-btn"
                onClick={() => {
                  onClose();
                  onAskAI?.(
                    `Give me a detailed spray schedule and safety precautions for ${diagnosis.disease} on ${diagnosis.crop} for ${acreage} acres. Current active ingredient: ${diagnosis.activeIngredient}`
                  );
                }}
                type="button"
              >
                <Wheat size={14} />
                <span>{isHindi ? "एआई सहायक से संपूर्ण छिड़काव योजना पूछें →" : "Ask Farm AI for Spray Schedule →"}</span>
              </button>
              <button className="ref-scanner-close-btn" onClick={resetScan} type="button">
                <RefreshCw size={13} />
                <span>{isHindi ? "नई पत्ती" : "Scan Another"}</span>
              </button>
            </>
          ) : (
            <div style={{ display: "flex", justifyContent: "space-between", width: "100%", alignItems: "center" }}>
              <span style={{ fontSize: "12px", color: "#64748b", display: "flex", alignItems: "center", gap: "5px" }}>
                <Wheat size={13} />
                <span>{isHindi ? "ICAR 33 पादप रोग डेटाबेस से समर्थित" : "Backed by ICAR & PlantDoc 33-Disease Corpus"}</span>
              </span>
              <button className="ref-scanner-close-btn" onClick={onClose} type="button">
                {isHindi ? "बंद करें" : "Close"}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );

  return typeof document !== "undefined" ? createPortal(modalTree, document.body) : modalTree;
}
