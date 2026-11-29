// Módulo de Clima en tiempo real consultado a través del Proxy del Backend (/api/external/weather)
(() => {
  const { state, haversineMeters } = window.RoverApp.config;
  const { getExternalWeather } = window.RoverApp.api;

  const MIN_REFRESH_MS = 5 * 60 * 1000; // 5 minutos
  const MIN_MOVE_METERS = 500;          // 500 metros

  let lastFetchLngLat = null;
  let lastFetchTs = 0;
  let lastSourceLabel = '';
  let isFetching = false;

  function decodeWeatherCode(code) {
    const c = Number(code);
    if (c === 0) return { icon: '☀️', label: 'Despejado' };
    if (c >= 1 && c <= 2) return { icon: '⛅', label: 'Parc. nublado' };
    if (c === 3) return { icon: '☁️', label: 'Nublado' };
    if (c === 45 || c === 48) return { icon: '🌫️', label: 'Niebla' };
    if (c >= 51 && c <= 57) return { icon: '🌦️', label: 'Llovizna' };
    if ((c >= 61 && c <= 67) || (c >= 80 && c <= 82)) return { icon: '🌧️', label: 'Lluvia' };
    if ((c >= 71 && c <= 77) || c === 85 || c === 86) return { icon: '❄️', label: 'Nieve' };
    if (c >= 95 && c <= 99) return { icon: '⛈️', label: 'Tormenta' };
    return { icon: '🌤️', label: 'Clima' };
  }

  function renderWeather(current, sourceLabel) {
    const elTemp = document.getElementById('hud-temp');
    const elHum = document.getElementById('hud-hum');
    const elPres = document.getElementById('hud-pres');
    const elCond = document.getElementById('hud-weather-cond');

    if (!state.hasSensorWeather) {
      if (elTemp && current.temperature_2m !== undefined) {
        elTemp.textContent = `${Math.round(current.temperature_2m)}°C`;
      }
      if (elHum && current.relative_humidity_2m !== undefined) {
        elHum.textContent = `${Math.round(current.relative_humidity_2m)}%`;
      }
      if (elPres && current.surface_pressure !== undefined) {
        elPres.textContent = `${Math.round(current.surface_pressure)} hPa`;
      }
    }
    if (elCond && current.weather_code !== undefined) {
      const info = decodeWeatherCode(current.weather_code);
      elCond.textContent = `${info.icon} ${info.label} · ${sourceLabel}`;
      elCond.classList.remove('hidden');
    }
  }

  async function fetchWeatherForLocation(lngLat, { force = false, sourceLabel = 'GPS Rover' } = {}) {
    if (!lngLat || lngLat.length !== 2 || isFetching) return;
    const [lng, lat] = lngLat;
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;

    const now = Date.now();
    if (!force && lastFetchLngLat && lastSourceLabel === sourceLabel) {
      const elapsed = now - lastFetchTs;
      const moved = haversineMeters(lastFetchLngLat, lngLat);
      if (elapsed < MIN_REFRESH_MS && moved < MIN_MOVE_METERS) {
        return;
      }
    }

    isFetching = true;
    try {
      // Ahora la petición va a nuestra API Backend, que actúa como intermediario con Open-Meteo
      const res = await getExternalWeather(lat.toFixed(5), lng.toFixed(5));
      const weatherData = res && res.data ? res.data : res;
      if (weatherData && weatherData.current) {
        lastFetchLngLat = [lng, lat];
        lastFetchTs = Date.now();
        lastSourceLabel = sourceLabel;
        renderWeather(weatherData.current, sourceLabel);
      }
    } catch (err) {
      console.warn('No se pudo obtener clima vía API Backend:', err.message);
    } finally {
      isFetching = false;
    }
  }

  window.RoverApp.weather = {
    fetchWeatherForLocation
  };
})();
