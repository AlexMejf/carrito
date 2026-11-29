// Conexión Pool a MySQL2 e inicialización automática de tablas
const mysql = require('mysql2/promise');
const env = require('./env');

const pool = mysql.createPool({
  host: env.db.host,
  port: env.db.port,
  user: env.db.user,
  password: env.db.password,
  database: env.db.database,
  waitForConnections: true,
  connectionLimit: env.db.connectionLimit,
  queueLimit: 0,
  timezone: 'Z'
});

const CREATE_TELEMETRY_TABLE_SQL = `
  CREATE TABLE IF NOT EXISTS telemetry_logs (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    temp DECIMAL(6, 2) NULL,
    hum DECIMAL(6, 2) NULL,
    pres DECIMAL(8, 2) NULL,
    x DECIMAL(11, 7) NULL,
    y DECIMAL(11, 7) NULL,
    linea TINYINT(1) NULL,
    modo VARCHAR(64) NULL,
    device_datetime VARCHAR(64) NULL,
    source ENUM('mqtt', 'sd_import') NOT NULL DEFAULT 'mqtt',
    raw_payload JSON NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_telemetry_created_at (created_at),
    INDEX idx_telemetry_source (source),
    INDEX idx_telemetry_modo (modo)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
`;

async function initDatabase(retries = 10, delayMs = 3000) {
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      const conn = await pool.getConnection();
      await conn.query(CREATE_TELEMETRY_TABLE_SQL);
      conn.release();
      console.log(`[DB] Conectado a MySQL (${env.db.host}:${env.db.port}/${env.db.database}) y tabla telemetry_logs verificada.`);
      return true;
    } catch (err) {
      const reason = err.code || err.message || 'Sin conexión a MySQL';
      console.warn(`[DB] Intento ${attempt}/${retries} fallido: ${reason}`);
      if (attempt === retries) {
        console.error('[DB] No se pudo conectar a MySQL tras varios intentos. El servidor seguirá activo en modo degradado.');
        return false;
      }
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  return false;
}

async function checkDatabaseHealth() {
  try {
    await pool.query('SELECT 1');
    return true;
  } catch (_) {
    return false;
  }
}

module.exports = {
  pool,
  initDatabase,
  checkDatabaseHealth
};
