// Cliente centralizado hacia la API Backend (todas las comunicaciones pasan por el Backend)HJ
(() => {
  const { state } = window.RoverApp.config;

  function getApiBaseUrl() {
    const configured = (state.config.apiBaseUrl || '').trim().replace(/\/+$/, '');
    if (configured) return configured;
    const host = window.location.hostname || 'localhost';
    const proto = window.location.protocol === 'https:' ? 'https:' : 'http:';
    return `${proto}//${host}:3000/api`;
  }

  async function apiFetch(endpoint, options = {}) {
    const base = getApiBaseUrl();
    const url = `${base}${endpoint.startsWith('/') ? endpoint : `/${endpoint}`}`;
    const res = await fetch(url, {
      headers: {
        'Content-Type': 'application/json',
        ...(options.headers || {})
      },
      ...options
    });

    const contentType = res.headers.get('content-type') || '';
    const body = contentType.includes('application/json') ? await res.json() : await res.text();

    if (!res.ok) {
      const msg = (body && body.error) ? body.error : `Error HTTP ${res.status}`;
      throw new Error(msg);
    }
    return body;
  }

  // --- Rover & MQTT (vía Backend) ---
  function getRoverStatus() {
    return apiFetch('/rover/status');
  }

  function updateRoverConfig(config) {
    return apiFetch('/rover/config', {
      method: 'PUT',
      body: JSON.stringify(config)
    });
  }

  function sendRoverCommand(payload) {
    return apiFetch('/rover/command', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  }

  function openRoverStream({ onStatus, onTelemetry, onCommand, onError } = {}) {
    const url = `${getApiBaseUrl()}/rover/stream`;
    const eventSource = new EventSource(url);

    eventSource.addEventListener('status', (e) => {
      try {
        if (onStatus) onStatus(JSON.parse(e.data));
      } catch (_) {}
    });

    eventSource.addEventListener('telemetry', (e) => {
      try {
        if (onTelemetry) onTelemetry(JSON.parse(e.data));
      } catch (_) {}
    });

    eventSource.addEventListener('command', (e) => {
      try {
        if (onCommand) onCommand(JSON.parse(e.data));
      } catch (_) {}
    });

    eventSource.onerror = (err) => {
      if (onError) onError(err);
    };

    return eventSource;
  }

  // --- Telemetría en Base de Datos MySQL ---
  function getTelemetryLogs({ limit = 200, source = '', order = 'ASC' } = {}) {
    const params = new URLSearchParams();
    params.set('limit', String(limit));
    params.set('order', order);
    if (source) params.set('source', source);
    return apiFetch(`/telemetry?${params.toString()}`);
  }

  function getTelemetryStats({ source = '' } = {}) {
    const params = new URLSearchParams();
    if (source) params.set('source', source);
    const qs = params.toString();
    return apiFetch(`/telemetry/stats${qs ? `?${qs}` : ''}`);
  }

  function importSdLogs(records) {
    return apiFetch('/telemetry/import', {
      method: 'POST',
      body: JSON.stringify({ records })
    });
  }

  function clearTelemetryLogs({ source = '' } = {}) {
    const params = new URLSearchParams();
    if (source) params.set('source', source);
    const qs = params.toString();
    return apiFetch(`/telemetry${qs ? `?${qs}` : ''}`, { method: 'DELETE' });
  }

  // --- APIs Externas (Proxy del Backend) ---
  function getExternalWeather(lat, lng) {
    return apiFetch(`/external/weather?lat=${encodeURIComponent(lat)}&lng=${encodeURIComponent(lng)}`);
  }

  function getExternalMapStyleUrl(styleId, apiKey = '') {
    const safeStyle = encodeURIComponent(styleId || 'streets-v2');
    const keyQuery = apiKey ? `?key=${encodeURIComponent(apiKey)}` : '';
    return `${getApiBaseUrl()}/external/map-style/${safeStyle}${keyQuery}`;
  }

  window.RoverApp = window.RoverApp || {};
  window.RoverApp.api = {
    getApiBaseUrl,
    getRoverStatus,
    updateRoverConfig,
    sendRoverCommand,
    openRoverStream,
    getTelemetryLogs,
    getTelemetryStats,
    importSdLogs,
    clearTelemetryLogs,
    getExternalWeather,
    getExternalMapStyleUrl
  };
})();
