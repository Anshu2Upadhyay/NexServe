import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Bell,
  IndianRupee,
  LocateFixed,
  MapPin,
  Search,
  ShieldCheck,
} from "lucide-react";
import NexMap from "../../components/map/NexMap";
import { useAuth } from "../../context/AuthContext";
import { apiFetch } from "../../services/api";
import { useRealtime } from "../../realtime/context";
import { DEFAULT_SERVICE_AREA, fetchServiceArea, areaCheck } from "../../services/serviceArea";
import { reverseGeocode } from "../../services/geocode";

const DEFAULT_CENTER = [26.7606, 83.3732]; // Gorakhpur fallback
const FALLBACK_CATEGORIES = [
  { name: "Plumbing", skill: "Plumber", icon: "🔧", min: 250, max: 500 },
  { name: "Electrical", skill: "Electrician", icon: "💡", min: 250, max: 550 },
  { name: "AC & Appliance", skill: "AC Technician", icon: "❄️", min: 300, max: 800 },
  { name: "Carpentry", skill: "Carpenter", icon: "🪚", min: 300, max: 700 },
  { name: "Painting", skill: "Painter", icon: "🎨", min: 500, max: 1200 },
  { name: "Cleaning", skill: "Cleaner", icon: "🧹", min: 200, max: 400 },
  { name: "Vehicle Repair", skill: "Mechanic", icon: "🚗", min: 300, max: 800 },
  { name: "Other", skill: "General Worker", icon: "🧰", min: 200, max: 400 },
];

const priceFor = (name) =>
  FALLBACK_CATEGORIES.find((c) => c.name === name) || { min: 200, max: 400 };
const iconFor = (name) =>
  FALLBACK_CATEGORIES.find((c) => c.name === name)?.icon || "🧰";

export default function MapHome() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { connected } = useRealtime();
  const [categories, setCategories] = useState(FALLBACK_CATEGORIES);
  const [selected, setSelected] = useState(FALLBACK_CATEGORIES[0]);
  const [query, setQuery] = useState("");
  const [issue, setIssue] = useState("");
  const [landmark, setLandmark] = useState("");
  const [detected, setDetected] = useState({ pinKey: "", place: null });
  const [pin, setPin] = useState(DEFAULT_CENTER);
  const [locationState, setLocationState] = useState("default");
  const [booking, setBooking] = useState(false);
  const [error, setError] = useState("");
  const [activeJob, setActiveJob] = useState(null);
  const [recentCategory, setRecentCategory] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [aiNote, setAiNote] = useState("");
  const [serviceArea, setServiceArea] = useState(DEFAULT_SERVICE_AREA);
  const locatedRef = useRef(false);

  const locate = useCallback(() => {
    if (!("geolocation" in navigator)) {
      setLocationState("unsupported");
      return;
    }
    setLocationState("locating");
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setPin([position.coords.latitude, position.coords.longitude]);
        setLocationState("granted");
      },
      () => setLocationState("denied"),
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    );
  }, []);

  useEffect(() => {
    if (!locatedRef.current) {
      locatedRef.current = true;
      locate();
    }
  }, [locate]);

  useEffect(() => {
    let alive = true;
    fetchServiceArea().then((area) => { if (alive) setServiceArea(area); });
    apiFetch("/admin/categories")
      .then((data) => {
        const list = Array.isArray(data.categories) ? data.categories : [];
        if (alive && list.length) {
          const order = FALLBACK_CATEGORIES.map((c) => c.name);
          const mapped = [...list]
            .sort((a, b) => order.indexOf(a.name) - order.indexOf(b.name))
            .map((c) => ({
            name: c.name,
            skill: c.skill,
            icon: iconFor(c.name),
              ...priceFor(c.name),
            }));
          setCategories(mapped);
          setSelected((current) =>
            mapped.find((c) => c.name === current.name) || mapped[0]
          );
        }
      })
      .catch(() => {});
    apiFetch("/jobs/my-jobs")
      .then((data) => {
        const jobs = Array.isArray(data.jobs) ? data.jobs : [];
        const active = jobs.find((job) =>
          ["posted", "searching", "accepted", "on_the_way", "arrived", "in_progress"].includes(
            job.status
          )
        );
        if (alive) {
          setActiveJob(active || null);
          // Recognition over recall: remember the last service.
          setRecentCategory(jobs[0]?.category || "");
        }
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  // Auto-detect area/city name from the pin. The customer never
  // types an area; the detected place is only displayed.
  const pinKey = `${pin[0].toFixed(4)},${pin[1].toFixed(4)}`;
  const detectedPlace = detected.pinKey === pinKey ? detected.place : null;
  const detectingPlace = detected.pinKey !== pinKey;
  useEffect(() => {
    let alive = true;
    const timer = setTimeout(() => {
      reverseGeocode(pin[0], pin[1]).then((place) => {
        if (alive) setDetected({ pinKey, place });
      });
    }, 600);
    return () => { alive = false; clearTimeout(timer); };
  }, [pin, pinKey]);

  const visibleCategories = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return categories;
    return categories.filter(
      (c) =>
        c.name.toLowerCase().includes(q) || c.skill.toLowerCase().includes(q)
    );
  }, [categories, query]);

  const pinCheck = useMemo(() => areaCheck(serviceArea, pin[0], pin[1]), [serviceArea, pin]);
  const markers = useMemo(
    () => [
      {
        id: "me",
        latitude: pin[0],
        longitude: pin[1],
        kind: "customer",
        label: "Service location",
      },
    ],
    [pin]
  );

  const checkCategory = async () => {
    if (issue.trim().length < 5) {
      setError("Please describe the problem in at least 5 characters.");
      return;
    }
    setError("");
    try {
      const data = await apiFetch("/jobs/predict-category", {
        method: "POST",
        body: JSON.stringify({ description: issue.trim() }),
      });
      const prediction = data.aiPrediction;
      if (prediction?.needsConfirmation) {
        setAiNote(
          `We could not confidently detect the service from your description. Suggested: ${prediction.category}. Please confirm that ${selected.name} is correct, or choose another service above.`
        );
      } else if (prediction?.category && prediction.category !== selected.name) {
        setAiNote(`Your description sounds like ${prediction.category}. You selected ${selected.name} — please confirm this is correct.`);
      } else {
        setAiNote("");
      }
    } catch {
      setAiNote("");
    }
    setConfirming(true);
  };

  const book = async () => {
    if (booking) return;
    setError("");
    if (!pinCheck.inside) {
      setError("NexServe is not available in your area yet.");
      return;
    }
    const description = issue.trim();
    if (description.length < 5) {
      setError("Please describe the problem in at least 5 characters.");
      return;
    }
    setBooking(true);
    try {
      const data = await apiFetch("/jobs", {
        method: "POST",
        body: JSON.stringify({
          title: `${selected.name} service`,
          description,
          category: selected.name,
          requiredSkill: selected.skill,
          landmark: landmark.trim(),
          latitude: pin[0],
          longitude: pin[1],
          urgency: "normal",
          bookingType: "instant",
          minBudget: selected.min,
          maxBudget: selected.max,
        }),
      });
      const jobId = data.job?._id || data.job?.id;
      if (!jobId) throw new Error("Booking was created, but the job ID was missing.");
      navigate(`/customer/track/${jobId}`);
    } catch (err) {
      setError(err.message || "Booking failed. Please try again.");
    } finally {
      setBooking(false);
    }
  };

  return (
    <main className="nx-map-home">
      <NexMap
        center={pin}
        markers={markers}
        zoom={11}
        serviceArea={serviceArea}
        onPinMove={(lat, lng) => {
          setPin([lat, lng]);
          setLocationState("manual");
        }}
      />

      <header className="nx-map-topbar">
        <div className="nx-map-brand">
          <span className="nx-map-logo" aria-hidden="true">N</span>
          <div>
            <strong>NexServe</strong>
            <small>
              {connected ? "● Live connected" : "○ Reconnecting live updates"}
            </small>
          </div>
        </div>
        <button
          type="button"
          className="nx-map-iconbtn"
          aria-label="Notifications"
          onClick={() => navigate("/notifications")}
        >
          <Bell size={20} />
        </button>
      </header>

      <button
        type="button"
        className="nx-locate-btn"
        onClick={locate}
        aria-label="Use my current location"
      >
        <LocateFixed size={20} />
      </button>

      <section className="nx-booking-sheet" aria-label="Book a service">
        <div className="nx-sheet-handle" aria-hidden="true" />
        <h1>What service do you need{user?.name ? `, ${String(user.name).split(" ")[0]}` : ""}?</h1>
        <p className="nx-sheet-sub">
          <ShieldCheck size={15} /> Verified workers, live tracking and OTP job start
        </p>

        <div className={`nx-area-banner ${pinCheck.inside ? "ok" : ""}`} role="status">
          <MapPin size={16} />
          <span>
            {detectingPlace && !detectedPlace
              ? "Detecting your location…"
              : detectedPlace
                ? `Your location: ${detectedPlace.label}`
                : "Your location is pinned on the map."}
            <br />
            {pinCheck.inside
              ? `Service is available here (${serviceArea.city} · ${serviceArea.radiusKm} km radius).`
              : "NexServe is not available in your area yet."}
          </span>
        </div>
        {activeJob && (
          <button
            type="button"
            className="nx-active-job"
            onClick={() => navigate(`/customer/track/${activeJob._id || activeJob.id}`)}
          >
            <span className="nx-live-dot" aria-hidden="true" />
            View your active job — {activeJob.title} ({String(activeJob.status).replaceAll("_", " ")})
          </button>
        )}

        {recentCategory && (
          <button
            type="button"
            className="nx-active-job"
            onClick={() => {
              const match = categories.find((c) => c.name === recentCategory);
              if (match) setSelected(match);
            }}
          >
            ↻ Book again: {recentCategory}
          </button>
        )}

        <label className="nx-search nx-map-search">
          <Search size={18} />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Plumber, electrician, AC…"
            aria-label="Search service"
          />
        </label>

        <div className="nx-category-grid" role="listbox" aria-label="Service categories">
          {visibleCategories.map((category) => (
            <button
              key={category.name}
              type="button"
              role="option"
              aria-selected={selected.name === category.name}
              className={`nx-category ${selected.name === category.name ? "active" : ""}`}
              onClick={() => { setSelected(category); setConfirming(false); }}
            >
              <span aria-hidden="true">{category.icon}</span>
              <strong>{category.name}</strong>
              <small>₹{category.min}–{category.max}</small>
            </button>
          ))}
          {visibleCategories.length === 0 && (
            <p className="nx-sheet-sub">No service matches that name. Choose “Other”.</p>
          )}
        </div>

        <label className="nx-field">
          <span>What is the problem?</span>
          <textarea
            value={issue}
            onChange={(event) => setIssue(event.target.value)}
            placeholder="Example: the bathroom pipe is leaking"
            rows={2}
          />
        </label>

        <label className="nx-field">
          <span>
            <MapPin size={14} /> House / flat / landmark (optional)
          </span>
          <input
            value={landmark}
            onChange={(event) => setLandmark(event.target.value)}
            placeholder="Example: House 12, near the main gate"
          />
        </label>

        <p className="nx-location-note" aria-live="polite">
          {locationState === "granted" && "📍 Your current location is pinned."}
          {locationState === "locating" && "📍 Finding your location…"}
          {locationState === "denied" &&
            "📍 Location permission was not granted — drag the pin or tap the map to choose the location."}
          {locationState === "manual" && "📍 You set this pin manually."}
          {(locationState === "default" || locationState === "unsupported") &&
            "📍 Showing the default location — drag the pin to the exact place."}
        </p>

        <div className="nx-price-row">
          <span>
            <IndianRupee size={16} /> Estimated price
          </span>
          <strong>₹{selected.min} – ₹{selected.max}</strong>
        </div>
        <p className="nx-sheet-sub">The worker will confirm the final price after inspecting the job.</p>

        {error && <p className="nx-banner nx-banner-err" role="alert">{error}</p>}

        {confirming ? (
          <div className="nx-confirm-box" role="group" aria-label="Confirm booking">
            <strong>Confirm booking</strong>
            {aiNote && <p className="nx-ai-note" role="status">{aiNote}</p>}
            <p>
              {selected.icon} {selected.name} ({selected.skill}) · ₹{selected.min}–₹{selected.max}
              <br />
              📍 {detectedPlace?.label || "Pinned location"}
              {landmark.trim() ? ` · ${landmark.trim()}` : ""}
              {locationState !== "granted" && locationState !== "manual"
                ? " — please check that the pin is in the right place."
                : ""}
            </p>
            <div className="nx-confirm-actions">
              <button
                type="button"
                className="nx-btn nx-btn-ghost"
                disabled={booking}
                onClick={() => setConfirming(false)}
              >
                Change
              </button>
              <button
                type="button"
                className="nx-btn nx-btn-primary"
                disabled={booking || !pinCheck.inside}
                onClick={book}
              >
                {booking ? "Finding a worker…" : "Yes, book now"}
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            className="nx-btn nx-btn-primary nx-book-btn"
            disabled={booking || !pinCheck.inside}
            onClick={checkCategory}
          >
            {`${selected.skill} book now`}
          </button>
        )}
      </section>
    </main>
  );
}
