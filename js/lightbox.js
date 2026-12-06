/**
 * Lightbox — Full-screen photo viewer for Shelter in Motion.
 *
 * Usage:
 *   import { openLightbox, closeLightbox } from './lightbox.js';
 *   openLightbox(photoUrls, startIndex, 'Seattle', captions);
 */

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

let isOpen = false;
let currentIndex = 0;
let photos = [];
let photoCaptions = [];
let stopTitle = '';
let isTransitioning = false;

// DOM references (created once, reused)
let lightboxEl = null;
let imageEl = null;
let spinnerEl = null;
let counterEl = null;
let captionEl = null;
let thumbsEl = null;
let prevBtn = null;
let nextBtn = null;
let closeBtn = null;

// Touch tracking
let touchStartX = 0;
let touchStartY = 0;
let touchDeltaX = 0;
let isSwiping = false;

// Preload cache
const preloadCache = new Map();

// ---------------------------------------------------------------------------
// DOM Construction
// ---------------------------------------------------------------------------

function buildLightbox() {
  if (lightboxEl) return;

  lightboxEl = document.createElement('div');
  lightboxEl.className = 'lightbox';
  lightboxEl.setAttribute('role', 'dialog');
  lightboxEl.setAttribute('aria-modal', 'true');
  lightboxEl.setAttribute('aria-label', 'Photo viewer');

  lightboxEl.innerHTML = `
    <button class="lightbox-close" type="button" aria-label="Close lightbox"></button>
    <button class="lightbox-arrow lightbox-arrow-prev" type="button" aria-label="Previous photo"></button>
    <button class="lightbox-arrow lightbox-arrow-next" type="button" aria-label="Next photo"></button>
    <div class="lightbox-image-wrap">
      <div class="lightbox-spinner" aria-hidden="true"></div>
      <img class="lightbox-image" alt="" draggable="false" />
    </div>
    <div class="lightbox-bottom">
      <div class="lightbox-info">
        <span class="lightbox-counter"></span>
        <span class="lightbox-caption"></span>
        <span class="lightbox-kbd-hint" aria-hidden="true">&larr; &rarr; &middot; ESC</span>
      </div>
      <div class="lightbox-thumbs" role="listbox" aria-label="Photo thumbnails"></div>
    </div>
  `;

  document.body.appendChild(lightboxEl);

  // Cache refs
  imageEl = lightboxEl.querySelector('.lightbox-image');
  spinnerEl = lightboxEl.querySelector('.lightbox-spinner');
  counterEl = lightboxEl.querySelector('.lightbox-counter');
  captionEl = lightboxEl.querySelector('.lightbox-caption');
  thumbsEl = lightboxEl.querySelector('.lightbox-thumbs');
  prevBtn = lightboxEl.querySelector('.lightbox-arrow-prev');
  nextBtn = lightboxEl.querySelector('.lightbox-arrow-next');
  closeBtn = lightboxEl.querySelector('.lightbox-close');

  // --- Event Listeners ---
  closeBtn.addEventListener('click', closeLightbox);

  prevBtn.addEventListener('click', (e) => { e.stopPropagation(); navigate(-1); });
  nextBtn.addEventListener('click', (e) => { e.stopPropagation(); navigate(1); });

  // Click on overlay backdrop or empty image-wrap area to close
  lightboxEl.addEventListener('click', (e) => {
    if (e.target === lightboxEl || e.target.classList.contains('lightbox-image-wrap')) {
      closeLightbox();
    }
  });

  // Touch events for swipe
  lightboxEl.addEventListener('touchstart', onTouchStart, { passive: true });
  lightboxEl.addEventListener('touchmove', onTouchMove, { passive: false });
  lightboxEl.addEventListener('touchend', onTouchEnd, { passive: true });
}

/**
 * Populate the 35mm contact-sheet thumbnail strip.
 */
function buildThumbStrip() {
  if (!thumbsEl) return;
  thumbsEl.innerHTML = '';

  if (photos.length <= 1) {
    thumbsEl.hidden = true;
    return;
  }

  thumbsEl.hidden = false;

  photos.forEach((src, index) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'lightbox-thumb';
    btn.setAttribute('aria-label', `View photo ${index + 1}`);
    btn.dataset.index = String(index);

    const img = document.createElement('img');
    img.src = src;
    img.alt = '';
    img.loading = 'lazy';
    img.draggable = false;

    btn.appendChild(img);
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (index !== currentIndex && !isTransitioning) {
        currentIndex = index;
        showPhoto(currentIndex, true);
      }
    });

    thumbsEl.appendChild(btn);
  });
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Open the lightbox.
 * @param {string[]} photoSrcs - Array of full image src URLs
 * @param {number} startIndex - Index of the photo to display first
 * @param {string} title - Fallback stop title for the caption
 * @param {string[]} captions - Optional per-photo captions (e.g. alt text)
 */
export function openLightbox(photoSrcs, startIndex = 0, title = '', captions = []) {
  if (!photoSrcs || photoSrcs.length === 0) return;

  buildLightbox();

  photos = photoSrcs;
  photoCaptions = Array.isArray(captions) ? captions : [];
  currentIndex = Math.max(0, Math.min(startIndex, photos.length - 1));
  stopTitle = title;
  isOpen = true;
  isTransitioning = false;

  buildThumbStrip();

  // Lock body scroll
  document.body.classList.add('lightbox-no-scroll');

  // Bind keyboard
  document.addEventListener('keydown', onKeyDown);

  // Show the photo
  showPhoto(currentIndex, false);

  // Trigger open animation
  lightboxEl.classList.add('lightbox-open');
  lightboxEl.offsetHeight; // eslint-disable-line no-unused-expressions
  lightboxEl.classList.add('lightbox-visible');
}

/**
 * Close the lightbox.
 */
export function closeLightbox() {
  if (!isOpen) return;

  isOpen = false;

  lightboxEl.classList.remove('lightbox-visible');
  document.removeEventListener('keydown', onKeyDown);

  const onTransitionEnd = () => {
    lightboxEl.classList.remove('lightbox-open');
    document.body.classList.remove('lightbox-no-scroll');
    imageEl.src = '';
    lightboxEl.removeEventListener('transitionend', onTransitionEnd);
  };

  lightboxEl.addEventListener('transitionend', onTransitionEnd, { once: true });

  setTimeout(() => {
    if (!isOpen && lightboxEl.classList.contains('lightbox-open')) {
      lightboxEl.classList.remove('lightbox-open');
      document.body.classList.remove('lightbox-no-scroll');
      imageEl.src = '';
    }
  }, 600);
}

// ---------------------------------------------------------------------------
// Navigation
// ---------------------------------------------------------------------------

function navigate(direction) {
  if (isTransitioning) return;

  const newIndex = currentIndex + direction;
  if (newIndex < 0 || newIndex >= photos.length) return;

  currentIndex = newIndex;
  showPhoto(currentIndex, true);
}

/**
 * Display a photo by index with an optional crossfade transition.
 */
function showPhoto(index, animate) {
  updateControls();

  const src = photos[index];

  if (animate) {
    isTransitioning = true;

    imageEl.classList.add('lightbox-photo-leaving');
    imageEl.classList.remove('lightbox-photo-entered');

    const afterFadeOut = () => {
      imageEl.classList.remove('lightbox-photo-leaving');
      loadAndShow(src);
    };

    setTimeout(afterFadeOut, 180);
  } else {
    loadAndShow(src);
  }

  preloadAdjacent(index);
}

/**
 * Load an image src and fade it in once ready.
 */
function loadAndShow(src) {
  const cached = preloadCache.get(src);
  const alreadyLoaded = cached && cached.complete && cached.naturalWidth > 0;
  const activeCaption = photoCaptions[currentIndex] || stopTitle || 'Photo';

  if (alreadyLoaded) {
    imageEl.classList.add('lightbox-photo-entering');
    imageEl.src = src;
    imageEl.alt = activeCaption;
    spinnerEl.classList.remove('loading');
    imageEl.offsetHeight; // eslint-disable-line no-unused-expressions
    imageEl.classList.remove('lightbox-photo-entering');
    imageEl.classList.add('lightbox-photo-entered');
    isTransitioning = false;
  } else {
    imageEl.classList.add('lightbox-photo-entering');
    spinnerEl.classList.add('loading');

    const tempImg = new Image();
    tempImg.onload = () => {
      if (photos[currentIndex] !== src) return;

      spinnerEl.classList.remove('loading');
      imageEl.src = src;
      imageEl.alt = activeCaption;
      imageEl.offsetHeight; // eslint-disable-line no-unused-expressions
      imageEl.classList.remove('lightbox-photo-entering');
      imageEl.classList.add('lightbox-photo-entered');
      isTransitioning = false;
    };
    tempImg.onerror = () => {
      spinnerEl.classList.remove('loading');
      isTransitioning = false;
    };
    tempImg.src = src;
    preloadCache.set(src, tempImg);
  }
}

/**
 * Preload adjacent images for snappy navigation.
 */
function preloadAdjacent(index) {
  const toPreload = [index - 1, index + 1];
  for (const i of toPreload) {
    if (i >= 0 && i < photos.length && !preloadCache.has(photos[i])) {
      const img = new Image();
      img.src = photos[i];
      preloadCache.set(photos[i], img);
    }
  }
}

/**
 * Update button states, counter, caption, and active thumbnail.
 */
function updateControls() {
  const padWidth = photos.length >= 10 ? 2 : 1;
  const curStr = String(currentIndex + 1).padStart(padWidth, '0');
  const totStr = String(photos.length).padStart(padWidth, '0');
  counterEl.textContent = `${curStr} / ${totStr}`;

  const activeCaption = photoCaptions[currentIndex] || stopTitle;
  captionEl.textContent = activeCaption;

  prevBtn.disabled = currentIndex <= 0;
  nextBtn.disabled = currentIndex >= photos.length - 1;

  const singlePhoto = photos.length <= 1;
  prevBtn.style.display = singlePhoto ? 'none' : '';
  nextBtn.style.display = singlePhoto ? 'none' : '';

  if (thumbsEl && !thumbsEl.hidden) {
    thumbsEl.querySelectorAll('.lightbox-thumb').forEach((thumb, idx) => {
      const isActive = idx === currentIndex;
      thumb.classList.toggle('active', isActive);
      thumb.setAttribute('aria-selected', String(isActive));
      if (isActive) {
        thumb.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
      }
    });
  }
}

// ---------------------------------------------------------------------------
// Keyboard
// ---------------------------------------------------------------------------

function onKeyDown(e) {
  if (!isOpen) return;

  switch (e.key) {
    case 'Escape':
      closeLightbox();
      break;
    case 'ArrowLeft':
      e.preventDefault();
      navigate(-1);
      break;
    case 'ArrowRight':
      e.preventDefault();
      navigate(1);
      break;
  }
}

// ---------------------------------------------------------------------------
// Touch / Swipe
// ---------------------------------------------------------------------------

function onTouchStart(e) {
  if (!isOpen || e.touches.length !== 1) return;
  touchStartX = e.touches[0].clientX;
  touchStartY = e.touches[0].clientY;
  touchDeltaX = 0;
  isSwiping = false;
}

function onTouchMove(e) {
  if (!isOpen || e.touches.length !== 1) return;

  const dx = e.touches[0].clientX - touchStartX;
  const dy = e.touches[0].clientY - touchStartY;

  if (!isSwiping && Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.5) {
    isSwiping = true;
  }

  if (isSwiping) {
    e.preventDefault();
    touchDeltaX = dx;
  }
}

function onTouchEnd() {
  if (!isOpen || !isSwiping) return;

  const threshold = 50;

  if (touchDeltaX > threshold) {
    navigate(-1);
  } else if (touchDeltaX < -threshold) {
    navigate(1);
  }

  touchDeltaX = 0;
  isSwiping = false;
}
