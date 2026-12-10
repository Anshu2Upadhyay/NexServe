import { BriefcaseBusiness, IndianRupee, Users, UserRoundCheck } from "lucide-react";
import AppShell from "../../components/layout/AppShell";
import {EmptyState, ErrorState, LoadingState, StatusPill} from "../../components/ui/PageState";
import { formatMoney } from "../../utils/format";
import { useApiData } from "../../hooks/useApiData";

export default function Reports() {
  const { loading, error, data, reload } = useApiData("/admin/reports");
  const report = data?.report || {};
  const byStatus = Object.entries(report.jobsByStatus || {});
  const cards = [
    { label: "Paid amount (recorded)", value: formatMoney(report.paidAmount), icon: IndianRupee },
    { label: "Paid jobs", value: report.paidJobs ?? 0, icon: BriefcaseBusiness },
    { label: "Customers", value: report.totalCustomers ?? 0, icon: Users },
    { label: "Approved workers", value: `${report.approvedWorkers ?? 0}/${report.totalWorkers ?? 0}`, icon: UserRoundCheck },
  ];
  return (
    <AppShell eyebrow="Admin" title="Reports" subtitle="Real numbers database se. Charts aur date-range reports Phase 3 me aayenge.">
      {loading ? <LoadingState label="Loading report..." /> : error ? (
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
          <section className="nx-card">
            <h2>Jobs by status</h2>
            <p className="nx-card-sub">Jobs by status</p>
            {byStatus.length === 0 ? (
              <EmptyState title="No job data yet" message="Reports will appear after the first completed job." />
            ) : (
              <div className="nx-list">
                {byStatus.map(([status, count]) => (
                  <div className="nx-row" key={status}>
                    <div className="nx-row-main"><StatusPill value={status} /></div>
                    <div className="nx-row-side"><strong>{count}</strong></div>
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
