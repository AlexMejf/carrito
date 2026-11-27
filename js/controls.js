// Controles táctiles, de teclado (WASD + Turbo + Potencia) y vista Fullscreen
(() => {
  const { state } = window.RoverApp.config;
  const { sendManualDirection } = window.RoverApp.mqtt;
  const { applyPowerUI, toggleTurbo } = window.RoverApp.power;

  const keyToCmd = { w: 'W', a: 'A', s: 'S', d: 'D' };

  function highlightButton(cmd, isActive) {
    const btn = document.querySelector(`.ctrl-btn[data-cmd="${cmd}"]`);
    if (!btn) return;
    const isForward = cmd === 'W';
    const activeBg = state.isTurboActive
      ? 'bg-red-600'
      : (isForward ? 'bg-emerald-600' : 'bg-indigo-600');
    const activeBorder = state.isTurboActive
      ? 'border-red-600'
      : (isForward ? 'border-emerald-600' : 'border-indigo-600');

    if (isActive) {
      btn.classList.add('scale-95', activeBg, 'text-white', activeBorder);
      btn.classList.remove('bg-white', 'text-slate-800', 'border-slate-200');
    } else {
      btn.classList.remove(
        'scale-95',
        'bg-indigo-600',
        'bg-emerald-600',
        'bg-red-600',
        'text-white',
        'border-indigo-600',
        'border-emerald-600',
        'border-red-600'
      );
      btn.classList.add('bg-white', 'text-slate-800', 'border-slate-200');
    }
  }

  function initDriveControls({ onExitControl } = {}) {
    const viewDashboard = document.getElementById('view-dashboard');
    const viewControl = document.getElementById('view-control');
    const btnEnter = document.getElementById('btn-enter-control');
    const btnExit = document.getElementById('btn-exit-control');

    document.querySelectorAll('.ctrl-btn').forEach((btn) => {
      const cmd = btn.getAttribute('data-cmd');

      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        btn.setPointerCapture(e.pointerId);
        state.activePointerCmd = cmd;
        highlightButton(cmd, true);
        sendManualDirection(cmd);
      });

      const stopHandler = (e) => {
        e.preventDefault();
        highlightButton(cmd, false);
        if (state.activePointerCmd === cmd) {
          state.activePointerCmd = null;
          sendManualDirection('stop');
        }
      };

      btn.addEventListener('pointerup', stopHandler);
      btn.addEventListener('pointercancel', stopHandler);
      btn.addEventListener('lostpointercapture', stopHandler);
    });

    window.addEventListener('keydown', (e) => {
      if (viewControl.classList.contains('hidden')) return;
      const lower = e.key.toLowerCase();

      if (lower === 't' && !e.repeat) {
        e.preventDefault();
        toggleTurbo();
        return;
      }

      if (e.key === 'ArrowUp' || e.key === '+') {
        e.preventDefault();
        applyPowerUI(state.currentPower + 15, { publishIfMoving: true });
        return;
      }

      if (e.key === 'ArrowDown' || e.key === '-') {
        e.preventDefault();
        applyPowerUI(state.currentPower - 15, { publishIfMoving: true });
        return;
      }

      if (e.code === 'Space' && !e.repeat) {
        e.preventDefault();
        if (state.activeKey) highlightButton(state.activeKey, false);
        state.activeKey = null;
        sendManualDirection('stop');
        return;
      }

      if (e.repeat) return;
      const cmd = keyToCmd[lower];
      if (cmd && state.activeKey !== cmd) {
        state.activeKey = cmd;
        sendManualDirection(cmd);
        highlightButton(cmd, true);
      }
    });

    window.addEventListener('keyup', (e) => {
      if (viewControl.classList.contains('hidden')) return;
      const cmd = keyToCmd[e.key.toLowerCase()];
      if (cmd) {
        highlightButton(cmd, false);
        if (state.activeKey === cmd) {
          state.activeKey = null;
          sendManualDirection('stop');
        }
      }
    });

    btnEnter.addEventListener('click', async () => {
      viewDashboard.classList.add('hidden');
      viewControl.classList.remove('hidden');
      viewControl.classList.add('flex');

      try {
        if (document.documentElement.requestFullscreen) {
          await document.documentElement.requestFullscreen();
        }
        if (screen.orientation && screen.orientation.lock) {
          await screen.orientation.lock('landscape').catch(() => {});
        }
      } catch (err) {
        console.warn('Fullscreen no soportado o bloqueado:', err);
      }
    });

    btnExit.addEventListener('click', async () => {
      state.activeKey = null;
      state.activePointerCmd = null;
      sendManualDirection('stop');

      viewControl.classList.add('hidden');
      viewControl.classList.remove('flex');
      viewDashboard.classList.remove('hidden');

      if (onExitControl) onExitControl();

      try {
        if (document.fullscreenElement && document.exitFullscreen) {
          await document.exitFullscreen();
        }
        if (screen.orientation && screen.orientation.unlock) {
          screen.orientation.unlock();
        }
      } catch (err) {
        console.warn('Error al salir de fullscreen:', err);
      }
    });
  }

  window.RoverApp.controls = { initDriveControls };
})();
