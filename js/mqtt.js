// Cliente MQTT: conexión, recepción de telemetría y publicación de comandos
(() => {
  const { state, clamp } = window.RoverApp.config;
  const { updateConnectionUI, updateLastTxPreview } = window.RoverApp.telemetry;

  let mqttClient = null;
  let telemetryCallback = null;
  let gotoVisualResetCallback = null;

  function configureMQTTHandlers({ onTelemetry, onResetGotoVisual }) {
    telemetryCallback = onTelemetry;
    gotoVisualResetCallback = onResetGotoVisual;
  }

  function connectMQTT() {
    if (typeof mqtt === 'undefined') {
      updateConnectionUI('Sin MQTT.js');
      return;
    }

    if (mqttClient) {
      mqttClient.end(true);
    }

    const { protocol, host, port, path, topicState, topicData } = state.config;
    const safeProtocol = (window.location.protocol === 'https:' && protocol !== 'wss') ? 'wss' : protocol;
    const url = `${safeProtocol}://${host}:${port}${path || ''}`;
    const options = {
      clientId: 'pwa_rover_' + Math.random().toString(16).substring(2, 10),
      clean: true,
      connectTimeout: 4000,
      reconnectPeriod: 2000
    };

    updateConnectionUI('Conectando...');
    try {
      mqttClient = mqtt.connect(url, options);
    } catch (err) {
      console.error('Error iniciando conexión MQTT:', err);
      state.isBrokerConnected = false;
      state.isCarOnline = false;
      updateConnectionUI('Error WSS/MQTT');
      return;
    }

    mqttClient.on('connect', () => {
      state.isBrokerConnected = true;
      updateConnectionUI();
      mqttClient.subscribe([topicState, topicData], (err) => {
        if (err) console.error('Error en suscripción MQTT:', err);
      });
    });

    mqttClient.on('message', (topic, message) => {
      const payload = message.toString().trim();

      if (topic === state.config.topicState) {
        state.isCarOnline = payload.toLowerCase() === 'online';
        updateConnectionUI();
        return;
      }

      if (topic === state.config.topicData) {
        try {
          const data = JSON.parse(payload);
          const hasSensorFields = (
            data.temp !== undefined ||
            data.hum !== undefined ||
            data.pres !== undefined ||
            data.datetime !== undefined ||
            data.direccion !== undefined ||
            data.modo !== undefined ||
            data.obstaculo !== undefined ||
            data.linea !== undefined
          );
          const isPureCommandEcho = (data.goto !== undefined || data.is_gotoGPS !== undefined) && !hasSensorFields;

          if (!isPureCommandEcho && telemetryCallback) {
            telemetryCallback(data);
          }
        } catch (_) {
          // Ignorar mensajes que no son JSON válido
        }
      }
    });

    mqttClient.on('close', () => {
      state.isBrokerConnected = false;
      state.isCarOnline = false;
      updateConnectionUI();
    });

    mqttClient.on('error', () => {
      state.isBrokerConnected = false;
      updateConnectionUI();
    });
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

    if (mqttClient && state.isBrokerConnected) {
      mqttClient.publish(state.config.topicData, payloadStr, { qos: 0 });
    }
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
    sendControlPayload,
    sendManualDirection
  };
})();
