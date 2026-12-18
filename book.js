/* ==========================================================================
   book.js — a 3D book with seven physical leaves and fourteen pages.
   ========================================================================== */
(function () {
  'use strict';

  const $ = (s, c) => (c || document).querySelector(s);
  const $$ = (s, c) => Array.from((c || document).querySelectorAll(s));

  const book   = $('#portfolioBook');
  const scene  = $('#scene');
  const ui     = $('.book-ui');
  const leaves = $$('.leaf', book);
  const faces  = $$('.face', book);
  const label  = $('#pageLabel');
  const fill   = $('#statusFill');
  const hint   = $('#bookHint');
  const openBtn  = $('#openBtn');
  const prevBtn  = $('#prevBtn');
  const nextBtn  = $('#nextBtn');
  const resetBtn = $('#resetBtn');
  const bookNav  = $('.book-nav');
  const sound    = window.PFSound || { turn(){}, click(){} };

  const N = leaves.length;          // 7 leaves
  const PAGES = N * 2;              // 14 faces
  const mq = window.matchMedia('(max-width: 860px)');

  let mobile = mq.matches;
  let spread = 0;                   // desktop: number of flipped leaves
  let page   = 0;                   // mobile: visible face index
  let busy   = false;

  const NAMES = [
    'Cover', 'Ex libris', 'Contents', 'Hello again',
    'Fern', 'Lo-fi Library', 'Tidewave', 'Paper Planes',
    'Experience', 'Toolkit', 'Say hello', 'Notes',
    'Colophon', 'Back cover'
  ];

  /* ---------------------------------------------------------------- state */
  function isOpen() { return mobile ? page > 0 : spread > 0; }

  function applyZ() {
    leaves.forEach((leaf, i) => {
      const flipped = mobile ? false : i < spread;
      leaf.style.zIndex = flipped ? String(i + 1) : String(N * 2 - i);
    });
  }

  function updateUI() {
    const open = isOpen();
    ui.classList.toggle('open', open);
    bookNav.setAttribute('data-hidden', open ? 'false' : 'true');
    resetBtn.setAttribute('data-hidden', open ? 'false' : 'true');

    if (mobile) {
      faces.forEach((f) => {
        f.classList.toggle('active', Number(f.dataset.page) === page);
      });
      book.classList.toggle('closed', page === 0);
      book.classList.toggle('edges-shown', false);
      label.textContent = NAMES[page] || ('Page ' + (page + 1));
      if (fill) fill.style.width = ((page + 1) / PAGES) * 100 + '%';
    } else {
      book.classList.toggle('closed', spread === 0);
      book.classList.toggle('back-closed', spread === N);
      book.classList.toggle('edges-shown', spread > 0);
      leaves.forEach((leaf, i) => leaf.classList.toggle('flipped', i < spread));
      applyZ();

      if (spread === 0) label.textContent = 'Cover';
      else if (spread === N) label.textContent = 'Back cover';
      else label.textContent = 'Pages ' + (2 * spread - 1) + '–' + (2 * spread);
      if (fill) fill.style.width = (spread / N) * 100 + '%';
    }

    if (prevBtn) prevBtn.disabled = mobile ? page <= 0 : spread <= 0;
    if (nextBtn) nextBtn.disabled = mobile ? page >= PAGES - 1 : spread >= N;

    // keep invisible controls out of the tab order
    if (prevBtn) prevBtn.tabIndex = open ? 0 : -1;
    if (nextBtn) nextBtn.tabIndex = open ? 0 : -1;
    if (resetBtn) resetBtn.tabIndex = open ? 0 : -1;
    if (openBtn) {
      openBtn.tabIndex = open ? -1 : 0;
      openBtn.setAttribute('aria-hidden', open ? 'true' : 'false');
    }
  }

  function hideHint() {
    if (hint && !hint.classList.contains('hide')) hint.classList.add('hide');
  }

  /* ------------------------------------------------------------ navigation */
  function setSpread(next, opts) {
    opts = opts || {};
    const dir = next > spread ? 1 : -1;
    const turningLeaf = !opts.silent && Math.abs(next - spread) === 1
      ? leaves[dir > 0 ? spread : spread - 1]
      : null;

    if (turningLeaf) {
      turningLeaf.classList.add('turning');
      window.setTimeout(() => turningLeaf.classList.remove('turning'), 1100);
    }
    spread = Math.max(0, Math.min(N, next));
    updateUI();
    if (!opts.silent) hideHint();
  }

  function setPage(next, opts) {
    opts = opts || {};
    page = Math.max(0, Math.min(PAGES - 1, next));
    updateUI();
    if (!opts.silent) hideHint();
  }

  function next() {
    if (busy) return;
    if (mobile) {
      if (page >= PAGES - 1) return;
      page += 1; updateUI(); hideHint();
    } else {
      if (spread >= N) return;
      setSpread(spread + 1);
    }
    sound.turn(1);
    pulse();
  }

  function prev() {
    if (busy) return;
    if (mobile) {
      if (page <= 0) return;
      page -= 1; updateUI(); hideHint();
    } else {
      if (spread <= 0) return;
      setSpread(spread - 1);
    }
    sound.turn(-1);
    pulse();
  }

  function pulse() {
    busy = true;
    window.setTimeout(() => { busy = false; }, 380);
  }

  function openBook() {
    hideHint();
    if (mobile) {
      if (page === 0) { page = 1; updateUI(); sound.turn(1); }
    } else if (spread === 0) {
      setSpread(1);
      sound.turn(1);
      book.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }

  function closeBook() {
    if (mobile) { page = 0; updateUI(); }
    else { setSpread(0, { silent: true }); }
    sound.turn(-1);
    hideHint();
  }

  function gotoPage(p) {
    p = Math.max(0, Math.min(PAGES - 1, p));
    hideHint();
    const goingBack = mobile ? p < page : Math.ceil(p / 2) < spread;
    if (mobile) {
      page = p; updateUI();
    } else {
      const target = Math.ceil(p / 2);
      setSpread(target, { silent: true });
    }
    sound.turn(goingBack ? -1 : 1);
  }
  window.gotoBookPage = gotoPage;

  /* -------------------------------------------------------------- listeners */
  openBtn && openBtn.addEventListener('click', openBook);
  nextBtn && nextBtn.addEventListener('click', next);
  prevBtn && prevBtn.addEventListener('click', prev);
  resetBtn && resetBtn.addEventListener('click', closeBook);

  $$('[data-goto]', book).forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      gotoPage(Number(btn.getAttribute('data-goto')));
    });
  });

  // click the left / right page to turn
  scene && scene.addEventListener('click', (e) => {
    if (e.target.closest('a, button')) return;
    if (!isOpen()) { openBook(); return; }
    const r = book.getBoundingClientRect();
    const x = e.clientX - r.left;
    if (mobile) {
      if (x < r.width * 0.34) prev(); else next();
    } else {
      if (x > r.width / 2) next(); else prev();
    }
  });

  // keyboard
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { if (isOpen()) closeBook(); return; }
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    const rect = scene ? scene.getBoundingClientRect() : null;
    if (!rect) return;
    const visible = rect.top < innerHeight * 0.9 && rect.bottom > innerHeight * 0.1;
    if (!visible) return;
    if (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
    e.preventDefault();
    if (e.key === 'ArrowRight') next(); else prev();
  });

  // swipe
  let sx = 0, sy = 0, tracking = false;
  scene && scene.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse') return;
    sx = e.clientX; sy = e.clientY; tracking = true;
  }, { passive: true });
  scene && scene.addEventListener('pointerup', (e) => {
    if (!tracking) return;
    tracking = false;
    const dx = e.clientX - sx;
    const dy = e.clientY - sy;
    if (Math.abs(dx) > 48 && Math.abs(dy) < 70) {
      if (dx < 0) next(); else prev();
    }
  }, { passive: true });

  // announce only after interaction
  label && label.setAttribute('aria-live', 'polite');

  /* --------------------------------------------------------- mode changes */
  function onModeChange() {
    const wasMobile = mobile;
    mobile = mq.matches;
    if (mobile !== wasMobile) {
      if (mobile) {
        page = Math.min(PAGES - 1, Math.max(0, spread * 2));
      } else {
        spread = Math.min(N, Math.max(0, Math.ceil(page / 2)));
        faces.forEach((f) => f.classList.remove('active'));
      }
      updateUI();
    }
  }
  if (mq.addEventListener) mq.addEventListener('change', onModeChange);
  else if (mq.addListener) mq.addListener(onModeChange);

  /* ----------------------------------------------------------- first paint */
  if (mobile) {
    page = 0;
    leaves.forEach((leaf) => leaf.classList.remove('flipped'));
  } else {
    spread = 0;
  }
  book.classList.add('closed');
  updateUI();
})();
