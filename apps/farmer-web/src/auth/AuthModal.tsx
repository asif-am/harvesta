import { useState, useEffect, type FormEvent } from 'react';
import {
  Wheat,
  Phone,
  CheckCircle,
  AlertCircle,
  LogOut,
} from 'lucide-react';
import { useFarmerAuth } from './authContext';
import { languageNames, useLanguage, type LanguageCode } from '../i18n';
import { Modal, Button, Input, Select } from '../components/CommonUI';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialTab?: 'signIn' | 'register' | 'edit';
}

import {
  INDIAN_STATES_DISTRICTS,
  COMMON_CROPS,
  SOIL_TYPES,
  IRRIGATION_SOURCES,
} from './authConstants';

export {
  INDIAN_STATES_DISTRICTS,
  COMMON_CROPS,
  SOIL_TYPES,
  IRRIGATION_SOURCES,
};

export default function AuthModal({ isOpen, onClose }: AuthModalProps) {
  const { farmer, updateProfile, logout } = useFarmerAuth();
  const { language, setLanguage } = useLanguage();
  const isHindi = language === 'hi';

  const isNewFarmerSetup = !farmer.name || farmer.name === 'Guest Farmer';

  // Form states initialized from farmer profile
  const [name, setName] = useState('');
  const [phone, setPhone] = useState(farmer.phone || '');
  const [isPhoneVerified, setIsPhoneVerified] = useState(Boolean(farmer.phone));
  const [otpSent, setOtpSent] = useState(false);
  const [generatedOtp, setGeneratedOtp] = useState('');
  const [enteredOtp, setEnteredOtp] = useState('');
  const [otpNotification, setOtpNotification] = useState('');

  const [village, setVillage] = useState('');
  const [state, setState] = useState(farmer.state || '');
  const [district, setDistrict] = useState(farmer.district || '');
  const [acres, setAcres] = useState(farmer.landAreaAcres > 0 ? String(farmer.landAreaAcres) : '');
  const [crop, setCrop] = useState(farmer.primaryCrop || '');
  const [soilType, setSoilType] = useState('Alluvial Soil');
  const [irrigation, setIrrigation] = useState('Tube Well / Borewell');
  const [prefLang, setPrefLang] = useState<LanguageCode>(farmer.preferredLanguage || 'en');
  const [errorMsg, setErrorMsg] = useState('');

  // Update district options dynamically when state changes
  const availableDistricts = state && INDIAN_STATES_DISTRICTS[state] ? INDIAN_STATES_DISTRICTS[state] : [];

  useEffect(() => {
    if (isOpen) {
      setName(farmer.name === 'Guest Farmer' ? '' : farmer.name);
      setPhone(farmer.phone || '');
      setIsPhoneVerified(Boolean(farmer.phone));
      setOtpSent(false);
      setGeneratedOtp('');
      setEnteredOtp('');
      setOtpNotification('');
      setVillage(farmer.village || '');
      const initialState = farmer.state && INDIAN_STATES_DISTRICTS[farmer.state] ? farmer.state : '';
      setState(initialState);
      const dists = initialState ? (INDIAN_STATES_DISTRICTS[initialState] || []) : [];
      setDistrict(farmer.district && dists.includes(farmer.district) ? farmer.district : (farmer.district || (dists[0] || '')));
      setAcres(farmer.landAreaAcres > 0 ? farmer.landAreaAcres.toString() : '');
      setCrop(farmer.primaryCrop || '');
      setPrefLang(farmer.preferredLanguage || 'en');
      setErrorMsg('');
    }
  }, [isOpen, farmer]);

  if (!isOpen) return null;

  const handleStateChange = (newState: string) => {
    setState(newState);
    const dists = INDIAN_STATES_DISTRICTS[newState] || [];
    setDistrict(dists[0] || '');
  };

  const handleSendMobileOtp = () => {
    setErrorMsg('');
    const cleanPhone = phone.replace(/\D/g, '');
    if (cleanPhone.length < 10) {
      setErrorMsg(isHindi ? 'कृपया 10 अंकों का मान्य मोबाइल नंबर दर्ज करें।' : 'Please enter a valid 10-digit mobile number.');
      return;
    }
    const code = Math.floor(1000 + Math.random() * 9000).toString();
    setGeneratedOtp(code);
    setOtpSent(true);

    // Print OTP to browser console instead of frontend banner
    console.log(
      `%c[FarmAI SMS Gateway] Phone Verification OTP for +91 ${cleanPhone}: %c${code}`,
      "color: #15803d; font-weight: bold; font-size: 13px;",
      "color: #1d4ed8; font-weight: 800; font-size: 16px; background: #eff6ff; padding: 2px 8px; border: 1px solid #93c5fd; border-radius: 4px;"
    );

    setOtpNotification(
      isHindi
        ? `+91 ${cleanPhone} पर सत्यापन कोड भेजा गया। (कृपया ब्राउज़र कंसोल देखें)`
        : `Verification code sent to +91 ${cleanPhone}. (Please check browser developer console)`
    );
  };

  const handleVerifyMobileOtp = () => {
    setErrorMsg('');
    if (!enteredOtp.trim() || enteredOtp.trim() !== generatedOtp) {
      setErrorMsg(isHindi ? 'अमान्य ओटीपी कोड दर्ज किया गया।' : 'Invalid OTP code entered. Please try again.');
      return;
    }
    setIsPhoneVerified(true);
    setOtpSent(false);
    setOtpNotification(isHindi ? 'मोबाइल नंबर सफलतापूर्वक सत्यापित हो गया!' : 'Mobile number verified successfully!');
  };

  const handleSaveProfile = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setErrorMsg(isHindi ? 'कृपया किसान का नाम दर्ज करें' : 'Please enter farmer full name');
      return;
    }

    const acresNum = parseFloat(acres);
    if (isNaN(acresNum) || acresNum <= 0) {
      setErrorMsg(isHindi ? 'कृपया भूमि का सही क्षेत्रफल दर्ज करें' : 'Please enter valid acreage');
      return;
    }

    const cleanPhone = phone.replace(/\D/g, '');

    updateProfile({
      name: name.trim(),
      phone: cleanPhone || farmer.phone,
      village: village.trim() || 'Farm',
      district,
      state,
      landAreaAcres: acresNum,
      primaryCrop: crop,
      soilType,
      irrigationSource: irrigation,
      preferredLanguage: prefLang,
    });

    if (prefLang !== language) {
      setLanguage(prefLang);
    }

    onClose();
  };

  return (
    <Modal
      title={
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <Wheat size={22} style={{ color: "#059669" }} />
          <span>
            {isNewFarmerSetup
              ? (isHindi ? "अपनी किसान प्रोफ़ाइल पूरी करें" : "Complete Your Farm Profile")
              : (isHindi ? "खेत प्रोफ़ाइल विवरण" : "Farm Profile Details")}
          </span>
        </div>
      }
      onClose={onClose}
      size="md"
    >
      <div style={{ marginBottom: "14px", color: "#64748b", fontSize: "12.5px" }}>
        {isNewFarmerSetup
          ? (isHindi ? "सटीक मौसम, उर्वरक व मंडी भाव के लिए अपने खेत की जानकारी भरें" : "Provide farm details for hyper-local weather, soil nutrients, and mandi advisory")
          : (isHindi ? "अपनी फसल, भूमि व स्थान की जानकारी प्रबंधित करें" : "Manage your location, tracked crops, and soil preferences")}
      </div>

      {errorMsg && (
        <div className="auth-error-banner" style={{ marginBottom: "14px", display: 'flex', alignItems: 'center', gap: '6px' }}>
          <AlertCircle size={14} />
          <span>{errorMsg}</span>
        </div>
      )}

      <form onSubmit={handleSaveProfile} className="form-grid auth-form">
        {/* Farmer Name */}
        <Input
          label={`${isHindi ? "किसान का पूरा नाम (Farmer Name)" : "Farmer Full Name"} *`}
          type="text"
          placeholder={isHindi ? "उदा. रमेश पटेल / अमित कुमार" : "e.g. Ramesh Patel / Amit Kumar"}
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
          autoFocus
        />

        {/* Mobile Number & OTP Verification */}
        <div style={{
          background: "#f8fafc",
          border: "1px solid #e2e8f0",
          borderRadius: "12px",
          padding: "12px",
          display: "flex",
          flexDirection: "column",
          gap: "8px",
        }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ fontSize: "13px", fontWeight: 700, color: "#334155", display: 'flex', alignItems: 'center', gap: '5px' }}>
              <Phone size={14} />
              <span>{isHindi ? "मोबाइल नंबर सत्यापन (OTP द्वारा)" : "Mobile Phone & OTP Verification"}</span>
            </span>
            {isPhoneVerified && (
              <span style={{ fontSize: "11.5px", fontWeight: 750, color: "#16a34a", background: "#dcfce7", padding: "2px 8px", borderRadius: "9999px", display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                <CheckCircle size={11} />
                <span>{isHindi ? "सत्यापित" : "Verified"}</span>
              </span>
            )}
          </div>

          <div style={{ display: "flex", gap: "8px" }}>
            <input
              type="tel"
              maxLength={10}
              placeholder={isHindi ? "10-अंकों का मोबाइल नंबर" : "10-digit mobile number"}
              value={phone}
              onChange={(e) => {
                setPhone(e.target.value.replace(/\D/g, ''));
                if (isPhoneVerified && e.target.value !== farmer.phone) {
                  setIsPhoneVerified(false);
                }
              }}
              className="universal-input"
              style={{ flex: 1 }}
            />
            {!isPhoneVerified && (
              <Button
                type="button"
                variant="primary"
                size="md"
                onClick={handleSendMobileOtp}
                style={{ whiteSpace: "nowrap" }}
              >
                {otpSent ? (isHindi ? "पुनः भेजें" : "Resend") : (isHindi ? "ओटीपी भेजें" : "Send OTP")}
              </Button>
            )}
          </div>

          {otpNotification && (
            <div style={{
              fontSize: "12px",
              fontWeight: 600,
              color: isPhoneVerified ? "#15803d" : "#0369a1",
              background: isPhoneVerified ? "#dcfce7" : "#e0f2fe",
              padding: "6px 10px",
              borderRadius: "6px",
            }}>
              {otpNotification}
            </div>
          )}

          {otpSent && !isPhoneVerified && (
            <div style={{ display: "flex", gap: "8px", marginTop: "2px" }}>
              <input
                type="text"
                maxLength={4}
                placeholder="• • • •"
                value={enteredOtp}
                onChange={(e) => setEnteredOtp(e.target.value.replace(/\D/g, ''))}
                className="universal-input"
                style={{
                  width: "110px",
                  textAlign: "center",
                  letterSpacing: "4px",
                  fontWeight: 700,
                  fontSize: "16px",
                }}
              />
              <Button
                type="button"
                variant="primary"
                size="sm"
                onClick={handleVerifyMobileOtp}
              >
                {isHindi ? "सत्यापित करें" : "Verify OTP"}
              </Button>
            </div>
          )}
        </div>

        {/* State & District Dropdowns */}
        <div className="form-two-col">
          <Select
            label={`${isHindi ? "राज्य (State)" : "State"} *`}
            value={state}
            onChange={(e) => handleStateChange(e.target.value)}
            options={[
              { value: "", label: isHindi ? "-- राज्य चुनें --" : "-- Select State --" },
              ...Object.keys(INDIAN_STATES_DISTRICTS).map((s) => ({ value: s, label: s })),
            ]}
          />
          <Select
            label={`${isHindi ? "ज़िला (District)" : "District"} *`}
            value={district}
            onChange={(e) => setDistrict(e.target.value)}
            options={[
              { value: "", label: isHindi ? "-- ज़िला चुनें --" : "-- Select District --" },
              ...availableDistricts.map((d) => ({ value: d, label: d })),
            ]}
          />
        </div>

        {/* Village & Land Area */}
        <div className="form-two-col">
          <Input
            label={isHindi ? "गांव / तहसील (Village / Tehsil)" : "Village / Tehsil"}
            type="text"
            placeholder={isHindi ? "उदा. रामपुर, सरधना" : "e.g. Rampur, Sardhana"}
            value={village}
            onChange={(e) => setVillage(e.target.value)}
          />
          <div>
            <Input
              label={`${isHindi ? "कुल भूमि (एकड़ में)" : "Total Land (Acres)"} *`}
              type="number"
              step="0.5"
              min="0.5"
              max="1000"
              value={acres}
              onChange={(e) => setAcres(e.target.value)}
              required
            />
            {/* Quick Acreage Chips */}
            <div style={{ display: "flex", gap: "6px", alignItems: "center", flexWrap: "wrap", marginTop: "6px" }}>
              <span style={{ fontSize: "11px", color: "#6b7280", fontWeight: 600 }}>Quick:</span>
              {[1, 2, 3, 5, 10].map((ac) => (
                <button
                  key={ac}
                  type="button"
                  onClick={() => setAcres(ac.toString())}
                  style={{
                    padding: "2px 8px",
                    borderRadius: "999px",
                    fontSize: "11px",
                    fontWeight: 650,
                    border: "1px solid #d1d5db",
                    background: acres === ac.toString() ? "#16a34a" : "#f3f4f6",
                    color: acres === ac.toString() ? "#ffffff" : "#374151",
                    cursor: "pointer",
                  }}
                >
                  {ac} Ac
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Primary Crop & Soil Type Dropdowns */}
        <div className="form-two-col">
          <Select
            label={`${isHindi ? "मुख्य फसल (Primary Crop)" : "Primary Crop"} *`}
            value={crop}
            onChange={(e) => setCrop(e.target.value)}
            options={COMMON_CROPS.map((c) => ({ value: c.id, label: c.label }))}
          />
          <Select
            label={isHindi ? "मिट्टी का प्रकार (Soil Type)" : "Soil Type"}
            value={soilType}
            onChange={(e) => setSoilType(e.target.value)}
            options={SOIL_TYPES.map((s) => ({ value: s.id, label: s.label }))}
          />
        </div>

        {/* Irrigation & Preferred Language */}
        <div className="form-two-col">
          <Select
            label={isHindi ? "सिंचाई का साधन (Irrigation)" : "Irrigation Source"}
            value={irrigation}
            onChange={(e) => setIrrigation(e.target.value)}
            options={IRRIGATION_SOURCES.map((ir) => ({ value: ir.id, label: ir.label }))}
          />
          <Select
            label={isHindi ? "पसंदीदा भाषा (Language)" : "Preferred Language"}
            value={prefLang}
            onChange={(e) => setPrefLang(e.target.value as LanguageCode)}
            options={Object.entries(languageNames).map(([code, n]) => ({ value: code, label: n }))}
          />
        </div>

        {/* Action Buttons */}
        <Button
          type="submit"
          variant="primary"
          fullWidth
          size="lg"
          icon={<CheckCircle size={16} />}
          style={{ marginTop: "10px" }}
        >
          {isNewFarmerSetup
            ? (isHindi ? "प्रोफ़ाइल सहेजें व आगे बढ़ें →" : "Save Farm Profile & Continue →")
            : (isHindi ? "बदलाव सहेजें" : "Save Changes")}
        </Button>

        {!isNewFarmerSetup && (
          <div className="auth-danger-zone" style={{ marginTop: "12px", textAlign: "center" }}>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                logout();
                onClose();
              }}
              icon={<LogOut size={13} />}
              style={{ color: "#ef4444" }}
            >
              {isHindi ? "लॉग आउट करें (Sign Out)" : "Sign Out of Account"}
            </Button>
          </div>
        )}
      </form>
    </Modal>
  );
}
