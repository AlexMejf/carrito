// Motor de Mapa 3D (MapLibre GL JS + MapTiler + TinyGPS++)
(() => {
  const { state, saveConfig } = window.RoverApp.config;
  const { getExternalMapStyleUrl } = window.RoverApp.api;
  const { setTargetPoint, updateDistanceBadge, updateAxisLabels } = window.RoverApp.gotoGps;
  const { fetchWeatherForLocation } = window.RoverApp.weather;

  let map = null;
  let roverMarker = null;
  let roverTrail = [];
  let sdLogTrail = [];
  let is3DEnabled = true;
  let isFollowRover = true;

  const el = {};

  function getStyleUrl() {
    const key = (state.config.maptilerKey || '').trim();
    const styleId = key ? (state.config.mapStyle || 'streets-v2') : 'liberty';
    return getExternalMapStyleUrl(styleId, key);
  }

  function buildLineGeoJSON(coords) {
    return {
      type: 'Feature',
      geometry: { type: 'LineString', coordinates: coords }
    };
  }

  function buildGuidanceGeoJSON() {
    const coords = (state.roverLngLat && state.targetLngLat)
      ? [state.roverLngLat, state.targetLngLat]
      : [];
    return buildLineGeoJSON(coords);
  }

  function setup3DLayers() {
    if (!map || !map.isStyleLoaded()) return;

    const key = (state.config.maptilerKey || '').trim();
    const styleObj = map.getStyle() || {};
    const layers = styleObj.layers || [];
    const sources = styleObj.sources || {};

    // 1. Terreno 3D MapTiler DEM
    if (key && is3DEnabled) {
      try {
        if (!map.getSource('maptiler-terrain')) {
          map.addSource('maptiler-terrain', {
            type: 'raster-dem',
            url: `https://api.maptiler.com/tiles/terrain-rgb-v2/tiles.json?key=${encodeURIComponent(key)}`,
            tileSize: 512,
            maxzoom: 14
          });
        }
        map.setTerrain({ source: 'maptiler-terrain', exaggeration: 1.4 });
      } catch (err) {
        console.warn('No se pudo activar terreno 3D MapTiler:', err);
      }
    } else {
      try { map.setTerrain(null); } catch (_) {}
    }

    // 2. Edificios 3D (fill-extrusion) si el estilo no los incluye
    const hasExtrusion = layers.some((l) => l.type === 'fill-extrusion');
    if (!hasExtrusion && !map.getLayer('rover-3d-buildings')) {
      const vectorSrc = sources.maptiler_planet
        ? 'maptiler_planet'
        : (sources.openmaptiles ? 'openmaptiles' : null);

      if (vectorSrc) {
        const labelLayer = layers.find((l) => l.type === 'symbol' && l.layout && l.layout['text-field']);
        try {
          map.addLayer({
            id: 'rover-3d-buildings',
            source: vectorSrc,
            'source-layer': 'building',
            type: 'fill-extrusion',
            minzoom: 14,
            paint: {
              'fill-extrusion-color': [
                'interpolate', ['linear'],
                ['coalesce', ['get', 'render_height'], ['get', 'height'], 12],
                0, '#e2e8f0', 40, '#cbd5e1', 120, '#94a3b8'
              ],
              'fill-extrusion-height': [
                'interpolate', ['linear'], ['zoom'],
                14, 0,
                14.5, ['coalesce', ['get', 'render_height'], ['get', 'height'], 12]
              ],
              'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], ['get', 'min_height'], 0],
              'fill-extrusion-opacity': 0.84
            }
          }, labelLayer ? labelLayer.id : undefined);
        } catch (err) {
          console.warn('Error agregando edificios 3D:', err);
        }
      }
    }

    // 3. Ruta recorrida por el rover
    if (!map.getSource('rover-trail')) {
      map.addSource('rover-trail', { type: 'geojson', data: buildLineGeoJSON(roverTrail) });
      map.addLayer({
        id: 'rover-trail-line',
        type: 'line',
        source: 'rover-trail',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': '#4f46e5', 'line-width': 4, 'line-opacity': 0.85 }
      });
    }

    // 4. Línea guía hacia el punto GotoGPS
    if (!map.getSource('goto-line')) {
      map.addSource('goto-line', { type: 'geojson', data: buildGuidanceGeoJSON() });
      map.addLayer({
        id: 'goto-line-layer',
        type: 'line',
        source: 'goto-line',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: {
          'line-color': '#e11d48',
          'line-width': 3,
          'line-dasharray': [2, 2],
          'line-opacity': 0.92
        }
      });
    }

    // 5. Ruta importada desde archivo LOG de microSD
    if (!map.getSource('sd-log-trail')) {
      map.addSource('sd-log-trail', { type: 'geojson', data: buildLineGeoJSON(sdLogTrail) });
      map.addLayer({
        id: 'sd-log-trail-line',
        type: 'line',
        source: 'sd-log-trail',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: {
          'line-color': '#f59e0b',
          'line-width': 4,
          'line-opacity': 0.92
        }
      });
    }
  }

  function createRoverMarkerEl() {
    const wrap = document.createElement('div');
    wrap.className = 'rover-marker-wrap';
    wrap.innerHTML = `
      <div class="rover-marker-pulse"></div>
      <div class="rover-marker-arrow">
        <span class="w-3 h-3 rounded-full bg-white block"></span>
      </div>
    `;
    return wrap;
  }

  function getMap() {
    return map;
  }

  function refreshGuidanceLine() {
    if (map && map.getSource('goto-line')) {
      map.getSource('goto-line').setData(buildGuidanceGeoJSON());
    }
  }

  function updateRoverPosition(lngLat) {
    state.roverLngLat = lngLat;
    if (!map) return;

    const last = roverTrail[roverTrail.length - 1];
    if (!last || Math.hypot(last[0] - lngLat[0], last[1] - lngLat[1]) > 0.00001) {
      roverTrail.push(lngLat);
      if (roverTrail.length > 500) roverTrail.shift();
    }

    if (!roverMarker) {
      roverMarker = new maplibregl.Marker({ element: createRoverMarkerEl(), anchor: 'center' })
        .setLngLat(lngLat)
        .addTo(map);
    } else {
      roverMarker.setLngLat(lngLat);
    }

    if (map.getSource('rover-trail')) {
      map.getSource('rover-trail').setData(buildLineGeoJSON(roverTrail));
    }
    refreshGuidanceLine();
    updateDistanceBadge();
    fetchWeatherForLocation(lngLat, { sourceLabel: 'GPS Rover' });

    if (isFollowRover) {
      map.easeTo({
        center: lngLat,
        zoom: Math.max(map.getZoom(), 16.5),
        pitch: is3DEnabled ? 60 : 0,
        duration: 600
      });
    }
  }

  function updateMapProviderUI() {
    const hasKey = Boolean((state.config.maptilerKey || '').trim());
    el.styleSelect.value = state.config.mapStyle || 'streets-v2';
    el.styleSelect.disabled = !hasKey;
    el.styleSelect.classList.toggle('opacity-50', !hasKey);
    el.maptilerBtn.classList.toggle('hidden', hasKey);
    updateAxisLabels();
  }

  function reloadMapStyle() {
    updateMapProviderUI();
    if (map) map.setStyle(getStyleUrl());
  }

  function resizeMap() {
    if (map) setTimeout(() => map.resize(), 100);
  }

  function init3DMap({ onOpenConfig } = {}) {
    el.styleSelect = document.getElementById('map-style-select');
    el.btn3d = document.getElementById('btn-map-3d');
    el.btnFollow = document.getElementById('btn-map-follow');
    el.btnMyLoc = document.getElementById('btn-map-my-loc');
    el.btnClearTrail = document.getElementById('btn-map-clear-trail');
    el.maptilerBtn = document.getElementById('btn-open-maptiler-cfg');

    updateMapProviderUI();

    if (typeof maplibregl !== 'undefined') {
      map = new maplibregl.Map({
        container: 'map-3d',
        style: getStyleUrl(),
        center: [-99.1332, 19.4326],
        zoom: 15.8,
        pitch: 60,
        bearing: -15,
        antialias: true
      });

      map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'bottom-right');
      map.addControl(new maplibregl.ScaleControl({ maxWidth: 90, unit: 'metric' }), 'bottom-left');

      map.on('style.load', setup3DLayers);
      map.on('styleimagemissing', (e) => {
        if (e.id && !map.hasImage(e.id)) {
          map.addImage(e.id, { width: 1, height: 1, data: new Uint8Array([0, 0, 0, 0]) });
        }
      });
      map.on('click', (e) => setTargetPoint([e.lngLat.lng, e.lngLat.lat], true));

      // Clima inicial en el centro del mapa hasta recibir el primer fix GPS del rover
      fetchWeatherForLocation([-99.1332, 19.4326], { force: true, sourceLabel: 'Zona Mapa' });
    }

    el.maptilerBtn.addEventListener('click', () => {
      if (onOpenConfig) onOpenConfig();
    });

    el.styleSelect.addEventListener('change', (e) => {
      saveConfig({ mapStyle: e.target.value });
      reloadMapStyle();
    });

    el.btn3d.addEventListener('click', () => {
      is3DEnabled = !is3DEnabled;
      el.btn3d.textContent = is3DEnabled ? '3D' : '2D';
      el.btn3d.classList.toggle('bg-indigo-600', is3DEnabled);
      el.btn3d.classList.toggle('text-white', is3DEnabled);
      el.btn3d.classList.toggle('bg-white/95', !is3DEnabled);
      el.btn3d.classList.toggle('text-slate-700', !is3DEnabled);
      if (map) {
        map.easeTo({ pitch: is3DEnabled ? 60 : 0, duration: 500 });
        setup3DLayers();
      }
    });

    el.btnFollow.addEventListener('click', () => {
      isFollowRover = !isFollowRover;
      el.btnFollow.classList.toggle('bg-emerald-600', isFollowRover);
      el.btnFollow.classList.toggle('text-white', isFollowRover);
      el.btnFollow.classList.toggle('bg-white/95', !isFollowRover);
      el.btnFollow.classList.toggle('text-slate-700', !isFollowRover);
      if (isFollowRover && state.roverLngLat && map) {
        map.easeTo({ center: state.roverLngLat, zoom: Math.max(map.getZoom(), 16.5), duration: 600 });
      }
    });

    el.btnMyLoc.addEventListener('click', () => {
      if (!navigator.geolocation || !map) return;
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const coords = [pos.coords.longitude, pos.coords.latitude];
          map.flyTo({
            center: coords,
            zoom: 16.5,
            pitch: is3DEnabled ? 60 : 0,
            duration: 1000
          });
          if (!state.roverLngLat) {
            fetchWeatherForLocation(coords, { force: true, sourceLabel: 'Mi Ubicación' });
          }
        },
        () => {},
        { enableHighAccuracy: true, timeout: 6000 }
      );
    });

    el.btnClearTrail.addEventListener('click', () => {
      roverTrail = state.roverLngLat ? [state.roverLngLat] : [];
      if (map && map.getSource('rover-trail')) {
        map.getSource('rover-trail').setData(buildLineGeoJSON(roverTrail));
      }
    });
  }

  function plotExternalTrail(coordsList = []) {
    sdLogTrail = Array.isArray(coordsList) ? coordsList : [];
    if (!map) return;

    if (map.getSource('sd-log-trail')) {
      map.getSource('sd-log-trail').setData(buildLineGeoJSON(sdLogTrail));
    }

    if (sdLogTrail.length === 1) {
      map.flyTo({ center: sdLogTrail[0], zoom: 17, duration: 800 });
    } else if (sdLogTrail.length > 1) {
      const bounds = sdLogTrail.reduce(
        (b, coord) => b.extend(coord),
        new maplibregl.LngLatBounds(sdLogTrail[0], sdLogTrail[0])
      );
      map.fitBounds(bounds, { padding: 80, maxZoom: 18, duration: 900 });
    }
  }

  function clearExternalTrail() {
    sdLogTrail = [];
    if (map && map.getSource('sd-log-trail')) {
      map.getSource('sd-log-trail').setData(buildLineGeoJSON([]));
    }
  }

  window.RoverApp.map3d = {
    init3DMap,
    getMap,
    refreshGuidanceLine,
    updateRoverPosition,
    updateMapProviderUI,
    reloadMapStyle,
    resizeMap,
    plotExternalTrail,
    clearExternalTrail
  };
})();
