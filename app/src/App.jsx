import { useState } from 'react';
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

  const toggleFav = (id) => setFavs((f) => ({ ...f, [id]: !f[id] }));
  const changeRoute = (id) => {
    setRouteId(id);
    setSelected(getRoute(id).stops[0].id);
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
