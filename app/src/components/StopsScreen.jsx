import { BackIcon, StarIcon } from './Icons.jsx';

function StopRow({ route, stop, fav, color, onOpen, onToggle }) {
  return (
    <div className="row">
      <button type="button" className="row-main" onClick={() => onOpen(route.id, stop.id)}>
        <div>
          <div className="row-name">{stop.name}</div>
          <div className="row-sub">{route.name}</div>
        </div>
        <div>
          <div className="row-eta">{stop.eta == null ? '–' : `${stop.eta} min`}</div>
          {stop.then?.length > 0 && <div className="row-range">Then {stop.then[0]} min</div>}
        </div>
      </button>
      <button
        type="button"
        className="row-star"
        aria-pressed={fav}
        aria-label={`${fav ? 'Remove' : 'Add'} ${stop.name} ${fav ? 'from' : 'to'} favorites`}
        onClick={() => onToggle(stop.key)}
      >
        <StarIcon filled={fav} color={color} />
      </button>
    </div>
  );
}

export default function StopsScreen({ routes, route, favs, onToggleFav, onBack, onOpenStop, onChangeRoute }) {
  // A favorite is a physical stop, so it is listed once however many routes serve it,
  // using the route being viewed when that route stops there.
  const favRows = [];
  const seen = new Set();
  [route, ...routes.filter((r) => r.id !== route.id)].forEach((r) =>
    r.stops.forEach((s) => {
      if (favs[s.key] && !seen.has(s.key)) {
        seen.add(s.key);
        favRows.push({ route: r, stop: s });
      }
    }));

  return (
    <div className="screen screen--stops" style={{ '--accent': route.color, '--accent-strong': route.strong, '--on-accent': route.onColor }}>
      <header className="stops-head">
        <button type="button" className="back-btn" aria-label="Back to map" onClick={onBack}>
          <BackIcon />
        </button>
        <h1>Stops</h1>
      </header>

      <div className="route-tabs" role="tablist" aria-label="Route">
        {routes.map((r) => (
          <button
            key={r.id}
            type="button"
            role="tab"
            aria-selected={r.id === route.id}
            className="route-tab"
            style={{ '--tab': r.color, '--tab-strong': r.strong, '--tab-on': r.onColor }}
            onClick={() => onChangeRoute(r.id)}
          >
            <span className="route-dot" />
            {r.name}
          </button>
        ))}
      </div>

      {route.live && !route.hasVehicles && (
        <div className="notice">No shuttle is running on this route right now, so there are no arrival times.</div>
      )}

      <div className="list">
        <div className="section-title">
          <StarIcon size={16} filled color={route.strong} />
          FAVORITES
        </div>
        {favRows.length === 0 && <div className="empty">Tap the star on a stop to pin it here.</div>}
        {favRows.map(({ route: r, stop }) => (
          <StopRow key={stop.key} route={r} stop={stop} fav color={route.strong} onOpen={onOpenStop} onToggle={onToggleFav} />
        ))}

        <div className="section-title section-title--all">ALL STOPS</div>
        {route.stops.map((s) => (
          <StopRow key={s.id} route={route} stop={s} fav={!!favs[s.key]} color={route.strong} onOpen={onOpenStop} onToggle={onToggleFav} />
        ))}
      </div>
    </div>
  );
}
