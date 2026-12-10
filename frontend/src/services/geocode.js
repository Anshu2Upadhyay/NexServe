// Free OpenStreetMap Nominatim reverse geocoding.
// Nominatim usage policy: max ~1 request/second, cache results.
// We cache by rounded coordinates and serialize requests with a gap.
const cache = new Map();
let queue = Promise.resolve();
let lastRequestAt = 0;

const keyFor = (lat, lng) => `${Number(lat).toFixed(4)},${Number(lng).toFixed(4)}`;

export function parsePlace(address = {}) {
  const city =
    address.city || address.town || address.village ||
    address.municipality || address.county || "";
  const area =
    address.suburb || address.neighbourhood || address.residential ||
    address.road || address.hamlet || "";
  const label = [area, city].filter(Boolean).join(", ");
  return { city: String(city).trim(), area: String(area).trim(), label };
}

export function reverseGeocode(latitude, longitude) {
  const lat = Number(latitude);
  const lng = Number(longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return Promise.resolve(null);
  const key = keyFor(lat, lng);
  if (cache.has(key)) return Promise.resolve(cache.get(key));

  const run = async () => {
    if (cache.has(key)) return cache.get(key);
    const wait = Math.max(0, 1100 - (Date.now() - lastRequestAt));
    if (wait) await new Promise((r) => setTimeout(r, wait));
    lastRequestAt = Date.now();
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}&zoom=16&addressdetails=1`,
        { headers: { Accept: "application/json" } }
      );
      if (!res.ok) return null;
      const data = await res.json();
      const place = parsePlace(data?.address || {});
      const result = place.label ? place : null;
      if (result) cache.set(key, result);
      return result;
    } catch {
      return null;
    }
  };
  queue = queue.then(run, run);
  return queue;
}
