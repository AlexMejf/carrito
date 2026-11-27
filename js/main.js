// Punto de entrada de la aplicación PWA RoverTelemetry 3D (compatible con http/https y file://)
(() => {
  const { state, defaultConfig, saveConfig } = window.RoverApp.config;
  const { initTelemetryUI, applyTelemetryData } = window.RoverApp.telemetry;
  const { configureMQTTHandlers, connectMQTT } = window.RoverApp.mqtt;
  const { initPowerControls } = window.RoverApp.power;
  const { initDriveControls } = window.RoverApp.controls;
  const { initGotoGPS, setGotoVisualState } = window.RoverApp.gotoGps;
  const {
    init3DMap,
    getMap,
    refreshGuidanceLine,
    updateRoverPosition,
    updateRoverHeading,
    updateMapProviderUI,
    reloadMapStyle,
    resizeMap
  } = window.RoverApp.map3d;

  // Registro del Service Worker solo bajo http/https (evita errores en file://)
  const isHttp = window.location.protocol === 'http:' || window.location.protocol === 'https:';
  if (isHttp && 'serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js')
        .catch((err) => console.warn('Error registrando SW:', err));
    });
  }

  // Modal de configuración (MQTT + MapTiler + TinyGPS++)
  function initConfigModal() {
    const modal = document.getElementById('modal-config');
    const form = document.getElementById('form-config');
    const btnConfig = document.getElementById('btn-config');
    const btnClose = document.getElementById('btn-close-modal');
    const btnCancel = document.getElementById('btn-cancel-modal');

    const fields = {
      protocol: document.getElementById('cfg-protocol'),
      host: document.getElementById('cfg-host'),
      port: document.getElementById('cfg-port'),
      path: document.getElementById('cfg-path'),
      topicState: document.getElementById('cfg-topic-state'),
      topicData: document.getElementById('cfg-topic-data'),
      topicTelemetry: document.getElementById('cfg-topic-telemetry'),
      maptilerKey: document.getElementById('cfg-maptiler-key'),
      coordOrder: document.getElementById('cfg-coord-order')
    };

    function openModal() {
      fields.protocol.value = state.config.protocol;
      fields.host.value = state.config.host;
      fields.port.value = state.config.port;
      fields.path.value = state.config.path;
      fields.topicState.value = state.config.topicState;
      fields.topicData.value = state.config.topicData;
      fields.topicTelemetry.value = state.config.topicTelemetry || defaultConfig.topicTelemetry;
      fields.maptilerKey.value = state.config.maptilerKey || '';
      fields.coordOrder.value = state.config.coordOrder || 'lat-lng';
      modal.classList.remove('hidden');
      modal.classList.add('flex');
    }

    function closeModal() {
      modal.classList.add('hidden');
      modal.classList.remove('flex');
    }

    btnConfig.addEventListener('click', openModal);
    btnClose.addEventListener('click', closeModal);
    btnCancel.addEventListener('click', closeModal);

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const prevKey = state.config.maptilerKey;

      saveConfig({
        protocol: fields.protocol.value,
        host: fields.host.value.trim(),
        port: fields.port.value.trim(),
        path: fields.path.value.trim(),
        topicState: fields.topicState.value.trim() || defaultConfig.topicState,
        topicData: fields.topicData.value.trim() || defaultConfig.topicData,
        topicTelemetry: fields.topicTelemetry.value.trim() || defaultConfig.topicTelemetry,
        maptilerKey: fields.maptilerKey.value.trim(),
        coordOrder: fields.coordOrder.value
      });

      closeModal();
      connectMQTT();

      if (prevKey !== state.config.maptilerKey) {
        reloadMapStyle();
      } else {
        updateMapProviderUI();
      }
    });

    return { openModal };
  }

  // Inicialización ordenada de todos los módulos
  initTelemetryUI();
  const { openModal } = initConfigModal();

  initGotoGPS({ getMap, refreshGuidanceLine });
  init3DMap({ onOpenConfig: openModal });
  initPowerControls();
  initDriveControls({ onExitControl: resizeMap });

  configureMQTTHandlers({
    onTelemetry: (data) => applyTelemetryData(data, {
      onPositionUpdate: updateRoverPosition,
      onHeadingUpdate: updateRoverHeading
    }),
    onResetGotoVisual: () => setGotoVisualState(false)
  });

  connectMQTT();
})();
