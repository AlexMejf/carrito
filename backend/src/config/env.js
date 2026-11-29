// Configuración centralizada de variables de entorno y valores por defecto
const env = {
  port: Number(process.env.PORT) || 3000,
  nodeEnv: process.env.NODE_ENV || 'development',
  db: {
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER || 'carrito_user',
    password: process.env.DB_PASSWORD || 'carrito_pass',
    database: process.env.DB_NAME || 'carrito_db',
    connectionLimit: Number(process.env.DB_POOL_LIMIT) || 10
  },
  mqtt: {
    protocol: process.env.MQTT_PROTOCOL || 'mqtt',
    host: process.env.MQTT_HOST || 'test.mosquitto.org',
    port: Number(process.env.MQTT_PORT) || 1883,
    path: process.env.MQTT_PATH || '',
    topicState: process.env.MQTT_TOPIC_STATE || '/carrito/estado',
    topicData: process.env.MQTT_TOPIC_DATA || '/carrito/datos',
    topicTelemetry: process.env.MQTT_TOPIC_TELEMETRY || 'carrito/web',
    // Tópico adicional por compatibilidad con versiones anteriores del firmware
    extraTelemetryTopics: ['carrit/web']
  },
  external: {
    openMeteoUrl: 'https://api.open-meteo.com/v1/forecast',
    maptilerBaseUrl: 'https://api.maptiler.com',
    openFreeMapStyleUrl: 'https://tiles.openfreemap.org/styles/liberty',
    defaultMaptilerKey: process.env.MAPTILER_KEY || '9Z2Zi8slJcAEJMfgDVoT'
  }
};

module.exports = env;
