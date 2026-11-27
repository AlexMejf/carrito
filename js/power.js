// Sistema interactivo de potencia (0-255), Range Bar degradado, Modo Turbo y Aura Dinámica
(() => {
  const { state, clamp } = window.RoverApp.config;
  const { sendManualDirection } = window.RoverApp.mqtt;
  const { updateLastTxPreview } = window.RoverApp.telemetry;

  let lastSpeedPublishTs = 0;
  const el = {};

  function getPowerTier(val) {
    if (val <= 0) {
      return {
        name: 'STANDBY',
        primary: '#64748b',
        secondary: '#94a3b8',
        rgb: '100, 116, 139',
        intensity: 0.08,
        spread: 10,
        isTurbo: false,
        isSport: false,
        iconPath: 'M10 9v6m4-6v6m7-3a9 9 0 11-18 0 9 9 0 0118 0z'
      };
    }
    if (val <= 85) {
      const r = val / 85;
      return {
        name: 'ECO · SIGILO',
        primary: '#0ea5e9',
        secondary: '#38bdf8',
        rgb: '14, 165, 233',
        intensity: 0.16 + r * 0.16,
        spread: 14 + r * 10,
        isTurbo: false,
        isSport: false,
        iconPath: 'M5 3v4M3 5h4M6 17v4m-2-2h4m5-16l2.286 6.857L21 12l-5.714 2.143L13 21l-2.286-6.857L5 12l5.714-2.143L13 3z'
      };
    }
    if (val <= 165) {
      const r = (val - 85) / 80;
      return {
        name: 'NORMAL · CRUCERO',
        primary: '#10b981',
        secondary: '#34d399',
        rgb: '16, 185, 129',
        intensity: 0.28 + r * 0.18,
        spread: 20 + r * 12,
        isTurbo: false,
        isSport: false,
        iconPath: 'M13 10V3L4 14h7v7l9-11h-7z'
      };
    }
    if (val <= 229) {
      const r = (val - 165) / 64;
      return {
        name: 'SPORT · ALTA POTENCIA',
        primary: '#f59e0b',
        secondary: '#f97316',
        rgb: '245, 158, 11',
        intensity: 0.44 + r * 0.22,
        spread: 28 + r * 14,
        isTurbo: false,
        isSport: true,
        iconPath: 'M17.657 18.657A8 8 0 016.343 7.343S7 9 9 10c0-2 .5-5 2.986-7C14 5 16.09 5.777 17.656 7.343A7.975 7.975 0 0120 13a7.975 7.975 0 01-2.343 5.657z'
      };
    }
    const r = (val - 229) / 26;
    return {
      name: 'MODO TURBO ⚡',
      primary: '#ef4444',
      secondary: '#d946ef',
      rgb: '239, 68, 68',
      intensity: 0.68 + r * 0.28,
      spread: 40 + r * 18,
      isTurbo: true,
      isSport: false,
      iconPath: 'M13 2L3 14h7l-1 8 10-12h-7l1-8z'
    };
  }

  function applyPowerUI(value, { publishIfMoving = false, forcePublish = false } = {}) {
    const v = Math.round(clamp(Number(value) || 0, 0, 255));
    state.currentPower = v;
    el.slider.value = String(v);

    const pct = Math.round((v / 255) * 100);
    const tier = getPowerTier(v);
    state.isTurboActive = tier.isTurbo;

    if (!tier.isTurbo && v > 0) {
      state.previousNonTurboPower = v;
    }

    const root = document.documentElement;
    root.style.setProperty('--aura-primary', tier.primary);
    root.style.setProperty('--aura-secondary', tier.secondary);
    root.style.setProperty('--aura-rgb', tier.rgb);
    root.style.setProperty('--aura-intensity', tier.intensity.toFixed(2));
    root.style.setProperty('--aura-spread', `${Math.round(tier.spread)}px`);
    root.style.setProperty('--power-pct', `${pct}%`);

    el.valueNum.textContent = String(v);
    el.valuePct.textContent = `${pct}% PWM`;
    el.tierLabel.textContent = tier.name;
    el.tierLabel.style.color = tier.primary;

    el.iconWrap.style.background = tier.isTurbo
      ? 'linear-gradient(135deg, #f97316, #ef4444, #d946ef)'
      : tier.primary;
    el.iconSvg.innerHTML = `<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.2" d="${tier.iconPath}"></path>`;

    el.auraOverlay.classList.toggle('aura-turbo-frame', tier.isTurbo);
    el.console.classList.toggle('aura-turbo-console', tier.isTurbo);
    el.console.classList.toggle('aura-sport-console', tier.isSport);
    el.slider.classList.toggle('turbo-slider-glow', tier.isTurbo);
    el.iconWrap.classList.toggle('turbo-icon-active', tier.isTurbo);

    if (tier.isTurbo) {
      el.btnTurbo.className = 'w-full py-2.5 px-4 rounded-xl font-black text-xs sm:text-sm uppercase tracking-wider border-2 border-red-500 text-white active:scale-95 transition-all flex items-center justify-center gap-2 shadow-lg';
      el.btnTurbo.style.background = 'linear-gradient(90deg, #f97316, #ef4444, #d946ef)';
      el.btnTurbo.style.boxShadow = '0 0 24px rgba(239, 68, 68, 0.65)';
      el.btnTurboIcon.classList.add('turbo-icon-active');
      el.btnTurboText.textContent = v === 255
        ? 'TURBO AL MÁXIMO (255) · DESACTIVAR'
        : `MODO TURBO ACTIVO (${v}) · DESACTIVAR`;
    } else {
      el.btnTurbo.style.background = '';
      el.btnTurbo.style.boxShadow = '';
      el.btnTurbo.className = 'w-full py-2.5 px-4 rounded-xl font-black text-xs sm:text-sm uppercase tracking-wider border-2 border-slate-200 bg-slate-50 text-slate-700 hover:border-rose-400 hover:text-rose-600 active:scale-95 transition-all flex items-center justify-center gap-2';
      el.btnTurboIcon.classList.remove('turbo-icon-active');
      el.btnTurboText.textContent = 'Activar Modo Turbo (255)';
    }

    const currentCmd = state.activeKey || state.activePointerCmd || 'stop';
    const now = Date.now();
    if (forcePublish || (publishIfMoving && currentCmd !== 'stop' && (now - lastSpeedPublishTs) > 85)) {
      lastSpeedPublishTs = now;
      sendManualDirection(currentCmd);
    } else {
      updateLastTxPreview(JSON.stringify({
        velocidad: state.currentPower,
        goto: currentCmd,
        is_gotoGPS: state.isGotoGPSActive ? 1 : 0
      }));
    }
  }

  function toggleTurbo() {
    const currentCmd = state.activeKey || state.activePointerCmd || 'stop';
    if (state.isTurboActive) {
      const fallback = (state.previousNonTurboPower > 0 && state.previousNonTurboPower < 230)
        ? state.previousNonTurboPower
        : 128;
      applyPowerUI(fallback, { forcePublish: currentCmd !== 'stop' });
    } else {
      if (state.currentPower > 0 && state.currentPower < 230) {
        state.previousNonTurboPower = state.currentPower;
      }
      applyPowerUI(255, { forcePublish: currentCmd !== 'stop' });
    }
  }

  function initPowerControls() {
    el.auraOverlay = document.getElementById('control-aura-overlay');
    el.console = document.getElementById('power-console');
    el.iconWrap = document.getElementById('power-icon-wrap');
    el.iconSvg = document.getElementById('power-icon-svg');
    el.tierLabel = document.getElementById('power-tier-label');
    el.valueNum = document.getElementById('power-value-num');
    el.valuePct = document.getElementById('power-value-pct');
    el.slider = document.getElementById('power-slider');
    el.btnTurbo = document.getElementById('btn-turbo');
    el.btnTurboIcon = document.getElementById('btn-turbo-icon');
    el.btnTurboText = document.getElementById('btn-turbo-text');

    el.slider.addEventListener('input', (e) => {
      applyPowerUI(e.target.value, { publishIfMoving: true });
    });

    el.slider.addEventListener('change', (e) => {
      const currentCmd = state.activeKey || state.activePointerCmd || 'stop';
      applyPowerUI(e.target.value, { forcePublish: currentCmd !== 'stop' });
    });

    document.querySelectorAll('.power-preset-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const val = Number(btn.getAttribute('data-preset'));
        const currentCmd = state.activeKey || state.activePointerCmd || 'stop';
        applyPowerUI(val, { forcePublish: currentCmd !== 'stop' });
      });
    });

    el.btnTurbo.addEventListener('click', toggleTurbo);
    applyPowerUI(state.currentPower);
  }

  window.RoverApp.power = {
    initPowerControls,
    applyPowerUI,
    toggleTurbo
  };
})();
