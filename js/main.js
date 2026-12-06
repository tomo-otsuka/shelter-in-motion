/**
 * Shelter in Motion — Main entry point.
 *
 * Orchestrates initialization: loads data, sets up the map and HUD,
 * wires the panel, chapter rail, filters, and runs the opening animation.
 */

import { loadAllData, getStops, getStop, getChapters, getChapter } from './data.js';
import {
  initMap,
  addRoute,
  addOriginMarker,
  addMarkers,
  showAllMarkers,
  setMarkerClickHandler,
  setMapClickHandler,
  fitFullRoute,
  fitChapter,
  applyStopFilter,
  zoomIn,
  zoomOut,
} from './map.js';
import { initPanel, openPanel, closePanel, setPanelChangeHandler } from './panel.js';
import { animateRoute } from './animation.js';

/** How long (ms) the landing title holds before auto-dissolving */
const AUTO_DISSOLVE_DELAY = 2500;

let activeChapterId = null;
let activeFilter = 'all';

/**
 * Animate landing stat numbers from 0 to their target values.
 */
function animateLandingStats() {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  const counters = document.querySelectorAll('.stat-num[data-target]');
  const duration = 1200;
  const startTime = performance.now();

  function tick(now) {
    const progress = Math.min((now - startTime) / duration, 1);
    const eased = 1 - Math.pow(1 - progress, 3);

    counters.forEach((el) => {
      const target = Number(el.dataset.target) || 0;
      el.textContent = String(Math.round(target * eased));
    });

    if (progress < 1) {
      requestAnimationFrame(tick);
    }
  }

  requestAnimationFrame(tick);
}

/**
 * Populate dynamic stop counts inside the HUD filter pills.
 */
function populateFilterCounts() {
  const stops = getStops();
  const counts = {
    all: stops.length,
    marquee: stops.filter(s => s.tier === 'marquee').length,
    parks: stops.filter(s => Boolean(s.nationalPark)).length,
    photos: stops.filter(s => Boolean(s.photos && s.photos.length > 0)).length,
  };

  Object.entries(counts).forEach(([key, value]) => {
    const el = document.querySelector(`[data-count-for="${key}"]`);
    if (el) el.textContent = String(value);
  });
}

/**
 * Populate the bottom chapter rail and wire chapter focus interactions.
 */
function initChapterRail() {
  const rail = document.getElementById('chapter-rail');
  const epigraph = document.getElementById('chapter-epigraph');
  const epigraphLabel = document.getElementById('chapter-epigraph-label');
  const epigraphDates = document.getElementById('chapter-epigraph-dates');
  const epigraphDesc = document.getElementById('chapter-epigraph-desc');
  const clearBtn = document.getElementById('chapter-clear');

  if (!rail) return;

  const chapters = getChapters();
  rail.innerHTML = '';

  chapters.forEach((chapter) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'chapter-pill';
    btn.dataset.chapterId = chapter.id;
    btn.innerHTML = `<span class="chapter-pill-num">${String(chapter.number).padStart(2, '0')}</span><span>${chapter.title}</span>`;

    btn.addEventListener('click', () => {
      const nextId = activeChapterId === chapter.id ? null : chapter.id;
      setChapterFocus(nextId);
    });

    rail.appendChild(btn);
  });

  if (clearBtn) {
    clearBtn.addEventListener('click', () => {
      setChapterFocus(null);
      fitFullRoute(true);
    });
  }

  function setChapterFocus(chapterId) {
    activeChapterId = chapterId;

    rail.querySelectorAll('.chapter-pill').forEach((pill) => {
      const isActive = pill.dataset.chapterId === chapterId;
      pill.classList.toggle('active', isActive);
      pill.setAttribute('aria-pressed', String(isActive));
    });

    if (!chapterId) {
      if (epigraph) epigraph.hidden = true;
      fitChapter(null);
      return;
    }

    const chapter = getChapter(chapterId);
    if (chapter && epigraph) {
      epigraphLabel.textContent = `Ch. ${chapter.number} — ${chapter.title}`;
      epigraphDates.textContent = chapter.dateRange || '';
      epigraphDesc.textContent = chapter.description || '';
      epigraph.hidden = false;
    }

    fitChapter(chapterId);
  }

  return setChapterFocus;
}

/**
 * Update filter pill states and apply the filter to map markers.
 */
function setFilter(filterKey) {
  activeFilter = filterKey;

  document.querySelectorAll('.hud-filter-btn').forEach((btn) => {
    const isActive = btn.dataset.filter === filterKey;
    btn.classList.toggle('active', isActive);
    btn.setAttribute('aria-pressed', String(isActive));
  });

  applyStopFilter(filterKey);
}

/**
 * Highlight the open stop's chapter pill in the bottom rail.
 */
function highlightCurrentStopChapter(stopId) {
  const rail = document.getElementById('chapter-rail');
  if (!rail) return;

  const stop = stopId ? getStop(stopId) : null;
  const chapterId = stop?.chapter || null;

  rail.querySelectorAll('.chapter-pill').forEach((pill) => {
    const isCurrent = Boolean(chapterId && pill.dataset.chapterId === chapterId);
    pill.classList.toggle('current-stop-chapter', isCurrent);
    if (isCurrent) {
      pill.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
    }
  });
}

/**
 * Parse `#stop=<id>` from the current URL hash.
 */
function getInitialHashStopId() {
  const match = window.location.hash.match(/^#stop=([a-z0-9-]+)$/i);
  if (!match) return null;
  const stopId = match[1];
  return getStop(stopId) ? stopId : null;
}

async function init() {
  // 1. Initialize the map immediately (visible while data loads)
  initMap();

  // 2. Set up the panel
  initPanel();

  // 3. Animate landing stat numbers
  animateLandingStats();

  // 4. Load trip data
  try {
    await loadAllData();
  } catch (err) {
    console.error('Failed to load trip data:', err);
    document.querySelector('.landing-subtitle').textContent = 'Failed to load trip data. Try a local server.';
    return;
  }

  // 5. Add route and markers to the map (markers start hidden)
  const layers = addRoute();
  const originMarker = addOriginMarker();
  addMarkers();

  // 6. Populate HUD controls
  populateFilterCounts();
  const setChapterFocus = initChapterRail();

  document.querySelectorAll('.hud-filter-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const filterKey = btn.dataset.filter || 'all';
      if (activeChapterId && setChapterFocus) {
        setChapterFocus(null);
      }
      setFilter(filterKey);
    });
  });

  document.getElementById('zoom-in')?.addEventListener('click', zoomIn);
  document.getElementById('zoom-out')?.addEventListener('click', zoomOut);
  document.getElementById('zoom-fit')?.addEventListener('click', () => {
    if (activeChapterId && setChapterFocus) {
      setChapterFocus(activeChapterId);
    } else {
      fitFullRoute(true);
    }
  });

  document.getElementById('hud-reset')?.addEventListener('click', () => {
    closePanel();
    if (setChapterFocus) setChapterFocus(null);
    setFilter('all');
    fitFullRoute(true);
  });

  // 7. Wire marker clicks, map clicks, and panel state changes
  setMarkerClickHandler((stopId) => {
    openPanel(stopId);
  });

  setMapClickHandler(() => {
    closePanel();
  });

  setPanelChangeHandler((stopId) => {
    document.body.classList.toggle('panel-open', Boolean(stopId));
    highlightCurrentStopChapter(stopId);

    const baseUrl = window.location.pathname + window.location.search;
    const nextUrl = stopId ? `${baseUrl}#stop=${stopId}` : baseUrl;
    history.replaceState(null, '', nextUrl);
  });

  // 8. Landing dissolve — auto-trigger, click-to-skip, or instant deep-link
  const landingOverlay = document.getElementById('landing-overlay');
  const hudEl = document.getElementById('map-hud');
  let dissolved = false;
  let autoTimer = null;

  /**
   * Begin the cinematic dissolve and route animation.
   * @param {boolean} instant - If true, skip dissolve animation (instant hide)
   */
  async function beginJourney(instant = false) {
    if (dissolved) return;
    dissolved = true;

    clearTimeout(autoTimer);

    if (instant) {
      landingOverlay.classList.add('hidden');
    } else {
      landingOverlay.classList.add('fading');
    }

    if (hudEl) {
      hudEl.classList.add('visible');
    }

    const originEl = originMarker.getElement();
    if (originEl) originEl.classList.add('visible');

    if (instant) {
      showAllMarkers();
    } else if (layers) {
      await animateRoute(layers.routeLayer, layers.routeGlowLayer);
    } else {
      showAllMarkers();
    }
  }

  // Deep link: #stop=<id> skips the intro and opens that stop immediately
  const deepLinkedStopId = getInitialHashStopId();
  if (deepLinkedStopId) {
    await beginJourney(true);
    openPanel(deepLinkedStopId);
    return;
  }

  // Click anywhere on overlay → begin immediately
  landingOverlay.addEventListener('click', () => beginJourney(false));

  // Keyboard: Enter or Space → begin immediately
  landingOverlay.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      beginJourney(false);
    }
  });

  // Double-click → instant skip (returning visitors)
  landingOverlay.addEventListener('dblclick', (e) => {
    e.stopPropagation();
    beginJourney(true);
  });

  // Auto-dissolve after the hold period
  autoTimer = setTimeout(() => beginJourney(false), AUTO_DISSOLVE_DELAY);
}

init();
