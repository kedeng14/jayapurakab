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
    'Transportasi': { color: '#4A6B7C', svg: '<path d="M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z"/>' },
    'Pemerintahan': { color: '#234E3D', svg: '<path d="M3 21h18"/><path d="M5 21V7l7-4 7 4v14"/><path d="M9 21v-6h6v6"/>' },
    'Kesehatan': { color: '#A45A3D', svg: '<path d="M12 5v14"/><path d="M5 12h14"/>' },
    'Olahraga & Publik': { color: '#586B5C', svg: '<circle cx="12" cy="12" r="9"/><path d="M8 12h8"/><path d="M12 8v8"/>' },
    'Wisata & Budaya': { color: '#9B743B', svg: '<path d="M12 2l3 7h7l-5.5 4.2 2.1 6.8L12 16l-6.6 4 2.1-6.8L2 9h7z"/>' },
    'Wisata Alam': { color: '#3B6E52', svg: '<path d="M8 3l4 8 5-5 5 15H2L8 3z"/>' },
    'Sejarah': { color: '#7A4E3A', svg: '<path d="M6 22V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18Z"/><path d="M6 12h12"/><path d="M10 6h4"/>' }
  };

  // Real-time weather cache (TTL: 15 minutes)
  const WEATHER_TTL_MS = 15 * 60 * 1000;
  const weatherCache = new Map();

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
  const openStatsBtn = document.getElementById('openStatsBtn');
  const statsModal = document.getElementById('statsModal');
  const closeStatsBtn = document.getElementById('closeStatsBtn');
  const statsGrid = document.getElementById('statsGrid');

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

  // --- Real-Time Weather Helpers (Open-Meteo) ---
  function getWeatherInfo(weatherCode, isDay) {
    const code = Number(weatherCode);
    const day = Number(isDay) !== 0;

    if (code === 0) {
      if (day) {
        return {
          label: 'Cerah',
          iconType: 'sun',
          svg: `
            <svg width="30" height="30" viewBox="0 0 32 32" fill="none" aria-hidden="true">
              <g class="weather-svg-sun">
                <circle cx="16" cy="16" r="6" fill="#C78B62" stroke="#A45A3D" stroke-width="1.6"/>
                <path d="M16 4v3M16 25v3M4 16h3M25 16h3M7.5 7.5l2.2 2.2M22.3 22.3l2.2 2.2M24.5 7.5l-2.2 2.2M9.7 22.3l-2.2 2.2" stroke="#A45A3D" stroke-width="1.8" stroke-linecap="round"/>
              </g>
            </svg>`
        };
      }
      return {
        label: 'Cerah',
        iconType: 'moon',
        svg: `
          <svg width="30" height="30" viewBox="0 0 32 32" fill="none" aria-hidden="true">
            <path d="M21.5 18.8A8.2 8.2 0 0 1 13.2 10.5a8.1 8.1 0 0 1 .9-3.7A8.8 8.8 0 1 0 25.2 17.9a8.1 8.1 0 0 1-3.7.9Z" fill="#D8BC8E" stroke="#5A615C" stroke-width="1.6" stroke-linejoin="round"/>
          </svg>`
      };
    }

    if (code === 1 || code === 2) {
      const label = code === 1 ? 'Cerah Berawan' : 'Berawan Sebagian';
      return {
        label,
        iconType: 'partly-cloudy',
        svg: `
          <svg width="30" height="30" viewBox="0 0 32 32" fill="none" aria-hidden="true">
            ${day
              ? `<g class="weather-svg-sun"><circle cx="12" cy="12" r="4.2" fill="#D8BC8E" stroke="#A45A3D" stroke-width="1.5"/><path d="M12 4.5v1.8M12 17.7v1.8M4.5 12h1.8M17.7 12h1.8M6.8 6.8l1.3 1.3M15.9 15.9l1.3 1.3" stroke="#A45A3D" stroke-width="1.5" stroke-linecap="round"/></g>`
              : `<path d="M14.8 13.5a5 5 0 0 1-4.8-5 4.9 4.9 0 0 1 .5-2.2 5.3 5.3 0 1 0 6.5 6.5 4.9 4.9 0 0 1-2.2.7Z" fill="#D8BC8E" stroke="#5A615C" stroke-width="1.4"/>`}
            <path class="weather-svg-cloud" d="M11.5 24h11a4.2 4.2 0 0 0 .4-8.4 5.5 5.5 0 0 0-10.5-1.4A4.5 4.5 0 0 0 11.5 24Z" fill="#EFECE4" stroke="#5A615C" stroke-width="1.6" stroke-linejoin="round"/>
          </svg>`
      };
    }

    if (code === 3) {
      return {
        label: 'Berawan',
        iconType: 'cloud',
        svg: `
          <svg width="30" height="30" viewBox="0 0 32 32" fill="none" aria-hidden="true">
            <g class="weather-svg-cloud">
              <path d="M9.5 23h13.2a4.6 4.6 0 0 0 .5-9.2 6.2 6.2 0 0 0-11.8-1.6A5 5 0 0 0 9.5 23Z" fill="#E3DFD5" stroke="#5A615C" stroke-width="1.7" stroke-linejoin="round"/>
            </g>
          </svg>`
      };
    }

    if (code === 45 || code === 48) {
      return {
        label: 'Berkabut',
        iconType: 'fog',
        svg: `
          <svg width="30" height="30" viewBox="0 0 32 32" fill="none" aria-hidden="true">
            <g class="weather-svg-cloud">
              <path d="M9 17.5h14a3.8 3.8 0 0 0 .4-7.6 5.2 5.2 0 0 0-10-1.3A4.1 4.1 0 0 0 9 17.5Z" fill="#E3DFD5" stroke="#5A615C" stroke-width="1.5" stroke-linejoin="round"/>
              <path d="M7 21.5h18M9.5 25h13" stroke="#7B827D" stroke-width="1.8" stroke-linecap="round"/>
            </g>
          </svg>`
      };
    }

    if ([51, 53, 55, 56, 57].includes(code)) {
      return {
        label: 'Gerimis',
        iconType: 'drizzle',
        svg: `
          <svg width="30" height="30" viewBox="0 0 32 32" fill="none" aria-hidden="true">
            <path class="weather-svg-cloud" d="M9 19.5h14a4 4 0 0 0 .4-8 5.4 5.4 0 0 0-10.3-1.4A4.3 4.3 0 0 0 9 19.5Z" fill="#E3DFD5" stroke="#5A615C" stroke-width="1.6" stroke-linejoin="round"/>
            <g class="weather-svg-rain" stroke="#4A6B7C" stroke-width="1.7" stroke-linecap="round">
              <path d="M11.5 23v2.2M16 23v2.2M20.5 23v2.2"/>
            </g>
          </svg>`
      };
    }

    if ([61, 63, 65, 66, 67].includes(code)) {
      let label = 'Hujan Ringan';
      if (code === 63) label = 'Hujan Sedang';
      if (code === 65 || code === 67) label = 'Hujan Lebat';
      return {
        label,
        iconType: 'rain',
        svg: `
          <svg width="30" height="30" viewBox="0 0 32 32" fill="none" aria-hidden="true">
            <path class="weather-svg-cloud" d="M9 19h14a4 4 0 0 0 .4-8 5.4 5.4 0 0 0-10.3-1.4A4.3 4.3 0 0 0 9 19Z" fill="#D5DDD9" stroke="#234E3D" stroke-width="1.6" stroke-linejoin="round"/>
            <g class="weather-svg-rain" stroke="#4A6B7C" stroke-width="1.8" stroke-linecap="round">
              <path d="M11 22l-1.3 4M16 22l-1.3 4M21 22l-1.3 4"/>
            </g>
          </svg>`
      };
    }

    if ([80, 81, 82].includes(code)) {
      const label = code === 80 ? 'Hujan Lokal' : 'Hujan Deras';
      return {
        label,
        iconType: 'rain',
        svg: `
          <svg width="30" height="30" viewBox="0 0 32 32" fill="none" aria-hidden="true">
            <path class="weather-svg-cloud" d="M9 18.8h14a4 4 0 0 0 .4-8 5.4 5.4 0 0 0-10.3-1.4A4.3 4.3 0 0 0 9 18.8Z" fill="#D5DDD9" stroke="#234E3D" stroke-width="1.6" stroke-linejoin="round"/>
            <g class="weather-svg-rain" stroke="#4A6B7C" stroke-width="1.9" stroke-linecap="round">
              <path d="M10.5 21.8l-1.5 4.4M15.5 21.8l-1.5 4.4M20.5 21.8l-1.5 4.4"/>
            </g>
          </svg>`
      };
    }

    if ([95, 96, 99].includes(code)) {
      return {
        label: 'Badai Petir',
        iconType: 'storm',
        svg: `
          <svg width="30" height="30" viewBox="0 0 32 32" fill="none" aria-hidden="true">
            <path class="weather-svg-cloud" d="M9 18.5h14a4 4 0 0 0 .4-8 5.4 5.4 0 0 0-10.3-1.4A4.3 4.3 0 0 0 9 18.5Z" fill="#D8D2C7" stroke="#1E2320" stroke-width="1.6" stroke-linejoin="round"/>
            <path class="weather-svg-bolt" d="M16.8 18.5 13.5 23.5h3l-1.2 4.5 4.2-5.5h-3l1.3-4Z" fill="#A45A3D" stroke="#A45A3D" stroke-width="1" stroke-linejoin="round"/>
          </svg>`
      };
    }

    return {
      label: 'Berawan',
      iconType: 'cloud',
      svg: `
        <svg width="30" height="30" viewBox="0 0 32 32" fill="none" aria-hidden="true">
          <g class="weather-svg-cloud">
            <path d="M9.5 23h13.2a4.6 4.6 0 0 0 .5-9.2 6.2 6.2 0 0 0-11.8-1.6A5 5 0 0 0 9.5 23Z" fill="#E3DFD5" stroke="#5A615C" stroke-width="1.7" stroke-linejoin="round"/>
          </g>
        </svg>`
    };
  }

  function formatWitTime(isoString) {
    const timePart = String(isoString || '').split('T')[1] || '';
    const hhmm = timePart.slice(0, 5);
    return hhmm ? `${hhmm} WIT` : 'WIT';
  }

  function formatWindDirection(deg) {
    if (deg === null || deg === undefined || Number.isNaN(Number(deg))) return '-';
    const dirs = ['U', 'TL', 'T', 'TG', 'S', 'BD', 'B', 'BL'];
    const norm = ((Number(deg) % 360) + 360) % 360;
    return dirs[Math.round(norm / 45) % 8];
  }

  function getCachedWeather(key) {
    const entry = weatherCache.get(key);
    if (!entry) return null;
    if (Date.now() - entry.fetchedAt > WEATHER_TTL_MS) {
      weatherCache.delete(key);
      return null;
    }
    return entry.data;
  }

  function renderWeatherSkeletonHtml() {
    return `
      <div class="weather-skeleton" aria-label="Memuat data cuaca">
        <div class="skeleton-line skeleton-line-sm"></div>
        <div class="skeleton-row">
          <div class="skeleton-circle"></div>
          <div class="skeleton-stack">
            <div class="skeleton-line skeleton-line-md"></div>
            <div class="skeleton-line skeleton-line-lg"></div>
          </div>
        </div>
      </div>
    `;
  }

  function renderWeatherContentHtml(data) {
    const info = getWeatherInfo(data.weatherCode, data.isDay);
    const hasDir = data.windDirection !== null && data.windDirection !== undefined && !Number.isNaN(data.windDirection);
    const dirLabel = hasDir ? formatWindDirection(data.windDirection) : '';
    const deg = hasDir ? Math.round(data.windDirection) : 0;
    const windText = hasDir
      ? `Angin ${Math.round(data.windSpeed)} km/j (${dirLabel})`
      : `Angin ${Math.round(data.windSpeed)} km/j`;
    const arrowSvg = hasDir
      ? `<span class="weather-wind-arrow" style="transform: rotate(${deg}deg);" title="Arah angin ${deg}° (${dirLabel})" aria-hidden="true">
           <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
             <line x1="12" y1="19" x2="12" y2="5"></line>
             <polyline points="5 12 12 5 19 12"></polyline>
           </svg>
         </span>`
      : '';

    return `
      <div class="weather-fade-in">
        <div class="weather-header">
          <span class="weather-eyebrow">Cuaca Saat Ini</span>
          <span class="weather-time">${data.timeText}</span>
        </div>
        <div class="weather-main">
          <div class="weather-icon-box">${info.svg}</div>
          <div class="weather-info">
            <div class="weather-temp-row">${Math.round(data.temp)}°C • ${info.label}</div>
            <div class="weather-meta-row">
              <span>Kelembapan ${Math.round(data.humidity)}% • ${windText}</span>
              ${arrowSvg}
            </div>
          </div>
        </div>
      </div>
    `;
  }

  function renderWeatherFallbackHtml() {
    return `<div class="weather-fade-in weather-fallback">Data cuaca tidak tersedia saat ini</div>`;
  }

  function renderWeatherBlockMarkup(key, lat, lng) {
    const cached = getCachedWeather(key);
    const inner = cached ? renderWeatherContentHtml(cached) : renderWeatherSkeletonHtml();
    return `<div class="popup-weather" data-weather-key="${key}" data-weather-lat="${lat}" data-weather-lng="${lng}">${inner}</div>`;
  }

  async function fetchOpenMeteoWeather(lat, lng) {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(lat)}&longitude=${encodeURIComponent(lng)}&current=temperature_2m,relative_humidity_2m,wind_speed_10m,wind_direction_10m,weather_code,is_day&timezone=Asia%2FJayapura`;
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 8000);
    try {
      const res = await fetch(url, { signal: controller.signal });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const json = await res.json();
      if (!json || !json.current) {
        throw new Error('Format respon Open-Meteo tidak valid');
      }
      const c = json.current;
      return {
        temp: Number(c.temperature_2m),
        humidity: Number(c.relative_humidity_2m),
        windSpeed: Number(c.wind_speed_10m),
        windDirection: c.wind_direction_10m !== undefined ? Number(c.wind_direction_10m) : null,
        weatherCode: Number(c.weather_code),
        isDay: Number(c.is_day),
        timeText: formatWitTime(c.time)
      };
    } finally {
      clearTimeout(timeoutId);
    }
  }

  async function loadPopupWeatherIfNeeded(popup) {
    if (!popup) return;
    const popupEl = popup.getElement();
    if (!popupEl) return;
    const weatherBox = popupEl.querySelector('.popup-weather');
    if (!weatherBox) return;

    const key = weatherBox.dataset.weatherKey;
    const lat = Number(weatherBox.dataset.weatherLat);
    const lng = Number(weatherBox.dataset.weatherLng);
    if (!key || Number.isNaN(lat) || Number.isNaN(lng)) return;

    const cached = getCachedWeather(key);
    if (cached) {
      weatherBox.innerHTML = renderWeatherContentHtml(cached);
      return;
    }

    try {
      const data = await fetchOpenMeteoWeather(lat, lng);
      weatherCache.set(key, { fetchedAt: Date.now(), data });

      // Guard against race condition if popup closed or replaced before fetch completed
      if (!popup.isOpen() || !document.body.contains(weatherBox) || weatherBox.dataset.weatherKey !== key) {
        return;
      }
      weatherBox.innerHTML = renderWeatherContentHtml(data);
    } catch (err) {
      console.warn('Weather fetch failed:', err);
      if (!popup.isOpen() || !document.body.contains(weatherBox) || weatherBox.dataset.weatherKey !== key) {
        return;
      }
      weatherBox.innerHTML = renderWeatherFallbackHtml();
    }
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
    landmarksLayerGroup = L.layerGroup();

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
      collapsed: window.innerWidth <= 768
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

    map.on('popupopen', (e) => {
      if (window.innerWidth <= 768) {
        legendPanel.classList.add('mobile-hidden');
      }
      loadPopupWeatherIfNeeded(e.popup);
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
        ${renderWeatherBlockMarkup(`district:${record.code}`, record.centroid[0], record.centroid[1])}
        <div class="popup-desc">
          <strong>Ciri Khas:</strong> ${record.ciriKhas}
        </div>
        <div class="popup-source-note">ID GADM: ${record.gid} • Ref: BPS &amp; Open-Meteo</div>
        <div class="popup-actions">
          <button class="popup-btn" data-action="zoom" data-code="${record.code}">Zoom ke Distrik</button>
          <button class="popup-btn popup-btn-ghost" data-action="reset">Zoom Penuh</button>
        </div>
      </div>
    `;
  }

  function getPopupOptions(maxWidth) {
    const isMobile = window.innerWidth <= 768;
    return {
      maxWidth,
      closeButton: true,
      autoPan: true,
      autoPanPaddingTopLeft: isMobile ? L.point(14, 72) : L.point(330, 18),
      autoPanPaddingBottomRight: isMobile ? L.point(14, 16) : L.point(260, 24)
    };
  }

  function onEachDistrict(feature, layer) {
    const code = feature.properties.kode_bps;
    const record = districtRecords.find((r) => r.code === code);

    layer.bindPopup(() => buildDistrictPopupHtml(record), getPopupOptions(345));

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
        const isMobile = window.innerWidth <= 768;
        map.once('moveend', () => {
          if (selectedCode === code && record.layer) {
            record.layer.openPopup(record.centroid);
          }
        });
        map.flyToBounds(record.layer.getBounds(), {
          paddingTopLeft: isMobile ? [16, 110] : [330, 90],
          paddingBottomRight: [24, 24],
          maxZoom: 12,
          duration: 0.6
        });
      }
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
        if (window.innerWidth <= 768) {
          legendPanel.classList.add('mobile-hidden');
        }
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
        loadPopupWeatherIfNeeded(rec.layer.getPopup());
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
        ${renderWeatherBlockMarkup(`landmark:${loc.id}`, loc.lat, loc.lng)}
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
      marker.bindPopup(() => buildLandmarkPopupHtml(loc, catStyle.color), getPopupOptions(330));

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

  function renderStatsModal() {
    if (!districtRecords.length) return;
    const categories = [
      {
        title: 'Penduduk Terbanyak',
        unit: 'jiwa',
        color: '#234E3D',
        items: [...districtRecords].sort((a, b) => b.population - a.population).slice(0, 5),
        getValue: (r) => r.population,
        formatValue: (v) => `${formatInt(v)} jw`
      },
      {
        title: 'Kepadatan Tertinggi',
        unit: 'jiwa/km²',
        color: '#A45A3D',
        items: [...districtRecords].sort((a, b) => b.density - a.density).slice(0, 5),
        getValue: (r) => r.density,
        formatValue: (v) => `${formatNumber(v, 1)} /km²`
      },
      {
        title: 'Wilayah Terluas',
        unit: 'km²',
        color: '#758E8C',
        items: [...districtRecords].sort((a, b) => b.bpsAreaKm2 - a.bpsAreaKm2).slice(0, 5),
        getValue: (r) => r.bpsAreaKm2,
        formatValue: (v) => `${formatNumber(v, 1)} km²`
      }
    ];

    statsGrid.innerHTML = categories
      .map((cat) => {
        const maxVal = Math.max(...cat.items.map(cat.getValue), 1);
        const rowsHtml = cat.items
          .map((rec, i) => {
            const val = cat.getValue(rec);
            const pct = Math.max(4, (val / maxVal) * 100);
            return `
              <button type="button" class="stats-row-btn" data-stats-code="${rec.code}" title="Zoom ke Distrik ${rec.name}">
                <div class="stats-row-top">
                  <span class="stats-row-name">${i + 1}. ${rec.name}</span>
                  <span class="stats-row-val">${cat.formatValue(val)}</span>
                </div>
                <div class="stats-bar-track">
                  <div class="stats-bar-fill" data-target-width="${pct.toFixed(1)}%" style="background:${cat.color};"></div>
                </div>
              </button>
            `;
          })
          .join('');

        return `
          <section class="stats-card">
            <div class="stats-card-head">
              <h3 class="stats-card-title">${cat.title}</h3>
              <span class="stats-card-unit">${cat.unit}</span>
            </div>
            <div class="stats-rows">${rowsHtml}</div>
          </section>
        `;
      })
      .join('');
  }

  function openStatsModal() {
    renderStatsModal();
    statsModal.classList.remove('hidden');
    openStatsBtn.classList.add('active');
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        statsGrid.querySelectorAll('.stats-bar-fill').forEach((bar) => {
          bar.style.width = bar.dataset.targetWidth || '0%';
        });
      });
    });
  }

  function closeStatsModal() {
    statsModal.classList.add('hidden');
    openStatsBtn.classList.remove('active');
  }

  function bindUIEvents() {
    openStatsBtn.addEventListener('click', openStatsModal);
    closeStatsBtn.addEventListener('click', closeStatsModal);
    statsModal.addEventListener('click', (e) => {
      if (e.target.dataset.closeStats === 'true') {
        closeStatsModal();
        return;
      }
      const rowBtn = e.target.closest('.stats-row-btn');
      if (rowBtn) {
        const code = rowBtn.dataset.statsCode;
        closeStatsModal();
        if (window.innerWidth <= 768) {
          legendPanel.classList.add('mobile-hidden');
        }
        selectDistrict(code, true);
      }
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !statsModal.classList.contains('hidden')) {
        closeStatsModal();
      }
    });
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
    if (window.innerWidth <= 768) {
      legendPanel.classList.add('mobile-hidden');
    }
    initMap();
    bindUIEvents();
    loadAllData();
  });
})();
