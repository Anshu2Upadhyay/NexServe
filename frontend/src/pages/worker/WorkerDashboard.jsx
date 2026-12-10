import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { BriefcaseBusiness, IndianRupee, LocateFixed, ShieldCheck, Star, Wallet } from "lucide-react";
import NexMap from "../../components/map/NexMap";
import { apiFetch } from "../../services/api";
import { DEFAULT_SERVICE_AREA, fetchServiceArea, areaCheck } from "../../services/serviceArea";
import { useRealtime } from "../../realtime/context";

export default function WorkerDashboard() {
  const navigate = useNavigate();
  const { connected } = useRealtime();
  const [data, setData] = useState(null);
  const [serviceArea, setServiceArea] = useState(DEFAULT_SERVICE_AREA);
  const [pin, setPin] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    try {
      const [dashboard, area] = await Promise.all([apiFetch("/workers/dashboard"), fetchServiceArea()]);
      setData(dashboard);
      setServiceArea(area);
      const loc = dashboard.worker?.location;
      if (loc?.latitude != null && loc?.longitude != null) setPin([loc.latitude, loc.longitude]);
      setError("");
    } catch (err) {
      setError(err.message || "Could not load your dashboard.");
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { const t = setTimeout(load, 0); return () => clearTimeout(t); }, [load]);

  const worker = data?.worker || {};
  const stats = data?.stats || {};
  const online = Boolean(worker.isAvailable);
  const check = useMemo(() => areaCheck(serviceArea, pin?.[0], pin?.[1]), [serviceArea, pin]);
  const center = pin || [serviceArea.center.latitude, serviceArea.center.longitude];
  const markers = useMemo(() => pin ? [{ id: "me", latitude: pin[0], longitude: pin[1], kind: "worker", label: "Your location" }] : [], [pin]);

  const saveLocation = useCallback(async (latitude, longitude) => {
    setPin([latitude, longitude]);
    await apiFetch("/workers/location", { method: "PATCH", body: JSON.stringify({ latitude, longitude }) });
  }, []);

  const locate = useCallback(() => {
    if (!("geolocation" in navigator)) { setError("Location is not supported on this device."); return; }
    navigator.geolocation.getCurrentPosition(
      async (pos) => { try { await saveLocation(pos.coords.latitude, pos.coords.longitude); await load(); } catch (e) { setError(e.message); } },
      () => setError("Location permission was not granted. Enable location to receive nearby jobs."),
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }, [load, saveLocation]);

  const toggleOnline = async () => {
    if (busy) return;
    setBusy(true); setError(""); setNotice("");
    try {
      if (!online && !pin) locate();
      const result = await apiFetch("/workers/availability", {
        method: "PATCH", body: JSON.stringify({ isAvailable: !online }),
      });
      setNotice(!online ? "You are online. New job requests will appear here." : "You are offline. You will not receive new jobs.");
      setData((current) => ({ ...current, worker: { ...current?.worker, ...(result.worker || {}), isAvailable: !online } }));
      await load();
    } catch (err) { setError(err.message || "Could not update your availability."); }
    finally { setBusy(false); }
  };

  return (
    <main className="nx-worker-home">
      <NexMap className="nx-worker-map" center={center} markers={markers} zoom={11} serviceArea={serviceArea} />
      <header className="nx-worker-top">
        <div className="nx-online-card">
          <div>
            <strong>{online ? "You are online" : "You are offline"}</strong>
            <small>{connected ? "Live connected" : "Reconnecting"} · {serviceArea.city} · {serviceArea.radiusKm} km</small>
          </div>
          <button type="button" className={`nx-toggle ${online ? "on" : ""}`} aria-label={online ? "Go offline" : "Go online"} aria-pressed={online} disabled={busy} onClick={toggleOnline} />
        </div>
        <button type="button" className="nx-map-iconbtn" aria-label="Use my current location" onClick={locate}><LocateFixed size={20} /></button>
      </header>

      <section className="nx-worker-sheet" aria-label="Worker home">
        <div className="nx-sheet-handle" aria-hidden="true" />
        <p className="nx-sheet-sub"><ShieldCheck size={15} /> {worker.verificationStatus === "approved" ? "Verified worker" : "Verification pending — jobs unlock after admin approval"}</p>
        <h1>{online ? "Ready for jobs" : "Go online to earn"}</h1>
        <p className="nx-sheet-sub">{worker.name ? `Hello, ${String(worker.name).split(" ")[0]}. ` : ""}Stay inside the {serviceArea.city} service area to receive orders.</p>

        {!check.inside && pin ? (
          <div className="nx-area-banner" role="alert">
            You are outside the service area. Move within {serviceArea.radiusKm} km of {serviceArea.city} to receive orders.
            {check.distanceKm ? ` You are about ${check.distanceKm.toFixed(1)} km from the centre.` : ""}
          </div>
        ) : pin ? (
          <div className="nx-area-banner ok" role="status">You are inside the {serviceArea.city} service area.</div>
        ) : (
          <div className="nx-area-banner" role="status">Share your location so we can check the service area and send nearby jobs.</div>
        )}
        {error && <p className="nx-banner nx-banner-err" role="alert">{error}</p>}
        {notice && <p className="nx-banner nx-banner-ok" role="status">{notice}</p>}
        {loading && <p className="nx-sheet-sub">Loading your dashboard…</p>}

        <div className="nx-stat-grid">
          <div className="nx-stat-card"><small><IndianRupee size={13} /> Today’s earnings</small><strong>₹{stats.todayEarnings || 0}</strong><span>{stats.todayCompletedJobs || 0} completed today</span></div>
          <div className="nx-stat-card"><small><BriefcaseBusiness size={13} /> Jobs</small><strong>{stats.completedJobs || 0}</strong><span>completed · <Star size={13} /> {Number(stats.rating || 0).toFixed(1)}</span></div>
        </div>

        <div className="nx-worker-actions">
          <Link className="nx-btn nx-btn-primary" to="/worker/available-jobs">Nearby jobs</Link>
          <Link className="nx-btn nx-btn-ghost" to="/worker/earnings"><Wallet size={17} /> Earnings</Link>
          <Link className="nx-btn nx-btn-ghost" to="/worker/my-jobs">My jobs</Link>
          <button type="button" className="nx-btn nx-btn-ghost" onClick={() => navigate("/worker/profile")}>Profile & documents</button>
        </div>

        {Array.isArray(data?.nearbyJobs) && data.nearbyJobs.length > 0 && (
          <div className="nx-doc-card">
            <h3>Nearby demand</h3>
            <p>{data.nearbyJobs.length} matching job{data.nearbyJobs.length === 1 ? "" : "s"} near you right now.</p>
            <Link className="nx-btn nx-btn-primary" to="/worker/available-jobs">View jobs</Link>
          </div>
        )}
      </section>
    </main>
  );
}
