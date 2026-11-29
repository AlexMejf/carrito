// Módulo de Gráficas Históricas alimentadas desde la Base de Datos MySQL vía API Backend
(() => {
  const { getTelemetryLogs, getTelemetryStats, clearTelemetryLogs } = window.RoverApp.api;

  let chartEnv = null;
  let chartPres = null;
  let chartModes = null;
  const el = {};

  function formatLabel(row, idx) {
    if (row.datetime) return String(row.datetime);
    if (row.created_at) {
      const d = new Date(row.created_at);
      if (!Number.isNaN(d.getTime())) {
        return d.toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
      }
    }
    return `#${row.id || idx + 1}`;
  }

  function destroyCharts() {
    if (chartEnv) { chartEnv.destroy(); chartEnv = null; }
    if (chartPres) { chartPres.destroy(); chartPres = null; }
    if (chartModes) { chartModes.destroy(); chartModes = null; }
  }

  function renderStats(statsData) {
    const s = (statsData && statsData.summary) || {};
    el.kpiTotal.textContent = s.total_records != null ? Number(s.total_records).toLocaleString() : '0';
    el.kpiTemp.textContent = s.avg_temp != null ? `${s.avg_temp}°C` : '--°C';
    el.kpiTempRange.textContent = (s.min_temp != null && s.max_temp != null)
      ? `Min ${s.min_temp}° · Max ${s.max_temp}°`
      : 'Sin rango';
    el.kpiHum.textContent = s.avg_hum != null ? `${s.avg_hum}%` : '--%';
    el.kpiPres.textContent = s.avg_pres != null ? `${s.avg_pres} hPa` : '-- hPa';
  }

  function renderCharts(logs, modesData) {
    destroyCharts();
    if (typeof Chart === 'undefined') return;

    const labels = logs.map((row, idx) => formatLabel(row, idx));
    const temps = logs.map((r) => (r.temp != null ? Number(r.temp) : null));
    const hums = logs.map((r) => (r.hum != null ? Number(r.hum) : null));
    const press = logs.map((r) => (r.pres != null ? Number(r.pres) : null));
    const lineas = logs.map((r) => (r.linea != null ? Number(r.linea) : null));

    // Gráfica 1: Temperatura & Humedad
    chartEnv = new Chart(el.canvasEnv.getContext('2d'), {
      type: 'line',
      data: {
        labels,
        datasets: [
          {
            label: 'Temperatura (°C)',
            data: temps,
            borderColor: '#ef4444',
            backgroundColor: 'rgba(239, 68, 68, 0.12)',
            borderWidth: 2,
            tension: 0.3,
            pointRadius: logs.length > 80 ? 0 : 2.5,
            yAxisID: 'y'
          },
          {
            label: 'Humedad (%)',
            data: hums,
            borderColor: '#0ea5e9',
            backgroundColor: 'rgba(14, 165, 233, 0.12)',
            borderWidth: 2,
            tension: 0.3,
            pointRadius: logs.length > 80 ? 0 : 2.5,
            yAxisID: 'y1'
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: { legend: { position: 'top' } },
        scales: {
          x: { ticks: { maxTicksLimit: 8, font: { size: 10 } } },
          y: {
            type: 'linear',
            position: 'left',
            title: { display: true, text: '°C' }
          },
          y1: {
            type: 'linear',
            position: 'right',
            grid: { drawOnChartArea: false },
            title: { display: true, text: '%' }
          }
        }
      }
    });

    // Gráfica 2: Presión Atmosférica & Sensor de Línea
    chartPres = new Chart(el.canvasPres.getContext('2d'), {
      type: 'line',
      data: {
        labels,
        datasets: [
          {
            label: 'Presión (hPa)',
            data: press,
            borderColor: '#6366f1',
            backgroundColor: 'rgba(99, 102, 241, 0.12)',
            borderWidth: 2,
            fill: true,
            tension: 0.25,
            pointRadius: logs.length > 80 ? 0 : 2,
            yAxisID: 'y'
          },
          {
            label: 'Sensor Línea (0/1)',
            data: lineas,
            borderColor: '#10b981',
            backgroundColor: 'rgba(16, 185, 129, 0.25)',
            borderWidth: 2,
            stepped: true,
            pointRadius: 0,
            yAxisID: 'y1'
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: { legend: { position: 'top' } },
        scales: {
          x: { ticks: { maxTicksLimit: 8, font: { size: 10 } } },
          y: {
            type: 'linear',
            position: 'left',
            title: { display: true, text: 'hPa' }
          },
          y1: {
            type: 'linear',
            position: 'right',
            min: 0,
            max: 1.2,
            ticks: { stepSize: 1 },
            grid: { drawOnChartArea: false },
            title: { display: true, text: 'Línea' }
          }
        }
      }
    });

    // Gráfica 3: Distribución por Modos
    const modeLabels = (modesData || []).map((m) => m.modo);
    const modeCounts = (modesData || []).map((m) => Number(m.count));
    const palette = ['#4f46e5', '#f43f5e', '#f59e0b', '#10b981', '#0ea5e9', '#8b5cf6'];

    chartModes = new Chart(el.canvasModes.getContext('2d'), {
      type: 'doughnut',
      data: {
        labels: modeLabels.length ? modeLabels : ['Sin datos'],
        datasets: [{
          data: modeCounts.length ? modeCounts : [1],
          backgroundColor: modeCounts.length
            ? modeLabels.map((_, i) => palette[i % palette.length])
            : ['#e2e8f0']
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { position: 'bottom', labels: { boxWidth: 12, font: { size: 11 } } }
        }
      }
    });
  }

  async function loadDatabaseCharts() {
    const limit = Number(el.selectLimit.value) || 200;
    const source = el.selectSource.value || '';

    el.statusMsg.textContent = 'Consultando MySQL vía API Backend...';
    el.statusMsg.className = 'text-xs font-medium text-indigo-600';

    try {
      const [logsRes, statsRes] = await Promise.all([
        getTelemetryLogs({ limit, source, order: 'ASC' }),
        getTelemetryStats({ source })
      ]);

      const logs = logsRes.data || [];
      const statsData = statsRes.data || {};

      renderStats(statsData);
      renderCharts(logs, statsData.modes || []);

      if (logs.length === 0) {
        el.statusMsg.textContent = 'No hay registros en la base de datos para el filtro actual.';
        el.statusMsg.className = 'text-xs font-medium text-amber-600';
      } else {
        el.statusMsg.textContent = `Mostrando ${logs.length} registros desde MySQL.`;
        el.statusMsg.className = 'text-xs font-medium text-emerald-600';
      }
    } catch (err) {
      el.statusMsg.textContent = `Error consultando API: ${err.message}`;
      el.statusMsg.className = 'text-xs font-semibold text-rose-600';
    }
  }

  function initChartsModal() {
    el.modal = document.getElementById('modal-charts');
    el.btnOpen = document.getElementById('btn-open-charts');
    el.btnClose = document.getElementById('btn-close-charts');
    el.btnRefresh = document.getElementById('btn-refresh-charts');
    el.btnClearDb = document.getElementById('btn-clear-db-logs');
    el.selectLimit = document.getElementById('charts-limit');
    el.selectSource = document.getElementById('charts-source');
    el.statusMsg = document.getElementById('charts-status-msg');
    el.kpiTotal = document.getElementById('charts-kpi-total');
    el.kpiTemp = document.getElementById('charts-kpi-temp');
    el.kpiTempRange = document.getElementById('charts-kpi-temp-range');
    el.kpiHum = document.getElementById('charts-kpi-hum');
    el.kpiPres = document.getElementById('charts-kpi-pres');
    el.canvasEnv = document.getElementById('chart-db-env');
    el.canvasPres = document.getElementById('chart-db-pres');
    el.canvasModes = document.getElementById('chart-db-modes');

    if (!el.modal || !el.btnOpen) return;

    const openModal = () => {
      el.modal.classList.remove('hidden');
      el.modal.classList.add('flex');
      loadDatabaseCharts();
    };

    const closeModal = () => {
      el.modal.classList.add('hidden');
      el.modal.classList.remove('flex');
    };

    el.btnOpen.addEventListener('click', openModal);
    el.btnClose.addEventListener('click', closeModal);
    el.btnRefresh.addEventListener('click', loadDatabaseCharts);
    el.selectLimit.addEventListener('change', loadDatabaseCharts);
    el.selectSource.addEventListener('change', loadDatabaseCharts);

    el.btnClearDb.addEventListener('click', async () => {
      const source = el.selectSource.value || '';
      const label = source ? `los logs de origen "${source}"` : 'TODOS los logs de la base de datos';
      if (!window.confirm(`¿Seguro que deseas eliminar ${label}?`)) return;
      try {
        await clearTelemetryLogs({ source });
        await loadDatabaseCharts();
      } catch (err) {
        el.statusMsg.textContent = `Error al limpiar BD: ${err.message}`;
        el.statusMsg.className = 'text-xs font-semibold text-rose-600';
      }
    });
  }

  window.RoverApp.charts = {
    initChartsModal,
    loadDatabaseCharts
  };
})();
