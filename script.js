(() => {
  'use strict';

  const TOTAL_FRAMES = 96;
  const FRAME_PATH = (index) =>
    `./public/frames/frame_${String(index).padStart(4, '0')}.png`;

  // Exponential damping factor (higher = snappier, lower = silkier inertia)
  const DAMPING_SPEED = 11;
  const EPSILON = 0.0001;

  const stage = document.getElementById('top');
  const canvas = document.getElementById('frame-canvas');
  const header = document.getElementById('site-header');
  const primaryNav = document.getElementById('primary-nav');
  const menuToggle = document.getElementById('menu-toggle');
  const navLinks = Array.from(document.querySelectorAll('.pill-nav .nav-link'));
  const contactForm = document.getElementById('contact-form');
  const formStatus = document.getElementById('form-status');
  const caseTabs = Array.from(document.querySelectorAll('.case-tab'));
  const casePanels = Array.from(document.querySelectorAll('.case-panel'));
  const screenPillBtns = Array.from(document.querySelectorAll('.screen-pill-btn'));
  const screenThumbs = Array.from(document.querySelectorAll('.screen-thumb'));
  const activeScreenCanvas = document.getElementById('active-screen-canvas');
  const iphoneViewport = document.getElementById('iphone-viewport');
  const lightbox = document.getElementById('project-lightbox');
  const lightboxCanvas = document.getElementById('lightbox-canvas');
  const lightboxTitle = document.getElementById('lightbox-title');
  const lightboxPrev = document.getElementById('lightbox-prev');
  const lightboxNext = document.getElementById('lightbox-next');
  const openLightboxTriggers = [
    document.getElementById('open-ui-lightbox'),
    document.getElementById('open-ui-lightbox-btn'),
  ].filter(Boolean);
  const closeLightboxTriggers = Array.from(
    document.querySelectorAll('[data-close-lightbox]')
  );

  const PANTRY_SCREENS = [
    { key: 'home', title: 'Home Produce & Flash Sale', url: './public/projects/screens/home.pdf' },
    { key: 'health', title: 'Health — Medical Devices & First Aid', url: './public/projects/screens/health.pdf' },
    { key: 'tracking', title: 'Live Order Tracking', url: './public/projects/screens/tracking.pdf' },
    { key: 'account', title: 'Account & Saved Settings', url: './public/projects/screens/account.pdf' },
    { key: 'splash', title: 'PantryKart Brand Splash', url: './public/projects/screens/splash.pdf' },
  ];
  const pdfDocCache = new Map();
  const renderTasks = new WeakMap();
  let activeScreenIndex = 0;

  const ctx = canvas ? canvas.getContext('2d', { alpha: false }) : null;

  const prefersReducedMotion = window.matchMedia(
    '(prefers-reduced-motion: reduce)'
  );

  const frames = new Array(TOTAL_FRAMES).fill(null);
  const loadedFlags = new Uint8Array(TOTAL_FRAMES);

  let targetProgress = 0;
  let currentProgress = 0;
  let lastDrawnIndex = -1;
  let lastTimestamp = 0;
  let rafId = 0;
  let logicalWidth = 0;
  let logicalHeight = 0;

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function getScrollProgress() {
    const scrollableDistance =
      document.documentElement.scrollHeight - window.innerHeight;
    if (scrollableDistance <= 0) return 0;
    return clamp(window.scrollY / scrollableDistance, 0, 1);
  }

  function resizeCanvas() {
    if (!canvas || !ctx) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    logicalWidth = canvas.clientWidth || window.innerWidth;
    logicalHeight = canvas.clientHeight || window.innerHeight;

    canvas.width = Math.round(logicalWidth * dpr);
    canvas.height = Math.round(logicalHeight * dpr);

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    targetProgress = getScrollProgress();
    if (!rafId) {
      currentProgress = targetProgress;
    }

    lastDrawnIndex = -1;
    renderCurrentFrame();
  }

  /**
   * Finds the requested frame if ready, or falls back to the nearest loaded frame
   * so rapid early scrolling never flashes blank frames.
   */
  function resolveDrawableFrame(targetIndex) {
    if (loadedFlags[targetIndex] === 1 && frames[targetIndex]) {
      return { index: targetIndex, source: frames[targetIndex] };
    }

    for (let offset = 1; offset < TOTAL_FRAMES; offset++) {
      const prev = targetIndex - offset;
      if (prev >= 0 && loadedFlags[prev] === 1 && frames[prev]) {
        return { index: prev, source: frames[prev] };
      }
      const next = targetIndex + offset;
      if (next < TOTAL_FRAMES && loadedFlags[next] === 1 && frames[next]) {
        return { index: next, source: frames[next] };
      }
    }

    return null;
  }

  function drawCoverImage(source, progress = 0) {
    if (!ctx) return;
    const srcWidth = source.naturalWidth || source.width;
    const srcHeight = source.naturalHeight || source.height;
    if (!srcWidth || !srcHeight || !logicalWidth || !logicalHeight) return;

    // Gentle scroll-driven camera zoom and subtle lateral drift across the full page
    const scrollZoom = prefersReducedMotion.matches ? 1 : 1 + progress * 0.12;
    const baseScale = Math.max(logicalWidth / srcWidth, logicalHeight / srcHeight);
    const scale = baseScale * scrollZoom;
    const drawWidth = srcWidth * scale;
    const drawHeight = srcHeight * scale;

    const panX = prefersReducedMotion.matches
      ? 0
      : Math.sin(progress * Math.PI) * 24;
    const verticalBias = 0.2 + progress * 0.08;
    const offsetX = (logicalWidth - drawWidth) * 0.5 + panX;
    const offsetY = (logicalHeight - drawHeight) * verticalBias;

    ctx.drawImage(source, offsetX, offsetY, drawWidth, drawHeight);
  }

  function renderCurrentFrame() {
    if (!ctx) return;
    const targetIndex = clamp(
      Math.round(currentProgress * (TOTAL_FRAMES - 1)),
      0,
      TOTAL_FRAMES - 1
    );

    const resolved = resolveDrawableFrame(targetIndex);
    if (!resolved) return;

    drawCoverImage(resolved.source, currentProgress);
    lastDrawnIndex = resolved.index;
  }

  function tick(timestamp) {
    if (!lastTimestamp) lastTimestamp = timestamp;
    const dt = Math.min((timestamp - lastTimestamp) / 1000, 0.05);
    lastTimestamp = timestamp;

    const delta = targetProgress - currentProgress;

    if (prefersReducedMotion.matches || Math.abs(delta) < EPSILON) {
      currentProgress = targetProgress;
    } else {
      const alpha = 1 - Math.exp(-DAMPING_SPEED * dt);
      currentProgress += delta * alpha;
    }

    renderCurrentFrame();

    if (Math.abs(targetProgress - currentProgress) >= EPSILON) {
      rafId = window.requestAnimationFrame(tick);
    } else {
      currentProgress = targetProgress;
      renderCurrentFrame();
      rafId = 0;
      lastTimestamp = 0;
    }
  }

  function scheduleTick() {
    if (!rafId) {
      lastTimestamp = 0;
      rafId = window.requestAnimationFrame(tick);
    }
  }

  function updateHeaderState() {
    if (!header) return;
    header.classList.toggle('is-scrolled', window.scrollY > 24);
  }

  function onScroll() {
    updateHeaderState();
    targetProgress = getScrollProgress();
    scheduleTick();
  }

  /**
   * Loads frame 0 immediately, then prioritizes evenly spaced keyframes followed by
   * the remaining frames in bounded concurrent batches for instant interactivity.
   */
  function buildLoadOrder() {
    const order = [0];
    const seen = new Set(order);

    for (const stride of [16, 8, 4, 2, 1]) {
      for (let i = 0; i < TOTAL_FRAMES; i += stride) {
        if (!seen.has(i)) {
          seen.add(i);
          order.push(i);
        }
      }
    }
    return order;
  }

  function loadSingleFrame(zeroBasedIndex) {
    return new Promise((resolve) => {
      const img = new Image();
      img.decoding = 'async';
      img.src = FRAME_PATH(zeroBasedIndex + 1);

      const finalize = async () => {
        try {
          if (typeof img.decode === 'function') {
            await img.decode();
          }
        } catch {
          // Ignore decode rejection if image already completed
        }

        if (typeof window.createImageBitmap === 'function') {
          try {
            frames[zeroBasedIndex] = await window.createImageBitmap(img);
          } catch {
            frames[zeroBasedIndex] = img;
          }
        } else {
          frames[zeroBasedIndex] = img;
        }

        loadedFlags[zeroBasedIndex] = 1;

        const currentTargetIndex = clamp(
          Math.round(currentProgress * (TOTAL_FRAMES - 1)),
          0,
          TOTAL_FRAMES - 1
        );
        if (lastDrawnIndex === -1 || zeroBasedIndex === currentTargetIndex) {
          renderCurrentFrame();
        }
        resolve();
      };

      img.addEventListener('load', finalize, { once: true });
      img.addEventListener('error', () => resolve(), { once: true });
    });
  }

  async function preloadFrames() {
    const queue = buildLoadOrder();
    const firstIndex = queue.shift();
    if (firstIndex !== undefined) {
      await loadSingleFrame(firstIndex);
    }

    const CONCURRENCY = 6;
    let cursor = 0;

    async function worker() {
      while (cursor < queue.length) {
        const nextIndex = queue[cursor++];
        await loadSingleFrame(nextIndex);
      }
    }

    await Promise.all(
      Array.from({ length: CONCURRENCY }, () => worker())
    );
  }

  function setActiveNav(sectionId) {
    navLinks.forEach((link) => {
      link.classList.toggle('is-active', link.dataset.section === sectionId);
    });
  }

  function initNavigation() {
    if (menuToggle && primaryNav) {
      menuToggle.addEventListener('click', () => {
        const isOpen = primaryNav.classList.toggle('is-open');
        menuToggle.setAttribute('aria-expanded', String(isOpen));
      });
    }

    navLinks.forEach((link) => {
      link.addEventListener('click', () => {
        if (link.dataset.section) {
          setActiveNav(link.dataset.section);
        }
        if (primaryNav && menuToggle) {
          primaryNav.classList.remove('is-open');
          menuToggle.setAttribute('aria-expanded', 'false');
        }
      });
    });
  }

  function initSectionObserver() {
    if (!navLinks.length || typeof IntersectionObserver === 'undefined') return;

    const sections = navLinks
      .map((link) => document.getElementById(link.dataset.section))
      .filter(Boolean);

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio);

        if (visible.length > 0) {
          setActiveNav(visible[0].target.id);
        }
      },
      {
        rootMargin: '-25% 0px -55% 0px',
        threshold: [0.1, 0.4],
      }
    );

    sections.forEach((section) => observer.observe(section));
  }

  function initCaseStudyTabs() {
    if (!caseTabs.length || !casePanels.length) return;

    caseTabs.forEach((tab) => {
      tab.addEventListener('click', () => {
        const target = tab.dataset.tab;
        caseTabs.forEach((btn) => {
          const isActive = btn === tab;
          btn.classList.toggle('is-active', isActive);
          btn.setAttribute('aria-selected', String(isActive));
        });

        casePanels.forEach((panel) => {
          const match = panel.dataset.panel === target;
          panel.classList.toggle('is-active', match);
          panel.hidden = !match;
        });
      });
    });
  }

  async function getPdfPage(url) {
    if (typeof window.pdfjsLib === 'undefined') return null;
    if (!window.pdfjsLib.GlobalWorkerOptions.workerSrc) {
      window.pdfjsLib.GlobalWorkerOptions.workerSrc =
        './public/vendor/pdf.worker.min.js';
    }
    if (!pdfDocCache.has(url)) {
      pdfDocCache.set(url, window.pdfjsLib.getDocument(url).promise);
    }
    const doc = await pdfDocCache.get(url);
    return doc.getPage(1);
  }

  async function renderPdfToCanvas(url, targetCanvas, targetWidth) {
    if (!targetCanvas) return;
    const page = await getPdfPage(url);
    if (!page) return;

    const baseVp = page.getViewport({ scale: 1 });
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const scale = (targetWidth * dpr) / baseVp.width;
    const viewport = page.getViewport({ scale });

    targetCanvas.width = Math.round(viewport.width);
    targetCanvas.height = Math.round(viewport.height);

    const context = targetCanvas.getContext('2d', { alpha: false });
    if (!context) return;
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, targetCanvas.width, targetCanvas.height);

    const existingTask = renderTasks.get(targetCanvas);
    if (existingTask) {
      existingTask.cancel();
    }

    const renderTask = page.render({ canvasContext: context, viewport });
    renderTasks.set(targetCanvas, renderTask);

    try {
      await renderTask.promise;
    } catch (err) {
      if (!err || err.name !== 'RenderingCancelledException') {
        throw err;
      }
    }
  }

  async function selectPantryScreen(screenKey) {
    const idx = PANTRY_SCREENS.findIndex((s) => s.key === screenKey);
    if (idx === -1) return;
    activeScreenIndex = idx;
    const screen = PANTRY_SCREENS[idx];

    screenPillBtns.forEach((btn) => {
      const isActive = btn.dataset.screen === screenKey;
      btn.classList.toggle('is-active', isActive);
      btn.setAttribute('aria-selected', String(isActive));
    });

    screenThumbs.forEach((thumb) => {
      thumb.classList.toggle('is-active', thumb.dataset.screen === screenKey);
    });

    if (iphoneViewport) {
      iphoneViewport.scrollTop = 0;
    }

    await renderPdfToCanvas(screen.url, activeScreenCanvas, 320);

    if (lightbox && !lightbox.hidden) {
      if (lightboxTitle) lightboxTitle.textContent = screen.title;
      await renderPdfToCanvas(screen.url, lightboxCanvas, 460);
    }
  }

  function initScreenShowcase() {
    if (!activeScreenCanvas) return;

    screenPillBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        if (btn.dataset.screen) selectPantryScreen(btn.dataset.screen);
      });
    });

    screenThumbs.forEach((thumb) => {
      thumb.addEventListener('click', () => {
        if (thumb.dataset.screen) selectPantryScreen(thumb.dataset.screen);
      });
      const thumbCanvas = thumb.querySelector('.thumb-canvas');
      const url = thumbCanvas && thumbCanvas.dataset.pdf;
      if (thumbCanvas && url) {
        renderPdfToCanvas(url, thumbCanvas, 90);
      }
    });

    selectPantryScreen(PANTRY_SCREENS[0].key);
  }

  function initProjectLightbox() {
    if (!lightbox) return;

    const closeModal = () => {
      lightbox.hidden = true;
      document.body.style.overflow = '';
    };

    const openCurrentScreen = async () => {
      const screen = PANTRY_SCREENS[activeScreenIndex];
      if (lightboxTitle) lightboxTitle.textContent = screen.title;
      lightbox.hidden = false;
      document.body.style.overflow = 'hidden';
      await renderPdfToCanvas(screen.url, lightboxCanvas, 460);
    };

    openLightboxTriggers.forEach((trigger) => {
      trigger.addEventListener('click', openCurrentScreen);
    });

    if (lightboxPrev) {
      lightboxPrev.addEventListener('click', () => {
        const nextIdx =
          (activeScreenIndex - 1 + PANTRY_SCREENS.length) % PANTRY_SCREENS.length;
        selectPantryScreen(PANTRY_SCREENS[nextIdx].key);
      });
    }

    if (lightboxNext) {
      lightboxNext.addEventListener('click', () => {
        const nextIdx = (activeScreenIndex + 1) % PANTRY_SCREENS.length;
        selectPantryScreen(PANTRY_SCREENS[nextIdx].key);
      });
    }

    closeLightboxTriggers.forEach((el) => {
      el.addEventListener('click', closeModal);
    });

    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && !lightbox.hidden) {
        closeModal();
      }
    });
  }

  function initContactForm() {
    if (!contactForm || !formStatus) return;

    contactForm.addEventListener('submit', (event) => {
      event.preventDefault();
      if (!contactForm.checkValidity()) {
        contactForm.reportValidity();
        return;
      }

      const data = new FormData(contactForm);
      const name = String(data.get('name') || '').trim();
      formStatus.textContent = `Thanks${name ? `, ${name}` : ''}! Your inquiry is ready — Kunal Prajapati replies within 24 hours.`;
      contactForm.reset();
    });
  }

  function init() {
    updateHeaderState();

    if (canvas && ctx && stage) {
      targetProgress = getScrollProgress();
      currentProgress = targetProgress;
      resizeCanvas();
      preloadFrames();
    }

    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', resizeCanvas, { passive: true });

    initNavigation();
    initSectionObserver();
    initCaseStudyTabs();
    initScreenShowcase();
    initProjectLightbox();
    initContactForm();
  }

  init();
})();
