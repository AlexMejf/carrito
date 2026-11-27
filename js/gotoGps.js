// Dock flotante interactivo de navegación GotoGPS (is_gotoGPS: 1 / 0)
(() => {
  const {
    state,
    xyToLngLat,
    lngLatToXY,
    haversineMeters,
    formatDistance
  } = window.RoverApp.config;
  const { sendControlPayload } = window.RoverApp.mqtt;

  let targetMarker = null;
  let isManualPanelOpen = false;
  let mapApi = null;
  const el = {};

  function updateDistanceBadge() {
    if (!el.gotoDistWrap) return;
    if (state.roverLngLat && state.targetLngLat) {
      const dist = haversineMeters(state.roverLngLat, state.targetLngLat);
      el.gotoDist.textContent = formatDistance(dist);
      el.gotoDistWrap.classList.remove('hidden');
    } else {
      el.gotoDistWrap.classList.add('hidden');
    }
  }

  function refreshDockVisibility() {
    const showAction = Boolean(state.targetLngLat || isManualPanelOpen || state.isGotoGPSActive);
    el.dockIdle.classList.toggle('hidden', showAction);
    el.dockAction.classList.toggle('hidden', !showAction);
    updateDistanceBadge();
  }

  function updateAxisLabels() {
    if (!el.labelAxisX || !el.labelAxisY) return;
    el.labelAxisX.textContent = state.config.coordOrder === 'lng-lat' ? 'Lng' : 'Lat';
    el.labelAxisY.textContent = state.config.coordOrder === 'lng-lat' ? 'Lat' : 'Lng';
  }

  function setGotoVisualState(active, coordsLabel = '') {
    state.isGotoGPSActive = active;
    if (active) {
      el.gotoDot.className = 'w-2 h-2 rounded-full bg-rose-500 animate-pulse';
      el.gotoStatus.textContent = coordsLabel ? `Navegando → ${coordsLabel}` : 'Navegando (GPS: 1)';
      el.gotoStatus.className = 'text-xs font-bold text-rose-700 truncate';
    } else {
      el.gotoDot.className = 'w-2 h-2 rounded-full bg-slate-300';
      el.gotoStatus.textContent = 'Listo para enviar (GPS: 0)';
      el.gotoStatus.className = 'text-xs font-semibold text-slate-600 truncate';
    }
    refreshDockVisibility();
  }

  function setTargetPoint(lngLat, updateInputs = true) {
    state.targetLngLat = lngLat;

    if (updateInputs) {
      const xy = lngLatToXY(lngLat[0], lngLat[1]);
      el.gotoX.value = xy.x;
      el.gotoY.value = xy.y;
    }

    const map = mapApi ? mapApi.getMap() : null;
    if (map) {
      if (!targetMarker) {
        const pin = document.createElement('div');
        pin.className = 'target-marker-pin';
        targetMarker = new maplibregl.Marker({ element: pin, anchor: 'bottom' })
          .setLngLat(lngLat)
          .addTo(map);
      } else {
        targetMarker.setLngLat(lngLat);
      }
      mapApi.refreshGuidanceLine();
    }

    refreshDockVisibility();
  }

  function initGotoGPS(mapController) {
    mapApi = mapController;

    el.dockIdle = document.getElementById('goto-dock-idle');
    el.dockAction = document.getElementById('goto-dock-action');
    el.btnManualCoords = document.getElementById('btn-open-manual-gps');
    el.labelAxisX = document.getElementById('label-axis-x');
    el.labelAxisY = document.getElementById('label-axis-y');
    el.gotoX = document.getElementById('goto-x');
    el.gotoY = document.getElementById('goto-y');
    el.gotoDot = document.getElementById('goto-gps-dot');
    el.gotoStatus = document.getElementById('goto-gps-text');
    el.gotoDistWrap = document.getElementById('goto-dist-wrap');
    el.gotoDist = document.getElementById('goto-dist-val');
    el.btnSendGps = document.getElementById('btn-send-gps');
    el.btnCancelGps = document.getElementById('btn-cancel-gps');

    updateAxisLabels();

    el.btnManualCoords.addEventListener('click', () => {
      isManualPanelOpen = true;
      refreshDockVisibility();
      el.gotoX.focus();
    });

    const syncManualInputs = () => {
      if (el.gotoX.value === '' || el.gotoY.value === '') return;
      const lngLat = xyToLngLat(el.gotoX.value, el.gotoY.value);
      if (lngLat) {
        setTargetPoint(lngLat, false);
        const map = mapApi ? mapApi.getMap() : null;
        if (map) map.easeTo({ center: lngLat, duration: 500 });
      }
    };
    el.gotoX.addEventListener('change', syncManualInputs);
    el.gotoY.addEventListener('change', syncManualInputs);

    el.btnSendGps.addEventListener('click', () => {
      const xRaw = el.gotoX.value.trim();
      const yRaw = el.gotoY.value.trim();
      const xNum = Number(xRaw);
      const yNum = Number(yRaw);
      if (xRaw === '' || yRaw === '' || !Number.isFinite(xNum) || !Number.isFinite(yNum)) {
        el.gotoX.focus();
        return;
      }

      const lngLat = xyToLngLat(xNum, yNum);
      if (lngLat) setTargetPoint(lngLat, false);

      setGotoVisualState(true, `${xNum}, ${yNum}`);
      sendControlPayload({ goto: 'stop', isGotoGPS: 1, x: xNum, y: yNum });
    });

    el.btnCancelGps.addEventListener('click', () => {
      isManualPanelOpen = false;
      state.targetLngLat = null;
      if (targetMarker) {
        targetMarker.remove();
        targetMarker = null;
      }
      if (mapApi) mapApi.refreshGuidanceLine();
      setGotoVisualState(false);
      sendControlPayload({ goto: 'stop', isGotoGPS: 0 });
    });
  }

  window.RoverApp.gotoGps = {
    initGotoGPS,
    setTargetPoint,
    setGotoVisualState,
    updateDistanceBadge,
    updateAxisLabels
  };
})();
