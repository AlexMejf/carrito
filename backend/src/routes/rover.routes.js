const { Router } = require('express');
const roverController = require('../controllers/rover.controller');

const router = Router();

router.get('/status', roverController.getStatus);
router.put('/config', roverController.updateMqttConfig);
router.post('/command', roverController.sendCommand);
router.get('/stream', roverController.streamEvents);

module.exports = router;
