import { useEffect, useState } from "react";
import { apiFetch } from "../../services/api";
import { DEFAULT_SERVICE_AREA, fetchServiceArea } from "../../services/serviceArea";

export default function ServiceAreaSettings() {
  const [form, setForm] = useState({
    city: DEFAULT_SERVICE_AREA.city,
    latitude: DEFAULT_SERVICE_AREA.center.latitude,
    longitude: DEFAULT_SERVICE_AREA.center.longitude,
    radiusKm: DEFAULT_SERVICE_AREA.radiusKm,
  });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(() => {
    fetchServiceArea().then((area) => setForm({
      city: area.city, latitude: area.center.latitude,
      longitude: area.center.longitude, radiusKm: area.radiusKm,
    }));
  }, []);
  const save = async (event) => {
    event.preventDefault(); setBusy(true); setMessage("");
    try {
      await apiFetch("/admin/service-area", {
        method: "PATCH",
        body: JSON.stringify({
          city: form.city, radiusKm: Number(form.radiusKm),
          center: { latitude: Number(form.latitude), longitude: Number(form.longitude) },
        }),
      });
      setMessage("Service area updated. New bookings and dispatch will use this radius.");
    } catch (err) { setMessage(err.message || "Could not update the service area."); }
    finally { setBusy(false); }
  };
  const field = (label, key, type = "text") => (
    <label className="nx-field"><span>{label}</span>
      <input type={type} step="any" required value={form[key]}
        onChange={(e) => setForm((current) => ({ ...current, [key]: e.target.value }))} />
    </label>
  );
  return (
    <section className="nx-card">
      <h2>Service area</h2>
      <p className="nx-card-sub">NexServe only accepts bookings and sends orders inside this city radius.</p>
      <form onSubmit={save}>
        {field("City", "city")}
        {field("Centre latitude", "latitude", "number")}
        {field("Centre longitude", "longitude", "number")}
        {field("Radius (km)", "radiusKm", "number")}
        {message && <p className="nx-banner nx-banner-info" role="status">{message}</p>}
        <button className="nx-btn nx-btn-primary" disabled={busy}>{busy ? "Saving…" : "Save service area"}</button>
      </form>
    </section>
  );
}
