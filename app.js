(function () {
  'use strict';

  const GEOJSON_PATH = './data/kabupaten_jayapura_distrik.geojson';

  // 19 distinct, high-contrast cartographic colors
  const DISTRICT_PALETTE = [
    '#e6194b', // Airu - Crimson
    '#3cb44b', // Demta - Emerald
    '#ffe119', // Depapre - Bright Yellow
    '#4363d8', // Ebungfau - Royal Blue
    '#f58231', // Gresi Selatan - Tangerine
    '#911eb4', // Kaureh - Violet
    '#42d4f4', // Kemtuk - Cyan
    '#f032e6', // Kemtuk Gresi - Magenta
    '#bfef45', // Namblong - Lime
    '#fabed4', // Nimbokrang - Rose Pink
    '#469990', // Nimboran - Teal
    '#dcbeff', // Raveni Rara - Lavender
    '#9a6324', // Sentani - Amber Brown
    '#fffac8', // Sentani Barat - Cream Gold
    '#800000', // Sentani Timur - Maroon
    '#aaffc3', // Unurum Guay - Mint
    '#808000', // Waibu - Olive
    '#ffd8b1', // Yapsi - Apricot
    '#000075'  // Yokari - Deep Navy
  ];

  // Better balanced vibrant 19-color palette (maximizing readability against OSM & Satellite)
  const PALETTE_19 = [
    '#ef4444', // 1. Airu
    '#10b981', // 2. Demta
    '#f59e0b', // 3. Depapre
    '#3b82f6', // 4. Ebungfau
    '#f97316', // 5. Gresi Selatan
    '#8b5cf6', // 6. Kaureh
    '#06b6d4', // 7. Kemtuk
    '#ec4899', // 8. Kemtuk Gresi
    '#84cc16', // 9. Namblong
    '#14b8a6', // 10. Nimbokrang
    '#6366f1', // 11. Nimboran
    '#eab308', // 12. Raveni Rara
    '#d946ef', // 13. Sentani
    '#22c55e', // 14. Sentani Barat
    '#0ea5e9', // 15. Sentani Timur
    '#fb7185', // 16. Unurum Guay
    '#a855f7', // 17. Waibu
    '#2dd4bf', // 18. Yapsi
    '#facc15'  // 19. Yokari
  ];

  // State
  let map;
  let districtsLayer;
  let labelsLayerGroup;
  let fullBounds = null;
  let totalAreaKm2 = 0;
  let fillOpacity = 0.62;
  let selectedCode = null;
  const districtRecords = [];

  // DOM Elements
  const loadingOverlay = document.getElementById('loadingOverlay');
  const errorBanner = document.getElementById('errorBanner');
  const legendList = document.getElementById('legendList');
  const legendEmpty = document.getElementById('legendEmpty');
  const legendPanel = document.getElementById('legendPanel');
  const searchInput = document.getElementById('searchInput');
  const clearSearchBtn = document.getElementById('clearSearchBtn');
  const toggleLabelsBtn = document.getElementById('toggleLabelsBtn');
  const resetViewBtn = document.getElementById('resetViewBtn');
  const collapseLegendBtn = document.getElementById('collapseLegendBtn');
  const toggleLegendBtn = document.getElementById('toggleLegendBtn');
  const opacitySlider = document.getElementById('opacitySlider');
  const opacityValue = document.getElementById('opacityValue');
  const statTotalDistricts = document.getElementById('statTotalDistricts');
  const statTotalArea = document.getElementById('statTotalArea');
  const districtCount = document.getElementById('districtCount');
  const hoverHud = document.getElementById('hoverHud');
  const hoverSwatch = document.getElementById('hoverSwatch');
  const hoverName = document.getElementById('hoverName');
  const hoverMeta = document.getElementById('hoverMeta');

  // --- Geometry helpers ---
  const EARTH_RADIUS_M = 6378137;
  const DEG_TO_RAD = Math.PI / 180;

  /**
   * Calculate spherical geodesic area (m^2) of a closed [lng, lat] ring.
   */
  function ringGeodesicAreaM2(ring) {
    if (!ring || ring.length < 3) return 0;
    let area = 0;
    const len = ring.length;
    for (let i = 0; i < len; i++) {
      const p1 = ring[i];
      const p2 = ring[(i + 1) % len];
      const lon1 = p1[0] * DEG_TO_RAD;
      const lat1 = p1[1] * DEG_TO_RAD;
      const lon2 = p2[0] * DEG_TO_RAD;
      const lat2 = p2[1] * DEG_TO_RAD;
      area += (lon2 - lon1) * (2 + Math.sin(lat1) + Math.sin(lat2));
    }
    return Math.abs((area * EARTH_RADIUS_M * EARTH_RADIUS_M) / 2);
  }

  function geometryAreaKm2(geometry) {
    if (!geometry) return 0;
    const polygons =
      geometry.type === 'Polygon'
        ? [geometry.coordinates]
        : geometry.type === 'MultiPolygon'
        ? geometry.coordinates
        : [];

    let totalM2 = 0;
    for (const poly of polygons) {
      if (!poly.length) continue;
      totalM2 += ringGeodesicAreaM2(poly[0]);
      for (let i = 1; i < poly.length; i++) {
        totalM2 -= ringGeodesicAreaM2(poly[i]);
      }
    }
    return Math.max(0, totalM2 / 1_000_000);
  }

  function haversineKm(p1, p2) {
    const dLat = (p2[1] - p1[1]) * DEG_TO_RAD;
    const dLon = (p2[0] - p1[0]) * DEG_TO_RAD;
    const lat1 = p1[1] * DEG_TO_RAD;
    const lat2 = p2[1] * DEG_TO_RAD;
    const a =
      Math.sin(dLat / 2) ** 2 +
      Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
    return (2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(a))) / 1000;
  }

  function geometryPerimeterKm(geometry) {
    if (!geometry) return 0;
    const polygons =
      geometry.type === 'Polygon'
        ? [geometry.coordinates]
        : geometry.type === 'MultiPolygon'
        ? geometry.coordinates
        : [];
    let km = 0;
    for (const poly of polygons) {
      for (const ring of poly) {
        for (let i = 0; i < ring.length - 1; i++) {
          km += haversineKm(ring[i], ring[i + 1]);
        }
      }
    }
    return km;
  }

  function planarRingArea(ring) {
    let a = 0;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      a += (ring[j][0] + ring[i][0]) * (ring[j][1] - ring[i][1]);
    }
    return Math.abs(a / 2);
  }

  function ringCentroidLatLng(ring) {
    let x = 0;
    let y = 0;
    let a = 0;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const f = ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1];
      x += (ring[j][0] + ring[i][0]) * f;
      y += (ring[j][1] + ring[i][1]) * f;
      a += f;
    }
    a *= 3;
    if (Math.abs(a) < 1e-12) {
      const sum = ring.reduce((acc, p) => [acc[0] + p[0], acc[1] + p[1]], [0, 0]);
      return [sum[1] / ring.length, sum[0] / ring.length];
    }
    return [y / a, x / a];
  }

  function largestPolygonCentroid(geometry) {
    const polygons =
      geometry.type === 'Polygon'
        ? [geometry.coordinates]
        : geometry.coordinates;
    let bestRing = polygons[0][0];
    let bestArea = -1;
    for (const poly of polygons) {
      const area = planarRingArea(poly[0]);
      if (area > bestArea) {
        bestArea = area;
        bestRing = poly[0];
      }
    }
    return ringCentroidLatLng(bestRing);
  }

  function formatNumber(num, decimals = 2) {
    return num.toLocaleString('id-ID', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals
    });
  }

  function initMap() {
    map = L.map('map', {
      center: [-2.78, 140.25],
      zoom: 9,
      zoomControl: false,
      minZoom: 7,
      maxZoom: 18
    });

    L.control.zoom({ position: 'topleft' }).addTo(map);
    L.control.scale({ imperial: false, position: 'bottomright' }).addTo(map);

    // Basemap Layers
    const osmLayer = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors'
    });

    const satelliteLayer = L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      {
        maxZoom: 19,
        attribution:
          'Tiles &copy; Esri &mdash; Source: Esri, Maxar, Earthstar Geographics, and the GIS User Community'
      }
    );

    const topoLayer = L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', {
      maxZoom: 17,
      attribution:
        'Map data: &copy; OpenStreetMap contributors, SRTM | Map style: &copy; OpenTopoMap'
    });

    osmLayer.addTo(map);

    districtsLayer = L.geoJSON(null, {
      style: styleFeature,
      onEachFeature: onEachDistrict
    }).addTo(map);

    labelsLayerGroup = L.layerGroup().addTo(map);

    const baseMaps = {
      'OpenStreetMap': osmLayer,
      'Satelit (Esri World Imagery)': satelliteLayer,
      'Topografi (OpenTopoMap)': topoLayer
    };

    const overlayMaps = {
      'Batas 19 Distrik': districtsLayer,
      'Label Nama Distrik': labelsLayerGroup
    };

    L.control.layers(baseMaps, overlayMaps, {
      position: 'topright',
      collapsed: false
    }).addTo(map);

    // Sync style & UI when layers change
    map.on('baselayerchange', (e) => {
      const mapEl = document.getElementById('map');
      if (e.name.includes('Satelit')) {
        mapEl.classList.add('satellite-mode');
      } else {
        mapEl.classList.remove('satellite-mode');
      }
    });

    map.on('overlayadd', (e) => {
      if (e.layer === labelsLayerGroup) {
        toggleLabelsBtn.classList.add('active');
      }
    });

    map.on('overlayremove', (e) => {
      if (e.layer === labelsLayerGroup) {
        toggleLabelsBtn.classList.remove('active');
      }
    });
  }

  function getDistrictColor(index) {
    const palette = PALETTE_19.length >= 19 ? PALETTE_19 : DISTRICT_PALETTE;
    return palette[index % palette.length];
  }

  function styleFeature(feature) {
    const isSelected = selectedCode && feature.properties.kode_bps === selectedCode;
    return {
      fillColor: feature.properties._color,
      weight: isSelected ? 3.5 : 1.6,
      opacity: 1,
      color: isSelected ? '#ffffff' : '#0f172a',
      dashArray: isSelected ? '' : '',
      fillOpacity: isSelected ? Math.min(0.92, fillOpacity + 0.18) : fillOpacity
    };
  }

  function buildPopupHtml(record) {
    const sharePct = totalAreaKm2 > 0 ? (record.areaKm2 / totalAreaKm2) * 100 : 0;
    return `
      <div class="popup-card">
        <div class="popup-header">
          <span class="popup-color-dot" style="background:${record.color};"></span>
          <div>
            <div class="popup-title">Distrik ${record.name}</div>
            <div class="popup-subtitle">${record.kabupaten}, Provinsi ${record.provinsi}</div>
          </div>
        </div>
        <div class="popup-grid">
          <div class="popup-field">
            <span class="popup-field-label">Kode BPS</span>
            <span class="popup-field-value">${record.code}</span>
          </div>
          <div class="popup-field">
            <span class="popup-field-label">ID GADM</span>
            <span class="popup-field-value">${record.gid}</span>
          </div>
          <div class="popup-field">
            <span class="popup-field-label">Estimasi Luas</span>
            <span class="popup-field-value">${formatNumber(record.areaKm2, 1)} km²</span>
          </div>
          <div class="popup-field">
            <span class="popup-field-label">Porsi Wilayah</span>
            <span class="popup-field-value">${formatNumber(sharePct, 1)}%</span>
          </div>
          <div class="popup-field">
            <span class="popup-field-label">Keliling Batas</span>
            <span class="popup-field-value">${formatNumber(record.perimeterKm, 1)} km</span>
          </div>
          <div class="popup-field">
            <span class="popup-field-label">Titik Tengah</span>
            <span class="popup-field-value">${record.centroid[0].toFixed(3)}, ${record.centroid[1].toFixed(3)}</span>
          </div>
        </div>
        <div class="popup-actions">
          <button class="popup-btn" data-action="zoom" data-code="${record.code}">Zoom ke Distrik</button>
          <button class="popup-btn popup-btn-ghost" data-action="reset">Zoom Penuh</button>
        </div>
      </div>
    `;
  }

  function onEachDistrict(feature, layer) {
    const p = feature.properties;
    const record = districtRecords.find((r) => r.code === p.kode_bps);

    layer.bindPopup(() => buildPopupHtml(record), {
      maxWidth: 320,
      closeButton: true
    });

    layer.on({
      mouseover: (e) => {
        const target = e.target;
        target.setStyle({
          weight: 3,
          color: '#ffffff',
          fillOpacity: Math.min(0.92, fillOpacity + 0.16)
        });
        target.bringToFront();

        hoverSwatch.style.background = record.color;
        hoverName.textContent = `Distrik ${record.name}`;
        hoverMeta.textContent = `Kode ${record.code} • ±${formatNumber(record.areaKm2, 1)} km²`;
        hoverHud.classList.remove('hidden');
      },
      mouseout: (e) => {
        districtsLayer.resetStyle(e.target);
        hoverHud.classList.add('hidden');
      },
      click: () => {
        selectDistrict(record.code, false);
      }
    });

    if (record) {
      record.layer = layer;
    }
  }

  function selectDistrict(code, shouldZoom = true) {
    selectedCode = code;
    districtsLayer.setStyle(styleFeature);

    const record = districtRecords.find((r) => r.code === code);
    if (!record) return;

    document.querySelectorAll('.legend-item').forEach((el) => {
      el.classList.toggle('selected', el.dataset.code === code);
      if (el.dataset.code === code) {
        el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      }
    });

    if (record.layer) {
      record.layer.bringToFront();
      if (shouldZoom) {
        map.flyToBounds(record.layer.getBounds(), {
          padding: [48, 48],
          maxZoom: 12,
          duration: 0.65
        });
      }
      record.layer.openPopup(record.centroid);
    }
  }

  function renderLegend(filterText = '') {
    const query = filterText.trim().toLowerCase();
    const filtered = districtRecords.filter(
      (r) =>
        r.name.toLowerCase().includes(query) ||
        r.code.toLowerCase().includes(query)
    );

    legendList.innerHTML = '';
    legendEmpty.classList.toggle('hidden', filtered.length > 0);

    for (const rec of filtered) {
      const li = document.createElement('li');
      li.className = 'legend-item' + (selectedCode === rec.code ? ' selected' : '');
      li.dataset.code = rec.code;
      li.title = `Klik untuk melihat Distrik ${rec.name}`;

      li.innerHTML = `
        <div class="legend-item-left">
          <span class="legend-swatch" style="background:${rec.color};"></span>
          <span class="legend-name">${rec.index}. ${rec.name}</span>
        </div>
        <span class="legend-area">${formatNumber(rec.areaKm2, 0)} km²</span>
      `;

      li.addEventListener('click', () => {
        selectDistrict(rec.code, true);
      });

      li.addEventListener('mouseenter', () => {
        if (rec.layer) {
          rec.layer.setStyle({
            weight: 3,
            color: '#ffffff',
            fillOpacity: Math.min(0.92, fillOpacity + 0.16)
          });
          rec.layer.bringToFront();
        }
      });

      li.addEventListener('mouseleave', () => {
        if (rec.layer) {
          districtsLayer.resetStyle(rec.layer);
        }
      });

      legendList.appendChild(li);
    }
  }

  function createDistrictLabels() {
    labelsLayerGroup.clearLayers();
    for (const rec of districtRecords) {
      const icon = L.divIcon({
        className: 'district-label-marker',
        html: `<span class="district-label-text">${rec.name}</span>`,
        iconSize: null
      });
      const marker = L.marker(rec.centroid, {
        icon,
        interactive: false,
        keyboard: false
      });
      labelsLayerGroup.addLayer(marker);
    }
  }

  async function loadDistrictData() {
    try {
      const res = await fetch(GEOJSON_PATH);
      if (!res.ok) {
        throw new Error(`Gagal memuat GeoJSON (${res.status} ${res.statusText})`);
      }
      const geojson = await res.json();
      if (!geojson || !Array.isArray(geojson.features) || geojson.features.length === 0) {
        throw new Error('Data GeoJSON kosong atau format tidak valid.');
      }

      // Enrich features with color, area, perimeter, centroid
      geojson.features.forEach((feature, idx) => {
        const props = feature.properties;
        const color = getDistrictColor(idx);
        props._color = color;

        const areaKm2 = geometryAreaKm2(feature.geometry);
        const perimeterKm = geometryPerimeterKm(feature.geometry);
        const centroid = largestPolygonCentroid(feature.geometry);

        totalAreaKm2 += areaKm2;
        districtRecords.push({
          index: idx + 1,
          name: props.distrik || props.NAME_3,
          code: props.kode_bps || props.CC_3 || '-',
          gid: props.GID_3 || '-',
          kabupaten: props.kabupaten || 'Kabupaten Jayapura',
          provinsi: props.provinsi || 'Papua',
          color,
          areaKm2,
          perimeterKm,
          centroid,
          layer: null
        });
      });

      districtsLayer.addData(geojson);
      fullBounds = districtsLayer.getBounds();
      map.fitBounds(fullBounds, { padding: [32, 32] });

      createDistrictLabels();
      renderLegend();

      districtCount.textContent = districtRecords.length;
      statTotalDistricts.textContent = districtRecords.length;
      statTotalArea.textContent = `${formatNumber(totalAreaKm2, 0)} km²`;
    } catch (err) {
      console.error(err);
      errorBanner.textContent = `Terjadi kesalahan: ${err.message}`;
      errorBanner.classList.remove('hidden');
    } finally {
      loadingOverlay.classList.add('hidden');
    }
  }

  function bindUIEvents() {
    // Search
    searchInput.addEventListener('input', (e) => {
      const val = e.target.value;
      clearSearchBtn.classList.toggle('hidden', val.length === 0);
      renderLegend(val);
    });

    clearSearchBtn.addEventListener('click', () => {
      searchInput.value = '';
      clearSearchBtn.classList.add('hidden');
      renderLegend('');
      searchInput.focus();
    });

    // Toggle Labels
    toggleLabelsBtn.addEventListener('click', () => {
      if (map.hasLayer(labelsLayerGroup)) {
        map.removeLayer(labelsLayerGroup);
      } else {
        map.addLayer(labelsLayerGroup);
      }
    });

    // Reset full view
    resetViewBtn.addEventListener('click', () => {
      selectedCode = null;
      districtsLayer.setStyle(styleFeature);
      map.closePopup();
      document.querySelectorAll('.legend-item').forEach((el) => el.classList.remove('selected'));
      if (fullBounds) {
        map.flyToBounds(fullBounds, { padding: [32, 32], duration: 0.65 });
      }
    });

    // Collapse Legend
    collapseLegendBtn.addEventListener('click', () => {
      legendPanel.classList.toggle('collapsed');
    });

    // Mobile toggle legend
    toggleLegendBtn.addEventListener('click', () => {
      legendPanel.classList.toggle('mobile-hidden');
    });

    // Opacity slider
    opacitySlider.addEventListener('input', (e) => {
      const pct = Number(e.target.value);
      fillOpacity = pct / 100;
      opacityValue.textContent = `${pct}%`;
      districtsLayer.setStyle(styleFeature);
    });

    // Popup button delegation
    document.addEventListener('click', (e) => {
      const btn = e.target.closest('.popup-btn');
      if (!btn) return;
      const action = btn.dataset.action;
      if (action === 'zoom') {
        selectDistrict(btn.dataset.code, true);
      } else if (action === 'reset') {
        resetViewBtn.click();
      }
    });
  }

  document.addEventListener('DOMContentLoaded', () => {
    initMap();
    bindUIEvents();
    loadDistrictData();
  });
})();
