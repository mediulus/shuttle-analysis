import { useEffect, useRef, useState } from 'react';
import { useUserLocation, nearestStop } from './useUserLocation.js';
import MapScreen from './components/MapScreen.jsx';
import StopsScreen from './components/StopsScreen.jsx';
import { DEFAULT_ROUTE } from './stops.js';
import { useReplay, liveRoutes } from './useReplay.js';

export default function App() {
  const [screen, setScreen] = useState('map');
  const [routeId, setRouteId] = useState(DEFAULT_ROUTE);
  const [selected, setSelected] = useState('s7');
  const [favs, setFavs] = useState({ 969: true, 976: true }); // keyed by Passio stop id: a star applies on every route;

  const replay = useReplay();
  const routes = liveRoutes(replay);
  const getRoute = (id) => routes.find((r) => r.id === id) ?? routes[0];
  const route = getRoute(routeId);

  const { pos, status: locStatus } = useUserLocation();
  const nearest = nearestStop(route, pos);

  // On the first location fix, open on the stop closest to the rider.
  const placed = useRef(false);
  useEffect(() => {
    if (!pos || placed.current) return;
    placed.current = true;
    if (nearest) setSelected(nearest.stop.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pos]);

  const toggleFav = (id) => setFavs((f) => ({ ...f, [id]: !f[id] }));
  const changeRoute = (id) => {
    const next = getRoute(id);
    setRouteId(id);
    setSelected((nearestStop(next, pos)?.stop ?? next.stops[0]).id);
  };
  const openStop = (rId, stopId) => {
    setRouteId(rId);
    setSelected(stopId);
    setScreen('map');
  };

  return (
    <div className="phone">
      {screen === 'map' ? (
        <MapScreen
          route={route}
          selected={selected}
          userPos={pos}
          nearestId={nearest?.stop.id}
          farFromRoute={locStatus === 'granted' && !nearest}
          onSelect={setSelected}
          onChangeRoute={changeRoute}
          favs={favs}
          onToggleFav={toggleFav}
          onOpenStops={() => setScreen('stops')}
        />
      ) : (
        <StopsScreen
          routes={routes}
          route={route}
          onChangeRoute={changeRoute}
          favs={favs}
          onToggleFav={toggleFav}
          onBack={() => setScreen('map')}
          onOpenStop={openStop}
        />
      )}
    </div>
  );
}
