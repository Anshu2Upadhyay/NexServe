import { useEffect, useState } from "react";
import { BellRing, BellOff } from "lucide-react";
import { apiFetch, API_BASE_URL } from "../../services/api";

const urlBase64ToUint8Array = (base64String) => {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = window.atob(base64);
  return Uint8Array.from([...raw].map((char) => char.charCodeAt(0)));
};

/**
 * Optional Web Push opt-in. Permission is only requested when the
 * user taps the button — never as a surprise popup. In-app
 * notifications keep working either way.
 */
export default function PushOptIn() {
  const [state, setState] = useState("checking"); // checking|unsupported|unconfigured|off|on|denied|busy
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let alive = true;
    (async () => {
      if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
        if (alive) setState("unsupported");
        return;
      }
      try {
        const config = await fetch(`${API_BASE_URL}/push/config`).then((r) => r.json());
        if (!config.configured) {
          if (alive) setState("unconfigured");
          return;
        }
        if (Notification.permission === "denied") {
          if (alive) setState("denied");
          return;
        }
        const registration = await navigator.serviceWorker.ready;
        const existing = await registration.pushManager.getSubscription();
        if (alive) setState(existing ? "on" : "off");
      } catch {
        if (alive) setState("unsupported");
      }
    })();
    return () => { alive = false; };
  }, []);

  const enable = async () => {
    setState("busy");
    setNotice("");
    try {
      const config = await fetch(`${API_BASE_URL}/push/config`).then((r) => r.json());
      if (!config.configured || !config.vapidPublicKey) {
        setState("unconfigured");
        return;
      }
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setState(permission === "denied" ? "denied" : "off");
        return;
      }
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(config.vapidPublicKey),
      });
      await apiFetch("/push/subscriptions", {
        method: "POST",
        body: JSON.stringify({ subscription: subscription.toJSON() }),
      });
      setState("on");
      setNotice("Push notifications are on for job updates.");
    } catch (err) {
      setState("off");
      setNotice(err.message || "Push could not be enabled. In-app notifications still work.");
    }
  };

  const disable = async () => {
    setState("busy");
    try {
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.getSubscription();
      if (subscription) {
        await apiFetch("/push/subscriptions", {
          method: "DELETE",
          body: JSON.stringify({ endpoint: subscription.endpoint }),
        }).catch(() => {});
        await subscription.unsubscribe();
      }
      setState("off");
      setNotice("Push notifications are off. In-app notifications still work.");
    } catch {
      setState("on");
    }
  };

  if (state === "checking" || state === "unsupported") return null;

  return (
    <section className="nx-push-card" aria-label="Push notifications">
      <div>
        <strong>{state === "on" ? <BellRing size={18} /> : <BellOff size={18} />} Job alerts on this device</strong>
        <p>
          {state === "unconfigured" && "Push is not configured on the server yet. In-app notifications below still work."}
          {state === "denied" && "Notifications are blocked in your browser settings. In-app notifications below still work."}
          {state === "on" && "You will get a push when a worker is assigned, arrives, or payment is confirmed."}
          {(state === "off" || state === "busy") && "Get a push when a worker is assigned, arrives, or payment is confirmed. Only if you allow it."}
        </p>
        {notice && <p className="nx-push-notice">{notice}</p>}
      </div>
      {state === "off" && (
        <button type="button" className="nx-btn nx-btn-primary" onClick={enable}>Enable push alerts</button>
      )}
      {state === "busy" && (
        <button type="button" className="nx-btn nx-btn-primary" disabled>Please wait…</button>
      )}
      {state === "on" && (
        <button type="button" className="nx-btn nx-btn-ghost" onClick={disable}>Turn off</button>
      )}
    </section>
  );
}
