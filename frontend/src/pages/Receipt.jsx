import { useParams } from "react-router-dom";
import { Printer } from "lucide-react";
import AppShell from "../components/layout/AppShell";
import { ErrorState, LoadingState } from "../components/ui/PageState";
import { useApiData } from "../hooks/useApiData";
import { useAuth } from "../context/AuthContext";
import { formatDate, formatMoney } from "../utils/format";

export default function Receipt() {
  const { id } = useParams();
  const { user } = useAuth();
  const { loading, error, data, reload } = useApiData(`/jobs/${id}/invoice`);
  const invoice = data?.invoice;
  const isWorker = user?.role === "worker";
  return (
    <AppShell eyebrow={isWorker ? "Worker" : "Customer"} title={isWorker ? "Earning slip" : "Receipt"} subtitle="Payment was made directly to the worker by cash or UPI.">
      {loading ? <LoadingState label="Loading receipt..." /> : error ? (
        <ErrorState message={error} onRetry={reload} />
      ) : invoice ? (
        <>
          <section className="nx-receipt" aria-label="Job receipt">
            <div className="nx-receipt-head">
              <div>
                <div className="nx-brand-mark" aria-hidden="true">N</div>
                <h1>NexServe {isWorker ? "earning slip" : "receipt"}</h1>
                <small>{invoice.invoiceNumber} · {formatDate(invoice.paidAt || invoice.createdAt)}</small>
              </div>
              <strong>{String(invoice.paymentStatus).replaceAll("_", " ")}</strong>
            </div>
            <div className="nx-bill-row"><span>Service</span><strong>{invoice.title}</strong></div>
            <div className="nx-bill-row"><span>Customer</span><strong>{invoice.customerName}</strong></div>
            <div className="nx-bill-row"><span>Worker</span><strong>{invoice.workerName}</strong></div>
            <div className="nx-bill-row"><span>Area</span><strong>{[invoice.area, invoice.city].filter(Boolean).join(", ")}</strong></div>
            <div className="nx-bill-row"><span>Service charge</span><strong>{formatMoney(invoice.serviceCharge)}</strong></div>
            {invoice.visitingCharge > 0 && (
              <div className="nx-bill-row"><span>Visiting charge</span><strong>{formatMoney(invoice.visitingCharge)}</strong></div>
            )}
            <div className="nx-bill-row total"><span>Total paid to worker</span><strong>{formatMoney(invoice.totalAmount)}</strong></div>
            <div className="nx-bill-row"><span>Payment method</span><strong>{invoice.paymentMethod ? invoice.paymentMethod.toUpperCase() : "Not paid yet"}</strong></div>
            {isWorker && (
              <>
                <div className="nx-bill-row"><span>Platform commission ({invoice.commissionPercent}%)</span><strong>{formatMoney(invoice.commissionAmount)}</strong></div>
                <div className="nx-bill-row total"><span>Your earning</span><strong>{formatMoney(invoice.workerAmount)}</strong></div>
              </>
            )}
            <p className="nx-sheet-sub">No card payment was processed by NexServe. This receipt records a direct cash/UPI payment.</p>
          </section>
          <button type="button" className="nx-btn nx-btn-primary nx-book-btn nx-no-print" onClick={() => window.print()}>
            <Printer size={17} /> Print / save receipt
          </button>
        </>
      ) : null}
    </AppShell>
  );
}
