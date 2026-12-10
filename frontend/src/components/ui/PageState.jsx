import { AlertTriangle, Inbox, LoaderCircle, RotateCcw } from "lucide-react";

export function LoadingState({ label = "Loading..." }) {
  return (
    <div className="nx-state" role="status" aria-live="polite">
      <LoaderCircle className="nx-spin" size={30} />
      <p>{label}</p>
    </div>
  );
}

export function EmptyState({ title, message }) {
  return (
    <div className="nx-state">
      <span className="nx-state-icon">
        <Inbox size={26} />
      </span>
      <h3>{title}</h3>
      {message ? <p>{message}</p> : null}
    </div>
  );
}

export function ErrorState({ message, onRetry }) {
  return (
    <div className="nx-state nx-state-error" role="alert">
      <span className="nx-state-icon">
        <AlertTriangle size={26} />
      </span>
      <h3>Something went wrong</h3>
      <p>{message || "Could not load data."}</p>
      {onRetry ? (
        <button type="button" className="nx-btn nx-btn-primary" onClick={onRetry}>
          <RotateCcw size={16} /> Try again
        </button>
      ) : null}
    </div>
  );
}

export function StatusPill({ value }) {
  const text = String(value || "—").replaceAll("_", " ");
  const key = String(value || "").toLowerCase();
  const tone = ["approved", "completed", "active", "paid"].includes(key)
    ? "green"
    : ["rejected", "blocked", "cancelled", "no_worker_found"].includes(key)
      ? "red"
      : ["pending", "searching", "posted"].includes(key)
        ? "amber"
        : "blue";
  return <span className={`nx-pill nx-pill-${tone}`}>{text}</span>;
}
