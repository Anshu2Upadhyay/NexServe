import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { apiFetch } from "../services/api";

export default function ResetPassword() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const role = params.get("role") || "customer";
  const token = params.get("token") || "";
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (event) => {
    event.preventDefault(); setError(""); setMessage("");
    if (password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
      setError("Use at least 8 characters with one letter and one number."); return;
    }
    if (password !== confirm) { setError("Passwords do not match."); return; }
    setBusy(true);
    try {
      const data = await apiFetch("/auth/reset-password", { method: "POST", body: JSON.stringify({ role, token, password }) });
      setMessage(data.message || "Password reset successful. Please login again.");
      setTimeout(() => navigate(`/login?role=${role}`), 900);
    } catch (err) { setError(err.message || "This reset link is invalid or expired."); }
    finally { setBusy(false); }
  };
  return (
    <main className="nx-auth-wrap"><section className="nx-auth-card">
      <span className="nx-map-logo" aria-hidden="true">N</span>
      <h1>Choose a new password</h1>
      <p>Use at least 8 characters with one letter and one number. Older sessions will be signed out.</p>
      {!token && <p className="nx-banner nx-banner-err">This reset link is incomplete. Please request a new link.</p>}
      <form onSubmit={submit}>
        <label className="nx-field"><span>New password</span>
          <input type="password" required value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" /></label>
        <label className="nx-field"><span>Confirm password</span>
          <input type="password" required value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" /></label>
        {error && <p className="nx-banner nx-banner-err" role="alert">{error}</p>}
        {message && <p className="nx-banner nx-banner-ok" role="status">{message}</p>}
        <button className="nx-btn nx-btn-primary nx-book-btn" disabled={busy || !token}>{busy ? "Resetting…" : "Reset password"}</button>
      </form>
      <p><Link to="/forgot-password">Request a new reset link</Link></p>
    </section></main>
  );
}
