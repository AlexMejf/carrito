// Controlador intermediario (Proxy) hacia APIs externas
const externalApiService = require('../services/externalApi.service');

async function getWeather(req, res, next) {
  try {
    const { lat, lng } = req.query;
    const data = await externalApiService.fetchWeather(lat, lng);
    res.json({
      ok: true,
      provider: 'open-meteo',
      data
    });
  } catch (err) {
    next(err);
  }
}

async function getMapStyle(req, res, next) {
  try {
    const { styleId } = req.params;
    const { key } = req.query;
    const styleJson = await externalApiService.fetchMapStyle(styleId, key);
    // MapLibre espera el JSON puro del estilo en la raíz
    res.json(styleJson);
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getWeather,
  getMapStyle
};
