// Punto de entrada del Backend RoverTelemetry 3D (Express + MySQL + MQTT Bridge + API Proxy)
const express = require('express');
const cors = require('cors');
const env = require('./src/config/env');
const { initDatabase } = require('./src/config/database');
const mqttService = require('./src/services/mqtt.service');
const apiRoutes = require('./src/routes');
const requestLogger = require('./src/middlewares/requestLogger');
const { notFoundHandler, errorHandler } = require('./src/middlewares/errorHandler');

const app = express();

// Middlewares globales
app.use(cors());
app.use(express.json({ limit: '15mb' }));
app.use(requestLogger);

// Ruta raíz informativa asd
app.get('/', (_req, res) => {
  res.json({
    ok: true,
    name: 'RoverTelemetry 3D API',
    version: '1.0.0',
    endpoints: {
      health: '/api/health',
      telemetry: '/api/telemetry',
      telemetryStats: '/api/telemetry/stats',
      telemetryImport: '/api/telemetry/import',
      roverStatus: '/api/rover/status',
      roverCommand: '/api/rover/command',
      roverConfig: '/api/rover/config',
      roverStream: '/api/rover/stream',
      externalWeather: '/api/external/weather?lat=...&lng=...',
      externalMapStyle: '/api/external/map-style/:styleId'
    }
  });
});

// Rutas de la API
app.use('/api', apiRoutes);

// Manejo de 404 y errores globales
app.use(notFoundHandler);
app.use(errorHandler);

async function bootstrap() {
  // 1. Conectar servicio MQTT (suscripción a carrito/web + /carrito/estado)
  mqttService.connect();

  // 2. Levantar servidor HTTP de inmediato (no bloquear si MySQL está iniciando)
  app.listen(env.port, () => {
    console.log(`[SERVER] RoverTelemetry API escuchando en http://localhost:${env.port}`);
  });

  // 3. Inicializar MySQL y crear tabla telemetry_logs en segundo plano con reintentos
  initDatabase();
}

bootstrap();

module.exports = app;
