import { useCallback, useEffect, useState } from "react";
import { MessageSquareText, Send } from "lucide-react";
import AppShell from "../../components/layout/AppShell";
import { EmptyState, ErrorState, LoadingState } from "../../components/ui/PageState";
import { apiFetch } from "../../services/api";

const FILTERS = [
  { value: "", label: "All" },
  { value: "open", label: "Open" },
  { value: "in_progress", label: "In progress" },
  { value: "resolved", label: "Resolved" },
];
const statusLabel = (s) => ({ open: "Open", in_progress: "In progress", resolved: "Resolved" }[s] || s);

export default function SupportQueue() {
  const [tickets, setTickets] = useState([]);
  const [counts, setCounts] = useState({});
  const [filter, setFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [replyText, setReplyText] = useState({});
  const [chatByJob, setChatByJob] = useState({});

  const load = useCallback(async () => {
    try {
      const query = filter ? `?status=${filter}&limit=50` : "?limit=50";
      const data = await apiFetch(`/admin/support${query}`);
      setTickets(data.tickets || []);
      setCounts(data.counts || {});
      setError("");
    } catch (err) {
      setError(err.message || "Could not load support queue.");
    } finally {
      setLoading(false);
    }
  }, [filter]);
  useEffect(() => { const t = setTimeout(load, 0); return () => clearTimeout(t); }, [load]);

  const reply = async (ticket) => {
    const text = (replyText[ticket._id] || "").trim();
    if (!text) return;
    try {
      await apiFetch(`/support/${ticket._id}/replies`, {
        method: "POST",
        body: JSON.stringify({ text }),
      });
      setReplyText((current) => ({ ...current, [ticket._id]: "" }));
      setNotice("Reply sent. The user has been notified.");
      await load();
    } catch (err) {
      setError(err.message || "Reply could not be sent.");
    }
  };

  const setStatus = async (ticket, status) => {
    try {
      await apiFetch(`/admin/support/${ticket._id}`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      setNotice(`Ticket marked ${statusLabel(status).toLowerCase()}.`);
      await load();
    } catch (err) {
      setError(err.message || "Status could not be updated.");
    }
  };

  const viewChat = async (ticket) => {
    if (!ticket.job) return;
    try {
      const data = await apiFetch(`/admin/jobs/${ticket.job}/messages`);
      setChatByJob((current) => ({ ...current, [ticket._id]: data.messages || [] }));
    } catch (err) {
      setError(err.message || "Chat history could not be loaded.");
    }
  };

  return (
    <AppShell
      eyebrow="Admin"
      title="Support queue"
      subtitle={`${counts.open || 0} open · ${counts.in_progress || 0} in progress · ${counts.resolved || 0} resolved`}
    >
      <div className="nx-toolbar">
        <div className="nx-chips">
          {FILTERS.map((item) => (
            <button key={item.value} type="button" className={`nx-chip ${filter === item.value ? "active" : ""}`} onClick={() => setFilter(item.value)}>
              {item.label}
            </button>
          ))}
        </div>
      </div>
      {notice && <div className="nx-banner nx-banner-ok">{notice}</div>}
      {error && tickets.length === 0 && !loading ? (
        <ErrorState message={error} onRetry={load} />
      ) : (
        <section className="nx-card">
          {loading ? <LoadingState label="Loading support queue…" /> : tickets.length === 0 ? (
            <EmptyState title="No tickets here" message="New customer and worker support tickets will appear in this queue." />
          ) : (
            <div className="nx-list">
              {tickets.map((ticket) => (
                <article className="nx-ticket" key={ticket._id}>
                  <header>
                    <strong>{ticket.subject}</strong>
                    <span className={`nx-ticket-status ${ticket.status}`}>{statusLabel(ticket.status)}</span>
                  </header>
                  <small>
                    {ticket.userName || "User"} ({ticket.userRole}) · {String(ticket.category).replace("_", " ")} ·{" "}
                    {new Date(ticket.createdAt).toLocaleString()}
                  </small>
                  <p>{ticket.message}</p>
                  {(ticket.replies || []).map((item) => (
                    <div key={item._id} className={`nx-ticket-reply ${item.authorRole === "admin" ? "admin" : ""}`}>
                      <strong>{item.authorRole === "admin" ? "NexServe Support" : item.authorName || "User"}</strong>
                      <p>{item.text}</p>
                    </div>
                  ))}
                  {chatByJob[ticket._id] && (
                    <div className="nx-admin-chat" aria-label="Job chat history">
                      <strong><MessageSquareText size={16} /> Job chat history</strong>
                      {chatByJob[ticket._id].length === 0 ? <p>No chat messages on this job.</p> :
                        chatByJob[ticket._id].map((message) => (
                          <p key={message.id}><b>{message.senderRole}:</b> {message.text}</p>
                        ))}
                    </div>
                  )}
                  <div className="nx-chat-form">
                    <input
                      value={replyText[ticket._id] || ""}
                      onChange={(e) => setReplyText({ ...replyText, [ticket._id]: e.target.value })}
                      placeholder="Reply to the user…"
                      aria-label={`Reply to ${ticket.subject}`}
                    />
                    <button type="button" onClick={() => reply(ticket)} aria-label="Send reply"><Send size={17} /></button>
                  </div>
                  <div className="nx-actions">
                    {ticket.job && (
                      <button type="button" className="nx-btn nx-btn-ghost" onClick={() => viewChat(ticket)}>View job chat</button>
                    )}
                    {ticket.status !== "in_progress" && (
                      <button type="button" className="nx-btn nx-btn-ghost" onClick={() => setStatus(ticket, "in_progress")}>Mark in progress</button>
                    )}
                    {ticket.status !== "resolved" && (
                      <button type="button" className="nx-btn nx-btn-primary" onClick={() => setStatus(ticket, "resolved")}>Resolve</button>
                    )}
                    {ticket.status === "resolved" && (
                      <button type="button" className="nx-btn nx-btn-ghost" onClick={() => setStatus(ticket, "open")}>Reopen</button>
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      )}
    </AppShell>
  );
}
