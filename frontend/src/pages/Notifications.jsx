import { useMemo, useState } from "react";
import { Bell, CheckCheck } from "lucide-react";
import AppShell from "../components/layout/AppShell";
import { EmptyState, ErrorState, LoadingState } from "../components/ui/PageState";
import { useApiData } from "../hooks/useApiData";
import { apiFetch } from "../services/api";
import PushOptIn from "../components/push/PushOptIn";

const FILTERS = ["All", "Unread", "Read"];

const timeAgo = (value) => {
  const diff = Date.now() - new Date(value).getTime();
  if (!Number.isFinite(diff)) return "";
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} hours ago`;
  return `${Math.floor(hours / 24)} days ago`;
};

export default function Notifications() {
  const { loading, error, data, reload } = useApiData("/notifications");
  const [filter, setFilter] = useState("All");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");

  const notifications = useMemo(() => {
    const list = data?.notifications || [];
    if (filter === "Unread") return list.filter((n) => !n.isRead);
    if (filter === "Read") return list.filter((n) => n.isRead);
    return list;
  }, [data, filter]);

  const markRead = async (id) => {
    try {
      await apiFetch(`/notifications/${id}/read`, { method: "PATCH" });
      reload();
    } catch (err) {
      setNotice(err.message);
    }
  };

  const markAll = async () => {
    setBusy(true);
    try {
      await apiFetch("/notifications/read-all", { method: "PATCH" });
      reload();
    } catch (err) {
      setNotice(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AppShell
      eyebrow="Alerts"
      title="Notifications"
      subtitle={data ? `${data.unreadCount || 0} unread notification${data.unreadCount === 1 ? "" : "s"}` : "Your job updates will appear here."}
      action={
        data?.unreadCount > 0 ? (
          <button type="button" className="nx-btn nx-btn-ghost" disabled={busy} onClick={markAll}>
            <CheckCheck size={17} /> Mark all read
          </button>
        ) : null
      }
    >
      <PushOptIn />
      <div className="nx-toolbar">
        <div className="nx-chips">
          {FILTERS.map((f) => (
            <button key={f} type="button" className={`nx-chip ${filter === f ? "active" : ""}`} onClick={() => setFilter(f)}>
              {f}
            </button>
          ))}
        </div>
      </div>
      {notice ? <div className="nx-banner nx-banner-err">{notice}</div> : null}
      <section className="nx-card">
        {loading ? <LoadingState label="Loading notifications..." /> : error ? (
          <ErrorState message={error} onRetry={reload} />
        ) : notifications.length === 0 ? (
          <EmptyState title="No notifications yet" message="Job acceptance, OTP and payment updates will appear here." />
        ) : (
          <div className="nx-list">
            {notifications.map((n) => (
              <div className={`nx-row ${n.isRead ? "" : "nx-notif-unread"}`} key={n._id || n.id}>
                <div className="nx-avatar"><Bell size={19} /></div>
                <div className="nx-row-main">
                  <strong>{n.title}</strong>
                  <small>{n.message}</small>
                  <small>{timeAgo(n.createdAt)}</small>
                </div>
                {!n.isRead ? (
                  <div className="nx-row-side">
                    <span className="nx-dot" aria-label="Unread" />
                    <div className="nx-actions">
                      <button type="button" className="nx-btn nx-btn-ghost" onClick={() => markRead(n._id || n.id)}>
                        Read
                      </button>
                    </div>
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </section>
    </AppShell>
  );
}
