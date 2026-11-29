const { Router } = require('express');
const externalController = require('../controllers/external.controller');

const router = Router();

router.get('/weather', externalController.getWeather);
router.get('/map-style/:styleId', externalController.getMapStyle);

module.exports = router;
