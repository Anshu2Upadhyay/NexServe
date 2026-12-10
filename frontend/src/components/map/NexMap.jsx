import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

/**
 * NexServe map — OpenStreetMap tiles + Leaflet (free, no API key).
 * markers: [{ id, latitude, longitude, kind: "customer"|"worker"|"pin", label }]
 * route: [[lat,lng],[lat,lng]] optional dashed line.
 * onPinMove(lat,lng): customer pin drag / map tap par naya point.
 */
const pinIcon = (kind) =>
  L.divIcon({
    className: "nx-map-pin-wrap",
    html:
      kind === "worker"
        ? '<div class="nx-map-pin nx-map-pin-worker" aria-hidden="true"><span>🛠</span></div>'
        : kind === "customer"
          ? '<div class="nx-map-pin nx-map-pin-customer" aria-hidden="true"><span></span></div>'
          : '<div class="nx-map-pin nx-map-pin-point" aria-hidden="true"><span>📍</span></div>',
    iconSize: [38, 38],
    iconAnchor: [19, 34],
  });

export default function NexMap({
  center,
  markers = [],
  route = null,
  zoom = 15,
  onPinMove = null,
  className = "",
  fitMarkers = false,
  serviceArea = null,
}) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const layerRef = useRef(null);
  const [tileError, setTileError] = useState(false);
  const onPinMoveRef = useRef(onPinMove);
  useEffect(() => {
    onPinMoveRef.current = onPinMove;
  }, [onPinMove]);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return undefined;
    const map = L.map(containerRef.current, {
      zoomControl: false,
      attributionControl: true,
    }).setView(center || [26.7606, 83.3732], zoom);
    const tiles = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    }).addTo(map);
    let fellBack = false;
    tiles.on("tileerror", () => {
      if (!fellBack) {
        // OSM tile server kabhi block/slow ho to CARTO ke OSM-based
        // free basemap par gir jao, taaki map blank na dikhe.
        fellBack = true;
        map.removeLayer(tiles);
        const fallback = L.tileLayer(
          "https://basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png",
          {
            maxZoom: 19,
            attribution:
              '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>',
          }
        ).addTo(map);
        fallback.on("tileload", () => setTileError(false));
        fallback.on("tileerror", () => setTileError(true));
        return;
      }
      setTileError(true);
    });
    tiles.on("tileload", () => setTileError(false));
    L.control.zoom({ position: "bottomright" }).addTo(map);
    layerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;
    map.on("click", (event) => {
      if (onPinMoveRef.current) {
        onPinMoveRef.current(event.latlng.lat, event.latlng.lng);
      }
    });
    const timer = setTimeout(() => map.invalidateSize(), 250);
    return () => {
      clearTimeout(timer);
      map.remove();
      mapRef.current = null;
      layerRef.current = null;
    };
    // Map ek baar banta hai; center/markers neeche wale effect se update hote hain.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const layer = layerRef.current;
    if (!map || !layer) return;
    layer.clearLayers();

    if (serviceArea?.center) {
      L.circle([serviceArea.center.latitude, serviceArea.center.longitude], {
        radius: Number(serviceArea.radiusKm || 15) * 1000,
        color: "#0f766e", weight: 3, fillColor: "#14b8a6", fillOpacity: 0.12,
      }).addTo(layer).bindTooltip(`${serviceArea.city} service area · ${serviceArea.radiusKm} km`, { direction: "top" });
      L.circleMarker([serviceArea.center.latitude, serviceArea.center.longitude], {
        radius: 5, color: "#0f766e", fillColor: "#fff", fillOpacity: 1, weight: 3,
      }).addTo(layer);
    }
    const points = [];
    for (const marker of markers) {
      const lat = Number(marker.latitude);
      const lng = Number(marker.longitude);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
      points.push([lat, lng]);
      const draggable = Boolean(onPinMove) && marker.kind !== "worker";
      const leafletMarker = L.marker([lat, lng], {
        icon: pinIcon(marker.kind),
        draggable,
        title: marker.label || "",
      }).addTo(layer);
      if (marker.label) leafletMarker.bindTooltip(marker.label, { direction: "top" });
      if (draggable) {
        leafletMarker.on("dragend", () => {
          const pos = leafletMarker.getLatLng();
          if (onPinMoveRef.current) onPinMoveRef.current(pos.lat, pos.lng);
        });
      }
    }

    if (route && route.length === 2) {
      L.polyline(route, {
        color: "#0f766e",
        weight: 4,
        dashArray: "8 8",
        opacity: 0.85,
      }).addTo(layer);
    }

    const sheetOffset = Math.round((containerRef.current?.clientHeight || 700) * 0.2);
    if (fitMarkers && points.length > 1) {
      map.fitBounds(L.latLngBounds(points).pad(0.35), {
        maxZoom: 16,
        paddingBottomRight: [24, sheetOffset * 3],
      });
    } else if (center) {
      map.setView(center, map.getZoom() || zoom, { animate: false });
      // Pin ko bottom-sheet ke upar dikhao.
      map.panBy([0, sheetOffset], { animate: false });
    }
  }, [center, markers, route, zoom, onPinMove, fitMarkers, serviceArea]);

  return (
    <>
      <div
        ref={containerRef}
        className={`nx-map ${className}`}
        role="application"
        aria-label="NexServe service map"
      />
      {tileError && (
        <p className="nx-tile-error" role="status">
          The map image could not load. Please check your connection. The pin
          and booking will still work.
        </p>
      )}
    </>
  );
}
