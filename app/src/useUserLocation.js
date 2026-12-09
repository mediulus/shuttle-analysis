import { useEffect, useState } from 'react';

// Stops farther than this from the rider are not treated as "nearby" (e.g. someone
// trying the demo from another city).
export const NEARBY_METERS = 2000;

// The rider's position stays in the browser: it is never sent to the API.
// status: 'asking' | 'granted' | 'denied' | 'unavailable'
export function useUserLocation() {
  const [state, setState] = useState({ pos: null, status: 'asking' });

  useEffect(() => {
    if (!('geolocation' in navigator)) {
      setState({ pos: null, status: 'unavailable' });
      return undefined;
    }
    const id = navigator.geolocation.watchPosition(
      (p) => setState({ pos: { lng: p.coords.longitude, lat: p.coords.latitude }, status: 'granted' }),
      (err) => setState({ pos: null, status: err.code === 1 ? 'denied' : 'unavailable' }),
      { enableHighAccuracy: true, maximumAge: 10000, timeout: 20000 },
    );
    return () => navigator.geolocation.clearWatch(id);
  }, []);

  return state;
}

// Great-circle distance in metres (haversine).
export function distanceMeters(a, b) {
  const rad = (d) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(h));
}

// Closest stop on the route to the rider, or null if there is no position or it is too far.
export function nearestStop(route, pos) {
  if (!pos) return null;
  let best = null;
  route.stops.forEach((stop) => {
    const meters = distanceMeters(pos, { lng: stop.lngLat[0], lat: stop.lngLat[1] });
    if (!best || meters < best.meters) best = { stop, meters };
  });
  return best && best.meters <= NEARBY_METERS ? best : null;
}
