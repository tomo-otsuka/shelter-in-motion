/**
 * Map initialization and interaction for Shelter in Motion.
 *
 * Uses Leaflet.js with CSS-filtered CartoDB Positron tiles to create
 * a warm, vintage-looking map. Renders the route and stop markers.
 */

import { getStops, getRoute, getStop } from './data.js';

/** @type {L.Map} */
let map = null;
let routeLayer = null;
let routeGlowLayer = null;
let markerElements = {};
let activeMarkerId = null;

/** Callback set by main.js for marker clicks */
let onMarkerClick = null;

/** Callback set by main.js for map background clicks */
let onMapClick = null;

const ORIGIN = [37.7749, -122.4194]; // San Francisco

/**
 * Resolve a marker's `.stop-marker` element.
 *
 * Leaflet applies the divIcon `className` directly to the icon element, so
 * the class lives on the element returned by `getElement()` itself — not on
 * a descendant. Fall back to a descendant query for safety.
 * @param {L.Marker} marker
 * @returns {HTMLElement|null}
 */
function getMarkerEl(marker) {
  const el = marker?.getElement();
  if (!el) return null;
  return el.classList.contains('stop-marker') ? el : el.querySelector('.stop-marker');
}

/**
 * Escape HTML special characters for safe tooltip rendering.
 * @param {string} str
 * @returns {string}
 */
function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Compute viewport padding that clears the top HUD and bottom chapter rail.
 */
function getHudBoundsPadding() {
  if (window.matchMedia('(max-width: 768px)').matches) {
    return { paddingTopLeft: [28, 108], paddingBottomRight: [28, 84] };
  }
  const panelOpen = document.body.classList.contains('panel-open');
  const panel = document.getElementById('stop-panel');
  const rightPad = panelOpen && panel ? panel.offsetWidth + 40 : 48;
  return { paddingTopLeft: [48, 84], paddingBottomRight: [rightPad, 96] };
}

/**
 * Initialize the Leaflet map.
 */
export function initMap() {
  map = L.map('map', {
    center: [39.0, -98.0],
    zoom: 5,
    zoomControl: false,
    attributionControl: true,
    // Keep panning loosely near the Americas. These must stay much larger
    // than any viewport at minZoom — tight bounds clamp the view on
    // tall/narrow screens and silently defeat fitBounds.
    maxBounds: [
      [-40, -180],
      [85, 0],
    ],
    minZoom: 3,
    maxZoom: 13,
  });

  // CartoDB Positron — CSS filter in map.css transforms it to vintage/warm
  L.tileLayer('https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png', {
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OSM</a> &copy; <a href="https://carto.com/">CARTO</a>',
    subdomains: 'abcd',
    maxZoom: 19,
  }).addTo(map);

  return map;
}

/**
 * Register a callback for marker clicks.
 * @param {function(string)} callback - Called with stop ID when a marker is clicked.
 */
export function setMarkerClickHandler(callback) {
  onMarkerClick = callback;
}

/**
 * Register a callback for map background clicks (non-marker).
 * @param {function()} callback - Called when the map background is clicked.
 */
export function setMapClickHandler(callback) {
  onMapClick = callback;
  if (map) {
    map.on('click', () => {
      if (onMapClick) onMapClick();
    });
  }
}

/**
 * Add the route polyline to the map.
 * Returns the layers for animation.
 */
export function addRoute() {
  const routeData = getRoute();
  if (!routeData || !routeData.features || !routeData.features.length) return null;

  const coordinates = routeData.features[0].geometry.coordinates.map(
    coord => [coord[1], coord[0]] // GeoJSON [lng, lat] → Leaflet [lat, lng]
  );

  // Glow layer (wider, semi-transparent — rendered first, behind main line)
  routeGlowLayer = L.polyline(coordinates, {
    className: 'route-glow',
    interactive: false,
  }).addTo(map);

  // Main route line (dashed)
  routeLayer = L.polyline(coordinates, {
    className: 'route-line',
    interactive: false,
  }).addTo(map);

  // Frame the full route regardless of viewport size. No animation —
  // this happens behind the landing overlay before the map is revealed.
  fitFullRoute(false);

  return { routeLayer, routeGlowLayer };
}

/**
 * Frame the entire trip route within the viewport, clearing HUD overlays.
 * @param {boolean} animate
 */
export function fitFullRoute(animate = true) {
  if (!map || !routeLayer) return;
  const padding = getHudBoundsPadding();
  const options = { ...padding, animate };
  if (animate) {
    map.flyToBounds(routeLayer.getBounds(), { ...options, duration: 1.0 });
  } else {
    map.fitBounds(routeLayer.getBounds(), options);
  }
}

/**
 * Add the origin marker (San Francisco).
 */
export function addOriginMarker() {
  const icon = L.divIcon({
    className: 'origin-marker',
    iconSize: [10, 10],
    iconAnchor: [5, 5],
  });

  return L.marker(ORIGIN, { icon, interactive: false }).addTo(map);
}

/**
 * Build two-line tooltip markup for a stop.
 */
function buildTooltipHtml(stop) {
  const dayLabel = `Day ${stop.dayOfTrip}`;
  let detail = stop.state;

  if (stop.photos && stop.photos.length > 0) {
    detail = `${stop.photos.length} photo${stop.photos.length !== 1 ? 's' : ''}`;
  } else if (stop.nationalPark) {
    detail = stop.nationalPark;
  }

  return `<span class="tooltip-title">${escapeHtml(stop.title)}</span><span class="tooltip-meta">${escapeHtml(dayLabel)} &middot; ${escapeHtml(detail)}</span>`;
}

/**
 * Add stop markers to the map.
 */
export function addMarkers() {
  const stops = getStops();

  stops.forEach((stop) => {
    const size = stop.tier === 'marquee' ? 14 : stop.tier === 'postcard' ? 8 : 11;
    const classes = ['stop-marker'];
    if (stop.tier) classes.push(stop.tier);
    if (stop.photos && stop.photos.length > 0) classes.push('has-photos');
    if (stop.nationalPark) classes.push('is-park');

    const icon = L.divIcon({
      className: classes.join(' '),
      iconSize: [size, size],
      iconAnchor: [size / 2, size / 2],
    });

    const marker = L.marker(stop.coordinates, { icon }).addTo(map);

    // Two-line tooltip with stop title and metadata on hover
    marker.bindTooltip(buildTooltipHtml(stop), {
      permanent: false,
      direction: 'top',
      offset: [0, -(size / 2 + 6)],
      className: 'marker-tooltip',
    });

    marker.on('click', (e) => {
      L.DomEvent.stopPropagation(e);
      if (onMarkerClick) onMarkerClick(stop.id);
    });

    markerElements[stop.id] = marker;
  });

  return markerElements;
}

/**
 * Set the visually active marker.
 */
export function setActiveMarker(stopId) {
  // Remove previous active state
  if (activeMarkerId && markerElements[activeMarkerId]) {
    getMarkerEl(markerElements[activeMarkerId])?.classList.remove('active');
  }

  // Set new active state
  if (stopId && markerElements[stopId]) {
    getMarkerEl(markerElements[stopId])?.classList.add('active');
  }

  activeMarkerId = stopId;
}

/**
 * Fly the map to a stop's coordinates.
 */
export function flyToStop(stopId) {
  const stop = getStop(stopId);
  if (!stop || !map) return;

  const zoom = Math.max(map.getZoom(), 7);

  // Offset the target so the stop stays visible beside the detail panel:
  // desktop panel covers the right edge, mobile bottom sheet covers the
  // lower ~82% of the screen.
  const target = map.project(L.latLng(stop.coordinates), zoom);
  if (window.matchMedia('(max-width: 768px)').matches) {
    target.y += map.getSize().y * 0.41;
  } else {
    const panel = document.getElementById('stop-panel');
    target.x += (panel ? panel.offsetWidth : 420) / 2;
  }

  map.flyTo(map.unproject(target, zoom), zoom, { duration: 1.1 });
}

/**
 * Focus the map on a chapter's stops and dim other stops, or clear if null.
 * @param {string|null} chapterId
 */
export function fitChapter(chapterId) {
  const stops = getStops();

  if (!chapterId) {
    stops.forEach((stop) => {
      getMarkerEl(markerElements[stop.id])?.classList.remove('chapter-dimmed');
    });
    return;
  }

  const chapterStops = [];
  stops.forEach((stop) => {
    const el = getMarkerEl(markerElements[stop.id]);
    const inChapter = stop.chapter === chapterId;
    if (el) {
      el.classList.toggle('chapter-dimmed', !inChapter);
    }
    if (inChapter) {
      chapterStops.push(stop);
    }
  });

  if (!map || chapterStops.length === 0) return;

  const bounds = L.latLngBounds(chapterStops.map(s => s.coordinates));
  const padding = getHudBoundsPadding();
  map.flyToBounds(bounds, {
    ...padding,
    maxZoom: 8,
    duration: 1.0,
  });
}

/**
 * Filter visible stops on the map.
 * @param {'all'|'marquee'|'parks'|'photos'} filterKey
 */
export function applyStopFilter(filterKey) {
  const stops = getStops();
  const matching = [];

  stops.forEach((stop) => {
    let matches = true;
    if (filterKey === 'marquee') {
      matches = stop.tier === 'marquee';
    } else if (filterKey === 'parks') {
      matches = Boolean(stop.nationalPark);
    } else if (filterKey === 'photos') {
      matches = Boolean(stop.photos && stop.photos.length > 0);
    }

    const el = getMarkerEl(markerElements[stop.id]);
    if (el) {
      el.classList.toggle('filtered-out', !matches);
      el.classList.toggle('park-highlight', filterKey === 'parks' && matches);
    }
    if (matches) {
      matching.push(stop);
    }
  });

  if (!map) return;

  if (filterKey === 'all') {
    fitFullRoute(true);
  } else if (matching.length > 0) {
    const bounds = L.latLngBounds(matching.map(s => s.coordinates));
    const padding = getHudBoundsPadding();
    map.flyToBounds(bounds, {
      ...padding,
      maxZoom: 8,
      duration: 1.0,
    });
  }
}

/** Zoom the map in by one step. */
export function zoomIn() {
  if (map) map.zoomIn();
}

/** Zoom the map out by one step. */
export function zoomOut() {
  if (map) map.zoomOut();
}

/**
 * Toggle map dimming (used when panel opens/closes).
 */
export function dimMap(dim = true) {
  document.getElementById('map').classList.toggle('dimmed', dim);
}

/**
 * Make all markers visible at once (skip animation).
 */
export function showAllMarkers() {
  Object.values(markerElements).forEach(marker => {
    getMarkerEl(marker)?.classList.add('visible');
  });
}

/**
 * Make a single marker visible by stop ID.
 */
export function showMarker(stopId) {
  const marker = markerElements[stopId];
  if (!marker) return;
  getMarkerEl(marker)?.classList.add('visible');
}

/** Get the Leaflet map instance. */
export function getMap() {
  return map;
}
