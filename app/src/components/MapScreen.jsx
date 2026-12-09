import { useState } from 'react';
import { ROUTES } from '../stops.js';
import MapView from './MapView.jsx';
import Drawer from './Drawer.jsx';
import { MenuIcon, StarIcon, ChevronDownIcon } from './Icons.jsx';

export default function MapScreen({ route, selected, userPos, nearestId, farFromRoute, onSelect, onChangeRoute, favs, onToggleFav, onOpenStops }) {
  const [drawer, setDrawer] = useState(false);
  const [routeMenu, setRouteMenu] = useState(false);
  const cur = route.stops.find((s) => s.id === selected) ?? route.stops[0];
  const isFav = !!favs[cur.passioId];
  const thenList = route.live ? cur.then : [cur.eta + 30, cur.eta + 60];
  const thenText = thenList?.length ? `Next shuttle arrives in ${thenList[0]} min` : cur.eta == null && route.live ? (route.hasVehicles ? 'ETA not available yet' : 'No shuttle running') : '';

  const pickRoute = (id) => {
    setRouteMenu(false);
    onChangeRoute(id);
  };

  return (
    <div className="screen screen--map" style={{ '--accent': route.color, '--accent-strong': route.strong, '--on-accent': route.onColor }}>
      <MapView route={route} selected={cur.id} userPos={userPos} onSelect={onSelect} />

      <div className="topbar">
        <button type="button" className="fab" aria-label="Open menu" onClick={() => setDrawer(true)}>
          <MenuIcon />
        </button>
        <button
          type="button"
          className="pill pill--button"
          aria-haspopup="true"
          aria-expanded={routeMenu}
          aria-label={`Route: ${route.name}. Change route`}
          onClick={() => setRouteMenu((v) => !v)}
        >
          <span className="route-dot" />
          <span className="pill-name">{route.name}</span>
          <ChevronDownIcon />
        </button>
      </div>

      {routeMenu && (
        <div className="route-menu" role="group" aria-label="Choose a route">
          {ROUTES.map((r) => (
            <button
              key={r.id}
              type="button"
              className="route-option"
              aria-pressed={r.id === route.id}
              onClick={() => pickRoute(r.id)}
            >
              <span className="route-dot" style={{ background: r.color, borderColor: r.strong }} />
              <span className="grow">{r.name}</span>
              {r.id === route.id && <span className="route-check">Showing</span>}
            </button>
          ))}
        </div>
      )}

      <section className="sheet" aria-label="Selected stop">
        <div className="sheet-handle" />
        <div className="sheet-head">
          <div style={{ minWidth: 0 }}>
            <div className="eyebrow">{cur.id === nearestId ? 'NEAREST STOP' : 'STOP'}</div>
            <div className="stop-name">{cur.name}</div>
          </div>
          <button
            type="button"
            className="fav-btn"
            aria-label="Favorite this stop"
            aria-pressed={isFav}
            onClick={() => onToggleFav(cur.passioId)}
          >
            <StarIcon filled={isFav} color={route.strong} />
          </button>
        </div>

        <div className="eta-card">
          <div>
            <div className="eta-route">
              <span className="route-dot" />
              {route.name}
            </div>
            {thenText && <div className="eta-then">{thenText}</div>}
          </div>
          <div className="eta-right">
            <div className="eta-big">
              <span className="eta-num">{cur.eta ?? '–'}</span>
              {cur.eta != null && <span className="eta-unit">min</span>}
            </div>
          </div>
        </div>

        {farFromRoute && <div className="eta-then">You're far from this route, so no nearby stop is selected.</div>}

        <button type="button" className="cta" onClick={onOpenStops}>View all stops</button>
      </section>

      {drawer && (
        <Drawer
          onClose={() => setDrawer(false)}
          onOpenRoutes={() => {
            setDrawer(false);
            setRouteMenu(true);
          }}
          onOpenStops={() => {
            setDrawer(false);
            onOpenStops();
          }}
        />
      )}
    </div>
  );
}
