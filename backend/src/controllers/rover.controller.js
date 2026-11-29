// Controlador de control del Rover, configuración MQTT y Stream SSE en tiempo real
const mqttService = require('../services/mqtt.service');
const { checkDatabaseHealth } = require('../config/database');

async function getStatus(req, res) {
  const dbHealthy = await checkDatabaseHealth();
  res.json({
    ok: true,
    database: dbHealthy ? 'connected' : 'disconnected',
    rover: mqttService.getStatus()
  });
}

function updateMqttConfig(req, res) {
  const { protocol, host, port, path, topicState, topicData, topicTelemetry } = req.body || {};

  if (!host || !port) {
    return res.status(400).json({
      ok: false,
      error: 'Los campos host y port son obligatorios'
    });
  }

  const allowedProtocols = ['mqtt', 'mqtts', 'ws', 'wss'];
  const safeProtocol = allowedProtocols.includes(protocol) ? protocol : 'mqtt';

  mqttService.connect({
    protocol: safeProtocol,
    host: String(host).trim(),
    port: Number(port),
    path: path ? String(path).trim() : '',
    topicState: topicState ? String(topicState).trim() : undefined,
    topicData: topicData ? String(topicData).trim() : undefined,
    topicTelemetry: topicTelemetry ? String(topicTelemetry).trim() : undefined
  });

  res.json({
    ok: true,
    message: 'Configuración MQTT actualizada y reconectando broker',
    rover: mqttService.getStatus()
  });
}

function sendCommand(req, res) {
  const { velocidad, goto, is_gotoGPS, isGotoGPS, x, y } = req.body || {};
  const flagGps = is_gotoGPS !== undefined ? is_gotoGPS : isGotoGPS;

  const result = mqttService.publishCommand({
    velocidad,
    goto,
    is_gotoGPS: flagGps ? 1 : 0,
    x,
    y
  });

  res.json({
    ok: true,
    ...result
  });
}

function streamEvents(req, res) {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  const sendEvent = (eventName, data) => {
    res.write(`event: ${eventName}\n`);
    res.write(`data: ${JSON.stringify(data)}\n\n`);
  };

  // Enviar estado inicial al conectarse
  sendEvent('status', mqttService.getStatus());

  const onTelemetry = (payload) => sendEvent('telemetry', payload);
  const onStatus = (status) => sendEvent('status', status);
  const onCommand = (cmd) => sendEvent('command', cmd);

  mqttService.on('telemetry', onTelemetry);
  mqttService.on('status', onStatus);
  mqttService.on('command', onCommand);

  // Heartbeat cada 20s para mantener viva la conexión SSE
  const heartbeat = setInterval(() => {
    res.write(': heartbeat\n\n');
  }, 20000);

  req.on('close', () => {
    clearInterval(heartbeat);
    mqttService.off('telemetry', onTelemetry);
    mqttService.off('status', onStatus);
    mqttService.off('command', onCommand);
  });
}

module.exports = {
  getStatus,
  updateMqttConfig,
  sendCommand,
  streamEvents
};
