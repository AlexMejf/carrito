// Configuración persistente, estado global y utilidades geográficas
(() => {
  const STORAGE_KEY = 'rover_mqtt_cfg_v2';
  const isHttpsPage = window.location.protocol === 'https:';

  // El ESP32 usa test.mosquitto.org:1883 (TCP). En navegador se usa el mismo broker
  // vía WebSockets (8081 WSS en HTTPS / 8080 WS en HTTP) compartiendo los mismos tópicos.
  const defaultConfig = {
    protocol: isHttpsPage ? 'wss' : 'ws',
    host: 'test.mosquitto.org',
    port: isHttpsPage ? '8081' : '8080',
    path: '',
    topicState: '/carrito/estado',
    topicData: '/carrito/datos',
    topicTelemetry: 'carrit/web',
    maptilerKey: '9Z2Zi8slJcAEJMfgDVoT',
    mapStyle: 'streets-v2',
    coordOrder: 'lat-lng' // 'lat-lng' => x=Lat, y=Lng | 'lng-lat' => x=Lng, y=Lat
  };

  function sanitizeBrokerConfig(cfg) {
    const out = { ...cfg };
    const host = (out.host || '').trim().toLowerCase();

    // En páginas HTTPS el navegador bloquea ws:// (Mixed Content)
    if (isHttpsPage && out.protocol !== 'wss') {
      out.protocol = 'wss';
    }

    // Corrección automática de puertos TCP/WS conocidos hacia WSS en HTTPS
    if (out.protocol === 'wss') {
      if (host === 'broker.emqx.io' && (out.port === '8083' || out.port === '1883')) {
        out.port = '8084';
        if (!out.path) out.path = '/mqtt';
      } else if (host === 'test.mosquitto.org' && (out.port === '1883' || out.port === '8080')) {
        out.port = '8081';
        if (out.path === '/mqtt') out.path = '';
      }
    } else if (host === 'test.mosquitto.org' && out.port === '1883') {
      out.port = '8080';
      if (out.path === '/mqtt') out.path = '';
    }

    return out;
  }

  function loadConfig() {
    try {
      const raw = JSON.parse(localStorage.getItem(STORAGE_KEY)) || {};
      const merged = { ...defaultConfig, ...raw };
      if (!merged.maptilerKey) merged.maptilerKey = defaultConfig.maptilerKey;
      if (!merged.topicState || merged.topicState === '/carrito/gateway/state') {
        merged.topicState = defaultConfig.topicState;
      }
      if (!merged.topicData) merged.topicData = defaultConfig.topicData;
      if (!merged.topicTelemetry) merged.topicTelemetry = defaultConfig.topicTelemetry;
      return sanitizeBrokerConfig(merged);
    } catch (_) {
      return sanitizeBrokerConfig(defaultConfig);
    }
  }

  const state = {
    config: loadConfig(),
    isBrokerConnected: false,
    isCarOnline: false,
    activeKey: null,
    activePointerCmd: null,
    currentPower: 128,
    previousNonTurboPower: 128,
    isTurboActive: false,
    isGotoGPSActive: false,
    hasSensorWeather: false,
    roverLngLat: null,
    roverHeading: 0,
    targetLngLat: null
  };

  function saveConfig(partial) {
    state.config = sanitizeBrokerConfig({ ...state.config, ...partial });
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state.config));
    } catch (_) {}
    return state.config;
  }

  function clamp(val, min, max) {
    return Math.max(min, Math.min(max, val));
  }

  function toBinaryFlag(val) {
    if (typeof val === 'boolean') return val ? 1 : 0;
    if (typeof val === 'number') return val ? 1 : 0;
    if (typeof val === 'string') {
      const clean = val.trim().toLowerCase();
      return (clean === '1' || clean === 'true' || clean === 'si' || clean === 'yes') ? 1 : 0;
    }
    return 0;
  }

  function degreesToCardinal(deg) {
    const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'];
    const normalized = ((Number(deg) % 360) + 360) % 360;
    return dirs[Math.round(normalized / 45) % 8];
  }

  function xyToLngLat(x, y) {
    const nx = Number(x);
    const ny = Number(y);
    if (!Number.isFinite(nx) || !Number.isFinite(ny)) return null;
    if (nx === 0 && ny === 0) return null; // TinyGPS++ sin fix satelital

    let lat, lng;
    if (state.config.coordOrder === 'lng-lat') {
      lng = nx;
      lat = ny;
    } else {
      lat = nx;
      lng = ny;
    }

    // Autocorrección defensiva si lat supera [-90, 90]
    if (Math.abs(lat) > 90 && Math.abs(lng) <= 90) {
      const tmp = lat;
      lat = lng;
      lng = tmp;
    }

    if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
    return [lng, lat];
  }

  function lngLatToXY(lng, lat) {
    const fLng = Number(lng.toFixed(6));
    const fLat = Number(lat.toFixed(6));
    return state.config.coordOrder === 'lng-lat'
      ? { x: fLng, y: fLat }
      : { x: fLat, y: fLng };
  }

  function haversineMeters([lng1, lat1], [lng2, lat2]) {
    const R = 6371000;
    const toRad = (d) => (d * Math.PI) / 180;
    const dLat = toRad(lat2 - lat1);
    const dLng = toRad(lng2 - lng1);
    const a =
      Math.sin(dLat / 2) ** 2 +
      Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  function formatDistance(meters) {
    if (!Number.isFinite(meters)) return '--';
    return meters >= 1000
      ? `${(meters / 1000).toFixed(2)} km`
      : `${Math.round(meters)} m`;
  }

  window.RoverApp = window.RoverApp || {};
  window.RoverApp.config = {
    defaultConfig,
    state,
    saveConfig,
    clamp,
    toBinaryFlag,
    degreesToCardinal,
    xyToLngLat,
    lngLatToXY,
    haversineMeters,
    formatDistance
  };
})();
