// Configuración persistente, estado global y utilidades geográficas
(() => {
  const STORAGE_KEY = 'rover_mqtt_cfg_v3';

  function getDefaultApiBaseUrl() {
    const host = window.location.hostname || 'localhost';
    const proto = window.location.protocol === 'https:' ? 'https:' : 'http:';
    return `${proto}//${host}:3000/api`;
  }

  // El Backend se conecta al broker MQTT por TCP (puerto 1883 por defecto)
  // y expone toda la comunicación al Frontend mediante API REST + SSE.
  const defaultConfig = {
    apiBaseUrl: getDefaultApiBaseUrl(),
    protocol: 'mqtt',
    host: 'test.mosquitto.org',
    port: '1883',
    path: '',
    topicState: '/carrito/estado',
    topicData: '/carrito/datos',
    topicTelemetry: 'carrito/web',
    maptilerKey: '9Z2Zi8slJcAEJMfgDVoT',
    mapStyle: 'streets-v2',
    coordOrder: 'lat-lng' // 'lat-lng' => x=Lat, y=Lng | 'lng-lat' => x=Lng, y=Lat
  };

  function loadConfig() {
    try {
      const raw = JSON.parse(localStorage.getItem(STORAGE_KEY)) || {};
      const merged = { ...defaultConfig, ...raw };
      if (!merged.apiBaseUrl) merged.apiBaseUrl = defaultConfig.apiBaseUrl;
      if (!merged.maptilerKey) merged.maptilerKey = defaultConfig.maptilerKey;
      if (!merged.topicState) merged.topicState = defaultConfig.topicState;
      if (!merged.topicData) merged.topicData = defaultConfig.topicData;
      if (!merged.topicTelemetry) merged.topicTelemetry = defaultConfig.topicTelemetry;
      return merged;
    } catch (_) {
      return { ...defaultConfig };
    }
  }

  const state = {
    config: loadConfig(),
    isApiConnected: false,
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
    targetLngLat: null
  };

  function saveConfig(partial) {
    state.config = { ...state.config, ...partial };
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
      return (clean === '1' || clean === 'true' || clean === 'si' || clean === 'sí' || clean === 'yes') ? 1 : 0;
    }
    return 0;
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
    xyToLngLat,
    lngLatToXY,
    haversineMeters,
    formatDistance
  };
})();
