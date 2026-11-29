// Servicio MQTT centralizado en el Backend:
// - Se conecta al broker MQTT
// - Recibe telemetría (carrito/web y carrit/web) e inserta cada log en MySQL
// - Recibe estado (/carrito/estado)
// - Publica comandos de control (/carrito/datos)
// - Retransmite eventos en tiempo real al Frontend vía SSE (EventEmitter)
const EventEmitter = require('events');
const mqtt = require('mqtt');
const env = require('../config/env');
const telemetryModel = require('../models/telemetry.model');

class MqttService extends EventEmitter {
  constructor() {
    super();
    this.setMaxListeners(100);
    this.client = null;
    this.config = {
      protocol: env.mqtt.protocol,
      host: env.mqtt.host,
      port: env.mqtt.port,
      path: env.mqtt.path,
      topicState: env.mqtt.topicState,
      topicData: env.mqtt.topicData,
      topicTelemetry: env.mqtt.topicTelemetry
    };
    this.state = {
      isBrokerConnected: false,
      isCarOnline: false,
      lastTelemetry: null,
      lastTxPayload: null,
      lastError: null,
      totalReceivedSession: 0
    };
  }

  getBrokerUrl() {
    const { protocol, host, port, path } = this.config;
    const cleanPath = path ? (path.startsWith('/') ? path : `/${path}`) : '';
    return `${protocol}://${host}:${port}${cleanPath}`;
  }

  getStatus() {
    return {
      isBrokerConnected: this.state.isBrokerConnected,
      isCarOnline: this.state.isCarOnline,
      lastTelemetry: this.state.lastTelemetry,
      lastTxPayload: this.state.lastTxPayload,
      lastError: this.state.lastError,
      totalReceivedSession: this.state.totalReceivedSession,
      config: { ...this.config }
    };
  }

  connect(newConfig = null) {
    if (newConfig) {
      this.config = {
        ...this.config,
        ...newConfig,
        port: Number(newConfig.port || this.config.port)
      };
    }

    if (this.client) {
      try {
        this.client.end(true);
      } catch (_) {}
      this.client = null;
    }

    const url = this.getBrokerUrl();
    console.log(`[MQTT] Conectando a ${url}...`);

    this.state.isBrokerConnected = false;
    this.state.lastError = null;
    this.emit('status', this.getStatus());

    try {
      this.client = mqtt.connect(url, {
        clientId: `rover_backend_${Math.random().toString(16).substring(2, 10)}`,
        clean: true,
        connectTimeout: 5000,
        reconnectPeriod: 3000
      });
    } catch (err) {
      this.state.lastError = err.message;
      console.error('[MQTT] Error creando cliente:', err.message);
      this.emit('status', this.getStatus());
      return;
    }

    this.client.on('connect', () => {
      this.state.isBrokerConnected = true;
      this.state.lastError = null;
      console.log(`[MQTT] Conectado a ${url}`);

      const topics = [
        this.config.topicState,
        this.config.topicTelemetry,
        ...env.mqtt.extraTelemetryTopics
      ].filter(Boolean);

      const uniqueTopics = [...new Set(topics)];
      this.client.subscribe(uniqueTopics, (err) => {
        if (err) {
          console.error('[MQTT] Error al suscribir tópicos:', err.message);
        } else {
          console.log('[MQTT] Suscrito a tópicos:', uniqueTopics.join(', '));
        }
      });

      this.emit('status', this.getStatus());
    });

    this.client.on('message', async (topic, messageBuffer) => {
      const payloadStr = messageBuffer.toString().trim();

      // 1. Estado de conexión del carrito (/carrito/estado)
      if (topic === this.config.topicState) {
        this.state.isCarOnline = payloadStr.toLowerCase() === 'online';
        this.emit('status', this.getStatus());
        return;
      }

      // 2. Telemetría del carrito (carrito/web o carrit/web)
      const telemetryTopics = new Set([
        this.config.topicTelemetry,
        ...env.mqtt.extraTelemetryTopics
      ]);

      if (telemetryTopics.has(topic)) {
        let parsed;
        try {
          parsed = JSON.parse(payloadStr);
        } catch (_) {
          // Ignorar payloads que no sean JSON válido
          return;
        }

        if (!parsed || typeof parsed !== 'object') return;

        const coordinates = telemetryModel.normalizeGpsCoordinates(parsed.x, parsed.y);
        const telemetry = { ...parsed, ...coordinates };
        this.state.lastTelemetry = telemetry;
        this.state.totalReceivedSession += 1;

        // Guardar cada log en MySQL sin bloquear el flujo en tiempo real
        let savedRecord = null;
        try {
          savedRecord = await telemetryModel.insertLog(parsed, 'mqtt');
        } catch (dbErr) {
          console.error('[MQTT->DB] Error insertando log en MySQL:', dbErr.message);
        }

        this.emit('telemetry', {
          topic,
          data: telemetry,
          savedId: savedRecord ? savedRecord.id : null,
          receivedAt: new Date().toISOString()
        });
      }
    });

    this.client.on('close', () => {
      this.state.isBrokerConnected = false;
      this.state.isCarOnline = false;
      this.emit('status', this.getStatus());
    });

    this.client.on('error', (err) => {
      this.state.isBrokerConnected = false;
      this.state.lastError = err.message;
      console.error('[MQTT] Error:', err.message);
      this.emit('status', this.getStatus());
    });
  }

  publishCommand({ velocidad = 128, goto = 'stop', is_gotoGPS = 0, x, y } = {}) {
    const safeSpeed = Math.max(0, Math.min(255, Math.round(Number(velocidad) || 0)));
    const payloadObj = {
      velocidad: safeSpeed,
      goto: String(goto || 'stop'),
      is_gotoGPS: is_gotoGPS ? 1 : 0
    };

    if (payloadObj.is_gotoGPS === 1 && x !== undefined && y !== undefined) {
      payloadObj.x = Number(x);
      payloadObj.y = Number(y);
    }

    const payloadStr = JSON.stringify(payloadObj);
    this.state.lastTxPayload = payloadStr;

    let published = false;
    if (this.client && this.state.isBrokerConnected) {
      this.client.publish(this.config.topicData, payloadStr, { qos: 0 });
      published = true;
    }

    this.emit('command', { payload: payloadObj, payloadStr, published });
    return { payload: payloadObj, payloadStr, published };
  }
}

module.exports = new MqttService();
