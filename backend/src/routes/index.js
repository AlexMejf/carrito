const { Router } = require('express');
const telemetryRoutes = require('./telemetry.routes');
const roverRoutes = require('./rover.routes');
const externalRoutes = require('./external.routes');
const { checkDatabaseHealth } = require('../config/database');
const mqttService = require('../services/mqtt.service');

const router = Router();

router.get('/health', async (_req, res) => {
  const dbOk = await checkDatabaseHealth();
  res.json({
    ok: true,
    service: 'carrito-backend',
    uptimeSec: Math.round(process.uptime()),
    database: dbOk ? 'up' : 'down',
    mqtt: mqttService.getStatus().isBrokerConnected ? 'connected' : 'disconnected'
  });
});

router.use('/telemetry', telemetryRoutes);
router.use('/rover', roverRoutes);
router.use('/external', externalRoutes);

module.exports = router;
