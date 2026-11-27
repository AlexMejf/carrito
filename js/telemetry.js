// Actualización de los HUD flotantes de telemetría (Mapa 3D y Modo Control)
(() => {
  const { state, clamp, toBinaryFlag, degreesToCardinal, xyToLngLat } = window.RoverApp.config;
  const el = {};

  function initTelemetryUI() {
    const ids = [
      'status-dot', 'status-text', 'ctrl-status-dot', 'ctrl-status-text',
      'hud-temp', 'hud-hum', 'hud-pres', 'hud-velocidad', 'hud-direccion',
      'hud-compass', 'hud-datetime', 'hud-modo', 'hud-rover-coords',
      'hud-pill-obstaculo', 'hud-dot-obstaculo', 'hud-val-obstaculo',
      'hud-pill-linea', 'hud-dot-linea', 'hud-val-linea',
      'hud-tx-preview', 'hud-telemetry-body', 'btn-toggle-hud', 'icon-toggle-hud',
      'ctrl-pill-obstaculo', 'ctrl-dot-obstaculo', 'ctrl-val-obstaculo',
      'ctrl-pill-linea', 'ctrl-dot-linea', 'ctrl-val-linea', 'ctrl-active-cmd'
    ];
    ids.forEach((id) => { el[id] = document.getElementById(id); });

    if (el['btn-toggle-hud'] && el['hud-telemetry-body']) {
      el['btn-toggle-hud'].addEventListener('click', () => {
        const hidden = el['hud-telemetry-body'].classList.toggle('hidden');
        if (el['icon-toggle-hud']) {
          el['icon-toggle-hud'].style.transform = hidden ? 'rotate(180deg)' : 'rotate(0deg)';
        }
      });
    }
  }

  function updateConnectionUI(customLabel = null) {
    const dotClasses = ['bg-emerald-500', 'bg-red-500', 'bg-amber-500'];
    el['status-dot'].classList.remove(...dotClasses);
    el['ctrl-status-dot'].classList.remove(...dotClasses);

    if (customLabel) {
      el['status-dot'].classList.add('bg-amber-500');
      el['ctrl-status-dot'].classList.add('bg-amber-500');
      el['status-text'].textContent = customLabel;
      el['ctrl-status-text'].textContent = customLabel.toUpperCase();
      return;
    }

    if (!state.isBrokerConnected) {
      el['status-dot'].classList.add('bg-red-500');
      el['ctrl-status-dot'].classList.add('bg-red-500');
      el['status-text'].textContent = 'Sin Broker';
      el['ctrl-status-text'].textContent = 'SIN BROKER';
    } else if (!state.isCarOnline) {
      el['status-dot'].classList.add('bg-amber-500');
      el['ctrl-status-dot'].classList.add('bg-amber-500');
      el['status-text'].textContent = 'Carro Offline';
      el['ctrl-status-text'].textContent = 'CARRO OFFLINE';
    } else {
      el['status-dot'].classList.add('bg-emerald-500');
      el['ctrl-status-dot'].classList.add('bg-emerald-500');
      el['status-text'].textContent = 'Conectado';
      el['ctrl-status-text'].textContent = 'ONLINE';
    }
  }

  function updateLastTxPreview(payloadStr) {
    if (el['ctrl-active-cmd']) el['ctrl-active-cmd'].textContent = payloadStr;
    if (el['hud-tx-preview']) el['hud-tx-preview'].textContent = payloadStr;
  }

  function updateObstacleUI(flag) {
    const detected = flag === 1;
    el['hud-val-obstaculo'].textContent = detected ? 'ALERTA (1)' : 'OK (0)';
    el['ctrl-val-obstaculo'].textContent = String(flag);

    if (detected) {
      el['hud-pill-obstaculo'].className = 'flex-1 flex items-center justify-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-red-600 text-white animate-pulse shadow-sm';
      el['hud-dot-obstaculo'].className = 'w-2 h-2 rounded-full bg-white';
      el['ctrl-pill-obstaculo'].className = 'flex items-center gap-1.5 bg-red-600 border border-red-700 text-white px-3 py-2 rounded-xl shadow-sm text-xs font-bold animate-pulse';
      el['ctrl-dot-obstaculo'].className = 'w-2 h-2 rounded-full bg-white';
    } else {
      el['hud-pill-obstaculo'].className = 'flex-1 flex items-center justify-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200';
      el['hud-dot-obstaculo'].className = 'w-2 h-2 rounded-full bg-emerald-500';
      el['ctrl-pill-obstaculo'].className = 'flex items-center gap-1.5 bg-white border border-slate-200 text-slate-600 px-3 py-2 rounded-xl shadow-sm text-xs font-bold';
      el['ctrl-dot-obstaculo'].className = 'w-2 h-2 rounded-full bg-emerald-500';
    }
  }

  function updateLineUI(flag) {
    const onLine = flag === 1;
    el['hud-val-linea'].textContent = onLine ? 'ACTIVA (1)' : 'NO (0)';
    el['ctrl-val-linea'].textContent = String(flag);

    if (onLine) {
      el['hud-pill-linea'].className = 'flex-1 flex items-center justify-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-indigo-600 text-white shadow-sm';
      el['hud-dot-linea'].className = 'w-2 h-2 rounded-full bg-white';
      el['ctrl-pill-linea'].className = 'hidden sm:flex items-center gap-1.5 bg-indigo-600 border border-indigo-700 text-white px-3 py-2 rounded-xl shadow-sm text-xs font-bold';
      el['ctrl-dot-linea'].className = 'w-2 h-2 rounded-full bg-white';
    } else {
      el['hud-pill-linea'].className = 'flex-1 flex items-center justify-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-slate-100 text-slate-600 border border-slate-200';
      el['hud-dot-linea'].className = 'w-2 h-2 rounded-full bg-slate-400';
      el['ctrl-pill-linea'].className = 'hidden sm:flex items-center gap-1.5 bg-white border border-slate-200 text-slate-600 px-3 py-2 rounded-xl shadow-sm text-xs font-bold';
      el['ctrl-dot-linea'].className = 'w-2 h-2 rounded-full bg-slate-400';
    }
  }

  function updateModeUI(modo) {
    const text = String(modo || '--').trim();
    const upper = text.toUpperCase();
    el['hud-modo'].textContent = text;
    el['hud-modo'].className = 'text-[11px] font-extrabold uppercase px-2 py-0.5 rounded-md';

    if (upper.includes('GPS') || upper.includes('AUTO')) {
      el['hud-modo'].classList.add('bg-rose-100', 'text-rose-700');
    } else if (upper.includes('LINE')) {
      el['hud-modo'].classList.add('bg-amber-100', 'text-amber-700');
    } else if (upper.includes('MANUAL')) {
      el['hud-modo'].classList.add('bg-indigo-100', 'text-indigo-700');
    } else {
      el['hud-modo'].classList.add('bg-slate-100', 'text-slate-700');
    }
  }

  function applyTelemetryData(data, { onPositionUpdate, onHeadingUpdate } = {}) {
    let receivedEnvSensor = false;
    if (data.temp !== undefined && data.temp !== null && data.temp !== '') {
      el['hud-temp'].textContent = `${data.temp}°C`;
      receivedEnvSensor = true;
    }
    if (data.hum !== undefined && data.hum !== null && data.hum !== '') {
      el['hud-hum'].textContent = `${data.hum}%`;
      receivedEnvSensor = true;
    }
    if (data.pres !== undefined && data.pres !== null && data.pres !== '') {
      el['hud-pres'].textContent = `${data.pres} hPa`;
      receivedEnvSensor = true;
    }
    if (receivedEnvSensor) {
      state.hasSensorWeather = true;
    }
    if (data.datetime !== undefined && data.datetime !== null) {
      el['hud-datetime'].textContent = String(data.datetime);
    }

    if (data.velocidad !== undefined) {
      const v = clamp(Number(data.velocidad) || 0, 0, 255);
      el['hud-velocidad'].textContent = `${Math.round(v)}`;
    }

    if (data.direccion !== undefined) {
      const deg = Number(data.direccion);
      if (Number.isFinite(deg)) {
        state.roverHeading = ((deg % 360) + 360) % 360;
        const rounded = Math.round(state.roverHeading);
        el['hud-direccion'].textContent = `${rounded}° ${degreesToCardinal(rounded)}`;
        el['hud-compass'].style.transform = `rotate(${state.roverHeading}deg)`;
        if (onHeadingUpdate) onHeadingUpdate(state.roverHeading);
      }
    }

    if (data.modo !== undefined) updateModeUI(data.modo);
    if (data.obstaculo !== undefined) updateObstacleUI(toBinaryFlag(data.obstaculo));
    if (data.linea !== undefined) updateLineUI(toBinaryFlag(data.linea));

    if (data.x !== undefined || data.y !== undefined) {
      const rx = data.x !== undefined ? data.x : '--';
      const ry = data.y !== undefined ? data.y : '--';
      el['hud-rover-coords'].textContent = `X: ${rx} · Y: ${ry}`;

      if (data.x !== undefined && data.y !== undefined) {
        const lngLat = xyToLngLat(data.x, data.y);
        if (lngLat && onPositionUpdate) {
          onPositionUpdate(lngLat, state.roverHeading);
        }
      }
    }
  }

  window.RoverApp.telemetry = {
    initTelemetryUI,
    updateConnectionUI,
    updateLastTxPreview,
    applyTelemetryData
  };
})();
