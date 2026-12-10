import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import AppShell from "../../components/layout/AppShell";
import {EmptyState, ErrorState, LoadingState, StatusPill} from "../../components/ui/PageState";
import { formatDate } from "../../utils/format";
import { useApiData } from "../../hooks/useApiData";
import { apiFetch } from "../../services/api";

const FILTERS = ["All", "Customer", "Worker", "Blocked"];

export default function Users() {
  const { loading, error, data, reload } = useApiData("/admin/users");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("All");
  const [busyId, setBusyId] = useState("");
  const [notice, setNotice] = useState("");

  const users = useMemo(() => {
    const list = data?.users || [];
    const q = search.trim().toLowerCase();
    return list.filter((u) => {
      if (filter === "Customer" && u.role !== "Customer") return false;
      if (filter === "Worker" && u.role !== "Worker") return false;
      if (filter === "Blocked" && u.status !== "Blocked") return false;
      if (!q) return true;
      return [u.name, u.email, u.phone, u.city].some((v) =>
        String(v || "").toLowerCase().includes(q)
      );
    });
  }, [data, search, filter]);

  const toggleBlock = async (user) => {
    setBusyId(user.id);
    setNotice("");
    try {
      await apiFetch(`/admin/users/${user.id}/block`, {
        method: "PATCH",
        body: JSON.stringify({ role: user.role, blocked: user.status !== "Blocked" }),
      });
      setNotice(`${user.name} ${user.status === "Blocked" ? "unblock" : "block"} ho gaya.`);
      reload();
    } catch (err) {
      setNotice(err.message);
    } finally {
      setBusyId("");
    }
  };

  return (
    <AppShell eyebrow="Admin" title="Users" subtitle="Customers aur workers — real accounts, block/unblock yahin se.">
      <div className="nx-toolbar">
        <label className="nx-search">
          <Search size={18} />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name, email, phone or city" />
        </label>
        <div className="nx-chips">
          {FILTERS.map((f) => (
            <button key={f} type="button" className={`nx-chip ${filter === f ? "active" : ""}`} onClick={() => setFilter(f)}>
              {f}
            </button>
          ))}
        </div>
      </div>
      {notice ? <div className="nx-banner nx-banner-info">{notice}</div> : null}
      <section className="nx-card">
        {loading ? <LoadingState label="Loading users..." /> : error ? (
          <ErrorState message={error} onRetry={reload} />
        ) : users.length === 0 ? (
          <EmptyState title="No users found" message="Try a different search or filter." />
        ) : (
          <div className="nx-list">
            {users.map((u) => (
              <div className="nx-row" key={`${u.role}-${u.id}`}>
                <div className="nx-avatar">{(u.name || "U").charAt(0).toUpperCase()}</div>
                <div className="nx-row-main">
                  <strong>{u.name}</strong>
                  <small>{u.role} · {u.email} · {u.phone}</small>
                  <small>{u.city || "—"} · Joined {formatDate(u.joined)}{u.role === "Worker" ? ` · Verification: ${u.verificationStatus || "pending"}` : ""}</small>
                </div>
                <div className="nx-row-side">
                  <StatusPill value={u.status} />
                  <div className="nx-actions">
                    <button
                      type="button"
                      className={`nx-btn ${u.status === "Blocked" ? "nx-btn-primary" : "nx-btn-danger"}`}
                      disabled={busyId === u.id}
                      onClick={() => toggleBlock(u)}
                    >
                      {busyId === u.id ? "..." : u.status === "Blocked" ? "Unblock" : "Block"}
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </AppShell>
  );
}
