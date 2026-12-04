(function () {
  'use strict';

  // Relative paths without leading slash for GitHub Pages compatibility
  const GEOJSON_PATH = 'data/kabupaten_jayapura_distrik.geojson';
  const INFO_DISTRIK_PATH = 'data/info_distrik.json';
  const LOKASI_PENTING_PATH = 'data/lokasi_penting.json';

  // 19 harmonious earth-tone / muted editorial cartographic colors
  const PALETTE_19 = [
    '#8FA889', // 1. Airu (Sage Green)
    '#D8C39E', // 2. Demta (Warm Sand)
    '#7C96A4', // 3. Depapre (Slate Blue-Gray)
    '#C88B70', // 4. Ebungfau (Soft Terracotta)
    '#B9B890', // 5. Gresi Selatan (Pale Olive)
    '#DFCFAF', // 6. Kaureh (Parchment Cream)
    '#A4B494', // 7. Kemtuk (Meadow Sage)
    '#C9A489', // 8. Kemtuk Gresi (Warm Clay)
    '#94A79F', // 9. Namblong (Eucalyptus Gray-Green)
    '#D1B17E', // 10. Nimbokrang (Soft Ochre)
    '#8E9EB2', // 11. Nimboran (Dusty Blue-Gray)
    '#B87A62', // 12. Raveni Rara (Muted Terracotta)
    '#5C7D6B', // 13. Sentani (Deep Sage Forest)
    '#D5C8A9', // 14. Sentani Barat (Linen Sand)
    '#758E8C', // 15. Sentani Timur (Seafoam Slate)
    '#B8A38E', // 16. Unurum Guay (Warm Stone)
    '#A9755A', // 17. Waibu (Earthy Sienna)
    '#9CA67C', // 18. Yapsi (Lichen Olive)
    '#8BA5AC'  // 19. Yokari (Coastal Gray-Blue)
  ];

  // Earth-tone editorial category styles for Lokasi Penting
  const CATEGORY_STYLES = {
    'Transportasi': { color: '#4A6B7C', svg: '<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.8 19.8 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.12 4.18 2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z"/>' },
    'Pemerintahan': { color: '#234E3D', svg: '<path d="M3 21h18"/><path d="M5 21V7l7-4 7 4v14"/><path d="M9 21v-6h6v6"/>' },
    'Kesehatan': { color: '#A45A3D', svg: '<path d="M12 5v14"/><path d="M5 12h14"/>' },
    'Olahraga & Publik': { color: '#586B5C', svg: '<circle cx="12" cy="12" r="9"/><path d="M8 12h8"/><path d="M12 8v8"/>' },
    'Wisata & Budaya': { color: '#9B743B', svg: '<path d="M12 2l3 7h7l-5.5 4.2 2.1 6.8L12 16l-6.6 4 2.1-6.8L2 9h7z"/>' },
    'Wisata Alam': { color: '#3B6E52', svg: '<path d="M8 3l4 8 5-5 5 15H2L8 3z"/>' },
    'Sejarah': { color: '#7A4E3A', svg: '<path d="M6 22V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18Z"/><path d="M6 12h12"/><path d="M10 6h4"/>' }
  };

  // State
  let map;
  let districtsLayer;
  let labelsLayerGroup;
  let landmarksLayerGroup;
  let fullBounds = null;
  let totalAreaKm2 = 0;
  let totalPopulation = 0;
  let fillOpacity = 0.65;
  let colorMode = 'district'; // 'district' | 'density'
  let isSatellite = false;
  let selectedCode = null;
  const districtRecords = [];
  const landmarkRecords = [];

  // DOM Elements
  const loadingOverlay = document.getElementById('loadingOverlay');
  const errorBanner = document.getElementById('errorBanner');
  const legendList = document.getElementById('legendList');
  const legendEmpty = document.getElementById('legendEmpty');
  const legendPanel = document.getElementById('legendPanel');
  const densityLegendBox = document.getElementById('densityLegendBox');
  const modeDistrictBtn = document.getElementById('modeDistrictBtn');
  const modeDensityBtn = document.getElementById('modeDensityBtn');
  const searchInput = document.getElementById('searchInput');
  const clearSearchBtn = document.getElementById('clearSearchBtn');
  const toggleLabelsBtn = document.getElementById('toggleLabelsBtn');
  const resetViewBtn = document.getElementById('resetViewBtn');
  const collapseLegendBtn = document.getElementById('collapseLegendBtn');
  const toggleLegendBtn = document.getElementById('toggleLegendBtn');
  const opacitySlider = document.getElementById('opacitySlider');
  const opacityValue = document.getElementById('opacityValue');
  const statTotalPopulation = document.getElementById('statTotalPopulation');
  const statAdminUnits = document.getElementById('statAdminUnits');
  const statTotalDistricts = document.getElementById('statTotalDistricts');
  const statTotalArea = document.getElementById('statTotalArea');
  const districtCount = document.getElementById('districtCount');
  const landmarkCount = document.getElementById('landmarkCount');
  const hoverHud = document.getElementById('hoverHud');
  const hoverSwatch = document.getElementById('hoverSwatch');
  const hoverName = document.getElementById('hoverName');
  const hoverMeta = document.getElementById('hoverMeta');

  // --- Geometry helpers ---
  const EARTH_RADIUS_M = 6378137;
  const DEG_TO_RAD = Math.PI / 180;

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
    return Number(num).toLocaleString('id-ID', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals
    });
  }

  function formatInt(num) {
    return Math.round(Number(num)).toLocaleString('id-ID');
  }

  // --- Density Color Scale (Editorial Earth-Tone) ---
  function getDensityTier(density) {
    if (density > 100) return { color: '#6D3321', label: 'Sangat Padat' };
    if (density >= 40) return { color: '#A45A3D', label: 'Padat' };
    if (density >= 15) return { color: '#C78B62', label: 'Sedang' };
    if (density >= 5) return { color: '#D8BC8E', label: 'Jarang' };
    return { color: '#EDE7DA', label: 'Sangat Jarang' };
  }

  function getActiveColor(record) {
    if (colorMode === 'density') {
      return getDensityTier(record.density).color;
    }
    return record.districtColor;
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
    landmarksLayerGroup = L.layerGroup().addTo(map);

    const baseMaps = {
      'OpenStreetMap': osmLayer,
      'Satelit (Esri World Imagery)': satelliteLayer,
      'Topografi (OpenTopoMap)': topoLayer
    };

    const overlayMaps = {
      'Batas 19 Distrik': districtsLayer,
      'Label Nama Distrik': labelsLayerGroup,
      'Lokasi Penting': landmarksLayerGroup
    };

    L.control.layers(baseMaps, overlayMaps, {
      position: 'topright',
      collapsed: false
    }).addTo(map);

    map.on('baselayerchange', (e) => {
      const mapEl = document.getElementById('map');
      isSatellite = e.name.includes('Satelit');
      if (isSatellite) {
        mapEl.classList.add('satellite-mode');
      } else {
        mapEl.classList.remove('satellite-mode');
      }
      districtsLayer.setStyle(styleFeature);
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

  function styleFeature(feature) {
    const code = feature.properties.kode_bps;
    const record = districtRecords.find((r) => r.code === code);
    const isSelected = selectedCode && code === selectedCode;
    const activeColor = record ? getActiveColor(record) : feature.properties._color;
    const defaultStroke = isSatellite ? '#EFECE4' : '#3A403C';
    const selectedStroke = isSatellite ? '#FFFFFF' : '#1E2320';

    return {
      fillColor: activeColor,
      weight: isSelected ? 3.2 : 1.4,
      opacity: 1,
      color: isSelected ? selectedStroke : defaultStroke,
      fillOpacity: isSelected ? Math.min(0.9, fillOpacity + 0.16) : fillOpacity
    };
  }

  function buildDistrictPopupHtml(record) {
    const popShare = totalPopulation > 0 ? (record.population / totalPopulation) * 100 : 0;
    const densityTier = getDensityTier(record.density);
    const activeColor = getActiveColor(record);
    const adminSummary =
      record.kelurahan > 0
        ? `${record.kelurahan} Kelurahan, ${record.kampung} Kampung`
        : `${record.kampung} Kampung`;

    return `
      <div class="popup-card">
        <div class="popup-header">
          <span class="popup-color-dot" style="background:${activeColor};"></span>
          <div>
            <div class="popup-title">Distrik ${record.name}</div>
            <div class="popup-subtitle">Ibu Kota: <strong>${record.capital}</strong> • Kode BPS ${record.code}</div>
            <span class="popup-badge">Kepadatan: ${densityTier.label}</span>
          </div>
        </div>
        <div class="popup-grid">
          <div class="popup-field">
            <span class="popup-field-label">Estimasi Penduduk</span>
            <span class="popup-field-value">${formatInt(record.population)} jiwa (${formatNumber(popShare, 1)}%)</span>
          </div>
          <div class="popup-field">
            <span class="popup-field-label">Kepadatan</span>
            <span class="popup-field-value">${formatNumber(record.density, 1)} jiwa/km²</span>
          </div>
          <div class="popup-field">
            <span class="popup-field-label">Wilayah Administrasi</span>
            <span class="popup-field-value">${adminSummary}</span>
          </div>
          <div class="popup-field">
            <span class="popup-field-label">Luas Wilayah</span>
            <span class="popup-field-value">${formatNumber(record.bpsAreaKm2, 1)} km²</span>
          </div>
        </div>
        <div class="popup-desc">
          <strong>Ciri Khas:</strong> ${record.ciriKhas}
        </div>
        <div class="popup-source-note">ID GADM: ${record.gid} • Ref: BPS Kab. Jayapura</div>
        <div class="popup-actions">
          <button class="popup-btn" data-action="zoom" data-code="${record.code}">Zoom ke Distrik</button>
          <button class="popup-btn popup-btn-ghost" data-action="reset">Zoom Penuh</button>
        </div>
      </div>
    `;
  }

  function onEachDistrict(feature, layer) {
    const code = feature.properties.kode_bps;
    const record = districtRecords.find((r) => r.code === code);

    layer.bindPopup(() => buildDistrictPopupHtml(record), {
      maxWidth: 345,
      closeButton: true
    });

    layer.on({
      mouseover: (e) => {
        const target = e.target;
        target.setStyle({
          weight: 2.8,
          color: isSatellite ? '#FFFFFF' : '#234E3D',
          fillOpacity: Math.min(0.9, fillOpacity + 0.14)
        });
        target.bringToFront();

        hoverSwatch.style.background = getActiveColor(record);
        hoverName.textContent = `Distrik ${record.name}`;
        hoverMeta.textContent =
          colorMode === 'density'
            ? `${formatNumber(record.density, 1)} jiwa/km² (${getDensityTier(record.density).label}) • ${formatInt(record.population)} jiwa`
            : `Ibu kota: ${record.capital} • ±${formatInt(record.population)} jiwa • ${record.kampung + record.kelurahan} wil.`;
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
    let list = districtRecords.filter(
      (r) =>
        r.name.toLowerCase().includes(query) ||
        r.capital.toLowerCase().includes(query) ||
        r.code.toLowerCase().includes(query)
    );

    if (colorMode === 'density') {
      list = [...list].sort((a, b) => b.density - a.density);
    } else {
      list = [...list].sort((a, b) => a.index - b.index);
    }

    legendList.innerHTML = '';
    legendEmpty.classList.toggle('hidden', list.length > 0);

    for (const rec of list) {
      const swatchColor = getActiveColor(rec);
      const rightStat =
        colorMode === 'density'
          ? `${formatNumber(rec.density, 1)} /km²`
          : `${formatInt(rec.population)} jw`;
      const subText =
        colorMode === 'density'
          ? `${getDensityTier(rec.density).label} • ${formatInt(rec.population)} jiwa`
          : `Ibu kota: ${rec.capital}`;

      const li = document.createElement('li');
      li.className = 'legend-item' + (selectedCode === rec.code ? ' selected' : '');
      li.dataset.code = rec.code;
      li.title = `Klik untuk melihat profil Distrik ${rec.name}`;

      li.innerHTML = `
        <div class="legend-item-left">
          <span class="legend-swatch" style="background:${swatchColor};"></span>
          <div class="legend-name-wrap">
            <span class="legend-name">${rec.index}. ${rec.name}</span>
            <span class="legend-sub">${subText}</span>
          </div>
        </div>
        <span class="legend-area">${rightStat}</span>
      `;

      li.addEventListener('click', () => {
        selectDistrict(rec.code, true);
      });

      li.addEventListener('mouseenter', () => {
        if (rec.layer) {
          rec.layer.setStyle({
            weight: 2.8,
            color: isSatellite ? '#FFFFFF' : '#234E3D',
            fillOpacity: Math.min(0.9, fillOpacity + 0.14)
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

  function setColorMode(mode) {
    colorMode = mode;
    modeDistrictBtn.classList.toggle('active', mode === 'district');
    modeDensityBtn.classList.toggle('active', mode === 'density');
    densityLegendBox.classList.toggle('hidden', mode !== 'density');

    districtsLayer.setStyle(styleFeature);
    renderLegend(searchInput.value);

    // Refresh open popup if one is open so badge & color dot update
    if (selectedCode) {
      const rec = districtRecords.find((r) => r.code === selectedCode);
      if (rec && rec.layer && rec.layer.isPopupOpen()) {
        rec.layer.setPopupContent(buildDistrictPopupHtml(rec));
      }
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

  function buildLandmarkPopupHtml(loc, badgeColor) {
    return `
      <div class="popup-card">
        <div class="popup-header">
          <span class="popup-color-dot" style="background:${badgeColor};"></span>
          <div>
            <div class="popup-title">${loc.nama}</div>
            <div class="popup-subtitle">Distrik ${loc.distrik}</div>
            <span class="popup-badge" style="border-color:${badgeColor}66;color:${badgeColor};background:${badgeColor}18;">${loc.kategori}</span>
          </div>
        </div>
        <div class="popup-grid">
          <div class="popup-field popup-field-wide">
            <span class="popup-field-label">Alamat / Lokasi</span>
            <span class="popup-field-value">${loc.alamat}</span>
          </div>
          <div class="popup-field popup-field-wide">
            <span class="popup-field-label">Koordinat GPS</span>
            <span class="popup-field-value">${loc.lat.toFixed(5)}, ${loc.lng.toFixed(5)}</span>
          </div>
        </div>
        <div class="popup-desc">${loc.deskripsi}</div>
        <div class="popup-actions">
          <button class="popup-btn" data-action="zoom-landmark" data-id="${loc.id}">Zoom ke Lokasi</button>
          <button class="popup-btn popup-btn-ghost" data-action="reset">Zoom Penuh</button>
        </div>
      </div>
    `;
  }

  function createLandmarksLayer(lokasiList) {
    landmarksLayerGroup.clearLayers();
    landmarkRecords.length = 0;

    for (const loc of lokasiList) {
      const catStyle = CATEGORY_STYLES[loc.kategori] || {
        color: '#0ea5e9',
        svg: '<circle cx="12" cy="12" r="5"/>'
      };

      const icon = L.divIcon({
        className: 'landmark-pin-wrapper',
        html: `
          <div class="landmark-pin" style="background:${catStyle.color};" title="${loc.nama}">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
              ${catStyle.svg}
            </svg>
          </div>
        `,
        iconSize: [30, 30],
        iconAnchor: [15, 28],
        popupAnchor: [0, -26]
      });

      const marker = L.marker([loc.lat, loc.lng], { icon, zIndexOffset: 300 });
      marker.bindTooltip(`${loc.nama} (${loc.kategori})`, {
        direction: 'top',
        offset: [0, -24],
        className: 'landmark-tooltip'
      });
      marker.bindPopup(() => buildLandmarkPopupHtml(loc, catStyle.color), {
        maxWidth: 330,
        closeButton: true
      });

      landmarksLayerGroup.addLayer(marker);
      landmarkRecords.push({ ...loc, marker });
    }
  }

  async function loadAllData() {
    try {
      const [geoRes, infoRes, locRes] = await Promise.all([
        fetch(GEOJSON_PATH),
        fetch(INFO_DISTRIK_PATH),
        fetch(LOKASI_PENTING_PATH)
      ]);

      if (!geoRes.ok) throw new Error(`Gagal memuat GeoJSON (${geoRes.status})`);
      if (!infoRes.ok) throw new Error(`Gagal memuat info distrik (${infoRes.status})`);
      if (!locRes.ok) throw new Error(`Gagal memuat lokasi penting (${locRes.status})`);

      const [geojson, infoJson, locJson] = await Promise.all([
        geoRes.json(),
        infoRes.json(),
        locRes.json()
      ]);

      if (!geojson || !Array.isArray(geojson.features) || geojson.features.length === 0) {
        throw new Error('Data GeoJSON kosong atau tidak valid.');
      }

      const infoByCode = new Map();
      for (const item of infoJson.distrik || []) {
        infoByCode.set(String(item.kode_bps), item);
      }

      totalAreaKm2 = 0;
      totalPopulation = 0;
      let totalBpsAreaKm2 = 0;

      geojson.features.forEach((feature, idx) => {
        const props = feature.properties;
        const code = String(props.kode_bps || props.CC_3 || '');
        const info = infoByCode.get(code) || {};
        const color = PALETTE_19[idx % PALETTE_19.length];
        props._color = color;

        const geoAreaKm2 = geometryAreaKm2(feature.geometry);
        const bpsAreaKm2 = Number(info.luas_km2) || geoAreaKm2;
        const population = Number(info.penduduk_estimasi) || 0;
        const density = Number(info.kepadatan_per_km2) || (bpsAreaKm2 > 0 ? population / bpsAreaKm2 : 0);
        const centroid = largestPolygonCentroid(feature.geometry);

        totalAreaKm2 += geoAreaKm2;
        totalBpsAreaKm2 += bpsAreaKm2;
        totalPopulation += population;

        districtRecords.push({
          index: idx + 1,
          name: info.nama || props.distrik || props.NAME_3,
          code,
          gid: props.GID_3 || '-',
          capital: info.ibu_kota || '-',
          population,
          density,
          bpsAreaKm2,
          geoAreaKm2,
          kelurahan: Number(info.jumlah_kelurahan) || 0,
          kampung: Number(info.jumlah_kampung) || 0,
          ciriKhas: info.ciri_khas || 'Belum ada deskripsi.',
          districtColor: color,
          centroid,
          layer: null
        });
      });

      districtsLayer.addData(geojson);
      fullBounds = districtsLayer.getBounds();
      map.fitBounds(fullBounds, { padding: [32, 32] });

      createDistrictLabels();

      const lokasiList = Array.isArray(locJson.lokasi) ? locJson.lokasi : [];
      createLandmarksLayer(lokasiList);

      renderLegend();

      // Populate county summary stats
      const meta = infoJson.metadata || {};
      const kelCount = meta.total_kelurahan ?? districtRecords.reduce((s, r) => s + r.kelurahan, 0);
      const kmpCount = meta.total_kampung ?? districtRecords.reduce((s, r) => s + r.kampung, 0);

      districtCount.textContent = districtRecords.length;
      landmarkCount.textContent = lokasiList.length;
      statTotalDistricts.textContent = districtRecords.length;
      statTotalPopulation.textContent = `${formatInt(totalPopulation)} jiwa`;
      statAdminUnits.textContent = `${kelCount} Kel • ${kmpCount} Kampung`;
      statTotalArea.textContent = `${formatInt(totalBpsAreaKm2)} km²`;
    } catch (err) {
      console.error(err);
      errorBanner.textContent = `Terjadi kesalahan: ${err.message}`;
      errorBanner.classList.remove('hidden');
    } finally {
      loadingOverlay.classList.add('hidden');
    }
  }

  function bindUIEvents() {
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

    modeDistrictBtn.addEventListener('click', () => setColorMode('district'));
    modeDensityBtn.addEventListener('click', () => setColorMode('density'));

    toggleLabelsBtn.addEventListener('click', () => {
      if (map.hasLayer(labelsLayerGroup)) {
        map.removeLayer(labelsLayerGroup);
      } else {
        map.addLayer(labelsLayerGroup);
      }
    });

    resetViewBtn.addEventListener('click', () => {
      selectedCode = null;
      districtsLayer.setStyle(styleFeature);
      map.closePopup();
      document.querySelectorAll('.legend-item').forEach((el) => el.classList.remove('selected'));
      if (fullBounds) {
        map.flyToBounds(fullBounds, { padding: [32, 32], duration: 0.65 });
      }
    });

    collapseLegendBtn.addEventListener('click', () => {
      legendPanel.classList.toggle('collapsed');
    });

    toggleLegendBtn.addEventListener('click', () => {
      legendPanel.classList.toggle('mobile-hidden');
    });

    opacitySlider.addEventListener('input', (e) => {
      const pct = Number(e.target.value);
      fillOpacity = pct / 100;
      opacityValue.textContent = `${pct}%`;
      districtsLayer.setStyle(styleFeature);
    });

    document.addEventListener('click', (e) => {
      const btn = e.target.closest('.popup-btn');
      if (!btn) return;
      const action = btn.dataset.action;
      if (action === 'zoom') {
        selectDistrict(btn.dataset.code, true);
      } else if (action === 'zoom-landmark') {
        const rec = landmarkRecords.find((l) => l.id === btn.dataset.id);
        if (rec) {
          map.flyTo([rec.lat, rec.lng], 14, { duration: 0.65 });
          rec.marker.openPopup();
        }
      } else if (action === 'reset') {
        resetViewBtn.click();
      }
    });
  }

  document.addEventListener('DOMContentLoaded', () => {
    initMap();
    bindUIEvents();
    loadAllData();
  });
})();
