import { useCallback, useEffect, useState } from "react";
import { IndianRupee, Landmark, TriangleAlert, Wallet } from "lucide-react";
import AppShell from "../../components/layout/AppShell";
import { EmptyState, ErrorState, LoadingState, StatusPill } from "../../components/ui/PageState";
import { apiFetch } from "../../services/api";
import { formatDate, formatMoney } from "../../utils/format";

export default function Finance() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busyId, setBusyId] = useState("");

  const load = useCallback(async () => {
    try {
      setData(await apiFetch("/admin/finance?limit=50"));
      setError("");
    } catch (err) {
      setError(err.message || "Could not load finance data.");
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { const t = setTimeout(load, 0); return () => clearTimeout(t); }, [load]);

  const act = async (entry, action, body = {}) => {
    setBusyId(entry.id);
    setNotice("");
    setError("");
    try {
      const result = await apiFetch(`/admin/finance/ledger/${entry.id}/${action}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      });
      setNotice(result.message || "Done.");
      await load();
    } catch (err) {
      setError(err.message || "Action failed.");
    } finally {
      setBusyId("");
    }
  };

  const summary = data?.summary || {};
  const cards = [
    { label: "Total revenue", value: formatMoney(summary.totalRevenue), icon: IndianRupee },
    { label: "Commission earned", value: formatMoney(summary.commissionEarned), icon: Landmark },
    { label: "Pending settlement", value: formatMoney(summary.pendingSettlement), icon: Wallet },
    { label: "Payment disputes", value: summary.disputedCount ?? 0, icon: TriangleAlert },
  ];

  const ledgerRow = (entry) => (
    <div className="nx-ledger-row" key={entry.id}>
      <div>
        <strong>{entry.jobTitle || "Job"} · {formatMoney(entry.grossAmount)}</strong>
        <br />
        <small>
          {entry.customer} → {entry.worker} · {String(entry.paymentMethod).toUpperCase()} ·{" "}
          Commission {formatMoney(entry.commissionAmount)} · Worker {formatMoney(entry.workerAmount)}
          <br />{entry.invoiceNumber} · {formatDate(entry.paidAt || entry.createdAt)}
          {entry.disputeReason ? <><br />Dispute: {entry.disputeReason}</> : null}
        </small>
        <div className="nx-ledger-actions">
          {entry.status === "paid" && (
            <button type="button" className="nx-btn nx-btn-primary" disabled={busyId === entry.id}
              onClick={() => act(entry, "settle")}>Mark commission settled</button>
          )}
          {entry.status === "disputed" && (
            <>
              <button type="button" className="nx-btn nx-btn-primary" disabled={busyId === entry.id}
                onClick={() => act(entry, "resolve-dispute", { decision: "paid" })}>Worker received it</button>
              <button type="button" className="nx-btn nx-btn-ghost" disabled={busyId === entry.id}
                onClick={() => act(entry, "resolve-dispute", { decision: "reopen" })}>Ask customer to pay again</button>
            </>
          )}
          {["paid", "settled", "disputed"].includes(entry.status) && (
            <button type="button" className="nx-btn nx-btn-ghost" disabled={busyId === entry.id}
              onClick={() => { if (window.confirm("Record a manual cash/UPI refund for this job?")) act(entry, "refund"); }}>
              Record refund
            </button>
          )}
        </div>
      </div>
      <StatusPill value={entry.status} />
    </div>
  );

  return (
    <AppShell eyebrow="Admin" title="Finance" subtitle={`Cash/UPI-direct ledger. Commission ${data?.config?.commissionPercent ?? 10}% · Visiting charge ${formatMoney(data?.config?.visitingCharge || 0)}`}>
      {loading ? <LoadingState label="Loading finance..." /> : error && !data ? (
        <ErrorState message={error} onRetry={load} />
      ) : (
        <>
          {notice && <p className="nx-banner nx-banner-ok">{notice}</p>}
          {error && <p className="nx-banner nx-banner-err" role="alert">{error}</p>}
          <div className="nx-finance-grid">
            {cards.map((card) => {
              const Icon = card.icon;
              return (
                <div className="nx-stat-card" key={card.label}>
                  <small><Icon size={13} /> {card.label}</small>
                  <strong>{card.value}</strong>
                </div>
              );
            })}
          </div>
          <section className="nx-card">
            <h2>Payment disputes</h2>
            {(data?.disputes || []).length === 0 ? (
              <EmptyState title="No payment disputes" message="If a worker says payment was not received, it will appear here." />
            ) : data.disputes.map(ledgerRow)}
          </section>
          <section className="nx-card">
            <h2>Ledger</h2>
            <p className="nx-card-sub">Every money movement is recorded here. Entries cannot be edited or deleted; corrections are reversal or refund entries.</p>
            {(data?.ledger || []).length === 0 ? (
              <EmptyState title="No ledger entries yet" message="Completed paid jobs will appear here." />
            ) : data.ledger.map(ledgerRow)}
          </section>
        </>
      )}
    </AppShell>
  );
}
