import { useMemo, useState } from "react";
import { Check, Eye, Search, X } from "lucide-react";
import AppShell from "../../components/layout/AppShell";
import {EmptyState, ErrorState, LoadingState, StatusPill} from "../../components/ui/PageState";
import { formatDate } from "../../utils/format";
import { useApiData } from "../../hooks/useApiData";
import { apiFetch, API_BASE_URL } from "../../services/api";

const FILTERS = [
  { label: "Pending", value: "pending" },
  { label: "Approved", value: "approved" },
  { label: "Rejected", value: "rejected" },
  { label: "All", value: "" },
];

export default function WorkerVerification() {
  const [filter, setFilter] = useState("pending");
  const path = filter ? `/admin/worker-verifications?status=${filter}` : "/admin/worker-verifications";
  const { loading, error, data, reload } = useApiData(path);
  const [search, setSearch] = useState("");
  const [busyId, setBusyId] = useState("");
  const [notice, setNotice] = useState("");

  const workers = useMemo(() => {
    const list = data?.workers || [];
    const q = search.trim().toLowerCase();
    if (!q) return list;
    return list.filter((w) =>
      [w.name, w.email, w.phone, w.city, ...(w.skills || [])].some((v) =>
        String(v || "").toLowerCase().includes(q)
      )
    );
  }, [data, search]);

  const viewDocument = async (worker, type) => {
    try {
      const token = localStorage.getItem("nexserve_token");
      const response = await fetch(`${API_BASE_URL}/admin/worker-verifications/${worker.id}/documents/${type}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!response.ok) throw new Error("Document could not be loaded.");
      const url = URL.createObjectURL(await response.blob());
      window.open(url, "_blank", "noopener,noreferrer");
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (err) { setNotice(err.message); }
  };

  const review = async (worker, status) => {
    setBusyId(worker.id);
    setNotice("");
    try {
      await apiFetch(`/admin/worker-verifications/${worker.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      setNotice(`${worker.name} ${status === "approved" ? "approved — they can now receive jobs" : "rejected"}.`);
      reload();
    } catch (err) {
      setNotice(err.message);
    } finally {
      setBusyId("");
    }
  };

  return (
    <AppShell
      eyebrow="Admin"
      title="Worker Verification"
      subtitle="Only approved workers receive jobs. Review their profile and documents before approving."
    >
      <div className="nx-toolbar">
        <label className="nx-search">
          <Search size={18} />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search worker, skill, phone or city" />
        </label>
        <div className="nx-chips">
          {FILTERS.map((f) => (
            <button key={f.label} type="button" className={`nx-chip ${filter === f.value ? "active" : ""}`} onClick={() => setFilter(f.value)}>
              {f.label}
            </button>
          ))}
        </div>
      </div>
      {notice ? <div className="nx-banner nx-banner-ok">{notice}</div> : null}
      <section className="nx-card">
        {loading ? <LoadingState label="Loading workers..." /> : error ? (
          <ErrorState message={error} onRetry={reload} />
        ) : workers.length === 0 ? (
          <EmptyState
            title={filter === "pending" ? "No pending workers" : "No workers in this list"}
            message={filter === "pending" ? "All workers have been reviewed." : "Try another filter."}
          />
        ) : (
          <div className="nx-list">
            {workers.map((w) => (
              <div className="nx-row" key={w.id}>
                <div className="nx-avatar">{(w.name || "W").charAt(0).toUpperCase()}</div>
                <div className="nx-row-main">
                  <strong>{w.name}</strong>
                  <small>{(w.skills || []).join(", ") || "No skill listed"} · {w.experience || 0} years of experience</small>
                  <small>{w.city}{w.area ? `, ${w.area}` : ""} · {w.phone} · Joined {formatDate(w.joined)}</small>
                  <small>
                    Profile photo: {w.documents?.profilePhoto?.uploaded ? "Uploaded" : "Missing"} · Identity document: {w.documents?.identityDocument?.uploaded ? "Uploaded" : "Missing"}
                  </small>
                  <div className="nx-actions" style={{ justifyContent: "flex-start" }}>
                    {w.documents?.profilePhoto?.uploaded && (
                      <button type="button" className="nx-btn nx-btn-ghost" onClick={() => viewDocument(w, "profile-photo")}><Eye size={16} /> View photo</button>
                    )}
                    {w.documents?.identityDocument?.uploaded && (
                      <button type="button" className="nx-btn nx-btn-ghost" onClick={() => viewDocument(w, "identity-document")}><Eye size={16} /> View ID</button>
                    )}
                    {w.verificationStatus !== "approved" ? (
                      <button type="button" className="nx-btn nx-btn-primary" disabled={busyId === w.id} onClick={() => review(w, "approved")}>
                        <Check size={16} /> Approve
                      </button>
                    ) : null}
                    {w.verificationStatus !== "rejected" ? (
                      <button type="button" className="nx-btn nx-btn-danger" disabled={busyId === w.id} onClick={() => review(w, "rejected")}>
                        <X size={16} /> Reject
                      </button>
                    ) : null}
                  </div>
                </div>
                <div className="nx-row-side"><StatusPill value={w.verificationStatus} /></div>
              </div>
            ))}
          </div>
        )}
      </section>
    </AppShell>
  );
}
