// Puente en tiempo real con el Backend (SSE para telemetría/estado y REST para comandos MQTT)
(() => {
  const { state, clamp } = window.RoverApp.config;
  const { updateConnectionUI, updateLastTxPreview } = window.RoverApp.telemetry;
  const { openRoverStream, sendRoverCommand, updateRoverConfig } = window.RoverApp.api;

  let eventSource = null;
  let telemetryCallback = null;
  let gotoVisualResetCallback = null;

  function configureMQTTHandlers({ onTelemetry, onResetGotoVisual }) {
    telemetryCallback = onTelemetry;
    gotoVisualResetCallback = onResetGotoVisual;
  }

  function connectMQTT() {
    if (eventSource) {
      eventSource.close();
      eventSource = null;
    }

    updateConnectionUI('Conectando API...');

    eventSource = openRoverStream({
      onStatus: (roverStatus) => {
        state.isApiConnected = true;
        state.isBrokerConnected = Boolean(roverStatus.isBrokerConnected);
        state.isCarOnline = Boolean(roverStatus.isCarOnline);
        updateConnectionUI();

        if (roverStatus.lastTelemetry && telemetryCallback) {
          telemetryCallback(roverStatus.lastTelemetry);
        }
        if (roverStatus.lastTxPayload) {
          updateLastTxPreview(roverStatus.lastTxPayload);
        }
      },
      onTelemetry: (eventPayload) => {
        state.isApiConnected = true;
        const data = eventPayload && eventPayload.data ? eventPayload.data : eventPayload;
        if (data && telemetryCallback) {
          telemetryCallback(data);
        }
      },
      onCommand: (cmdEvent) => {
        if (cmdEvent && cmdEvent.payloadStr) {
          updateLastTxPreview(cmdEvent.payloadStr);
        }
      },
      onError: () => {
        state.isApiConnected = false;
        state.isBrokerConnected = false;
        state.isCarOnline = false;
        updateConnectionUI('Sin API Backend');
      }
    });
  }

  async function syncBrokerConfigToBackend(partialConfig) {
    try {
      await updateRoverConfig(partialConfig);
    } catch (err) {
      console.warn('No se pudo actualizar configuración MQTT en el Backend:', err.message);
    }
  }

  function sendControlPayload({ goto = 'stop', isGotoGPS = 0, x = undefined, y = undefined } = {}) {
    const payloadObj = {
      velocidad: Math.round(clamp(state.currentPower, 0, 255)),
      goto,
      is_gotoGPS: isGotoGPS ? 1 : 0
    };

    if (payloadObj.is_gotoGPS === 1 && x !== undefined && y !== undefined) {
      payloadObj.x = Number(x);
      payloadObj.y = Number(y);
    }

    const payloadStr = JSON.stringify(payloadObj);
    updateLastTxPreview(payloadStr);

    sendRoverCommand(payloadObj).catch((err) => {
      console.warn('Error enviando comando al Backend:', err.message);
    });
  }

  function sendManualDirection(direction) {
    if (state.isGotoGPSActive && direction !== 'stop' && gotoVisualResetCallback) {
      gotoVisualResetCallback();
    }
    sendControlPayload({ goto: direction, isGotoGPS: 0 });
  }

  window.RoverApp.mqtt = {
    configureMQTTHandlers,
    connectMQTT,
    syncBrokerConfigToBackend,
    sendControlPayload,
    sendManualDirection
  };
})();
