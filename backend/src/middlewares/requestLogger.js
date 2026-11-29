// Logger ligero de peticiones HTTP para monitoreo del backend
function requestLogger(req, res, next) {
  const start = Date.now();
  res.on('finish', () => {
    // Evitar saturar consola con streams SSE de larga duración
    if (req.originalUrl.startsWith('/api/rover/stream')) return;
    const ms = Date.now() - start;
    console.log(`[HTTP] ${req.method} ${req.originalUrl} ${res.statusCode} (${ms}ms)`);
  });
  next();
}

module.exports = requestLogger;
