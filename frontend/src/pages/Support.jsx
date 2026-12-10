import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { LifeBuoy, Send } from "lucide-react";
import AppShell from "../components/layout/AppShell";
import { EmptyState, ErrorState, LoadingState } from "../components/ui/PageState";
import { apiFetch } from "../services/api";

const CATEGORIES = [
  { value: "payment", label: "Payment" },
  { value: "worker_behaviour", label: "Worker behaviour" },
  { value: "quality", label: "Work quality" },
  { value: "other", label: "Other" },
];
const statusLabel = (s) => ({ open: "Open", in_progress: "In progress", resolved: "Resolved" }[s] || s);

export default function Support() {
  const [params] = useSearchParams();
  const jobId = params.get("job") || "";
  const [tickets, setTickets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [form, setForm] = useState({ category: "other", subject: "", message: "" });
  const [replyText, setReplyText] = useState({});
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const data = await apiFetch("/support/mine?limit=50");
      setTickets(data.tickets || []);
      setError("");
    } catch (err) {
      setError(err.message || "Could not load support tickets.");
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { const t = setTimeout(load, 0); return () => clearTimeout(t); }, [load]);

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setNotice("");
    try {
      await apiFetch("/support", {
        method: "POST",
        body: JSON.stringify({ ...form, ...(jobId ? { jobId } : {}) }),
      });
      setForm({ category: "other", subject: "", message: "" });
      setNotice("Support ticket created. We will reply here and notify you.");
      await load();
    } catch (err) {
      setError(err.message || "Ticket could not be created.");
    } finally {
      setBusy(false);
    }
  };

  const reply = async (ticket) => {
    const text = (replyText[ticket._id] || "").trim();
    if (!text) return;
    try {
      await apiFetch(`/support/${ticket._id}/replies`, {
        method: "POST",
        body: JSON.stringify({ text }),
      });
      setReplyText((current) => ({ ...current, [ticket._id]: "" }));
      await load();
    } catch (err) {
      setError(err.message || "Reply could not be sent.");
    }
  };

  return (
    <AppShell eyebrow="Help" title="Support" subtitle="Tell us what went wrong. Replies appear here and in your notifications.">
      {notice && <div className="nx-banner nx-banner-ok">{notice}</div>}
      {error && !loading && tickets.length === 0 ? (
        <ErrorState message={error} onRetry={load} />
      ) : (
        <>
          <section className="nx-card nx-support-form">
            <h2><LifeBuoy size={19} /> New support ticket</h2>
            {jobId && <p className="nx-sheet-sub">This ticket will be linked to your job.</p>}
            <form onSubmit={submit}>
              <label className="nx-field">
                <span>Issue type</span>
                <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
                  {CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
                </select>
              </label>
              <label className="nx-field">
                <span>Subject</span>
                <input value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} placeholder="Example: Payment was taken but work is incomplete" required />
              </label>
              <label className="nx-field">
                <span>What happened?</span>
                <textarea value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} rows={4} placeholder="Describe the issue clearly…" required />
              </label>
              {error && <p className="nx-banner nx-banner-err" role="alert">{error}</p>}
              <button type="submit" className="nx-btn nx-btn-primary" disabled={busy}>
                {busy ? "Sending…" : "Create ticket"}
              </button>
            </form>
          </section>

          <section className="nx-card">
            <h2>Your tickets</h2>
            {loading ? <LoadingState label="Loading tickets…" /> : tickets.length === 0 ? (
              <EmptyState title="No support tickets yet" message="If something goes wrong with a job or payment, raise a ticket above." />
            ) : (
              <div className="nx-list">
                {tickets.map((ticket) => (
                  <article className="nx-ticket" key={ticket._id}>
                    <header>
                      <strong>{ticket.subject}</strong>
                      <span className={`nx-ticket-status ${ticket.status}`}>{statusLabel(ticket.status)}</span>
                    </header>
                    <small>{CATEGORIES.find((c) => c.value === ticket.category)?.label || "Other"} · {new Date(ticket.createdAt).toLocaleDateString()}</small>
                    <p>{ticket.message}</p>
                    {(ticket.replies || []).map((item) => (
                      <div key={item._id} className={`nx-ticket-reply ${item.authorRole === "admin" ? "admin" : ""}`}>
                        <strong>{item.authorRole === "admin" ? "NexServe Support" : item.authorName || "You"}</strong>
                        <p>{item.text}</p>
                      </div>
                    ))}
                    <div className="nx-chat-form">
                      <input
                        value={replyText[ticket._id] || ""}
                        onChange={(e) => setReplyText({ ...replyText, [ticket._id]: e.target.value })}
                        placeholder="Add a reply…"
                        aria-label={`Reply to ${ticket.subject}`}
                      />
                      <button type="button" onClick={() => reply(ticket)} aria-label="Send reply"><Send size={17} /></button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </AppShell>
  );
}
