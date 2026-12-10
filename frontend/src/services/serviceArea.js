import { apiFetch } from "./api";
export const DEFAULT_SERVICE_AREA = {
  city: "Gorakhpur",
  center: { latitude: 26.7606, longitude: 83.3732 },
  radiusKm: 15,
  isActive: true,
};
export async function fetchServiceArea() {
  try {
    const data = await apiFetch("/service-area");
    return data.serviceArea || DEFAULT_SERVICE_AREA;
  } catch {
    return DEFAULT_SERVICE_AREA;
  }
}
export function distanceKm(lat1, lng1, lat2, lng2) {
  const rad = (v) => (Number(v) * Math.PI) / 180;
  const dLat = rad(lat2 - lat1);
  const dLng = rad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
export function areaCheck(area, latitude, longitude) {
  if (!area || latitude == null || longitude == null) return { inside: false, distanceKm: null };
  const d = distanceKm(area.center.latitude, area.center.longitude, latitude, longitude);
  return { inside: Boolean(area.isActive) && d <= area.radiusKm, distanceKm: d };
}
