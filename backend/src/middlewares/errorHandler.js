// Middlewares globales de manejo de errores y rutas no encontradas (404)
function notFoundHandler(req, res) {
  res.status(404).json({
    ok: false,
    error: 'Ruta no encontrada',
    path: req.originalUrl,
    method: req.method
  });
}

function errorHandler(err, req, res, _next) {
  const status = err.status || err.statusCode || 500;
  console.error(`[ERROR] ${req.method} ${req.originalUrl} ->`, err.message);

  res.status(status).json({
    ok: false,
    error: err.message || 'Error interno del servidor'
  });
}

module.exports = {
  notFoundHandler,
  errorHandler
};
