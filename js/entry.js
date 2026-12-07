/**
 * Entry Page Enhancement for Shelter in Motion.
 *
 * Adds reading progress bar, scrolled header state, scroll-reveal
 * choreography, and lightbox integration for entry photography.
 */

import { openLightbox } from './lightbox.js';

function initEntryPage() {
  const navHeader = document.querySelector('.entry-nav-header');
  const hero = document.querySelector('.entry-hero');
  const pageTitle = document.querySelector('.entry-title')?.textContent?.trim() || '';

  // 1. Reading progress bar
  const progressBar = document.createElement('div');
  progressBar.className = 'entry-progress-bar';
  progressBar.setAttribute('aria-hidden', 'true');
  document.body.prepend(progressBar);

  function updateScrollState() {
    const scrollTop = window.scrollY || document.documentElement.scrollTop;
    const docHeight = document.documentElement.scrollHeight - window.innerHeight;
    const progress = docHeight > 0 ? Math.min(Math.max(scrollTop / docHeight, 0), 1) : 0;
    progressBar.style.transform = `scaleX(${progress})`;

    if (navHeader && hero) {
      const threshold = Math.max(hero.offsetHeight * 0.5, 160);
      navHeader.classList.toggle('scrolled', scrollTop > threshold);
    }
  }

  window.addEventListener('scroll', updateScrollState, { passive: true });
  window.addEventListener('resize', updateScrollState, { passive: true });
  updateScrollState();

  // 2. Scroll reveal for article sections
  const revealTargets = document.querySelectorAll('.entry-text, .gallery-row');
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  if (reducedMotion || !('IntersectionObserver' in window)) {
    revealTargets.forEach(el => el.classList.add('revealed'));
  } else {
    revealTargets.forEach(el => el.classList.add('reveal-ready'));

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('revealed');
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.08, rootMargin: '0px 0px -40px 0px' }
    );

    revealTargets.forEach(el => observer.observe(el));
  }

  // 3. Lightbox for all curated <img> photographs on the entry page
  const photoImgs = Array.from(document.querySelectorAll('img.photo'));
  if (photoImgs.length > 0) {
    const srcs = photoImgs.map(img => img.getAttribute('src'));
    const captions = photoImgs.map(img => img.getAttribute('alt') || pageTitle);

    photoImgs.forEach((img, index) => {
      img.tabIndex = 0;
      img.setAttribute('role', 'button');
      img.setAttribute('aria-label', `Enlarge photo: ${captions[index] || pageTitle}`);

      const openAtThisPhoto = () => {
        openLightbox(srcs, index, pageTitle, captions);
      };

      img.addEventListener('click', openAtThisPhoto);
      img.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          openAtThisPhoto();
        }
      });
    });
  }

  // 4. Subtle legal & copyright footer
  const footerNav = document.querySelector('.entry-footer-nav');
  if (footerNav && !document.querySelector('.entry-legal-footer')) {
    const legalFooter = document.createElement('footer');
    legalFooter.className = 'entry-legal-footer';
    legalFooter.innerHTML =
      '<span>&copy; 2021&ndash;2026 Tomo Otsuka &middot; Personal travel log (2021&ndash;2022)</span>' +
      '<a href="../legal.html">Legal, Travel Disclaimer &amp; Privacy</a>';
    footerNav.insertAdjacentElement('afterend', legalFooter);
  }
}

initEntryPage();
