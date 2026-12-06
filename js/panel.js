/**
 * Stop detail panel for Shelter in Motion.
 *
 * Handles the slide-in panel that shows stop details, photos,
 * and prev/next navigation. Integrates with the lightbox for
 * full-screen photo viewing.
 */

import { getStop, getStopIndex, getStopByIndex, getStopCount, getChapter } from './data.js';
import { setActiveMarker, flyToStop, dimMap } from './map.js';

let currentStopId = null;
let panelEl = null;
let scrollEl = null;

/** Callback notified whenever a stop is opened or closed */
let onPanelChange = null;

/** Will be set after lightbox module loads */
let lightboxModule = null;

const PARK_ICON = `<svg width="11" height="11" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M8 2L3.5 9h3L4.5 13h7l-2-4h3L8 2z" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/></svg>`;
const EVENT_ICON = `<svg width="11" height="11" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M8 1.5l1.8 4.2 4.7.5-3.5 3.1 1 4.7L8 11.6 4 14l1-4.7L1.5 6.2l4.7-.5L8 1.5z" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/></svg>`;

/**
 * Initialize panel DOM references and event listeners.
 */
export function initPanel() {
  panelEl = document.getElementById('stop-panel');
  scrollEl = document.getElementById('panel-scroll');

  document.getElementById('panel-close').addEventListener('click', closePanel);
  document.getElementById('panel-prev').addEventListener('click', () => navigateStop(-1));
  document.getElementById('panel-next').addEventListener('click', () => navigateStop(1));

  document.addEventListener('keydown', (e) => {
    // Don't handle keyboard when lightbox is open — let lightbox handle it
    if (document.body.classList.contains('lightbox-no-scroll')) return;

    if (e.key === 'Escape' && currentStopId) closePanel();
    if (e.key === 'ArrowLeft' && currentStopId) navigateStop(-1);
    if (e.key === 'ArrowRight' && currentStopId) navigateStop(1);
  });

  // Dynamically import lightbox module
  import('./lightbox.js').then(mod => {
    lightboxModule = mod;
  }).catch(() => {
    console.warn('Lightbox module not available');
  });
}

/**
 * Register a callback invoked when the panel opens (with stopId) or closes (with null).
 * @param {function(string|null)} callback
 */
export function setPanelChangeHandler(callback) {
  onPanelChange = callback;
}

/**
 * Open the panel for a given stop ID.
 */
export function openPanel(stopId) {
  const stop = getStop(stopId);
  if (!stop) return;

  currentStopId = stopId;

  // Scroll panel body to top before populating
  if (scrollEl) scrollEl.scrollTop = 0;

  populatePanel(stop);
  panelEl.classList.add('open');
  dimMap(true);
  setActiveMarker(stopId);
  if (onPanelChange) onPanelChange(stopId);
  flyToStop(stopId);
  updateNavState();

  // Trigger stagger animations after a frame
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      panelEl.querySelectorAll('.stagger-in').forEach(el => {
        el.classList.add('visible');
      });
    });
  });
}

/**
 * Close the panel.
 */
export function closePanel() {
  if (!panelEl.classList.contains('open') && !currentStopId) return;

  panelEl.classList.remove('open');

  // Reset stagger states for next open
  panelEl.querySelectorAll('.stagger-in').forEach(el => {
    el.classList.remove('visible');
  });

  currentStopId = null;
  setActiveMarker(null);
  dimMap(false);
  if (onPanelChange) onPanelChange(null);
}

/**
 * Navigate to the previous or next stop.
 * @param {number} direction - -1 for previous, +1 for next
 */
function navigateStop(direction) {
  if (!currentStopId) return;

  const currentIndex = getStopIndex(currentStopId);
  const newStop = getStopByIndex(currentIndex + direction);

  if (newStop) {
    openPanel(newStop.id);
  }
}

/**
 * Format coordinates into a readable archival stamp (e.g., `35.08° N · 106.65° W`).
 */
function formatCoords(coords) {
  if (!Array.isArray(coords) || coords.length < 2) return '';
  const [lat, lng] = coords;
  const latStr = `${Math.abs(lat).toFixed(2)}° ${lat >= 0 ? 'N' : 'S'}`;
  const lngStr = `${Math.abs(lng).toFixed(2)}° ${lng >= 0 ? 'E' : 'W'}`;
  return `${latStr} · ${lngStr}`;
}

/**
 * Populate panel DOM elements with stop data.
 */
function populatePanel(stop) {
  const chapter = getChapter(stop.chapter);

  // Meta (with stagger)
  const chapterEl = document.getElementById('panel-chapter');
  if (chapter) {
    chapterEl.textContent = `Ch. ${chapter.number} — ${chapter.title}`;
  } else if (stop.chapter === 'the-beginning') {
    chapterEl.textContent = 'Prologue — Departure';
  } else {
    chapterEl.textContent = '';
  }
  chapterEl.className = 'panel-chapter stagger-in stagger-1';

  const datesEl = document.getElementById('panel-dates');
  datesEl.textContent = formatDateRange(stop.dateStart, stop.dateEnd);
  datesEl.className = 'panel-dates stagger-in stagger-1';

  // Title & location (with stagger)
  const titleEl = document.getElementById('panel-title');
  titleEl.textContent = stop.title;
  titleEl.className = 'panel-title stagger-in stagger-2';

  const locationEl = document.getElementById('panel-location');
  locationEl.textContent = buildLocationLine(stop);
  locationEl.className = 'panel-location stagger-in stagger-2';

  // Highlights (national parks, events) (with stagger)
  const highlightsEl = document.getElementById('panel-highlights');
  highlightsEl.innerHTML = '';
  highlightsEl.className = 'panel-highlights stagger-in stagger-3';

  if (stop.nationalPark) {
    const tag = document.createElement('span');
    tag.className = 'highlight-tag park';
    tag.innerHTML = PARK_ICON;
    tag.appendChild(document.createTextNode(stop.nationalPark));
    highlightsEl.appendChild(tag);
  }

  if (stop.events && stop.events.length) {
    stop.events.forEach(event => {
      const tag = document.createElement('span');
      tag.className = 'highlight-tag event';
      tag.innerHTML = EVENT_ICON;
      tag.appendChild(document.createTextNode(event));
      highlightsEl.appendChild(tag);
    });
  }

  // Notes (with stagger)
  const notesEl = document.getElementById('panel-notes');
  notesEl.textContent = stop.notes || '';
  notesEl.className = 'panel-notes stagger-in stagger-4';

  // Entry Link CTA card (with stagger)
  const entryLinkEl = document.getElementById('panel-entry-link');
  entryLinkEl.className = 'panel-entry-link stagger-in stagger-4';
  if (stop.hasEntry) {
    entryLinkEl.innerHTML = `
      <a href="entries/${stop.id}.html" class="read-more-link">
        <span class="read-more-copy">
          <span class="read-more-eyebrow">Full Entry &amp; Photo Essay</span>
          <span class="read-more-title">Read the full journal entry</span>
        </span>
        <span class="read-more-arrow" aria-hidden="true">&rarr;</span>
      </a>
    `;
  } else {
    entryLinkEl.innerHTML = '';
  }

  // Linked Stops (with stagger)
  const linkedStopsEl = document.getElementById('panel-linked-stops');
  if (linkedStopsEl) {
    linkedStopsEl.className = 'panel-linked-stops stagger-in stagger-4';
    linkedStopsEl.innerHTML = '';

    if (stop.linkedStops && stop.linkedStops.length > 0) {
      stop.linkedStops.forEach(linkedId => {
        const linkedStop = getStop(linkedId);
        if (!linkedStop) return;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'linked-stop-link';
        btn.textContent = `Also visited: ${linkedStop.title} →`;
        btn.addEventListener('click', () => openPanel(linkedId));
        linkedStopsEl.appendChild(btn);
      });
    }
  }

  // Hero image
  const heroImg = document.getElementById('panel-hero-img');
  const heroContainer = document.querySelector('.panel-hero');
  const heroEmptyEl = document.getElementById('panel-hero-empty');
  const emptyDayEl = document.getElementById('panel-empty-day');
  const emptyCoordsEl = document.getElementById('panel-empty-coords');
  const photoCountEl = document.getElementById('panel-photo-count');

  if (stop.photos && stop.photos.length > 0) {
    heroContainer.classList.add('loading');
    heroContainer.classList.remove('empty');
    heroContainer.style.removeProperty('cursor');
    if (heroEmptyEl) heroEmptyEl.hidden = true;

    heroImg.classList.remove('loaded');
    heroImg.onload = () => {
      heroImg.classList.add('loaded');
      heroContainer.classList.remove('loading');
    };
    heroImg.onerror = () => {
      heroContainer.classList.remove('loading');
    };
    heroImg.src = `assets/images/${stop.id}/${stop.photos[0]}`;
    heroImg.alt = stop.title;

    if (heroImg.complete && heroImg.naturalWidth > 0) {
      heroImg.classList.add('loaded');
      heroContainer.classList.remove('loading');
    }

    if (photoCountEl) {
      photoCountEl.textContent = `${stop.photos.length} photo${stop.photos.length !== 1 ? 's' : ''}`;
    }

    heroContainer.onclick = (e) => {
      if (e.target.closest('#panel-close')) return;
      if (lightboxModule && stop.photos && stop.photos.length > 0) {
        const photoUrls = stop.photos.map(p => `assets/images/${stop.id}/${p}`);
        lightboxModule.openLightbox(photoUrls, 0, stop.title);
      }
    };
  } else {
    heroImg.onload = null;
    heroImg.onerror = null;
    heroImg.removeAttribute('src');
    heroImg.alt = '';
    heroImg.classList.remove('loaded');
    heroContainer.classList.add('empty');
    heroContainer.classList.remove('loading');
    heroContainer.onclick = null;
    heroContainer.style.cursor = 'default';

    if (emptyDayEl) emptyDayEl.textContent = `Day ${stop.dayOfTrip}`;
    if (emptyCoordsEl) emptyCoordsEl.textContent = formatCoords(stop.coordinates);
    if (heroEmptyEl) heroEmptyEl.hidden = false;

    if (photoCountEl) {
      photoCountEl.textContent = '';
    }
  }

  // Photo gallery (additional photos beyond the hero) (with stagger)
  const photosEl = document.getElementById('panel-photos');
  photosEl.innerHTML = '';
  photosEl.className = 'panel-photos stagger-in stagger-5';

  if (stop.photos && stop.photos.length > 1) {
    stop.photos.slice(1).forEach((photo, i) => {
      const img = document.createElement('img');
      img.alt = `${stop.title} — photo ${i + 2}`;
      img.className = 'photo';
      img.loading = 'lazy';
      img.onload = () => img.classList.add('loaded');
      img.src = `assets/images/${stop.id}/${photo}`;
      if (img.complete && img.naturalWidth > 0) {
        img.classList.add('loaded');
      }

      img.addEventListener('click', () => {
        if (lightboxModule && stop.photos) {
          const photoUrls = stop.photos.map(p => `assets/images/${stop.id}/${p}`);
          lightboxModule.openLightbox(photoUrls, i + 1, stop.title);
        }
      });

      photosEl.appendChild(img);
    });
  }
}

/**
 * Build the metadata line below the title.
 */
function buildLocationLine(stop) {
  const parts = [stop.state];

  parts.push(`Day ${stop.dayOfTrip}${stop.days > 1 ? '–' + (stop.dayOfTrip + stop.days - 1) : ''}`);
  parts.push(`${stop.days} ${stop.days === 1 ? 'night' : 'nights'}`);

  return parts.join(' · ');
}

/**
 * Update prev/next button states, adjacent stop titles, counter, and progress bar.
 */
function updateNavState() {
  const index = getStopIndex(currentStopId);
  const total = getStopCount();
  const prevStop = getStopByIndex(index - 1);
  const nextStop = getStopByIndex(index + 1);

  const prevBtn = document.getElementById('panel-prev');
  const nextBtn = document.getElementById('panel-next');
  const prevName = prevBtn.querySelector('.nav-stop-name');
  const nextName = nextBtn.querySelector('.nav-stop-name');

  prevBtn.disabled = !prevStop;
  nextBtn.disabled = !nextStop;

  if (prevName) prevName.textContent = prevStop ? prevStop.title : 'Start';
  if (nextName) nextName.textContent = nextStop ? nextStop.title : 'End';

  document.getElementById('panel-counter').textContent = `${index + 1} / ${total}`;

  const progressFill = document.getElementById('panel-progress-fill');
  if (progressFill && total > 0) {
    progressFill.style.width = `${((index + 1) / total) * 100}%`;
  }
}

/**
 * Format a date range from ISO date strings into a readable string.
 */
function formatDateRange(start, end) {
  if (!start) return '';

  const opts = { month: 'short', day: 'numeric' };
  const startDate = new Date(start + 'T12:00:00');
  const startStr = startDate.toLocaleDateString('en-US', opts);

  if (!end || start === end) {
    return `${startStr}, ${startDate.getFullYear()}`;
  }

  const endDate = new Date(end + 'T12:00:00');
  const endStr = endDate.toLocaleDateString('en-US', opts);

  if (startDate.getMonth() === endDate.getMonth() && startDate.getFullYear() === endDate.getFullYear()) {
    return `${startDate.toLocaleDateString('en-US', { month: 'short' })} ${startDate.getDate()}–${endDate.getDate()}, ${endDate.getFullYear()}`;
  }

  return `${startStr} – ${endStr}, ${endDate.getFullYear()}`;
}
