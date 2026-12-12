import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

// Create clean custom marker pins so Vite builds never break on default Leaflet image paths
const createMarkerIcon = (label, bgColor) =>
  L.divIcon({
    className: 'custom-map-marker',
    html: `<div class="map-pin" style="background-color: ${bgColor};">${label}</div>`,
    iconSize: [28, 28],
    iconAnchor: [14, 14],
    popupAnchor: [0, -14],
  });

function RouteMap({ pickup, destination, polyline, fromLabel, toLabel, driverLocation = null }) {
  const mapContainerRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const driverMarkerRef = useRef(null);

  useEffect(() => {
    if (!mapContainerRef.current || !pickup || !destination || !polyline || polyline.length < 2) {
      return undefined;
    }

    // Remove any existing map instance before initializing (handles React StrictMode & prop changes)
    if (mapInstanceRef.current) {
      mapInstanceRef.current.remove();
      mapInstanceRef.current = null;
    }

    const map = L.map(mapContainerRef.current, {
      center: [pickup.lat, pickup.lon],
      zoom: 12,
      zoomControl: true,
    });
    mapInstanceRef.current = map;

    // OpenStreetMap tile layer with required attribution
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      maxZoom: 19,
    }).addTo(map);

    // Pickup & destination markers
    const pickupMarker = L.marker([pickup.lat, pickup.lon], {
      icon: createMarkerIcon('A', '#16a34a'),
    })
      .addTo(map)
      .bindPopup(`<strong>Pickup:</strong> ${fromLabel}`);

    const destMarker = L.marker([destination.lat, destination.lon], {
      icon: createMarkerIcon('B', '#dc2626'),
    })
      .addTo(map)
      .bindPopup(`<strong>Destination:</strong> ${toLabel}`);

    // Driving route polyline (coordinates are already [lat, lon])
    const routeLine = L.polyline(polyline, {
      color: '#2563eb',
      weight: 5,
      opacity: 0.85,
    }).addTo(map);

    // Fit map bounds to show the entire driving route and both markers
    const group = L.featureGroup([pickupMarker, destMarker, routeLine]);
    map.fitBounds(group.getBounds(), { padding: [32, 32], maxZoom: 15 });

    // Clean up Leaflet instance on unmount to avoid duplicate map initialization errors
    return () => {
      if (driverMarkerRef.current) {
        driverMarkerRef.current.remove();
        driverMarkerRef.current = null;
      }
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
      }
    };
  }, [pickup, destination, polyline, fromLabel, toLabel]);

  // Update live driver marker cleanly without tearing down or resetting map zoom/pan
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    if (
      driverLocation &&
      Number.isFinite(driverLocation.lat) &&
      Number.isFinite(driverLocation.lon)
    ) {
      if (!driverMarkerRef.current) {
        driverMarkerRef.current = L.marker([driverLocation.lat, driverLocation.lon], {
          icon: createMarkerIcon('D', '#2563eb'),
        })
          .addTo(map)
          .bindPopup('<strong>Driver Live Location</strong>');
      } else {
        driverMarkerRef.current.setLatLng([driverLocation.lat, driverLocation.lon]);
      }
    } else if (driverMarkerRef.current) {
      driverMarkerRef.current.remove();
      driverMarkerRef.current = null;
    }
  }, [driverLocation]);

  return (
    <div className="route-map-wrapper">
      <div className="route-map-header">
        <div className="route-map-legend">
          <span className="legend-item">
            <span className="legend-dot legend-pickup" />
            <span>
              <strong>Pickup (A):</strong> {fromLabel}
            </span>
          </span>
          <span className="legend-item">
            <span className="legend-dot legend-destination" />
            <span>
              <strong>Destination (B):</strong> {toLabel}
            </span>
          </span>
        </div>
      </div>

      <div ref={mapContainerRef} className="route-map-container" />
    </div>
  );
}

export default RouteMap;
