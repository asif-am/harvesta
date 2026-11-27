import { useState, type FormEvent } from "react";
import { ShieldCheck, Phone } from "lucide-react";
import { SignIn, SignUp } from "@clerk/clerk-react";
import { isClerkEnabled, useFarmerAuth } from "./authContext";
import { useLanguage, type LanguageCode } from "../i18n";
import {
  INDIAN_STATES_DISTRICTS,
  COMMON_CROPS,
  SOIL_TYPES,
  IRRIGATION_SOURCES,
} from "./authConstants";
import {
  AuthCardTopbar,
  AuthErrorBanner,
  AuthFooterSwitch,
  AuthSelectField,
  PhoneInputField,
  PinInputField,
  RegistrationStepBar,
  issueAndLogOtp,
} from "./AuthFormFields";

const REGISTER_STEP_HEADERS: Record<
  1 | 2 | 3,
  { titleEn: string; titleHi: string; descEn: string; descHi: string }
> = {
  1: {
    titleEn: "Register with Mobile",
    titleHi: "मोबाइल से नया खाता बनाएं",
    descEn: "Verify your mobile number via secure OTP to register your farm and get personalized advisory.",
    descHi: "सुरक्षित ओटीपी सत्यापन द्वारा अपना किसान खाता बनाएं और अपने खेत जोड़ें।",
  },
  2: {
    titleEn: "Verify OTP & Set PIN",
    titleHi: "ओटीपी व सुरक्षा पिन",
    descEn: "Enter the 4-digit code sent to your phone and create your login PIN.",
    descHi: "फोन पर प्राप्त 4-अंकों का ओटीपी दर्ज करें और लॉगिन पिन बनाएं।",
  },
  3: {
    titleEn: "Complete Your Farmer Profile",
    titleHi: "अपनी किसान प्रोफ़ाइल पूरी करें",
    descEn: "Set up your details now to activate hyperlocal weather forecasts, disease warnings, and mandi alerts.",
    descHi: "सटीक स्थानीय मौसम, कीट चेतावनी और मंडी भाव के लिए खेत विवरण भरें।",
  },
};

export function LoginPage({
  onSwitchToRegister,
}: {
  onSwitchToRegister: () => void;
}) {
  const { login, farmer } = useFarmerAuth();
  const { language, setLanguage } = useLanguage();

  const [phone, setPhone] = useState(farmer.phone || "");
  const [pin, setPin] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [loading, setLoading] = useState(false);

  const isEn = language === "en";

  if (isClerkEnabled) {
    return (
      <div className="auth-fullpage-container">
        <div className="auth-card-wrapper">
          <AuthCardTopbar
            tagline="Smart Agricultural Intelligence"
            language={language}
            onLanguageChange={setLanguage}
          />
          <div className="auth-hero-header">
            <h2>{isEn ? "Farmer Sign In" : "किसान लॉगिन"}</h2>
          </div>
          <div style={{ display: "flex", justifyContent: "center" }}>
            <SignIn
              routing="virtual"
              appearance={{
                variables: { colorPrimary: "#059669", borderRadius: "10px" },
                elements: { rootBox: { width: "100%" }, card: { boxShadow: "none", width: "100%" } },
              }}
            />
          </div>
          <AuthFooterSwitch
            prompt={isEn ? "New farmer on this device?" : "नया किसान खाता बनाना चाहते हैं?"}
            actionLabel={isEn ? "Create an account →" : "नया खाता बनाएं →"}
            onAction={onSwitchToRegister}
            marginTop="16px"
            linkStyle={{ fontWeight: "700", color: "#16a34a" }}
          />
        </div>
      </div>
    );
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg("");

    const cleanPhone = phone.replace(/\D/g, "");
    if (cleanPhone.length < 10) {
      setErrorMsg(
        isEn
          ? "Please enter a valid 10-digit mobile number."
          : "कृपया मान्य 10-अंकों का मोबाइल नंबर दर्ज करें।"
      );
      return;
    }

    if (pin.length < 4) {
      setErrorMsg(
        isEn ? "Please enter your 4-digit PIN." : "कृपया अपना 4-अंकों का पिन दर्ज करें।"
      );
      return;
    }

    setLoading(true);
    const res = await login(cleanPhone, pin);
    setLoading(false);
    if (!res.ok) {
      setErrorMsg(
        res.error ||
          (isEn
            ? "Invalid mobile number or PIN. Please check your credentials or register a new account."
            : "अमान्य मोबाइल नंबर या पिन। कृपया पुनः प्रयास करें या नया खाता बनाएं।")
      );
    }
  };

  return (
    <div className="auth-fullpage-container">
      <div className="auth-card-wrapper">
        <AuthCardTopbar
          tagline="Smart Agricultural Intelligence"
          language={language}
          onLanguageChange={setLanguage}
        />

        <div className="auth-hero-header">
          <h2>{isEn ? "Farmer Sign In" : "किसान लॉगिन"}</h2>
        </div>

        <AuthErrorBanner message={errorMsg} />

        <form onSubmit={handleSubmit} className="form-grid auth-form">
          <PhoneInputField
            label={isEn ? "10-Digit Mobile Number" : "10-अंकों का मोबाइल नंबर"}
            value={phone}
            onChange={setPhone}
          />

          <PinInputField
            label={isEn ? "4-Digit Password / PIN" : "4-अंकों का पासवर्ड / पिन"}
            value={pin}
            onChange={setPin}
            hint={isEn ? "Security PIN set during registration" : "पंजीकरण के समय बनाया गया सुरक्षा पिन"}
            autoComplete="current-password"
          />

          <button
            type="submit"
            className="primary-button full-button"
            disabled={loading}
            style={{ marginTop: "12px", height: "44px", fontSize: "14.5px" }}
          >
            {loading
              ? isEn
                ? "Signing In..."
                : "प्रवेश किया जा रहा है..."
              : isEn
              ? "Sign In to Farm AI →"
              : "फार्म एआई में प्रवेश करें →"}
          </button>
        </form>

        <AuthFooterSwitch
          prompt={isEn ? "New farmer on this device?" : "नया किसान खाता बनाना चाहते हैं?"}
          actionLabel={isEn ? "Register with Mobile OTP →" : "मोबाइल ओटीपी से नया खाता बनाएं →"}
          onAction={onSwitchToRegister}
          marginTop="20px"
          linkStyle={{ fontWeight: "700", color: "#16a34a" }}
        />

        <div
          style={{
            marginTop: "16px",
            textAlign: "center",
            fontSize: "11px",
            color: "#94a3b8",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: "5px",
          }}
        >
          <ShieldCheck size={13} />
          <span>
            {isEn
              ? "Secure farmer portal. All farm records and recommendations are private to your account."
              : "सुरक्षित किसान पोर्टल। सभी खेत रिकॉर्ड और सिफारिशें आपके खाते के लिए सुरक्षित हैं।"}
          </span>
        </div>
      </div>
    </div>
  );
}

export function RegisterPage({
  onSwitchToLogin,
}: {
  onSwitchToLogin: () => void;
}) {
  const { register } = useFarmerAuth();
  const { language, setLanguage } = useLanguage();

  const [step, setStep] = useState<1 | 2 | 3>(1);

  const [phone, setPhone] = useState("");
  const [prefLang, setPrefLang] = useState<LanguageCode>(language);
  const [generatedOtp, setGeneratedOtp] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [password, setPassword] = useState("");

  const [farmerName, setFarmerName] = useState("");
  const [state, setState] = useState("");
  const [district, setDistrict] = useState("");
  const [village, setVillage] = useState("");
  const [acres, setAcres] = useState("");
  const [crop, setCrop] = useState("");
  const [soilType, setSoilType] = useState("Alluvial Soil");
  const [irrigation, setIrrigation] = useState("Tube Well / Borewell");

  const [errorMsg, setErrorMsg] = useState("");
  const [loading, setLoading] = useState(false);
  const [smsNotification, setSmsNotification] = useState("");

  const isEn = language === "en";

  if (isClerkEnabled) {
    return (
      <div className="auth-fullpage-container">
        <div className="auth-card-wrapper">
          <AuthCardTopbar
            tagline={isEn ? "Farmer Registration" : "किसान पंजीकरण"}
            language={language}
            onLanguageChange={setLanguage}
          />
          <div className="auth-hero-header">
            <h2>{isEn ? "Create Farmer Account" : "नया किसान खाता बनाएं"}</h2>
          </div>
          <div style={{ display: "flex", justifyContent: "center" }}>
            <SignUp
              routing="virtual"
              appearance={{
                variables: { colorPrimary: "#059669", borderRadius: "10px" },
                elements: { rootBox: { width: "100%" }, card: { boxShadow: "none", width: "100%" } },
              }}
            />
          </div>
          <AuthFooterSwitch
            prompt={isEn ? "Already registered?" : "पहले से खाता बना है?"}
            actionLabel={isEn ? "Sign In →" : "लॉगिन करें →"}
            onAction={onSwitchToLogin}
            marginTop="16px"
            linkStyle={{ fontWeight: "700", color: "#16a34a" }}
          />
        </div>
      </div>
    );
  }
  const availableDistricts = state && INDIAN_STATES_DISTRICTS[state] ? INDIAN_STATES_DISTRICTS[state] : [];
  const stepHeader = REGISTER_STEP_HEADERS[step];

  const handleStateChange = (newState: string) => {
    setState(newState);
    const dists = INDIAN_STATES_DISTRICTS[newState] || [];
    setDistrict(dists[0] || "");
  };

  const handleSendOtp = (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg("");

    const cleanPhone = phone.replace(/\D/g, "");
    if (cleanPhone.length < 10) {
      setErrorMsg(
        isEn
          ? "Please enter a valid 10-digit mobile number."
          : "कृपया मान्य 10-अंकों का मोबाइल नंबर दर्ज करें।"
      );
      return;
    }

    setLoading(true);
    setTimeout(() => {
      setLoading(false);
      const { otp, notification } = issueAndLogOtp(cleanPhone, language, false);
      setGeneratedOtp(otp);
      setStep(2);
      setSmsNotification(notification);
    }, 350);
  };

  const handleVerifyStep2 = (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg("");

    if (!otpCode.trim() || otpCode.trim() !== generatedOtp) {
      setErrorMsg(
        isEn
          ? "Invalid verification OTP code. Please enter the 4-digit code sent to your phone (logged in browser console)."
          : "अमान्य सत्यापन कोड। कृपया सही 4-अंकों का ओटीपी दर्ज करें (ब्राउज़र कंसोल देखें)।"
      );
      return;
    }

    if (password.length < 4) {
      setErrorMsg(
        isEn
          ? "Password/PIN must be at least 4 digits."
          : "पासवर्ड कम से कम 4 अंकों का होना चाहिए।"
      );
      return;
    }

    setSmsNotification("");
    setStep(3);
  };

  const submitRegistration = async (includeProfile: boolean) => {
    setErrorMsg("");
    const cleanPhone = phone.replace(/\D/g, "");
    setLoading(true);

    const res = await register(
      includeProfile
        ? {
            phone: cleanPhone,
            pin: password,
            name: farmerName.trim(),
            state,
            district,
            village: village.trim(),
            landAreaAcres: acres ? Number(acres) : 0,
            primaryCrop: crop,
            soilType,
            irrigationSource: irrigation,
            preferredLanguage: prefLang,
          }
        : {
            phone: cleanPhone,
            pin: password,
            name: "",
            preferredLanguage: prefLang,
          }
    );

    setLoading(false);
    if (!res.ok) {
      setErrorMsg(
        res.error ||
          (includeProfile
            ? isEn
              ? "Registration failed. Please try again."
              : "पंजीकरण विफल रहा। कृपया पुनः प्रयास करें।"
            : "Registration failed.")
      );
    }
  };

  const handleCompleteRegistration = (e: FormEvent) => {
    e.preventDefault();
    void submitRegistration(true);
  };

  const handleResendOtp = () => {
    const cleanPhone = phone.replace(/\D/g, "");
    const { otp, notification } = issueAndLogOtp(cleanPhone, language, true);
    setGeneratedOtp(otp);
    setSmsNotification(notification);
  };

  return (
    <div className="auth-fullpage-container">
      <div
        className={`auth-card-wrapper ${step === 3 ? "auth-register-card" : ""}`}
        style={{ maxWidth: step === 3 ? "580px" : "480px" }}
      >
        <AuthCardTopbar
          tagline={
            step === 3
              ? isEn
                ? "Farmer Profile Setup"
                : "किसान प्रोफ़ाइल"
              : isEn
              ? "Farmer Registration"
              : "किसान पंजीकरण"
          }
          language={prefLang}
          onLanguageChange={(code) => {
            setPrefLang(code);
            setLanguage(code);
          }}
        />

        <RegistrationStepBar step={step} />

        <div className="auth-hero-header">
          <h2>{isEn ? stepHeader.titleEn : stepHeader.titleHi}</h2>
          <p>{isEn ? stepHeader.descEn : stepHeader.descHi}</p>
        </div>

        <AuthErrorBanner message={errorMsg} />

        {smsNotification && (
          <div
            style={{
              background: "#f0fdf4",
              border: "1px solid #86efac",
              color: "#166534",
              padding: "10px 14px",
              borderRadius: "10px",
              fontSize: "12.5px",
              marginBottom: "14px",
              fontWeight: 600,
              display: "flex",
              alignItems: "center",
              gap: "8px",
            }}
          >
            <Phone size={14} />
            <span>{smsNotification}</span>
          </div>
        )}

        {step === 1 && (
          <form onSubmit={handleSendOtp} className="form-grid auth-form">
            <PhoneInputField
              label={isEn ? "10-Digit Mobile Number" : "10-अंकों का मोबाइल नंबर"}
              value={phone}
              onChange={setPhone}
              autoFocus
            />

            <button
              type="submit"
              className="primary-button full-button"
              disabled={loading}
              style={{ marginTop: "12px", height: "44px", fontSize: "14.5px" }}
            >
              {loading
                ? isEn
                  ? "Sending OTP..."
                  : "ओटीपी भेजा जा रहा है..."
                : isEn
                ? "Send Verification OTP →"
                : "सत्यापन ओटीपी भेजें →"}
            </button>
          </form>
        )}

        {step === 2 && (
          <form onSubmit={handleVerifyStep2} className="form-grid auth-form">
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                marginBottom: "4px",
                padding: "6px 10px",
                background: "#f8fafc",
                borderRadius: "8px",
              }}
            >
              <span style={{ fontSize: "12.5px", color: "#334155", fontWeight: 600 }}>
                {isEn ? `Mobile: +91 ${phone}` : `मोबाइल: +91 ${phone}`}
              </span>
              <button
                type="button"
                onClick={() => {
                  setStep(1);
                  setSmsNotification("");
                }}
                style={{
                  background: "none",
                  border: "none",
                  color: "#16a34a",
                  fontSize: "12px",
                  fontWeight: 700,
                  cursor: "pointer",
                  textDecoration: "underline",
                }}
              >
                {isEn ? "Change Number" : "नंबर बदलें"}
              </button>
            </div>

            <label>
              <span>{isEn ? "Enter 4-Digit OTP" : "4-अंकों का ओटीपी दर्ज करें"} *</span>
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                required
                autoFocus
                value={otpCode}
                onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ""))}
                placeholder="• • • •"
                className="auth-input"
                style={{ fontSize: "20px", letterSpacing: "6px", textAlign: "center", fontWeight: "700" }}
                autoComplete="one-time-code"
              />
              <small style={{ color: "#6b7280", fontSize: "11px", marginTop: "2px" }}>
                {isEn
                  ? "Check your browser developer console for the OTP code"
                  : "ओटीपी कोड देखने के लिए ब्राउज़र कंसोल (F12) देखें"}
              </small>
            </label>

            <PinInputField
              label={isEn ? "Create 4-Digit Security PIN" : "4-अंकों का सुरक्षा पिन बनाएं"}
              value={password}
              onChange={setPassword}
              hint={isEn ? "Remember this PIN to sign in on any device" : "भविष्य में लॉगिन करने के लिए यह पिन याद रखें"}
              autoComplete="new-password"
            />

            <button
              type="submit"
              className="primary-button full-button"
              disabled={loading}
              style={{ marginTop: "12px", height: "44px", fontSize: "14.5px" }}
            >
              {isEn ? "Verify & Proceed to Profile Setup →" : "सत्यापित करें व प्रोफ़ाइल भरें →"}
            </button>

            <div style={{ textAlign: "center", marginTop: "8px" }}>
              <button
                type="button"
                onClick={handleResendOtp}
                style={{
                  background: "none",
                  border: "none",
                  color: "#166534",
                  fontSize: "12.5px",
                  cursor: "pointer",
                  textDecoration: "underline",
                  fontWeight: 600,
                }}
              >
                {isEn ? "Didn't receive? Resend OTP" : "ओटीपी नहीं मिला? पुनः भेजें"}
              </button>
            </div>
          </form>
        )}

        {step === 3 && (
          <form onSubmit={handleCompleteRegistration} className="form-grid auth-form">
            <label>
              <span>{isEn ? "Farmer Full Name" : "किसान का पूरा नाम"} *</span>
              <input
                type="text"
                required
                autoFocus
                value={farmerName}
                onChange={(e) => setFarmerName(e.target.value)}
                placeholder={isEn ? "e.g. Ramesh Kumar" : "जैसे: रामेश्वर सिंह"}
                className="auth-input"
              />
            </label>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px" }}>
              <AuthSelectField
                label={`${isEn ? "State" : "राज्य"} *`}
                value={state}
                onChange={handleStateChange}
                placeholderOption={isEn ? "-- Select State --" : "-- राज्य चुनें --"}
                options={Object.keys(INDIAN_STATES_DISTRICTS).map((st) => ({ value: st, label: st }))}
              />

              <AuthSelectField
                label={`${isEn ? "District" : "ज़िला"} *`}
                value={district}
                onChange={setDistrict}
                placeholderOption={isEn ? "-- Select District --" : "-- जिला चुनें --"}
                options={availableDistricts.map((d) => ({ value: d, label: d }))}
              />
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1.2fr 1fr", gap: "10px" }}>
              <label>
                <span>{isEn ? "Village / Tehsil" : "गाँव / तहसील"}</span>
                <input
                  type="text"
                  value={village}
                  onChange={(e) => setVillage(e.target.value)}
                  placeholder={isEn ? "e.g. Tatisilwai" : "जैसे: तातीसिल्वे"}
                  className="auth-input"
                />
              </label>

              <label>
                <span>{isEn ? "Land (Acres)" : "ज़मीन (एकड़)"}</span>
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  max="1000"
                  value={acres}
                  onChange={(e) => setAcres(e.target.value)}
                  placeholder="5.0"
                  className="auth-input"
                />
              </label>
            </div>

            <AuthSelectField
              label={`${isEn ? "Primary Crop" : "मुख्य फसल"} *`}
              value={crop}
              onChange={setCrop}
              placeholderOption={isEn ? "-- Select Primary Crop --" : "-- मुख्य फसल चुनें --"}
              options={COMMON_CROPS.map((c) => ({ value: c.id, label: c.label }))}
            />

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px" }}>
              <AuthSelectField
                label={isEn ? "Soil Type" : "मिट्टी"}
                value={soilType}
                onChange={setSoilType}
                fontSize="12px"
                options={SOIL_TYPES.map((s) => ({ value: s.id, label: s.label }))}
              />

              <AuthSelectField
                label={isEn ? "Irrigation" : "सिंचाई"}
                value={irrigation}
                onChange={setIrrigation}
                fontSize="12px"
                options={IRRIGATION_SOURCES.map((i) => ({ value: i.id, label: i.label }))}
              />
            </div>

            <button
              type="submit"
              className="primary-button full-button"
              disabled={loading}
              style={{ marginTop: "14px", height: "46px", fontSize: "15px", fontWeight: "700" }}
            >
              {loading
                ? isEn
                  ? "Saving Profile..."
                  : "सुरक्षित किया जा रहा है..."
                : isEn
                ? "Complete Setup & Launch Farm AI →"
                : "प्रोफ़ाइल पूर्ण करें व शुरू करें →"}
            </button>

            <div style={{ textAlign: "center", marginTop: "10px" }}>
              <button
                type="button"
                onClick={() => void submitRegistration(false)}
                disabled={loading}
                style={{
                  background: "none",
                  border: "none",
                  color: "#6b7280",
                  fontSize: "12.5px",
                  cursor: "pointer",
                  textDecoration: "underline",
                }}
              >
                {isEn ? "Skip & Finish Setup Later →" : "बाद में भरें (Skip) →"}
              </button>
            </div>
          </form>
        )}

        <AuthFooterSwitch
          prompt={isEn ? "Already have an account?" : "पहले से खाता बना हुआ है?"}
          actionLabel={isEn ? "Sign In Here (लॉग इन करें) →" : "लॉग इन करें (Sign In) →"}
          onAction={onSwitchToLogin}
          marginTop="16px"
          linkStyle={{ fontWeight: "700", color: "#15803d", position: "relative", zIndex: 2 }}
        />
      </div>
    </div>
  );
}
