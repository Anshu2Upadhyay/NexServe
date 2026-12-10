import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  CheckCircle2,
  IndianRupee,
  Phone,
  Star,
} from "lucide-react";
import NexMap from "../../components/map/NexMap";
import JobChat from "../../components/chat/JobChat";
import { apiFetch } from "../../services/api";
import { getSocket } from "../../realtime/socket";
import { useRealtime } from "../../realtime/context";
import { DEFAULT_SERVICE_AREA, fetchServiceArea } from "../../services/serviceArea";

const STEPS = [
  { key: "accepted", label: "Accepted" },
  { key: "on_the_way", label: "On the way" },
  { key: "arrived", label: "Arrived" },
  { key: "in_progress", label: "Work started" },
  { key: "completed", label: "Completed" },
];
const stepIndex = (status) => {
  if (status === "otp_verified") return 3;
  return STEPS.findIndex((step) => step.key === status);
};
const SEARCHING = ["posted", "searching"];
const STATUS_HELP = {
  accepted: "A worker has accepted. Live status will appear here.",
  on_the_way: "Your worker is on the way. Follow their live location on the map.",
  arrived: "Your worker has arrived. Share the OTP below only with them.",
  in_progress: "Work is in progress. Payment will appear here when the final price is ready.",
  completed: "The job is complete.",
};

export default function TrackJob() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { connected } = useRealtime();
  const [job, setJob] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [live, setLive] = useState(null);
  const [radius, setRadius] = useState(null);
  const [busy, setBusy] = useState(false);
  const [rating, setRating] = useState(5);
  const [review, setReview] = useState("");
  const [notice, setNotice] = useState("");
  const [serviceArea, setServiceArea] = useState(DEFAULT_SERVICE_AREA);
  const [bill, setBill] = useState(null);
  const [payMethod, setPayMethod] = useState("upi");
  const [copied, setCopied] = useState(false);

  const load = useCallback(async () => {
    try {
      const data = await apiFetch(`/jobs/${id}`);
      setJob(data.job);
      setBill(data.bill || null);
      setError("");
      const loc = data.job?.workerLiveLocation;
      if (loc?.latitude != null && loc?.longitude != null) {
        setLive((current) => current || {
          latitude: loc.latitude,
          longitude: loc.longitude,
          updatedAt: loc.updatedAt,
        });
      }
    } catch (err) {
      setError(err.message || "Could not load the job.");
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => { fetchServiceArea().then(setServiceArea); }, []);
  useEffect(() => {
    const timer = setTimeout(load, 0);
    return () => clearTimeout(timer);
  }, [load]);

  // Realtime updates; socket band ho to 8s polling fallback.
  useEffect(() => {
    const socket = getSocket();
    if (!socket) return undefined;
    const join = () => socket.emit("job:join", { jobId: id }, () => {});
    const onStatus = (payload) => {
      if (payload.jobId !== id) return;
      if (payload.radiusRound) setRadius(payload.radiusRound);
      if (payload.job) {
        // OTP socket payload me nahi aata; purana OTP state bachakar rakho,
        // aur OTP wale step par REST se fresh job le lo.
        setJob((current) => ({
          ...payload.job,
          otp: payload.job.otp ?? current?.otp ?? null,
          assignedWorker: payload.job.assignedWorker?.name ? payload.job.assignedWorker : current?.assignedWorker,
        }));
        if (["completed", "in_progress"].includes(payload.job.status)) load();
        if (["on_the_way", "arrived"].includes(payload.job.status)) load();
      } else {
        load();
      }
    };
    const onLocation = (payload) => {
      if (payload.jobId !== id) return;
      setLive(payload);
    };
    socket.on("connect", join);
    socket.on("job:status", onStatus);
    socket.on("job:assigned", onStatus);
    socket.on("job:cancelled", onStatus);
    socket.on("job:completed", onStatus);
    socket.on("worker:location", onLocation);
    if (socket.connected) join();
    return () => {
      socket.off("connect", join);
      socket.off("job:status", onStatus);
      socket.off("job:assigned", onStatus);
      socket.off("job:cancelled", onStatus);
      socket.off("job:completed", onStatus);
      socket.off("worker:location", onLocation);
    };
  }, [id, load]);

  useEffect(() => {
    if (connected) return undefined;
    const timer = setInterval(load, 8000);
    return () => clearInterval(timer);
  }, [connected, load]);

  const act = async (action, body = {}, successMessage = "") => {
    setBusy(true);
    setError("");
    try {
      await apiFetch(`/jobs/${id}/${action}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      });
      if (successMessage) setNotice(successMessage);
      await load();
    } catch (err) {
      setError(err.message || "That action failed. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  const toPoint = (latitude, longitude) => {
    if (latitude == null || longitude == null) return null;
    const lat = Number(latitude);
    const lng = Number(longitude);
    return Number.isFinite(lat) && Number.isFinite(lng) ? [lat, lng] : null;
  };

  const customerPoint = useMemo(
    () => toPoint(job?.location?.latitude, job?.location?.longitude),
    [job]
  );

  const workerPoint = useMemo(
    () =>
      toPoint(
        live?.latitude ?? job?.workerLiveLocation?.latitude,
        live?.longitude ?? job?.workerLiveLocation?.longitude
      ),
    [live, job]
  );

  const markers = useMemo(() => {
    const list = [];
    if (customerPoint) {
      list.push({
        id: "customer",
        latitude: customerPoint[0],
        longitude: customerPoint[1],
        kind: "customer",
        label: "Your location",
      });
    }
    if (workerPoint && !["completed", "cancelled"].includes(job?.status)) {
      list.push({
        id: "worker",
        latitude: workerPoint[0],
        longitude: workerPoint[1],
        kind: "worker",
        label: job?.assignedWorker?.name || "Worker",
      });
    }
    return list;
  }, [customerPoint, workerPoint, job]);

  if (loading) {
    return (
      <main className="nx-map-home">
        <section className="nx-booking-sheet">
          <p className="nx-sheet-sub">Loading job…</p>
        </section>
      </main>
    );
  }

  if (!job) {
    return (
      <main className="nx-page">
        <p className="nx-banner nx-banner-err">{error || "Job not found."}</p>
        <Link className="nx-btn nx-btn-ghost" to="/customer/dashboard">
          Back to home
        </Link>
      </main>
    );
  }

  const searching = SEARCHING.includes(job.status);
  const worker = job.assignedWorker;
  const currentStep = stepIndex(job.status);
  const showOtp =
    job.otp && ["on_the_way", "arrived"].includes(job.status);

  return (
    <main className="nx-map-home">
      <NexMap
        center={workerPoint || customerPoint}
        markers={markers}
        route={customerPoint && workerPoint && !["completed", "cancelled"].includes(job.status) ? [workerPoint, customerPoint] : null}
        zoom={15}
        fitMarkers={Boolean(workerPoint)}
        serviceArea={serviceArea}
      />

      <header className="nx-map-topbar">
        <button
          type="button"
          className="nx-map-iconbtn"
          aria-label="Back to home"
          onClick={() => navigate("/customer/dashboard")}
        >
          <ArrowLeft size={20} />
        </button>
        <div className="nx-track-title">
          <strong>{job.title}</strong>
          <small>{connected ? "● Live" : "○ Polling fallback"}</small>
        </div>
        <span className="nx-pill nx-pill-blue">
          {String(job.status).replaceAll("_", " ")}
        </span>
      </header>

      <section className="nx-booking-sheet" aria-label="Job tracking">
        <div className="nx-sheet-handle" aria-hidden="true" />

        {searching && (
          <div className="nx-searching" aria-live="polite">
            <div className="nx-radar" aria-hidden="true">
              <span />
              <span />
              <span />
              <i>🧰</i>
            </div>
            <h1>Finding a worker…</h1>
            <p className="nx-sheet-sub">
              {radius
                ? `${radius} km, a verified ${job.requiredSkill || "worker"} has been requested.`
                : `A nearby verified ${job.requiredSkill || "worker"} has been requested.`}
            </p>
            <button
              type="button"
              className="nx-btn nx-btn-danger nx-book-btn"
              disabled={busy}
              onClick={() => { if (window.confirm("Cancel this booking? We will stop finding a worker.")) act("cancel", { reason: "Customer cancelled while searching" }); }}
            >
              Cancel booking
            </button>
          </div>
        )}

        {job.status === "no_worker_found" && (
          <div aria-live="polite">
            <h1>No worker found yet</h1>
            <p className="nx-sheet-sub">
              Please try again shortly or choose another category.
            </p>
            <button
              type="button"
              className="nx-btn nx-btn-primary nx-book-btn"
              onClick={() => navigate("/customer/dashboard")}
            >
              Book again
            </button>
          </div>
        )}

        {job.status === "cancelled" && (
          <div aria-live="polite">
            <h1>Booking cancelled</h1>
            <p className="nx-sheet-sub">
              {job.cancellationReason || "This job was cancelled."}
            </p>
            <button
              type="button"
              className="nx-btn nx-btn-primary nx-book-btn"
              onClick={() => navigate("/customer/dashboard")}
            >
              Make a new booking
            </button>
          </div>
        )}

        {!searching && job.status !== "no_worker_found" && job.status !== "cancelled" && (
          <>
            {worker && (
              <div className="nx-worker-card">
                <span className="nx-avatar" aria-hidden="true">
                  {String(worker.name || "W").slice(0, 1).toUpperCase()}
                </span>
                <div className="nx-row-main">
                  <strong>{worker.name}</strong>
                  <small>
                    <Star size={13} /> {Number(worker.rating || 0).toFixed(1)} ·{" "}
                    {worker.completedJobs || 0} jobs completed
                    {live?.distanceKm != null
                      ? ` · ${Number(live.distanceKm).toFixed(1)} km · ~${live.etaMinutes} min`
                      : ""}
                  </small>
                </div>
                {worker.phone && (
                  <a className="nx-map-iconbtn" href={`tel:${worker.phone}`} aria-label="Call worker">
                    <Phone size={19} />
                  </a>
                )}
              </div>
            )}

            {worker && <JobChat jobId={id} otherName={worker.name || "your worker"} />}

            {STATUS_HELP[job.status] && (
              <p className="nx-sheet-sub" aria-live="polite">{STATUS_HELP[job.status]}</p>
            )}

            <ol className="nx-steps" aria-label="Job progress">
              {STEPS.map((step, index) => (
                <li
                  key={step.key}
                  className={index <= currentStep ? "done" : ""}
                  aria-current={index === currentStep ? "step" : undefined}
                >
                  <span aria-hidden="true">
                    {index < currentStep || job.status === "completed" ? (
                      <CheckCircle2 size={16} />
                    ) : (
                      index + 1
                    )}
                  </span>
                  {step.label}
                </li>
              ))}
            </ol>

            {showOtp && (
              <div className="nx-otp-card" aria-live="polite">
                <small>Share this OTP only with your assigned worker</small>
                <strong>{job.otp}</strong>
              </div>
            )}

            {job.finalPrice > 0 ? (
              <section className="nx-bill" aria-label="Final bill">
                <h2>Final bill</h2>
                <p className="nx-bill-sub">Pay the worker directly by cash or UPI. NexServe does not take card payments.</p>
                <div className="nx-bill-row"><span>Service charge</span><strong>₹{bill?.serviceCharge ?? job.finalPrice}</strong></div>
                {(bill?.visitingCharge || job.visitingCharge) > 0 && (
                  <div className="nx-bill-row"><span>Visiting charge</span><strong>₹{bill?.visitingCharge || job.visitingCharge}</strong></div>
                )}
                <div className="nx-bill-row total"><span>Total to pay</span><strong>₹{(bill?.totalAmount ?? job.finalPrice) + (bill?.visitingCharge || 0)}</strong></div>

                {job.paymentStatus === "paid" ? (
                  <>
                    <p className="nx-pay-status ok">Payment confirmed by the worker. Thank you.</p>
                    <Link className="nx-btn nx-btn-ghost nx-book-btn" to={`/receipt/${id}`}>View receipt</Link>
                  </>
                ) : job.paymentStatus === "awaiting_worker_confirmation" ? (
                  <p className="nx-pay-status">You marked this as paid by {String(job.paymentMethod || "").toUpperCase()}. Waiting for the worker to confirm receipt.</p>
                ) : (
                  <>
                    {job.paymentStatus === "disputed" && (
                      <p className="nx-pay-status bad">The worker says the payment was not received. Please pay again or contact support.</p>
                    )}
                    <div className="nx-pay-methods" role="radiogroup" aria-label="Payment method">
                      <button type="button" role="radio" aria-checked={payMethod === "upi"}
                        className={`nx-pay-method ${payMethod === "upi" ? "selected" : ""}`}
                        onClick={() => setPayMethod("upi")} disabled={!worker?.upiId}>
                        <strong>UPI</strong>
                        <small>{worker?.upiId ? "Pay to the worker's UPI ID" : "Worker has not added a UPI ID"}</small>
                      </button>
                      <button type="button" role="radio" aria-checked={payMethod === "cash"}
                        className={`nx-pay-method ${payMethod === "cash" ? "selected" : ""}`}
                        onClick={() => setPayMethod("cash")}>
                        <strong>Cash</strong>
                        <small>Hand the cash to the worker</small>
                      </button>
                    </div>
                    {payMethod === "upi" && worker?.upiId && (
                      <div className="nx-upi-box">
                        <span>{worker.upiId}<br /><strong>₹{bill?.totalAmount ?? job.finalPrice}</strong></span>
                        <button type="button" onClick={async () => {
                          try { await navigator.clipboard.writeText(worker.upiId); setCopied(true); } catch { setCopied(false); }
                        }}>{copied ? "Copied" : "Copy UPI ID"}</button>
                      </div>
                    )}
                    <button
                      type="button"
                      className="nx-btn nx-btn-primary nx-book-btn"
                      disabled={busy || (payMethod === "upi" && !worker?.upiId)}
                      onClick={() => {
                        if (window.confirm(`Have you paid ₹${bill?.totalAmount ?? job.finalPrice} to the worker by ${payMethod.toUpperCase()}?`)) {
                          act("payment", { paymentMethod: payMethod }, "Payment recorded. Waiting for worker confirmation.");
                        }
                      }}
                    >
                      I have paid ₹{bill?.totalAmount ?? job.finalPrice}
                    </button>
                  </>
                )}
              </section>
            ) : (
              <div className="nx-price-row">
                <span><IndianRupee size={16} /> Estimated price</span>
                <strong>₹{job.estimatedMinPrice} – ₹{job.estimatedMaxPrice}</strong>
              </div>
            )}

            {job.status === "completed" && job.paymentStatus === "paid" && !job.rating && (
              <div className="nx-rate-box">
                <h2>How was the service?</h2>
                <div className="nx-stars" role="radiogroup" aria-label="Rating">
                  {[1, 2, 3, 4, 5].map((value) => (
                    <button
                      key={value}
                      type="button"
                      role="radio"
                      aria-checked={rating === value}
                      aria-label={`${value} star`}
                      className={value <= rating ? "active" : ""}
                      onClick={() => setRating(value)}
                    >
                      <Star size={28} fill={value <= rating ? "currentColor" : "none"} />
                    </button>
                  ))}
                </div>
                <input
                  value={review}
                  onChange={(event) => setReview(event.target.value)}
                  placeholder="Write a review (optional)"
                  aria-label="Review"
                />
                <button
                  type="button"
                  className="nx-btn nx-btn-primary nx-book-btn"
                  disabled={busy}
                  onClick={() =>
                    act("rate", { rating, review }, "Thank you for your rating.")
                  }
                >
                  Submit rating
                </button>
              </div>
            )}

            {job.status === "completed" && job.rating && (
              <p className="nx-banner nx-banner-ok">
                Job complete. You rated {job.rating} stars. Thank you.
              </p>
            )}

            {["accepted", "on_the_way", "arrived"].includes(job.status) && (
              <button
                type="button"
                className="nx-btn nx-btn-danger nx-book-btn"
                disabled={busy}
                onClick={() => { if (window.confirm("Cancel this booking? The assigned worker will be notified immediately.")) act("cancel", { reason: "Customer cancelled" }); }}
              >
                Cancel booking
              </button>
            )}
          </>
        )}

        {notice && <p className="nx-banner nx-banner-ok">{notice}</p>}
        {error && <p className="nx-banner nx-banner-err" role="alert">{error}</p>}
        <p className="nx-sheet-sub nx-track-foot">
          <Link to={`/customer/jobs/${id}`}>Full job details</Link>
          {" · "}
          <Link to="/customer/my-jobs">All my jobs</Link>
          {" · "}
          <Link to={`/support?job=${id}`}>Need help?</Link>
        </p>
      </section>
    </main>
  );
}
