import { useEffect, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';

// Free CARTO "Voyager" basemap (OpenStreetMap data). Attribution is shown by the map.
const STYLE_URL = 'https://basemaps.cartocdn.com/gl/voyager-gl-style/style.json';
const EMPTY_LINE = { type: 'Feature', geometry: { type: 'LineString', coordinates: [] } };

const BUS_SVG =
  '<svg width="22" height="22" viewBox="-12 -12 24 24" aria-hidden="true"><rect x="-9" y="-8" width="18" height="13" rx="3" fill="#fff"/><rect x="-7" y="-6" width="14" height="5" rx="1" fill="#1B1B1B"/><circle cx="-4.5" cy="7" r="2" fill="#fff"/><circle cx="4.5" cy="7" r="2" fill="#fff"/></svg>';

function stopElement(stop, onPick) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'stop-btn';
  btn.setAttribute('aria-label', stop.name);
  btn.addEventListener('click', () => onPick(stop.id));
  const dot = document.createElement('span');
  dot.className = 'stop-dot';
  const label = document.createElement('span');
  label.className = `stop-label stop-label--${stop.side}`;
  label.textContent = stop.short;
  btn.append(dot, label);
  return btn;
}

export default function MapView({ route, selected, userPos, onSelect }) {
  const container = useRef(null);
  const userMarker = useRef(null);
  const mapRef = useRef(null);
  const stopMarkers = useRef([]);
  const shuttleMarker = useRef(null);
  const onSelectRef = useRef(onSelect);
  const [ready, setReady] = useState(false);
  onSelectRef.current = onSelect;
  const routeRef = useRef(route);
  routeRef.current = route;

  // Create the map once.
  useEffect(() => {
    const map = new maplibregl.Map({
      container: container.current,
      style: STYLE_URL,
      center: [-71.0975, 42.355],
      zoom: 13.5,
      attributionControl: false,
    });
    map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-right');
    map.on('load', () => {
      map.addSource('route', { type: 'geojson', data: EMPTY_LINE });
      map.addLayer({
        id: 'route-casing', type: 'line', source: 'route',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': '#ffffff', 'line-width': 0 },
      });
      map.addLayer({
        id: 'route-line', type: 'line', source: 'route',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': '#A8D4F2', 'line-width': 3.5 },
      });
      if (mapRef.current === map) setReady(true);
    });
    mapRef.current = map;
    return () => {
      stopMarkers.current = [];
      shuttleMarker.current = null;
      userMarker.current = null;
      setReady(false);
      map.remove();
    };
  }, []);

  // Draw the selected route: line, stop markers, shuttle, and fit the view.
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map || !map.getSource('route')) return;

    map.getSource('route').setData({ type: 'Feature', geometry: { type: 'LineString', coordinates: route.line } });
    map.setPaintProperty('route-line', 'line-color', route.color);

    stopMarkers.current.forEach((m) => m.marker.remove());
    stopMarkers.current = route.stops.map((stop) => {
      const el = stopElement(stop, (id) => onSelectRef.current(id));
      const marker = new maplibregl.Marker({ element: el, anchor: 'center' }).setLngLat(stop.lngLat).addTo(map);
      return { id: stop.id, el, marker };
    });

    const bounds = route.line.reduce((b, c) => b.extend(c), new maplibregl.LngLatBounds(route.line[0], route.line[0]));
    // Fit the whole route, then zoom in a bit closer than the fit.
    const cam = map.cameraForBounds(bounds, { padding: { top: 90, bottom: 300, left: 64, right: 64 }, maxZoom: 16 });
    map.easeTo({ center: cam.center, zoom: Math.min(cam.zoom + 0.25, 17), duration: 600 });
    // Only redraw when the route changes; ETAs and shuttle positions update without a redraw.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, route.id]);

  // Draw the shuttles every animation frame from the replay clock: smooth, real-time motion
  // along the route line. Ordinary re-renders don't restart anything.
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return undefined;
    const markers = shuttleMarker.current ?? (shuttleMarker.current = new Map());
    let frame;
    const draw = () => {
      const current = routeRef.current;
      const list = current.vehicleNow ? current.vehicleNow() : current.vehicles ?? [];
      const ids = new Set(list.map((v) => v.id));
      for (const [id, marker] of markers) {
        if (!ids.has(id)) {
          marker.remove();
          markers.delete(id);
        }
      }
      list.forEach((v) => {
        const marker = markers.get(v.id);
        if (marker) {
          marker.setLngLat([v.lng, v.lat]);
        } else {
          const el = document.createElement('div');
          el.className = 'shuttle';
          el.innerHTML = BUS_SVG;
          markers.set(v.id, new maplibregl.Marker({ element: el, anchor: 'center' }).setLngLat([v.lng, v.lat]).addTo(map));
        }
      });
      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(frame);
      for (const marker of markers.values()) marker.remove();
      markers.clear();
    };
  }, [ready, route.id]);

  // The rider's own position: a blue dot that follows them.
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return undefined;
    if (!userPos) {
      userMarker.current?.remove();
      userMarker.current = null;
      return undefined;
    }
    if (userMarker.current) {
      userMarker.current.setLngLat([userPos.lng, userPos.lat]);
    } else {
      const el = document.createElement('div');
      el.className = 'user-dot';
      el.setAttribute('aria-label', 'Your location');
      userMarker.current = new maplibregl.Marker({ element: el, anchor: 'center' }).setLngLat([userPos.lng, userPos.lat]).addTo(map);
    }
    return undefined;
  }, [ready, userPos]);

  // Highlight the selected stop.
  useEffect(() => {
    stopMarkers.current.forEach(({ id, el }) => el.setAttribute('aria-pressed', String(id === selected)));
  }, [ready, route.id, selected]);

  return <div ref={container} className="map-view" />;
}
