// Controlador REST para logs de telemetría (Base de Datos MySQL + Importación microSD)
const telemetryModel = require('../models/telemetry.model');

async function listLogs(req, res, next) {
  try {
    const { limit, offset, source, modo, from, to, order } = req.query;
    const logs = await telemetryModel.getLogs({
      limit: limit ? Number(limit) : 200,
      offset: offset ? Number(offset) : 0,
      source: source || null,
      modo: modo || null,
      from: from || null,
      to: to || null,
      order: order || 'ASC'
    });

    res.json({
      ok: true,
      count: logs.length,
      data: logs
    });
  } catch (err) {
    next(err);
  }
}

async function getLatest(req, res, next) {
  try {
    const latest = await telemetryModel.getLatestLog();
    res.json({
      ok: true,
      data: latest
    });
  } catch (err) {
    next(err);
  }
}

async function getStats(req, res, next) {
  try {
    const { source } = req.query;
    const stats = await telemetryModel.getStats({ source: source || null });
    res.json({
      ok: true,
      data: stats
    });
  } catch (err) {
    next(err);
  }
}

async function createLog(req, res, next) {
  try {
    const payload = req.body;
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      return res.status(400).json({
        ok: false,
        error: 'Se esperaba un objeto JSON con datos de telemetría'
      });
    }

    const source = payload.source === 'sd_import' ? 'sd_import' : 'mqtt';
    const created = await telemetryModel.insertLog(payload, source);
    res.status(201).json({
      ok: true,
      data: created
    });
  } catch (err) {
    next(err);
  }
}

async function importSdLogs(req, res, next) {
  try {
    const records = Array.isArray(req.body) ? req.body : req.body?.records;
    if (!Array.isArray(records) || records.length === 0) {
      return res.status(400).json({
        ok: false,
        error: 'Se esperaba un arreglo no vacío de registros en "records"'
      });
    }

    if (records.length > 20000) {
      return res.status(400).json({
        ok: false,
        error: 'Máximo 20,000 registros por importación'
      });
    }

    const result = await telemetryModel.insertBulkLogs(records, 'sd_import');
    res.status(201).json({
      ok: true,
      insertedCount: result.insertedCount,
      message: `${result.insertedCount} registros de microSD guardados en base de datos`
    });
  } catch (err) {
    next(err);
  }
}

async function clearLogs(req, res, next) {
  try {
    const { source } = req.query;
    const result = await telemetryModel.deleteAllLogs({ source: source || null });
    res.json({
      ok: true,
      deletedCount: result.deletedCount
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  listLogs,
  getLatest,
  getStats,
  createLog,
  importSdLogs,
  clearLogs
};
