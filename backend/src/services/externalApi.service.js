// Servicio Proxy para APIs externas (Open-Meteo, MapTiler, OpenFreeMap)
// Centraliza las peticiones salientes para que el frontend solo consuma nuestra API.
const env = require('../config/env');

// Caché ligera en memoria para evitar llamadas repetitivas a Open-Meteo
const weatherCache = new Map();
const WEATHER_CACHE_TTL_MS = 3 * 60 * 1000; // 3 minutos

async function fetchWeather(lat, lng) {
  const nLat = Number(lat);
  const nLng = Number(lng);
  if (!Number.isFinite(nLat) || !Number.isFinite(nLng)) {
    const err = new Error('Parámetros lat y lng inválidos');
    err.status = 400;
    throw err;
  }

  const cacheKey = `${nLat.toFixed(3)},${nLng.toFixed(3)}`;
  const cached = weatherCache.get(cacheKey);
  if (cached && Date.now() - cached.ts < WEATHER_CACHE_TTL_MS) {
    return { ...cached.data, cached: true };
  }

  const url = `${env.external.openMeteoUrl}?latitude=${nLat.toFixed(5)}&longitude=${nLng.toFixed(5)}&current=temperature_2m,relative_humidity_2m,surface_pressure,weather_code`;

  const response = await fetch(url, {
    headers: { 'Accept': 'application/json' },
    signal: AbortSignal.timeout(8000)
  });

  if (!response.ok) {
    const err = new Error(`Error consultando Open-Meteo (HTTP ${response.status})`);
    err.status = 502;
    throw err;
  }

  const data = await response.json();
  weatherCache.set(cacheKey, { ts: Date.now(), data });
  return { ...data, cached: false };
}

async function fetchMapStyle(styleId = 'streets-v2', apiKey = '') {
  const allowedStyles = new Set(['streets-v2', 'hybrid', 'outdoor-v2', 'streets-v2-dark', 'liberty']);
  const safeStyle = allowedStyles.has(styleId) ? styleId : 'streets-v2';
  const key = (apiKey || env.external.defaultMaptilerKey || '').trim();

  const targetUrl = (key && safeStyle !== 'liberty')
    ? `${env.external.maptilerBaseUrl}/maps/${safeStyle}/style.json?key=${encodeURIComponent(key)}`
    : env.external.openFreeMapStyleUrl;

  const response = await fetch(targetUrl, {
    headers: { 'Accept': 'application/json' },
    signal: AbortSignal.timeout(10000)
  });

  if (!response.ok) {
    const err = new Error(`Error obteniendo estilo de mapa (HTTP ${response.status})`);
    err.status = 502;
    throw err;
  }

  return response.json();
}

module.exports = {
  fetchWeather,
  fetchMapStyle
};
