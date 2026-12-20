import React, { useState } from "react";
import { Eye, EyeOff, Lock, ShieldCheck, User } from "lucide-react";
import { loginAdmin } from "../services/storageApi";

interface AdminLoginModalProps {
  onSuccess: (username: string) => void;
  onContinueAsGuest?: () => void;
  onClose: () => void;
}

export const AdminLoginModal: React.FC<AdminLoginModalProps> = ({
  onSuccess,
  onContinueAsGuest,
  onClose,
}) => {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !password) {
      setErrorMsg("Please enter both your admin username and password.");
      return;
    }
    setSubmitting(true);
    setErrorMsg(null);
    const res = await loginAdmin(username.trim(), password);
    setSubmitting(false);

    if (!res.ok) {
      setErrorMsg(res.error || "Sign-in failed.");
      return;
    }

    onSuccess(res.username || username.trim());
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-login-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="login-modal-card">
        <button
          type="button"
          className="modal-close"
          onClick={onClose}
          aria-label="Close login dialog"
        >
          &times;
        </button>

        <div className="login-card-header">
          <img
            src="/assets/ucu-logo.png"
            alt="Uganda Christian University"
            className="login-card-logo"
          />
        </div>

        <div className="login-card-banner">
          <span className="login-banner-kicker">
            <ShieldCheck size={12} style={{ verticalAlign: "-2px", marginRight: 5 }} />
            PROTECTED ADMIN PORTAL
          </span>
          <h2 id="admin-login-title">Admin Sign In</h2>
          <p>
            Authenticate with your server-verified credentials to edit campus roads, paths,
            buildings, gates, props, tags, and upload photos. All other visitors interact in
            read-only Guest mode.
          </p>
        </div>

        <div className="login-card-body">
          <form onSubmit={handleSubmit} className="login-form-stack">
            <label className="login-field-wrap">
              <User size={15} className="login-field-icon" />
              <input
                type="text"
                autoComplete="username"
                className="login-text-input"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Admin username"
                disabled={submitting}
                autoFocus
                required
              />
            </label>

            <label className="login-field-wrap">
              <Lock size={15} className="login-field-icon" />
              <input
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                className="login-text-input"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Admin password"
                disabled={submitting}
                required
              />
              <button
                type="button"
                className="login-eye-btn"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                tabIndex={-1}
              >
                {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
              </button>
            </label>

            {errorMsg && (
              <div className="login-error-banner" role="alert">
                {errorMsg}
              </div>
            )}

            <button
              type="submit"
              className="hero-cta-btn login-submit-btn"
              disabled={submitting}
            >
              <span>{submitting ? "VERIFYING..." : "SIGN IN TO ADMIN"}</span>
            </button>
          </form>

          {onContinueAsGuest && (
            <div className="login-links">
              <button
                type="button"
                className="text-link-btn"
                onClick={() => {
                  onClose();
                  onContinueAsGuest();
                }}
              >
                Continue as Guest Viewer instead
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
