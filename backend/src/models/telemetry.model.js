// Modelo de datos para logs de telemetría (carrito/web & microSD)
const { pool } = require('../config/database');

function toNullableNumber(val) {
  if (val === undefined || val === null || val === '') return null;
  const num = Number(val);
  return Number.isFinite(num) ? num : null;
}

function normalizeGpsCoordinates(xValue, yValue) {
  const x = toNullableNumber(xValue);
  const y = toNullableNumber(yValue);

  if (
    x === null ||
    y === null ||
    (Math.abs(x) <= 180 && Math.abs(y) <= 180) ||
    !Number.isInteger(x) ||
    !Number.isInteger(y)
  ) {
    return { x, y };
  }

  // GPS firmware sends integer microdegrees; convert them to decimal degrees.
  const scaledX = x / 1e6;
  const scaledY = y / 1e6;
  const validLatitudeLongitude =
    (Math.abs(scaledX) <= 90 && Math.abs(scaledY) <= 180) ||
    (Math.abs(scaledY) <= 90 && Math.abs(scaledX) <= 180);

  return validLatitudeLongitude ? { x: scaledX, y: scaledY } : { x, y };
}

function toNullableBinary(val) {
  if (val === undefined || val === null || val === '') return null;
  if (typeof val === 'boolean') return val ? 1 : 0;
  if (typeof val === 'number') return val ? 1 : 0;
  if (typeof val === 'string') {
    const clean = val.trim().toLowerCase();
    if (['1', 'true', 'si', 'sí', 'yes'].includes(clean)) return 1;
    if (['0', 'false', 'no'].includes(clean)) return 0;
  }
  return null;
}

function normalizeTelemetryPayload(data = {}, source = 'mqtt') {
  const coordinates = normalizeGpsCoordinates(data.x, data.y);
  return {
    temp: toNullableNumber(data.temp),
    hum: toNullableNumber(data.hum),
    pres: toNullableNumber(data.pres),
    x: coordinates.x,
    y: coordinates.y,
    linea: toNullableBinary(data.linea),
    modo: data.modo !== undefined && data.modo !== null ? String(data.modo).trim().slice(0, 64) : null,
    device_datetime: data.datetime !== undefined && data.datetime !== null
      ? String(data.datetime).trim().slice(0, 64)
      : (data.device_datetime ? String(data.device_datetime).trim().slice(0, 64) : null),
    source: source === 'sd_import' ? 'sd_import' : 'mqtt',
    raw_payload: JSON.stringify(data)
  };
}

async function insertLog(data, source = 'mqtt') {
  const row = normalizeTelemetryPayload(data, source);
  const sql = `
    INSERT INTO telemetry_logs
      (temp, hum, pres, x, y, linea, modo, device_datetime, source, raw_payload)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `;
  const params = [
    row.temp,
    row.hum,
    row.pres,
    row.x,
    row.y,
    row.linea,
    row.modo,
    row.device_datetime,
    row.source,
    row.raw_payload
  ];
  const [result] = await pool.execute(sql, params);
  return {
    id: result.insertId,
    ...row,
    raw_payload: data,
    created_at: new Date().toISOString()
  };
}

async function insertBulkLogs(records = [], source = 'sd_import') {
  if (!Array.isArray(records) || records.length === 0) return { insertedCount: 0 };

  const CHUNK_SIZE = 250;
  let insertedCount = 0;

  for (let i = 0; i < records.length; i += CHUNK_SIZE) {
    const chunk = records.slice(i, i + CHUNK_SIZE);
    const values = chunk.map((item) => {
      const row = normalizeTelemetryPayload(item, source);
      return [
        row.temp,
        row.hum,
        row.pres,
        row.x,
        row.y,
        row.linea,
        row.modo,
        row.device_datetime,
        row.source,
        row.raw_payload
      ];
    });

    const sql = `
      INSERT INTO telemetry_logs
        (temp, hum, pres, x, y, linea, modo, device_datetime, source, raw_payload)
      VALUES ?
    `;
    const [result] = await pool.query(sql, [values]);
    insertedCount += result.affectedRows || chunk.length;
  }

  return { insertedCount };
}

async function getLogs({ limit = 200, offset = 0, source = null, modo = null, from = null, to = null, order = 'ASC' } = {}) {
  const safeLimit = Math.max(1, Math.min(Number(limit) || 200, 5000));
  const safeOffset = Math.max(0, Number(offset) || 0);
  const safeOrder = String(order).toUpperCase() === 'DESC' ? 'DESC' : 'ASC';

  const whereClauses = [];
  const params = [];

  if (source && ['mqtt', 'sd_import'].includes(source)) {
    whereClauses.push('source = ?');
    params.push(source);
  }
  if (modo) {
    whereClauses.push('modo = ?');
    params.push(modo);
  }
  if (from) {
    whereClauses.push('created_at >= ?');
    params.push(from);
  }
  if (to) {
    whereClauses.push('created_at <= ?');
    params.push(to);
  }

  const whereSql = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';

  // Seleccionar los N más recientes y devolverlos en el orden solicitado (ideal para gráficas cronológicas)
  const sql = `
    SELECT * FROM (
      SELECT id, temp, hum, pres, x, y, linea, modo, device_datetime AS datetime, source, created_at
      FROM telemetry_logs
      ${whereSql}
      ORDER BY id DESC
      LIMIT ? OFFSET ?
    ) AS recent_logs
    ORDER BY id ${safeOrder}
  `;

  const [rows] = await pool.query(sql, [...params, safeLimit, safeOffset]);
  return rows;
}

async function getLatestLog() {
  const [rows] = await pool.query(`
    SELECT id, temp, hum, pres, x, y, linea, modo, device_datetime AS datetime, source, created_at
    FROM telemetry_logs
    ORDER BY id DESC
    LIMIT 1
  `);
  return rows[0] || null;
}

async function getStats({ source = null } = {}) {
  const whereSql = source && ['mqtt', 'sd_import'].includes(source) ? 'WHERE source = ?' : '';
  const params = whereSql ? [source] : [];

  const [summaryRows] = await pool.query(`
    SELECT
      COUNT(*) AS total_records,
      ROUND(AVG(temp), 2) AS avg_temp,
      MIN(temp) AS min_temp,
      MAX(temp) AS max_temp,
      ROUND(AVG(hum), 2) AS avg_hum,
      MIN(hum) AS min_hum,
      MAX(hum) AS max_hum,
      ROUND(AVG(pres), 2) AS avg_pres,
      MIN(pres) AS min_pres,
      MAX(pres) AS max_pres,
      SUM(CASE WHEN linea = 1 THEN 1 ELSE 0 END) AS linea_active_count,
      MIN(created_at) AS first_record_at,
      MAX(created_at) AS last_record_at
    FROM telemetry_logs
    ${whereSql}
  `, params);

  const [modeRows] = await pool.query(`
    SELECT COALESCE(modo, 'SIN MODO') AS modo, COUNT(*) AS count
    FROM telemetry_logs
    ${whereSql}
    GROUP BY COALESCE(modo, 'SIN MODO')
    ORDER BY count DESC
  `, params);

  return {
    summary: summaryRows[0] || {},
    modes: modeRows
  };
}

async function deleteAllLogs({ source = null } = {}) {
  if (source && ['mqtt', 'sd_import'].includes(source)) {
    const [result] = await pool.execute('DELETE FROM telemetry_logs WHERE source = ?', [source]);
    return { deletedCount: result.affectedRows };
  }
  const [result] = await pool.execute('DELETE FROM telemetry_logs');
  return { deletedCount: result.affectedRows };
}

module.exports = {
  normalizeGpsCoordinates,
  normalizeTelemetryPayload,
  insertLog,
  insertBulkLogs,
  getLogs,
  getLatestLog,
  getStats,
  deleteAllLogs
};
