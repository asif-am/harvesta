import type { CSSProperties } from "react";
import { AlertCircle, Globe, Sprout } from "lucide-react";
import { languageNames, type LanguageCode } from "../i18n";

export interface SelectOption {
  value: string;
  label: string;
}

export function AuthCardTopbar({
  tagline,
  language,
  onLanguageChange,
}: {
  tagline: string;
  language: LanguageCode;
  onLanguageChange: (code: LanguageCode) => void;
}) {
  return (
    <div className="auth-card-topbar">
      <div className="auth-brand">
        <span className="auth-brand-icon">
          <Sprout size={22} style={{ color: "#059669" }} />
        </span>
        <div>
          <strong className="auth-brand-name">Farm AI</strong>
          <small className="auth-brand-tagline">{tagline}</small>
        </div>
      </div>

      <label className="auth-lang-select-pill">
        <Globe size={14} />
        <select
          value={language}
          onChange={(e) => onLanguageChange(e.target.value as LanguageCode)}
        >
          {Object.entries(languageNames).map(([code, name]) => (
            <option key={code} value={code}>
              {name}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}

export function AuthErrorBanner({ message }: { message: string }) {
  if (!message) return null;
  return (
    <div className="auth-error-banner" style={{ display: "flex", alignItems: "center", gap: "6px" }}>
      <AlertCircle size={14} />
      <span>{message}</span>
    </div>
  );
}

export function PhoneInputField({
  label,
  value,
  onChange,
  autoFocus = false,
}: {
  label: string;
  value: string;
  onChange: (cleanDigits: string) => void;
  autoFocus?: boolean;
}) {
  return (
    <label>
      <span>{label} *</span>
      <div className="auth-input-prefix-box">
        <span className="auth-prefix">+91</span>
        <input
          type="tel"
          maxLength={10}
          required
          autoFocus={autoFocus}
          value={value}
          onChange={(e) => onChange(e.target.value.replace(/\D/g, ""))}
          placeholder="98765 43210"
          className="auth-input"
          autoComplete="tel-national"
        />
      </div>
    </label>
  );
}

export function PinInputField({
  label,
  value,
  onChange,
  hint,
  autoComplete,
}: {
  label: string;
  value: string;
  onChange: (val: string) => void;
  hint: string;
  autoComplete: string;
}) {
  return (
    <label>
      <span>{label} *</span>
      <input
        type="password"
        inputMode="numeric"
        maxLength={6}
        required
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="••••"
        className="auth-input"
        autoComplete={autoComplete}
      />
      <small style={{ color: "#6b7280", fontSize: "11px", marginTop: "2px" }}>{hint}</small>
    </label>
  );
}

export function AuthSelectField({
  label,
  value,
  onChange,
  options,
  placeholderOption,
  fontSize,
}: {
  label: string;
  value: string;
  onChange: (val: string) => void;
  options: SelectOption[];
  placeholderOption?: string;
  fontSize?: string;
}) {
  return (
    <label>
      <span>{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="auth-input"
        style={{ background: "#ffffff", ...(fontSize ? { fontSize } : {}) }}
      >
        {placeholderOption && <option value="">{placeholderOption}</option>}
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
    </label>
  );
}

export function AuthFooterSwitch({
  prompt,
  actionLabel,
  onAction,
  marginTop,
  linkStyle,
}: {
  prompt: string;
  actionLabel: string;
  onAction: () => void;
  marginTop: string;
  linkStyle: CSSProperties;
}) {
  return (
    <div className="auth-footer-switch" style={{ marginTop, textAlign: "center" }}>
      <span style={{ color: "#64748b", fontSize: "13px" }}>{prompt}</span>{" "}
      <button type="button" className="auth-switch-link" onClick={onAction} style={linkStyle}>
        {actionLabel}
      </button>
    </div>
  );
}

export function RegistrationStepBar({ step }: { step: 1 | 2 | 3 }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "16px" }}>
      {[1, 2, 3].map((idx) => (
        <div
          key={idx}
          style={{
            flex: 1,
            height: "4px",
            borderRadius: "2px",
            background: step >= idx ? "#16a34a" : "#e2e8f0",
          }}
        />
      ))}
    </div>
  );
}

/**
 * Generates a 4-digit dev OTP, logs it strictly to the browser console, and returns localized notice text.
 */
export function issueAndLogOtp(
  cleanPhone: string,
  language: LanguageCode,
  isResend = false
): { otp: string; notification: string } {
  const otp = Math.floor(1000 + Math.random() * 9000).toString();
  const label = isResend ? "Resent Verification OTP" : "Verification OTP";

  console.log(
    `%c[FarmAI SMS Gateway] ${label} for +91 ${cleanPhone}: %c${otp}`,
    "color: #15803d; font-weight: bold; font-size: 13px;",
    "color: #1d4ed8; font-weight: 800; font-size: 16px; background: #eff6ff; padding: 2px 8px; border: 1px solid #93c5fd; border-radius: 4px;"
  );

  const notification = isResend
    ? language === "en"
      ? `New verification code sent to +91 ${cleanPhone}. (Check your browser console)`
      : `नया सत्यापन कोड +91 ${cleanPhone} पर भेजा गया। (ब्राउज़र कंसोल देखें)`
    : language === "en"
    ? `4-digit verification code sent to +91 ${cleanPhone}. (Please check your browser developer console for the test OTP).`
    : `+91 ${cleanPhone} पर 4-अंकों का सत्यापन कोड भेजा गया। (कृपया ब्राउज़र कंसोल में ओटीपी देखें)।`;

  return { otp, notification };
}
