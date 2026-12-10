import {
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { useNavigate } from "react-router-dom";
import { IndianRupee, MapPin, Star, X } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { apiFetch } from "../services/api";
import { disconnectSocket, getSocket } from "./socket";

import { RealtimeContext } from "./context";

const ACTIVE_STATUSES = ["accepted", "on_the_way", "arrived"];
const LOCATION_EMIT_MS = 3000;

const alertWorker = () => {
  try {
    navigator.vibrate?.([220, 90, 220]);
  } catch {
    /* vibration supported nahi */
  }
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    // Browser autoplay policy: user interaction ke bina sound block ho
    // sakta hai; isliye ye sirf best-effort attempt hai.
    if (ctx.state === "suspended") ctx.resume().catch(() => {});
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = 880;
    gain.gain.value = 0.06;
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.35);
  } catch {
    /* sound supported nahi */
  }
};

/**
 * Global realtime shell:
 * - Worker ko dispatch:request popup (timer + Accept/Reject)
 * - Worker active job ke dauran live location emit (throttled)
 * - Connection state pages ko fallback polling decide karne ke liye
 */
export default function RealtimeProvider({ children }) {
  const { user, token } = useAuth();
  const navigate = useNavigate();
  const [socketConnected, setConnected] = useState(false);
  const connected = Boolean(token && socketConnected);
  const [request, setRequest] = useState(null);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [actionError, setActionError] = useState("");
  const [busy, setBusy] = useState(false);
  const activeJobRef = useRef(null);
  const lastEmitRef = useRef(0);

  const refreshActiveJob = useCallback(async () => {
    if (user?.role !== "worker") return;
    try {
      const data = await apiFetch("/jobs/worker/my-jobs");
      const jobs = Array.isArray(data.jobs) ? data.jobs : [];
      activeJobRef.current =
        jobs.find((job) => ACTIVE_STATUSES.includes(job.status)) || null;
    } catch {
      /* socket/polling fallback screens par hai */
    }
  }, [user?.role]);

  useEffect(() => {
    if (!token || !user?.role) {
      disconnectSocket();
      return undefined;
    }
    const socket = getSocket();
    if (!socket) return undefined;

    const onConnect = () => setConnected(true);
    const onDisconnect = () => setConnected(false);
    const onDispatch = (payload) => {
      if (user.role !== "worker") return;
      setActionError("");
      setRequest(payload);
      alertWorker();
    };
    const onDispatchCancelled = (payload) => {
      setRequest((current) =>
        current && current.jobId === payload.jobId ? null : current
      );
    };
    const onJobStatus = () => {
      refreshActiveJob();
    };

    socket.on("connect", onConnect);
    socket.on("disconnect", onDisconnect);
    socket.on("dispatch:request", onDispatch);
    socket.on("dispatch:cancelled", onDispatchCancelled);
    socket.on("job:status", onJobStatus);
    socket.on("job:assigned", onJobStatus);
    socket.on("job:cancelled", onDispatchCancelled);
    if (socket.connected) queueMicrotask(() => setConnected(true));
    refreshActiveJob();

    return () => {
      socket.off("connect", onConnect);
      socket.off("disconnect", onDisconnect);
      socket.off("dispatch:request", onDispatch);
      socket.off("dispatch:cancelled", onDispatchCancelled);
      socket.off("job:status", onJobStatus);
      socket.off("job:assigned", onJobStatus);
      socket.off("job:cancelled", onDispatchCancelled);
    };
  }, [token, user?.role, refreshActiveJob]);

  // Worker live location: sirf active job ke dauran.
  useEffect(() => {
    if (!token || user?.role !== "worker") return undefined;
    if (!("geolocation" in navigator)) return undefined;
    const watchId = navigator.geolocation.watchPosition(
      (position) => {
        const job = activeJobRef.current;
        if (!job) return;
        const now = Date.now();
        if (now - lastEmitRef.current < LOCATION_EMIT_MS) return;
        lastEmitRef.current = now;
        const socket = getSocket();
        socket?.emit("worker:location", {
          jobId: job._id || job.id,
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
        });
      },
      () => {
        /* permission mana / GPS fail: sharing band, UI REST se chalega */
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 }
    );
    return () => navigator.geolocation.clearWatch(watchId);
  }, [token, user?.role]);

  // Accept timer countdown
  useEffect(() => {
    if (!request?.expiresAt) return undefined;
    const tick = () => {
      const left = Math.max(
        0,
        Math.ceil((new Date(request.expiresAt).getTime() - Date.now()) / 1000)
      );
      setSecondsLeft(left);
      if (left <= 0) setRequest(null);
    };
    tick();
    const timer = setInterval(tick, 500);
    return () => clearInterval(timer);
  }, [request]);

  const act = async (kind) => {
    if (!request || busy) return;
    setBusy(true);
    setActionError("");
    try {
      await apiFetch(`/jobs/${request.jobId}/${kind}`, {
        method: "PATCH",
        body: JSON.stringify({}),
      });
      const jobId = request.jobId;
      setRequest(null);
      await refreshActiveJob();
      if (kind === "accept") navigate(`/worker/jobs/${jobId}`);
    } catch (error) {
      setActionError(error.message || "Action fail ho gaya. Try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <RealtimeContext.Provider value={{ connected }}>
      {children}
      {request && user?.role === "worker" && (
        <div className="nx-request-backdrop" role="dialog" aria-modal="true" aria-label="New job request">
          <section className="nx-request-card">
            <div className="nx-request-head">
              <span className="nx-live-dot" aria-hidden="true" />
              <strong>New job request!</strong>
              <span className="nx-request-timer" aria-label={`${secondsLeft} seconds left`}>
                {secondsLeft}s
              </span>
              <button
                type="button"
                className="nx-icon-btn"
                aria-label="Dismiss request"
                onClick={() => setRequest(null)}
              >
                <X size={18} />
              </button>
            </div>
            <h2>{request.title}</h2>
            <p className="nx-request-meta">
              {request.category}
              {request.requiredSkill ? ` · ${request.requiredSkill}` : ""}
            </p>
            <div className="nx-request-grid">
              <span>
                <MapPin size={16} /> {Number(request.distance || 0).toFixed(1)} km away
              </span>
              <span>
                <IndianRupee size={16} /> ₹{request.estimatedMinPrice || 0}–₹
                {request.estimatedMaxPrice || 0}
              </span>
              <span>
                <Star size={16} /> {request.area || request.city || "Nearby"}
              </span>
            </div>
            <div className="nx-request-progress" aria-hidden="true">
              <span style={{ width: `${Math.min(100, (secondsLeft / 30) * 100)}%` }} />
            </div>
            {actionError && <p className="nx-banner nx-banner-err">{actionError}</p>}
            <div className="nx-request-actions">
              <button
                type="button"
                className="nx-btn nx-btn-danger"
                disabled={busy}
                onClick={() => act("reject")}
              >
                Reject
              </button>
              <button
                type="button"
                className="nx-btn nx-btn-primary"
                disabled={busy}
                onClick={() => act("accept")}
              >
                {busy ? "Please wait…" : "Accept job"}
              </button>
            </div>
            <p className="nx-request-note">
              Sound and vibration depend on browser permission. This popup will stay
              on screen while the app is open.
            </p>
          </section>
        </div>
      )}
    </RealtimeContext.Provider>
  );
}
