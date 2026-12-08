"""Serve replayed ETA predictions to the rider app.

For one saved session, run the combined prediction (historical + live models, the
same as `combined_prediction.py`) and turn it into a timeline the app can step
through: at each 30 s Passio poll, every stop's predicted minutes, plus the
positions of that route's shuttles.

    .venv/bin/uvicorn api.server:app --port 8000
"""

import threading
from collections import defaultdict
from datetime import datetime

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware

from combined_prediction import KEY, combine
from historical_prediction_model.features import FeatureBuilder
from historical_prediction_model.labels import DATA_DIR
from historical_prediction_model.model import load
from historical_prediction_model.predictor import HistoricalPredictor
from live_prediction_model.predictor import LivePredictor, Settings
from live_prediction_model.traffic import load_traffic
from shuttle_analysis.processing.shared.routes import analysis_route_ids, route_snapshot
from shuttle_analysis.processing.shared.vehicle_positions import matched_positions
from shuttle_analysis.storage import CSVStorage

# A held-out (not used for training) session in which both routes ran.
DEFAULT_SESSION = "991fe46b-2157-45c9-9b89-ec8051cff896"
MAX_THEN = 2  # arrivals shown after the next one
HOLD_SECONDS = 600  # keep showing the last predictions through a dropout this long
MAX_STOPS_AHEAD = 20  # larger than any route: predict every stop on the loop (see _route_timeline)

app = FastAPI(title="SafeRide replay API")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["GET"])

_cache = {}
_lock = threading.Lock()


def _minutes(seconds):
    return int(round(seconds / 60))


def _iso(text):
    return datetime.fromisoformat(text).isoformat()


def _vehicles(observations, route):
    """{poll time: [{id, progress}]}: metres each bus is along the route, by the model's own matching.

    This is the position the predictions are based on, snapped to the route line and
    with the direction of travel resolved, so the shuttle can be drawn moving smoothly along it.
    """
    by_time = {_iso(o["response_received_at"]): [] for o in observations if o.get("response_received_at")}
    for bus_id, _, timestamp, progress, _ in matched_positions(observations, route):
        by_time.setdefault(timestamp.isoformat(), []).append({"id": bus_id, "progress": round(progress, 1)})
    return by_time


def _lap_seconds(route, observations):
    """Typical time for a bus to come back to the same stop, from the recorded arrivals."""
    visits = defaultdict(list)
    for arrival in route.detect(observations):
        visits[(arrival["bus_id"], arrival["route_stop_position"])].append(
            datetime.fromisoformat(arrival["estimated_arrival_at"]))
    laps = []
    for times in visits.values():
        times.sort()
        laps += [(b - a).total_seconds() for a, b in zip(times, times[1:])]
    laps = sorted(lap for lap in laps if 600 <= lap <= 5400)  # ignore breaks and missed arrivals
    return laps[len(laps) // 2] if laps else None


def _route_timeline(snapshot, route_id, observations, historical_model, features):
    selected = route_snapshot(snapshot, route_id)
    live = LivePredictor(selected, Settings(max_stops=MAX_STOPS_AHEAD))
    live.set_traffic(load_traffic(route_id, live.leg_lengths))
    historical_predictor = HistoricalPredictor(selected, historical_model, features, max_stops=MAX_STOPS_AHEAD)
    # The models stop one short of a full loop, which leaves the stop a bus has just left without
    # an ETA. One more stop gets that stop's next visit, a full lap away, from the model itself.
    live.max_stops = historical_predictor.max_stops = len(live.route.stops)
    historical = historical_predictor.predict(observations)
    current = live.predict(observations)
    combined = combine(historical, current)

    # The two model terms bracket each combined prediction, which gives the range.
    h_by_key = {tuple(r[k] for k in KEY): r["predicted_seconds"] for r in historical}
    l_by_key = {tuple(r[k] for k in KEY): r["predicted_seconds"] for r in current}
    rows_by_time = defaultdict(lambda: defaultdict(list))
    for row in combined:
        key = tuple(row[k] for k in KEY)
        low = min(row["predicted_seconds"], h_by_key[key], l_by_key[key])
        high = max(row["predicted_seconds"], h_by_key[key], l_by_key[key])
        rows_by_time[_iso(row["prediction_observed_at"])][row["stop_id"]].append((row["predicted_seconds"], low, high))

    # A bus that is not the soonest still comes round again, so each bus also contributes its
    # next laps (its arrival plus one or two typical lap times) as later arrivals at every stop.
    lap = _lap_seconds(live.route, observations)
    if lap:
        for stops_rows in rows_by_time.values():
            for rows in stops_rows.values():
                rows += [(sec + k * lap, low + k * lap, high + k * lap) for sec, low, high in list(rows) for k in (1, 2)]

    vehicles = _vehicles(observations, live.route)
    steps = []
    for time in sorted(vehicles):
        stops = {}
        for stop_id, rows in rows_by_time.get(time, {}).items():
            rows.sort()
            seconds, low, high = rows[0]
            stops[stop_id] = {
                "eta": _minutes(seconds),
                "lo": max(0, int(low // 60)),
                "hi": int(-(-high // 60)),
                "then": [_minutes(r[0]) for r in rows[1:1 + MAX_THEN]],
            }
        steps.append({"t": time, "vehicles": vehicles[time], "stops": stops})
    # A bus that drops out of the feed for a few polls has not vanished: carry the last
    # predictions forward, counted down by the time that has passed, so the display stays continuous.
    last, last_time = None, None
    for step in steps:
        now = datetime.fromisoformat(step["t"])
        if step["stops"]:
            last, last_time = step["stops"], now
        elif last and (now - last_time).total_seconds() <= HOLD_SECONDS:
            passed = int((now - last_time).total_seconds() // 60)
            held = {}
            for stop_id, p in last.items():
                arrivals = [m - passed for m in [p["eta"], *p["then"]] if m - passed >= 0]
                if arrivals:
                    held[stop_id] = {"eta": arrivals[0], "lo": max(0, p["lo"] - passed),
                                     "hi": max(arrivals[0], p["hi"] - passed), "then": arrivals[1:]}
            step["stops"] = held
    # Drop leading/trailing stretches where the route had no bus at all.
    active = [i for i, s in enumerate(steps) if s["vehicles"]]
    steps = steps[active[0]:active[-1] + 1] if active else []
    route = live.route
    return {
        "lap_seconds": round(lap) if lap else None,
        "length": round(route.length, 1),
        "shape": [[round(lon, 6), round(lat, 6)] for lat, lon in route.shape],
        "cumulative": [round(c, 1) for c in route.cumulative],
        "steps": steps,
    }


def build_replay(session_id):
    with _lock:
        if session_id in _cache:
            return _cache[session_id]
        storage = CSVStorage(session_id, DATA_DIR)
        try:
            snapshot = storage.read_session_metadata()
        except Exception as error:  # unknown or unreadable session
            raise HTTPException(404, f"No session {session_id}") from error
        observations = storage.read_observations("vehicles")
        historical_model, _, _ = load()
        features = FeatureBuilder()
        routes = {}
        for route_id in analysis_route_ids(snapshot):
            routes[str(route_id)] = _route_timeline(snapshot, route_id, observations, historical_model, features)
        _cache[session_id] = {"session": session_id, "routes": routes}
        return _cache[session_id]


@app.on_event("startup")
def warm_up():
    threading.Thread(target=build_replay, args=(DEFAULT_SESSION,), daemon=True).start()


@app.get("/api/health")
def health():
    return {"ok": True, "ready": DEFAULT_SESSION in _cache}


@app.get("/api/replay")
def replay(session: str = DEFAULT_SESSION):
    return build_replay(session)
