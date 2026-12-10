import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { IndianRupee, Landmark, Wallet } from "lucide-react";
import AppShell from "../../components/layout/AppShell";
import { EmptyState, ErrorState, LoadingState } from "../../components/ui/PageState";
import { apiFetch } from "../../services/api";
import { formatDate, formatMoney } from "../../utils/format";

export default function WorkerEarnings() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    try { setData(await apiFetch("/workers/earnings?limit=50")); setError(""); }
    catch (err) { setError(err.message || "Could not load earnings."); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { const t = setTimeout(load, 0); return () => clearTimeout(t); }, [load]);
  const jobs = data?.jobs || [];
  return (
    <AppShell eyebrow="Worker" title="Earnings" subtitle="Customers pay you directly. Commission is shown clearly on every job.">
      {loading ? <LoadingState label="Loading earnings..." /> : error ? <ErrorState message={error} onRetry={load} /> : (
        <>
          <div className="nx-stat-grid">
            <div className="nx-stat-card"><small><IndianRupee size={13} /> Today</small><strong>{formatMoney(data?.todayEarnings)}</strong><span>{data?.todayJobs || 0} paid jobs</span></div>
            <div className="nx-stat-card"><small><Wallet size={13} /> Last 7 days</small><strong>{formatMoney(data?.weekEarnings)}</strong></div>
            <div className="nx-stat-card"><small>Total earning</small><strong>{formatMoney(data?.totalEarnings)}</strong><span>After commission</span></div>
            <div className="nx-stat-card"><small><Landmark size={13} /> Commission to settle</small><strong>{formatMoney(data?.pendingSettlement)}</strong><span>{data?.pendingSettlementJobs || 0} jobs pending</span></div>
          </div>
          <section className="nx-card">
            <h2>Earning ledger</h2>
            <p className="nx-card-sub">Gross {formatMoney(data?.grossEarnings)} · Commission {formatMoney(data?.totalCommission)} · Your earning {formatMoney(data?.totalEarnings)}</p>
            {jobs.length === 0 ? <EmptyState title="No earnings yet" message="Complete your first paid job and it will appear here." /> : (
              <div className="nx-list">
                {jobs.map((job) => (
                  <Link className="nx-row" key={`${job._id}-${job.invoiceNumber}`} to={`/receipt/${job._id}`} style={{ textDecoration: "none", color: "inherit" }}>
                    <div className="nx-row-main">
                      <strong>{job.title}</strong>
                      <small>{formatDate(job.paidAt || job.updatedAt)} · {String(job.paymentMethod || "").toUpperCase()} · {job.paymentStatus}</small>
                      <small>Customer paid {formatMoney(job.finalPrice)} · Commission {formatMoney(job.commissionAmount)}</small>
                    </div>
                    <div className="nx-row-side"><strong>{formatMoney(job.workerAmount)}</strong></div>
                  </Link>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </AppShell>
  );
}
