// Punto de entrada de la aplicación PWA RoverTelemetry 3D (conectado al Backend API)
(() => {
  const { state, defaultConfig, saveConfig } = window.RoverApp.config;
  const { initTelemetryUI, applyTelemetryData } = window.RoverApp.telemetry;
  const { configureMQTTHandlers, connectMQTT, syncBrokerConfigToBackend } = window.RoverApp.mqtt;
  const { initPowerControls } = window.RoverApp.power;
  const { initDriveControls } = window.RoverApp.controls;
  const { initGotoGPS, setGotoVisualState } = window.RoverApp.gotoGps;
  const {
    init3DMap,
    getMap,
    refreshGuidanceLine,
    updateRoverPosition,
    updateMapProviderUI,
    reloadMapStyle,
    resizeMap,
    plotExternalTrail
  } = window.RoverApp.map3d;
  const { initChartsModal } = window.RoverApp.charts;
  const { initLogViewerModal } = window.RoverApp.logViewer;

  // Registro del Service Worker solo bajo http/https
  const isHttp = window.location.protocol === 'http:' || window.location.protocol === 'https:';
  if (isHttp && 'serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js')
        .catch((err) => console.warn('Error registrando SW:', err));
    });
  }

  // Modal de configuración (API Backend + MQTT en Backend + MapTiler + TinyGPS++)
  function initConfigModal() {
    const modal = document.getElementById('modal-config');
    const form = document.getElementById('form-config');
    const btnConfig = document.getElementById('btn-config');
    const btnClose = document.getElementById('btn-close-modal');
    const btnCancel = document.getElementById('btn-cancel-modal');

    const fields = {
      apiBaseUrl: document.getElementById('cfg-api-url'),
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
      fields.apiBaseUrl.value = state.config.apiBaseUrl || defaultConfig.apiBaseUrl;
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

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const prevKey = state.config.maptilerKey;

      const updated = saveConfig({
        apiBaseUrl: fields.apiBaseUrl.value.trim() || defaultConfig.apiBaseUrl,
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

      // Enviar la configuración MQTT al Backend y reconectar stream SSE
      await syncBrokerConfigToBackend({
        protocol: updated.protocol,
        host: updated.host,
        port: updated.port,
        path: updated.path,
        topicState: updated.topicState,
        topicData: updated.topicData,
        topicTelemetry: updated.topicTelemetry
      });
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
  initChartsModal();
  initLogViewerModal({ onPlotRoute: plotExternalTrail });

  configureMQTTHandlers({
    onTelemetry: (data) => applyTelemetryData(data, {
      onPositionUpdate: updateRoverPosition
    }),
    onResetGotoVisual: () => setGotoVisualState(false)
  });

  connectMQTT();
})();
