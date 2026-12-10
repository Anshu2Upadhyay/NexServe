import { BriefcaseBusiness, CheckCircle2, Clock3, Users, UserRoundCheck } from "lucide-react";
import { Link } from "react-router-dom";
import AppShell from "../../components/layout/AppShell";
import {EmptyState, ErrorState, LoadingState, StatusPill} from "../../components/ui/PageState";
import { formatDate, formatMoney } from "../../utils/format";
import { useApiData } from "../../hooks/useApiData";
import ServiceAreaSettings from "../../components/admin/ServiceAreaSettings";

export default function AdminDashboard() {
  const { loading, error, data, reload } = useApiData("/admin/dashboard");
  const stats = data?.stats || {};
  const recentJobs = data?.recentJobs || [];
  const cards = [
    { label: "Customers", value: stats.customers ?? 0, icon: Users },
    { label: "Workers", value: stats.workers ?? 0, icon: UserRoundCheck },
    { label: "Total jobs", value: stats.jobs ?? 0, icon: BriefcaseBusiness },
    { label: "Completed", value: stats.completed ?? 0, icon: CheckCircle2 },
  ];
  return (
    <AppShell eyebrow="Admin" title="Dashboard" subtitle="Live platform overview with real data.">
      {loading ? <LoadingState label="Loading dashboard..." /> : error ? (
        <ErrorState message={error} onRetry={reload} />
      ) : (
        <>
          <div className="nx-grid">
            {cards.map((c) => {
              const Icon = c.icon;
              return (
                <div className="nx-stat" key={c.label}>
                  <div className="nx-stat-icon"><Icon size={21} /></div>
                  <strong>{c.value}</strong>
                  <span>{c.label}</span>
                </div>
              );
            })}
          </div>
          {stats.pendingWorkers > 0 ? (
            <div className="nx-banner nx-banner-info">
              <Clock3 size={16} style={{ verticalAlign: "-3px" }} /> {stats.pendingWorkers} workers are waiting for verification.{" "}
              <Link to="/admin/worker-verification" style={{ textDecoration: "underline", fontWeight: 800 }}>
                Review now
              </Link>
            </div>
          ) : null}
          <ServiceAreaSettings />
          <section className="nx-card">
            <h2>Recent jobs</h2>
            <p className="nx-card-sub">Latest job requests</p>
            {recentJobs.length === 0 ? (
              <EmptyState title="No jobs yet" message="The first customer job will appear here." />
            ) : (
              <div className="nx-list">
                {recentJobs.map((job) => (
                  <div className="nx-row" key={job._id || job.id}>
                    <div className="nx-row-main">
                      <strong>{job.title}</strong>
                      <small>
                        {job.customer?.name || "Customer"} · {job.assignedWorker?.name || "No worker assigned"} · {formatDate(job.createdAt)}
                      </small>
                    </div>
                    <div className="nx-row-side">
                      <strong>{formatMoney(job.finalPrice || job.estimatedMaxPrice)}</strong>
                      <div style={{ marginTop: 6 }}><StatusPill value={job.status} /></div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </AppShell>
  );
}
