import { useRef, useState, useEffect } from "react";

export function useCameraStream() {
  const [isLiveCameraActive, setIsLiveCameraActive] = useState(false);
  const [cameraFacingMode, setCameraFacingMode] = useState<"environment" | "user">("environment");
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const stopLiveCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setIsLiveCameraActive(false);
  };

  const startLiveCamera = async (facing: "environment" | "user" = cameraFacingMode): Promise<boolean> => {
    stopLiveCamera();

    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error("WebRTC getUserMedia not supported in this browser");
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: facing,
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      });
      streamRef.current = stream;
      setIsLiveCameraActive(true);
      setCameraFacingMode(facing);

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        videoRef.current.play().catch((err) => console.warn("[Camera] Play video stream notice:", err));
      }
      return true;
    } catch (err) {
      console.warn("[Camera] Live camera initialization notice:", err);
      setIsLiveCameraActive(false);
      return false;
    }
  };

  const flipCamera = async (): Promise<boolean> => {
    const nextFacing = cameraFacingMode === "environment" ? "user" : "environment";
    return startLiveCamera(nextFacing);
  };

  const captureFrame = (): string | null => {
    if (!videoRef.current) return null;
    const video = videoRef.current;
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth || 640;
    canvas.height = video.videoHeight || 480;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.9);
    stopLiveCamera();
    return dataUrl;
  };

  useEffect(() => {
    return () => {
      stopLiveCamera();
    };
  }, []);

  return {
    isLiveCameraActive,
    cameraFacingMode,
    videoRef,
    startLiveCamera,
    stopLiveCamera,
    flipCamera,
    captureFrame,
  };
}
