import { useCallback, useEffect, useRef, useState } from "react";
import { MessageCircle, Send } from "lucide-react";
import { apiFetch } from "../../services/api";
import { getSocket } from "../../realtime/socket";
import { useAuth } from "../../context/AuthContext";

/**
 * In-app chat for one job. Open while the job is active,
 * read-only after it ends. No phone number needed.
 */
export default function JobChat({ jobId, otherName = "the other person" }) {
  const { user } = useAuth();
  const [messages, setMessages] = useState([]);
  const [canSend, setCanSend] = useState(false);
  const [readOnly, setReadOnly] = useState(false);
  const [unread, setUnread] = useState(0);
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const listRef = useRef(null);

  const load = useCallback(async () => {
    try {
      const data = await apiFetch(`/jobs/${jobId}/messages`);
      setMessages(data.messages || []);
      setCanSend(Boolean(data.canSend));
      setReadOnly(Boolean(data.readOnly));
      setUnread(data.unreadCount || 0);
      setError("");
      if (data.unreadCount > 0) {
        apiFetch(`/jobs/${jobId}/messages/read`, { method: "PATCH" })
          .then(() => setUnread(0))
          .catch(() => {});
      }
    } catch (err) {
      setError(err.message || "Chat could not be loaded.");
    }
  }, [jobId]);

  useEffect(() => { const t = setTimeout(load, 0); return () => clearTimeout(t); }, [load]);

  useEffect(() => {
    const socket = getSocket();
    if (!socket) return undefined;
    const onMessage = (payload) => {
      if (String(payload?.jobId) !== String(jobId)) return;
      setMessages((current) =>
        current.some((m) => m.id === payload.message.id) ? current : [...current, payload.message]
      );
      apiFetch(`/jobs/${jobId}/messages/read`, { method: "PATCH" }).catch(() => {});
    };
    socket.on("chat:message", onMessage);
    return () => socket.off("chat:message", onMessage);
  }, [jobId]);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" });
  }, [messages]);

  const send = async (event) => {
    event.preventDefault();
    const value = text.trim();
    if (!value || sending) return;
    setSending(true);
    try {
      const data = await apiFetch(`/jobs/${jobId}/messages`, {
        method: "POST",
        body: JSON.stringify({ text: value }),
      });
      setMessages((current) =>
        current.some((m) => m.id === data.message.id) ? current : [...current, data.message]
      );
      setText("");
      setError("");
    } catch (err) {
      setError(err.message || "Message could not be sent.");
    } finally {
      setSending(false);
    }
  };

  return (
    <section className="nx-chat" aria-label="Job chat">
      <header className="nx-chat-head">
        <MessageCircle size={19} />
        <div>
          <strong>Chat with {otherName}</strong>
          <small>{readOnly ? "Read-only — this job has ended" : "Messages stay inside NexServe"}</small>
        </div>
        {unread > 0 && <span className="nx-chat-unread">{unread} new</span>}
      </header>
      <div className="nx-chat-list" ref={listRef}>
        {messages.length === 0 ? (
          <p className="nx-chat-empty">No messages yet. Say hello or share a landmark to help with arrival.</p>
        ) : messages.map((message) => {
          const mine = String(message.sender) === String(user?.id || user?._id);
          return (
            <div key={message.id} className={`nx-chat-bubble ${mine ? "mine" : ""}`}>
              <p>{message.text}</p>
              <small>{new Date(message.createdAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</small>
            </div>
          );
        })}
      </div>
      {error && <p className="nx-banner nx-banner-err" role="alert">{error}</p>}
      {canSend ? (
        <form className="nx-chat-form" onSubmit={send}>
          <input
            value={text}
            onChange={(event) => setText(event.target.value)}
            placeholder="Type a message…"
            aria-label="Type a message"
            maxLength={1000}
          />
          <button type="submit" disabled={sending || !text.trim()} aria-label="Send message">
            <Send size={18} />
          </button>
        </form>
      ) : (
        <p className="nx-chat-note">{readOnly ? "Chat is read-only after the job ends. You can still raise a support ticket." : "Chat opens once a worker is assigned."}</p>
      )}
    </section>
  );
}
