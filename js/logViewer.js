// Visualizador de Archivos LOG de la microSD (mismo formato JSON que carrito/web)
(() => {
  const { xyToLngLat, toBinaryFlag } = window.RoverApp.config;
  const { importSdLogs } = window.RoverApp.api;

  let parsedRecords = [];
  let sdChartEnv = null;
  let sdChartPres = null;
  let onPlotRouteCallback = null;
  const el = {};

  function parseLogText(rawText) {
    const text = (rawText || '').trim();
    if (!text) return { records: [], skipped: 0 };

    // Caso 1: Archivo JSON completo (Arreglo [...] o único objeto {...})
    if (text.startsWith('[') || (text.startsWith('{') && !text.includes('\n{'))) {
      try {
        const parsed = JSON.parse(text);
        if (Array.isArray(parsed)) {
          const valid = parsed.filter((item) => item && typeof item === 'object');
          return { records: valid, skipped: parsed.length - valid.length };
        }
        if (parsed && typeof parsed === 'object') {
          return { records: [parsed], skipped: 0 };
        }
      } catch (_) {
        // Continuar al parser línea por línea (NDJSON)
      }
    }

    const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const records = [];
    let skipped = 0;

    // Caso 2: CSV con encabezados (temp,hum,pres,x,y,linea,modo,datetime)
    const firstLower = lines[0].toLowerCase();
    if (!lines[0].includes('{') && firstLower.includes(',') && (firstLower.includes('temp') || firstLower.includes('modo') || firstLower.includes('datetime'))) {
      const headers = lines[0].split(',').map((h) => h.trim().toLowerCase());
      for (let i = 1; i < lines.length; i++) {
        const cols = lines[i].split(',').map((c) => c.trim());
        if (cols.length < 2) { skipped++; continue; }
        const obj = {};
        headers.forEach((h, idx) => {
          if (cols[idx] !== undefined && cols[idx] !== '') {
            const num = Number(cols[idx]);
            obj[h] = (h === 'modo' || h === 'datetime' || Number.isNaN(num)) ? cols[idx] : num;
          }
        });
        records.push(obj);
      }
      return { records, skipped };
    }

    // Caso 3: JSON por línea (NDJSON) o líneas con prefijo antes del JSON (ej: [12:00:01] {"temp":...})
    for (const line of lines) {
      const startIdx = line.indexOf('{');
      const endIdx = line.lastIndexOf('}');
      if (startIdx === -1 || endIdx <= startIdx) {
        skipped++;
        continue;
      }
      try {
        const obj = JSON.parse(line.slice(startIdx, endIdx + 1));
        if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
          records.push(obj);
        } else {
          skipped++;
        }
      } catch (_) {
        skipped++;
      }
    }

    return { records, skipped };
  }

  function destroySdCharts() {
    if (sdChartEnv) { sdChartEnv.destroy(); sdChartEnv = null; }
    if (sdChartPres) { sdChartPres.destroy(); sdChartPres = null; }
  }

  function computeAvg(arr) {
    const nums = arr.map(Number).filter((n) => Number.isFinite(n));
    if (!nums.length) return null;
    const sum = nums.reduce((a, b) => a + b, 0);
    return (sum / nums.length).toFixed(1);
  }

  function renderSdSummary(records, skipped, fileName) {
    const avgTemp = computeAvg(records.map((r) => r.temp));
    const avgHum = computeAvg(records.map((r) => r.hum));
    const avgPres = computeAvg(records.map((r) => r.pres));
    const gpsCount = records.filter((r) => xyToLngLat(r.x, r.y) !== null).length;

    el.fileMeta.textContent = `${fileName} · ${records.length} registros válidos` +
      (skipped > 0 ? ` (${skipped} líneas ignoradas)` : '');

    el.statCount.textContent = String(records.length);
    el.statTemp.textContent = avgTemp !== null ? `${avgTemp}°C` : '--°C';
    el.statHum.textContent = avgHum !== null ? `${avgHum}%` : '--%';
    el.statPres.textContent = avgPres !== null ? `${avgPres} hPa` : '-- hPa';
    el.statGps.textContent = `${gpsCount} pts`;

    el.btnPlotMap.disabled = gpsCount === 0;
    el.btnPlotMap.classList.toggle('opacity-50', gpsCount === 0);
    el.btnSaveDb.disabled = records.length === 0;
    el.btnSaveDb.classList.toggle('opacity-50', records.length === 0);
  }

  function renderSdCharts(records) {
    destroySdCharts();
    if (typeof Chart === 'undefined' || records.length === 0) return;

    // Submuestreo suave si el archivo SD tiene miles de puntos para mantener el navegador fluido
    const maxPoints = 500;
    const step = Math.max(1, Math.ceil(records.length / maxPoints));
    const sampled = records.filter((_, idx) => idx % step === 0);

    const labels = sampled.map((r, i) => r.datetime ? String(r.datetime) : `#${i * step + 1}`);
    const temps = sampled.map((r) => (r.temp != null && r.temp !== '' ? Number(r.temp) : null));
    const hums = sampled.map((r) => (r.hum != null && r.hum !== '' ? Number(r.hum) : null));
    const press = sampled.map((r) => (r.pres != null && r.pres !== '' ? Number(r.pres) : null));
    const lineas = sampled.map((r) => (r.linea != null && r.linea !== '' ? toBinaryFlag(r.linea) : null));

    sdChartEnv = new Chart(el.canvasEnv.getContext('2d'), {
      type: 'line',
      data: {
        labels,
        datasets: [
          {
            label: 'Temperatura (°C)',
            data: temps,
            borderColor: '#ef4444',
            backgroundColor: 'rgba(239, 68, 68, 0.1)',
            borderWidth: 2,
            tension: 0.25,
            pointRadius: sampled.length > 80 ? 0 : 2,
            yAxisID: 'y'
          },
          {
            label: 'Humedad (%)',
            data: hums,
            borderColor: '#0ea5e9',
            backgroundColor: 'rgba(14, 165, 233, 0.1)',
            borderWidth: 2,
            tension: 0.25,
            pointRadius: sampled.length > 80 ? 0 : 2,
            yAxisID: 'y1'
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        scales: {
          x: { ticks: { maxTicksLimit: 8, font: { size: 10 } } },
          y: { type: 'linear', position: 'left', title: { display: true, text: '°C' } },
          y1: { type: 'linear', position: 'right', grid: { drawOnChartArea: false }, title: { display: true, text: '%' } }
        }
      }
    });

    sdChartPres = new Chart(el.canvasPres.getContext('2d'), {
      type: 'line',
      data: {
        labels,
        datasets: [
          {
            label: 'Presión (hPa)',
            data: press,
            borderColor: '#6366f1',
            backgroundColor: 'rgba(99, 102, 241, 0.1)',
            borderWidth: 2,
            fill: true,
            tension: 0.25,
            pointRadius: sampled.length > 80 ? 0 : 2,
            yAxisID: 'y'
          },
          {
            label: 'Sensor Línea (0/1)',
            data: lineas,
            borderColor: '#f59e0b',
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
        scales: {
          x: { ticks: { maxTicksLimit: 8, font: { size: 10 } } },
          y: { type: 'linear', position: 'left', title: { display: true, text: 'hPa' } },
          y1: { type: 'linear', position: 'right', min: 0, max: 1.2, ticks: { stepSize: 1 }, grid: { drawOnChartArea: false }, title: { display: true, text: 'Línea' } }
        }
      }
    });
  }

  function renderSdTable(records, filterText = '') {
    const q = filterText.trim().toLowerCase();
    const filtered = q
      ? records.filter((r) => JSON.stringify(r).toLowerCase().includes(q))
      : records;

    const preview = filtered.slice(0, 250);
    el.tableCount.textContent = filtered.length > 250
      ? `Mostrando primeros 250 de ${filtered.length} registros`
      : `${filtered.length} registros`;

    if (preview.length === 0) {
      el.tableBody.innerHTML = `
        <tr>
          <td colspan="8" class="px-3 py-6 text-center text-xs text-slate-400">
            No hay registros que coincidan con el filtro.
          </td>
        </tr>
      `;
      return;
    }

    el.tableBody.innerHTML = preview.map((r, idx) => `
      <tr class="border-b border-slate-100 hover:bg-slate-50/80 text-xs font-mono">
        <td class="px-2.5 py-1.5 text-slate-400">${idx + 1}</td>
        <td class="px-2.5 py-1.5 text-slate-700 whitespace-nowrap">${r.datetime ?? '--'}</td>
        <td class="px-2.5 py-1.5 font-sans font-bold text-indigo-700">${r.modo ?? '--'}</td>
        <td class="px-2.5 py-1.5 text-rose-600 font-semibold">${r.temp ?? '--'}</td>
        <td class="px-2.5 py-1.5 text-sky-600 font-semibold">${r.hum ?? '--'}</td>
        <td class="px-2.5 py-1.5 text-indigo-600 font-semibold">${r.pres ?? '--'}</td>
        <td class="px-2.5 py-1.5 text-slate-700">${r.x ?? '--'}, ${r.y ?? '--'}</td>
        <td class="px-2.5 py-1.5">
          <span class="px-1.5 py-0.5 rounded text-[10px] font-bold ${toBinaryFlag(r.linea) ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-500'}">
            ${r.linea !== undefined ? toBinaryFlag(r.linea) : '--'}
          </span>
        </td>
      </tr>
    `).join('');
  }

  function handleFile(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const { records, skipped } = parseLogText(String(reader.result || ''));
      parsedRecords = records;

      el.resultsWrap.classList.remove('hidden');
      el.statusMsg.textContent = '';
      renderSdSummary(records, skipped, file.name);
      renderSdCharts(records);
      renderSdTable(records, el.searchInput.value);
    };
    reader.readAsText(file);
  }

  function initLogViewerModal({ onPlotRoute } = {}) {
    onPlotRouteCallback = onPlotRoute;

    el.modal = document.getElementById('modal-log-viewer');
    el.btnOpen = document.getElementById('btn-open-log-viewer');
    el.btnClose = document.getElementById('btn-close-log-viewer');
    el.dropzone = document.getElementById('sd-dropzone');
    el.fileInput = document.getElementById('sd-file-input');
    el.resultsWrap = document.getElementById('sd-results-wrap');
    el.fileMeta = document.getElementById('sd-file-meta');
    el.statusMsg = document.getElementById('sd-status-msg');
    el.statCount = document.getElementById('sd-stat-count');
    el.statTemp = document.getElementById('sd-stat-temp');
    el.statHum = document.getElementById('sd-stat-hum');
    el.statPres = document.getElementById('sd-stat-pres');
    el.statGps = document.getElementById('sd-stat-gps');
    el.canvasEnv = document.getElementById('chart-sd-env');
    el.canvasPres = document.getElementById('chart-sd-pres');
    el.searchInput = document.getElementById('sd-search-input');
    el.tableCount = document.getElementById('sd-table-count');
    el.tableBody = document.getElementById('sd-table-body');
    el.btnPlotMap = document.getElementById('btn-sd-plot-map');
    el.btnSaveDb = document.getElementById('btn-sd-save-db');

    if (!el.modal || !el.btnOpen) return;

    const openModal = () => {
      el.modal.classList.remove('hidden');
      el.modal.classList.add('flex');
    };
    const closeModal = () => {
      el.modal.classList.add('hidden');
      el.modal.classList.remove('flex');
    };

    el.btnOpen.addEventListener('click', openModal);
    el.btnClose.addEventListener('click', closeModal);

    el.dropzone.addEventListener('click', () => el.fileInput.click());
    el.fileInput.addEventListener('change', (e) => {
      if (e.target.files && e.target.files[0]) {
        handleFile(e.target.files[0]);
      }
    });

    el.dropzone.addEventListener('dragover', (e) => {
      e.preventDefault();
      el.dropzone.classList.add('border-indigo-500', 'bg-indigo-50/70');
    });
    el.dropzone.addEventListener('dragleave', () => {
      el.dropzone.classList.remove('border-indigo-500', 'bg-indigo-50/70');
    });
    el.dropzone.addEventListener('drop', (e) => {
      e.preventDefault();
      el.dropzone.classList.remove('border-indigo-500', 'bg-indigo-50/70');
      if (e.dataTransfer.files && e.dataTransfer.files[0]) {
        handleFile(e.dataTransfer.files[0]);
      }
    });

    el.searchInput.addEventListener('input', (e) => {
      renderSdTable(parsedRecords, e.target.value);
    });

    el.btnPlotMap.addEventListener('click', () => {
      const coords = parsedRecords
        .map((r) => xyToLngLat(r.x, r.y))
        .filter(Boolean);
      if (coords.length && onPlotRouteCallback) {
        onPlotRouteCallback(coords);
        closeModal();
      }
    });

    el.btnSaveDb.addEventListener('click', async () => {
      if (!parsedRecords.length) return;
      el.btnSaveDb.disabled = true;
      el.statusMsg.textContent = `Guardando ${parsedRecords.length} registros en MySQL vía API...`;
      el.statusMsg.className = 'text-xs font-semibold text-indigo-600';

      try {
        const res = await importSdLogs(parsedRecords);
        el.statusMsg.textContent = res.message || `Se guardaron ${res.insertedCount} registros en MySQL.`;
        el.statusMsg.className = 'text-xs font-semibold text-emerald-600';
      } catch (err) {
        el.statusMsg.textContent = `Error al guardar en BD: ${err.message}`;
        el.statusMsg.className = 'text-xs font-semibold text-rose-600';
      } finally {
        el.btnSaveDb.disabled = false;
      }
    });
  }

  window.RoverApp.logViewer = {
    initLogViewerModal,
    parseLogText
  };
})();
