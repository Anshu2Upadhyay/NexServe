import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import AppShell from "../../components/layout/AppShell";
import {EmptyState, ErrorState, LoadingState, StatusPill} from "../../components/ui/PageState";
import { formatDate, formatMoney } from "../../utils/format";
import { useApiData } from "../../hooks/useApiData";

export default function Jobs() {
  const { loading, error, data, reload } = useApiData("/admin/jobs");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("All");

  const jobs = useMemo(() => data?.jobs || [], [data]);
  const statuses = useMemo(
    () => ["All", ...Array.from(new Set(jobs.map((j) => j.status).filter(Boolean)))],
    [jobs]
  );
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return jobs.filter((j) => {
      if (status !== "All" && j.status !== status) return false;
      if (!q) return true;
      return [j.title, j.customer, j.worker, j.category, j.location].some((v) =>
        String(v || "").toLowerCase().includes(q)
      );
    });
  }, [jobs, search, status]);

  return (
    <AppShell eyebrow="Admin" title="Jobs" subtitle="All job requests and their current status.">
      <div className="nx-toolbar">
        <label className="nx-search">
          <Search size={18} />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search job, customer, worker or category" />
        </label>
        <div className="nx-chips">
          {statuses.map((s) => (
            <button key={s} type="button" className={`nx-chip ${status === s ? "active" : ""}`} onClick={() => setStatus(s)}>
              {String(s).replaceAll("_", " ")}
            </button>
          ))}
        </div>
      </div>
      <section className="nx-card">
        {loading ? <LoadingState label="Loading jobs..." /> : error ? (
          <ErrorState message={error} onRetry={reload} />
        ) : filtered.length === 0 ? (
          <EmptyState title="No jobs found" message="There are no jobs for this filter yet." />
        ) : (
          <div className="nx-list">
            {filtered.map((j) => (
              <div className="nx-row" key={j.id}>
                <div className="nx-row-main">
                  <strong>{j.title}</strong>
                  <small>{j.category} · {j.location || "—"} · {formatDate(j.date)}</small>
                  <small>Customer: {j.customer} · Worker: {j.worker}</small>
                </div>
                <div className="nx-row-side">
                  <strong>{formatMoney(j.amount)}</strong>
                  <div style={{ marginTop: 6 }}><StatusPill value={j.status} /></div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </AppShell>
  );
}
