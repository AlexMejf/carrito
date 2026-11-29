const { Router } = require('express');
const telemetryController = require('../controllers/telemetry.controller');

const router = Router();

router.get('/', telemetryController.listLogs);
router.get('/latest', telemetryController.getLatest);
router.get('/stats', telemetryController.getStats);
router.post('/', telemetryController.createLog);
router.post('/import', telemetryController.importSdLogs);
router.delete('/', telemetryController.clearLogs);

module.exports = router;
