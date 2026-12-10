import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { apiFetch } from "../services/api";

export default function ForgotPassword() {
  const [params] = useSearchParams();
  const [role, setRole] = useState(params.get("role") || "customer");
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (event) => {
    event.preventDefault(); setBusy(true); setError(""); setMessage("");
    try {
      const data = await apiFetch("/auth/forgot-password", { method: "POST", body: JSON.stringify({ role, email }) });
      setMessage(data.message || "If this email is registered, a password reset link has been sent.");
    } catch (err) { setError(err.message || "Could not process your request."); }
    finally { setBusy(false); }
  };
  return (
    <main className="nx-auth-wrap"><section className="nx-auth-card">
      <span className="nx-map-logo" aria-hidden="true">N</span>
      <h1>Forgot your password?</h1>
      <p>Enter your account email and we will send a secure reset link. The link expires in 30 minutes.</p>
      <form onSubmit={submit}>
        <label className="nx-field"><span>Account type</span>
          <select value={role} onChange={(e) => setRole(e.target.value)}>
            <option value="customer">Customer</option><option value="worker">Worker</option><option value="admin">Admin</option>
          </select></label>
        <label className="nx-field"><span>Email</span>
          <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" autoComplete="email" /></label>
        {error && <p className="nx-banner nx-banner-err" role="alert">{error}</p>}
        {message && <p className="nx-banner nx-banner-ok" role="status">{message}</p>}
        <button className="nx-btn nx-btn-primary nx-book-btn" disabled={busy}>{busy ? "Sending…" : "Send reset link"}</button>
      </form>
      <p><Link to="/login">Back to login</Link></p>
    </section></main>
  );
}
