import { useEffect, useRef, useState } from 'react';
import { ROUTES } from './stops.js';

// A gap in the recording longer than this (failed polls) is played as a normal 30 s step,
// so the replay never sits waiting through a hole in the data.
const MAX_GAP_MS = 90000;
const FALLBACK_GAP_MS = 30000;

// Give every step a start time (ms from the start of that route's recording).
function prepare(data) {
  const routes = {};
  for (const [id, route] of Object.entries(data.routes)) {
    let at = 0;
    const starts = route.steps.map((step, i) => {
      if (i > 0) {
        const gap = Date.parse(step.t) - Date.parse(route.steps[i - 1].t);
        at += gap > 0 && gap <= MAX_GAP_MS ? gap : FALLBACK_GAP_MS;
      }
      return at;
    });
    routes[id] = { ...route, starts, total: at + FALLBACK_GAP_MS };
  }
  return routes;
}

// Index of the last step that starts at or before `ms`.
function stepIndex(route, ms) {
  let lo = 0;
  let hi = route.starts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (route.starts[mid] <= ms) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

// Coordinate `distance` metres along the route line.
function pointAt(route, distance) {
  const { cumulative, shape, length } = route;
  const d = ((distance % length) + length) % length;
  let lo = 0;
  let hi = cumulative.length - 2;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (cumulative[mid] <= d) lo = mid;
    else hi = mid - 1;
  }
  const span = cumulative[lo + 1] - cumulative[lo];
  const f = span > 0 ? (d - cumulative[lo]) / span : 0;
  return [shape[lo][0] + f * (shape[lo + 1][0] - shape[lo][0]), shape[lo][1] + f * (shape[lo + 1][1] - shape[lo][1])];
}

// Where every bus is at `ms`: between its recorded positions in the two surrounding steps,
// moved along the route line (never straight across), so motion is smooth and on the road.
function vehiclesAt(route, ms) {
  const i = stepIndex(route, ms);
  const a = route.steps[i];
  const b = route.steps[i + 1];
  const frac = b ? Math.min(1, Math.max(0, (ms - route.starts[i]) / (route.starts[i + 1] - route.starts[i]))) : 0;
  return a.vehicles.map((v) => {
    let progress = v.progress;
    const next = b?.vehicles.find((n) => n.id === v.id);
    if (next) {
      let delta = next.progress - v.progress;
      if (delta < -route.length / 2) delta += route.length; // crossed the start of the loop
      if (delta > 0) progress += delta * frac; // ignore small GPS backwards jitter
    }
    const [lng, lat] = pointAt(route, progress);
    return { id: v.id, lng, lat };
  });
}

// Loads the replayed predictions from the API and runs a real-time replay clock.
// status: 'loading' | 'ready' | 'offline' (API unreachable -> placeholder ETAs).
export function useReplay() {
  const [data, setData] = useState(null);
  const [status, setStatus] = useState('loading');
  const [elapsed, setElapsed] = useState(0);
  const start = useRef(performance.now());
  const clock = useRef(() => performance.now() - start.current);

  useEffect(() => {
    let cancelled = false;
    let timer;
    const load = async () => {
      try {
        const res = await fetch('/api/replay');
        if (!res.ok) throw new Error(String(res.status));
        const json = await res.json();
        if (!cancelled) {
          start.current = performance.now();
          setData(prepare(json));
          setStatus('ready');
        }
      } catch {
        if (!cancelled) {
          setStatus('offline');
          timer = setTimeout(load, 10000); // keep trying in case the API starts later
        }
      }
    };
    load();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, []);

  // ETAs and labels only need to refresh once a second; the map reads the clock every frame.
  useEffect(() => {
    if (status !== 'ready') return undefined;
    const id = setInterval(() => setElapsed(clock.current()), 1000);
    return () => clearInterval(id);
  }, [status]);

  return { data, status, elapsed, now: () => clock.current() };
}

// Combine a route's static map data with the predictions for the current replay moment.
export function withLive(route, replay) {
  const rec = replay.status === 'ready' ? replay.data?.[route.passioRouteId] : null;
  if (!rec || rec.steps.length === 0) {
    return { ...route, live: false, vehicles: [{ id: 'static', lng: route.shuttle[0], lat: route.shuttle[1] }], replayTime: null };
  }
  const step = rec.steps[stepIndex(rec, replay.elapsed % rec.total)];
  const stops = route.stops.map((s) => {
    const p = step.stops[s.passioId];
    return p
      ? { ...s, live: true, eta: p.eta, lo: p.lo, hi: p.hi, then: p.then }
      : { ...s, live: true, eta: null, lo: null, hi: null, then: [] };
  });
  return {
    ...route,
    stops,
    live: true,
    vehicles: vehiclesAt(rec, replay.elapsed % rec.total),
    vehicleNow: () => vehiclesAt(rec, replay.now() % rec.total), // read every animation frame
    hasVehicles: step.vehicles.length > 0,
    replayTime: step.t,
  };
}

export const liveRoutes = (replay) => ROUTES.map((r) => withLive(r, replay));

export function formatReplayTime(iso) {
  if (!iso) return '';
  return new Date(iso).toLocaleString('en-US', {
    timeZone: 'America/New_York', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
  });
}
