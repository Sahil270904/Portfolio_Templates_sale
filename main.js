/* ==========================================================================
   main.js — cursor swarm, tilt, magnetism, reveal, sound, navigation.
   ========================================================================== */
(function () {
  'use strict';

  const $  = (s, c) => (c || document).querySelector(s);
  const $$ = (s, c) => Array.from((c || document).querySelectorAll(s));
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const lerp  = (a, b, t) => a + (b - a) * t;

  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const finePointer  = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  const isTouch      = !finePointer;

  /* ----------------------------------------------------------------------
     Sound — tiny synthesised page turns and clicks. Off by default.
     ---------------------------------------------------------------------- */
  const Sound = (function () {
    let ctx = null, enabled = false, noise = null;

    function ensure() {
      if (ctx) return ctx;
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      const len = Math.floor(ctx.sampleRate * 0.6);
      noise = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = noise.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * 0.6;
      return ctx;
    }

    function turn(dir) {
      if (!enabled) return;
      const c = ensure(); if (!c) return;
      if (c.state === 'suspended') c.resume();
      const t = c.currentTime;
      const src = c.createBufferSource(); src.buffer = noise;
      const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 0.9;
      const g = c.createGain();
      const up = dir > 0;
      bp.frequency.setValueAtTime(up ? 640 : 1500, t);
      bp.frequency.exponentialRampToValueAtTime(up ? 2100 : 560, t + 0.34);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.075, t + 0.05);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.42);
      src.connect(bp); bp.connect(g); g.connect(c.destination);
      src.start(t); src.stop(t + 0.5);
    }

    function click(freq) {
      if (!enabled) return;
      const c = ensure(); if (!c) return;
      if (c.state === 'suspended') c.resume();
      const t = c.currentTime;
      const o = c.createOscillator(); const g = c.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(freq || 520, t);
      o.frequency.exponentialRampToValueAtTime((freq || 520) * 0.72, t + 0.09);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.05, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
      o.connect(g); g.connect(c.destination);
      o.start(t); o.stop(t + 0.16);
    }

    function setEnabled(v) {
      enabled = !!v;
      if (enabled) { ensure(); if (ctx && ctx.state === 'suspended') ctx.resume(); }
    }

    return { turn, click, setEnabled, get enabled() { return enabled; } };
  })();
  window.PFSound = Sound;

  /* ----------------------------------------------------------------------
     Custom cursor
     ---------------------------------------------------------------------- */
  (function cursor() {
    const el = $('#cursor');
    if (!el || !finePointer) return;
    document.body.classList.add('has-custom-cursor');
    const ring = $('.cursor-ring', el);
    const dot  = $('.cursor-dot', el);
    let x = innerWidth / 2, y = innerHeight / 2, rx = x, ry = y;

    // the cursor has to stay legible over the night sky and over paper pages
    const bookSection = document.getElementById('book');
    const bookEl = document.getElementById('portfolioBook');

    function overPaper() {
      if (!bookEl) return false;
      if (bookEl.classList.contains('closed') || bookEl.classList.contains('back-closed')) return false;
      const b = bookEl.getBoundingClientRect();
      return x >= b.left && x <= b.right && y >= b.top && y <= b.bottom;
    }

    function applyTheme() {
      if (!bookSection) return;
      const r = bookSection.getBoundingClientRect();
      const inside = y > r.top && y < r.bottom;
      document.body.classList.toggle('on-dark', inside);
      document.body.classList.toggle('on-book', inside && overPaper());
    }

    function queueTheme() {
      if (queued) return;
      queued = true;
      requestAnimationFrame(() => { queued = false; applyTheme(); });
    }

    let lastTheme = -1000;
    let queued = false;

    addEventListener('pointermove', (e) => {
      x = e.clientX; y = e.clientY;
      dot.style.transform = `translate(${x}px,${y}px)`;
      const now = performance.now();
      if (now - lastTheme > 50) { lastTheme = now; applyTheme(); }
    }, { passive: true });

    addEventListener('scroll', () => {
      const now = performance.now();
      if (now - lastTheme > 50) { lastTheme = now; applyTheme(); }
      queueTheme();
    }, { passive: true });
    addEventListener('resize', () => { applyTheme(); queueTheme(); }, { passive: true });
    setTimeout(applyTheme, 900);

    function loop() {
      rx = lerp(rx, x, 0.16);
      ry = lerp(ry, y, 0.16);
      ring.style.transform = `translate(${rx}px,${ry}px)`;
      requestAnimationFrame(loop);
    }
    requestAnimationFrame(loop);

    const hoverSel = 'a,button,[data-cursor],input,textarea';
    document.addEventListener('pointerover', (e) => {
      const t = e.target.closest(hoverSel);
      if (!t) return;
      if (t.hasAttribute('data-cursor')) {
        el.classList.add('is-view');
        const label = $('.cursor-label', el);
        if (label) label.textContent = t.getAttribute('data-cursor') || 'view';
      } else {
        el.classList.add('is-hover');
      }
    });
    document.addEventListener('pointerout', (e) => {
      const t = e.target.closest(hoverSel);
      if (!t) return;
      el.classList.remove('is-hover', 'is-view');
    });
    addEventListener('pointerdown', () => el.classList.add('is-down'));
    addEventListener('pointerup',   () => el.classList.remove('is-down'));
  })();

  /* ----------------------------------------------------------------------
     Cursor swarm
     ---------------------------------------------------------------------- */
  (function swarm() {
    const canvas = $('#swarm');
    const aura = $('#aura');
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) return;

    let W = 0, H = 0, dpr = 1;
    let particles = [];
    const pointer = {
      x: innerWidth * 0.62, y: innerHeight * 0.42,
      tx: innerWidth * 0.62, ty: innerHeight * 0.42,
      active: false, lastMove: performance.now(), burst: []
    };

    const COLORS = [
      'rgba(27,58,56,',    // pine
      'rgba(140,107,50,',  // antique gold
      'rgba(110,120,150,', // frost violet
      'rgba(94,143,130,'   // deep teal
    ];

    function resize() {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      W = canvas.clientWidth; H = canvas.clientHeight;
      canvas.width = Math.floor(W * dpr);
      canvas.height = Math.floor(H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      build();
    }

    function build() {
      const count = isTouch ? 30 : (innerWidth < 1100 ? 52 : 78);
      particles = [];
      for (let i = 0; i < count; i++) {
        const radius = 34 + Math.random() * (Math.min(W, H) * 0.42);
        particles.push({
          angle: Math.random() * Math.PI * 2,
          radius,
          omega: (0.10 + Math.random() * 0.34) * (Math.random() < 0.5 ? -1 : 1),
          wobAmp: 6 + Math.random() * 16,
          wobSpeed: 0.4 + Math.random() * 1.1,
          phase: Math.random() * Math.PI * 2,
          size: 1 + Math.random() * 2.2,
          color: COLORS[(Math.random() * COLORS.length) | 0],
          alpha: 0.18 + Math.random() * 0.42,
          x: pointer.x, y: pointer.y,
          ease: 0.035 + Math.random() * 0.05
        });
      }
    }

    addEventListener('pointermove', (e) => {
      pointer.tx = e.clientX; pointer.ty = e.clientY;
      pointer.active = true;
      pointer.lastMove = performance.now();
      if (aura) {
        aura.style.transform = `translate(${e.clientX}px,${e.clientY}px)`;
      }
    }, { passive: true });

    addEventListener('pointerdown', (e) => {
      if (isTouch) return;
      const n = 14;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + Math.random() * 0.4;
        const sp = 1.4 + Math.random() * 2.6;
        pointer.burst.push({
          x: e.clientX, y: e.clientY,
          vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
          life: 1, size: 1 + Math.random() * 2,
          color: COLORS[(Math.random() * COLORS.length) | 0]
        });
      }
    }, { passive: true });

    let t = 0, last = performance.now();
    function frame(now) {
      const dt = Math.min(40, now - last) / 16.67;
      last = now;
      t += dt;
      ctx.clearRect(0, 0, W, H);

      // idle drift: the swarm wanders on a slow lissajous when nothing moves
      const idle = now - pointer.lastMove > 2600;
      if (idle && !isTouch) {
        const cx = W * 0.6 + Math.sin(t * 0.0042) * W * 0.16;
        const cy = H * 0.42 + Math.cos(t * 0.0035) * H * 0.12;
        pointer.tx = lerp(pointer.tx, cx, 0.01);
        pointer.ty = lerp(pointer.ty, cy, 0.01);
      }
      pointer.x = lerp(pointer.x, pointer.tx, 0.09 * dt);
      pointer.y = lerp(pointer.y, pointer.ty, 0.09 * dt);

      if (aura) {
        // gentle breathing when idle
        aura.style.opacity = idle ? 0.36 : 0.55;
      }

      // connection lines first
      ctx.lineWidth = 1;
      for (let i = 0; i < particles.length; i++) {
        const a = particles[i];
        for (let j = i + 1; j < particles.length; j++) {
          const b = particles[j];
          const dx = a.x - b.x, dy = a.y - b.y;
          const d2 = dx * dx + dy * dy;
          if (d2 < 4600) {
            const alpha = (1 - d2 / 4600) * 0.10;
            ctx.strokeStyle = 'rgba(40,69,59,' + alpha.toFixed(3) + ')';
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.stroke();
          }
        }
      }

      for (const p of particles) {
        p.angle += p.omega * 0.012 * dt;
        const wob = Math.sin(t * 0.02 * p.wobSpeed + p.phase) * p.wobAmp;
        const r = p.radius + wob;
        const tx = pointer.x + Math.cos(p.angle) * r;
        const ty = pointer.y + Math.sin(p.angle) * r * 0.78;
        p.x = lerp(p.x, tx, p.ease * dt);
        p.y = lerp(p.y, ty, p.ease * dt);

        ctx.beginPath();
        ctx.fillStyle = p.color + p.alpha + ')';
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      }

      // click burst dust
      for (let i = pointer.burst.length - 1; i >= 0; i--) {
        const b = pointer.burst[i];
        b.x += b.vx * dt; b.y += b.vy * dt;
        b.vx *= 0.96; b.vy = b.vy * 0.96 + 0.03;
        b.life -= 0.018 * dt;
        if (b.life <= 0) { pointer.burst.splice(i, 1); continue; }
        ctx.beginPath();
        ctx.fillStyle = b.color + (b.life * 0.5).toFixed(3) + ')';
        ctx.arc(b.x, b.y, b.size * b.life, 0, Math.PI * 2);
        ctx.fill();
      }

      requestAnimationFrame(frame);
    }

    resize();
    addEventListener('resize', resize, { passive: true });
    if (!reduceMotion) requestAnimationFrame(frame);
    else {
      // static, calm constellation
      ctx.clearRect(0, 0, W, H);
      for (const p of particles) {
        p.x = pointer.x + Math.cos(p.angle) * p.radius;
        p.y = pointer.y + Math.sin(p.angle) * p.radius * 0.78;
        ctx.beginPath();
        ctx.fillStyle = p.color + (p.alpha * 0.7) + ')';
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  })();

  /* ----------------------------------------------------------------------
     Tilt + magnetic elements
     ---------------------------------------------------------------------- */
  (function tilt() {
    if (!finePointer || reduceMotion) return;

    $$('[data-tilt]').forEach((el) => {
      const max = parseFloat(el.getAttribute('data-tilt-max')) || 8;
      const layers = $$('[data-depth]', el);
      let raf = null, targetX = 0, targetY = 0, curX = 0, curY = 0;

      function render() {
        curX = lerp(curX, targetX, 0.12);
        curY = lerp(curY, targetY, 0.12);
        el.style.transform =
          `perspective(1100px) rotateX(${curY.toFixed(3)}deg) rotateY(${curX.toFixed(3)}deg)`;
        layers.forEach((l) => {
          const d = parseFloat(l.getAttribute('data-depth')) || 20;
          l.style.setProperty('--dx', (curX * d * 0.05).toFixed(2) + 'px');
          l.style.setProperty('--dy', (-curY * d * 0.05).toFixed(2) + 'px');
        });
        if (Math.abs(curX - targetX) > 0.01 || Math.abs(curY - targetY) > 0.01) {
          raf = requestAnimationFrame(render);
        } else { raf = null; }
      }

      function kick() { if (!raf) raf = requestAnimationFrame(render); }

      el.addEventListener('pointermove', (e) => {
        const r = el.getBoundingClientRect();
        const px = (e.clientX - r.left) / r.width - 0.5;
        const py = (e.clientY - r.top) / r.height - 0.5;
        targetX = px * max;
        targetY = -py * max;
        kick();
      });

      el.addEventListener('pointerleave', () => {
        targetX = 0; targetY = 0; kick();
      });
    });

    $$('[data-magnet]').forEach((el) => {
      let raf = null, tx = 0, ty = 0, cx = 0, cy = 0;
      function render() {
        cx = lerp(cx, tx, 0.2); cy = lerp(cy, ty, 0.2);
        el.style.transform = `translate(${cx.toFixed(2)}px,${cy.toFixed(2)}px)`;
        if (Math.abs(cx - tx) > 0.1 || Math.abs(cy - ty) > 0.1) raf = requestAnimationFrame(render);
        else raf = null;
      }
      el.addEventListener('pointermove', (e) => {
        const r = el.getBoundingClientRect();
        tx = clamp((e.clientX - (r.left + r.width / 2)) * 0.22, -14, 14);
        ty = clamp((e.clientY - (r.top + r.height / 2)) * 0.28, -10, 10);
        if (!raf) raf = requestAnimationFrame(render);
      });
      el.addEventListener('pointerleave', () => {
        tx = 0; ty = 0;
        if (!raf) raf = requestAnimationFrame(render);
      });
    });
  })();

  /* ----------------------------------------------------------------------
     Reveal on scroll + stat counters
     ---------------------------------------------------------------------- */
  (function reveal() {
    const items = $$('.reveal');
    if (!('IntersectionObserver' in window)) {
      items.forEach((el) => el.classList.add('in'));
      return;
    }
    const io = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        const el = entry.target;
        el.classList.add('in');
        io.unobserve(el);
      });
    }, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });

    items.forEach((el, i) => {
      el.style.transitionDelay = ((i % 4) * 70) + 'ms';
      io.observe(el);
    });

    // counters
    const nums = $$('[data-count]');
    if (!('IntersectionObserver' in window)) return;
    const io2 = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        const el = entry.target;
        io2.unobserve(el);
        const target = parseInt(el.getAttribute('data-count'), 10) || 0;
        const suffix = el.getAttribute('data-suffix') || '';
        if (reduceMotion) { el.textContent = target + suffix; return; }
        const start = performance.now();
        const dur = 1200;
        (function tick(now) {
          const p = clamp((now - start) / dur, 0, 1);
          const eased = 1 - Math.pow(1 - p, 3);
          el.textContent = Math.round(target * eased) + (p === 1 ? suffix : '');
          if (p < 1) requestAnimationFrame(tick);
        })(start);
      });
    }, { threshold: 0.5 });
    nums.forEach((n) => io2.observe(n));
  })();

  /* ----------------------------------------------------------------------
     Nav state, rail, progress
     ---------------------------------------------------------------------- */
  (function chrome() {
    const nav = $('#nav');
    const bar = $('#progressBar');
    const sections = ['top', 'about', 'work', 'book', 'contact']
      .map((id) => document.getElementById(id))
      .filter(Boolean);

    const links = $$('.nav-links a');
    const rail = $$('.rail a');

    function onScroll() {
      const y = scrollY;
      nav.classList.toggle('scrolled', y > 24);
      const h = document.documentElement.scrollHeight - innerHeight;
      if (bar) bar.style.width = (h > 0 ? (y / h) * 100 : 0) + '%';
    }
    addEventListener('scroll', onScroll, { passive: true });
    onScroll();

    if ('IntersectionObserver' in window) {
      const io = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          const id = entry.target.id;
          links.forEach((a) => a.classList.toggle('active', a.getAttribute('href') === '#' + id));
          rail.forEach((a) => a.classList.toggle('active', a.getAttribute('data-rail') === id));
          if (!finePointer) document.body.classList.toggle('on-dark', id === 'book');
        });
      }, { rootMargin: '-45% 0px -45% 0px' });
      sections.forEach((s) => io.observe(s));
    }
  })();

  /* ----------------------------------------------------------------------
     Marquee — duplicate for a seamless loop
     ---------------------------------------------------------------------- */
  (function marquee() {
    const track = $('#marqueeTrack');
    if (!track) return;
    track.innerHTML = track.innerHTML + track.innerHTML;
  })();

  /* ----------------------------------------------------------------------
     Sound toggle
     ---------------------------------------------------------------------- */
  (function soundToggle() {
    const btn = $('#soundBtn');
    if (!btn) return;
    btn.addEventListener('click', () => {
      const on = btn.getAttribute('aria-pressed') !== 'true';
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      btn.setAttribute('aria-label', on ? 'Disable sound effects' : 'Enable sound effects');
      btn.title = on ? 'Sound on' : 'Sound off';
      Sound.setEnabled(on);
      if (on) Sound.click(640);
    });
  })();

  /* ----------------------------------------------------------------------
     Gentle click feedback on major controls
     ---------------------------------------------------------------------- */
  document.addEventListener('click', (e) => {
    const t = e.target.closest('.btn, .contact-links a, .nav-round, .book-open, .contents-list button');
    if (t) Sound.click(480 + Math.random() * 120);
  });

  /* ----------------------------------------------------------------------
     Loaded state (hero type rises)
     ---------------------------------------------------------------------- */
  const markLoaded = () => document.documentElement.classList.add('loaded');
  if (document.readyState === 'complete') markLoaded();
  else addEventListener('load', markLoaded);
  setTimeout(markLoaded, 900);

  /* ----------------------------------------------------------------------
     The night sky — snow, stars, and a candle that follows the pointer.
     ---------------------------------------------------------------------- */
  (function frost() {
    const canvas = document.getElementById('frost');
    const section = document.getElementById('book');
    const glow = document.getElementById('bookGlow');
    if (!canvas || !section) return;
    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) return;

    const TAU = Math.PI * 2;
    let W = 0, H = 0, dpr = 1;
    let flakes = [], stars = [], raf = null, running = false, inView = false;

    const ptr = { x: -9999, y: -9999, px: -9999, py: -9999, vx: 0, vy: 0, active: false };

    function build() {
      const area = W * H;
      const flakeCount = Math.round(Math.min(150, Math.max(38, area / 14000)));
      flakes = [];
      for (let i = 0; i < flakeCount; i++) {
        const depth = Math.random();
        flakes.push({
          x: Math.random() * W,
          y: Math.random() * H,
          r: 0.5 + depth * 2.0,
          vy: 0.10 + depth * 0.42,
          sway: Math.random() * TAU,
          swayAmp: 0.2 + depth * 0.9,
          swaySpd: 0.004 + Math.random() * 0.012,
          depth
        });
      }
      const starCount = Math.round(Math.min(90, Math.max(26, area / 26000)));
      stars = [];
      for (let i = 0; i < starCount; i++) {
        stars.push({
          x: Math.random() * W,
          y: Math.random() * H * 0.62,
          r: 0.5 + Math.random() * 1.2,
          phase: Math.random() * TAU,
          spd: 0.4 + Math.random() * 1.3,
          big: Math.random() < 0.12
        });
      }
    }

    function resize() {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      W = section.clientWidth;
      H = section.clientHeight;
      canvas.width = Math.floor(W * dpr);
      canvas.height = Math.floor(H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      build();
      if (!running) draw(performance.now());
    }

    function draw(now) {
      const t = now * 0.001;
      ctx.clearRect(0, 0, W, H);

      // stars + constellations that gather near the pointer
      for (const s of stars) {
        const tw = 0.5 + 0.5 * Math.sin(t * s.spd + s.phase);
        let near = 0;
        if (ptr.active) {
          const dx = s.x - ptr.x, dy = s.y - ptr.y;
          const d = Math.sqrt(dx * dx + dy * dy) || 1;
          near = Math.max(0, 1 - d / 170);
        }
        const a = Math.min(0.95, 0.22 + tw * 0.36 + near * 0.5);
        ctx.fillStyle = 'rgba(214,232,235,' + a.toFixed(3) + ')';
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r * (1 + near * 0.9), 0, TAU);
        ctx.fill();
        if (s.big) {
          ctx.strokeStyle = 'rgba(214,232,235,' + (a * 0.45).toFixed(3) + ')';
          ctx.lineWidth = 0.7;
          const l = s.r * 3.4;
          ctx.beginPath();
          ctx.moveTo(s.x - l, s.y); ctx.lineTo(s.x + l, s.y);
          ctx.moveTo(s.x, s.y - l); ctx.lineTo(s.x, s.y + l);
          ctx.stroke();
        }
        if (near > 0.04) {
          ctx.strokeStyle = 'rgba(196,220,224,' + (near * 0.20).toFixed(3) + ')';
          ctx.lineWidth = 0.8;
          ctx.beginPath();
          ctx.moveTo(s.x, s.y);
          ctx.lineTo(ptr.x, ptr.y);
          ctx.stroke();
        }
      }

      // snow
      for (const f of flakes) {
        f.sway += f.swaySpd;
        f.y += f.vy;
        f.x += Math.sin(f.sway) * f.swayAmp;

        if (ptr.active) {
          const dx = f.x - ptr.x, dy = f.y - ptr.y;
          const d2 = dx * dx + dy * dy;
          if (d2 < 16000 && d2 > 0.01) {
            const d = Math.sqrt(d2);
            const push = (1 - d / 126) * (5 + f.depth * 9);
            f.x += (dx / d) * push * 0.07;
            f.y += (dy / d) * push * 0.04;
          }
          f.x += ptr.vx * 0.018 * (0.4 + f.depth);
          f.y += ptr.vy * 0.008 * f.depth;
        }

        if (f.y > H + 6) { f.y = -6; f.x = Math.random() * W; }
        if (f.x < -8) f.x = W + 8;
        else if (f.x > W + 8) f.x = -8;

        ctx.fillStyle = 'rgba(242,248,245,' + (0.14 + f.depth * 0.5).toFixed(3) + ')';
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, TAU);
        ctx.fill();
      }

      ptr.vx *= 0.9;
      ptr.vy *= 0.9;
      if (running) raf = requestAnimationFrame(draw);
    }

    function start() {
      if (running) return;
      running = true;
      raf = requestAnimationFrame(draw);
    }
    function stop() {
      running = false;
      if (raf) cancelAnimationFrame(raf);
      raf = null;
    }

    section.addEventListener('pointermove', (e) => {
      const r = section.getBoundingClientRect();
      ptr.px = ptr.x; ptr.py = ptr.y;
      ptr.x = e.clientX - r.left;
      ptr.y = e.clientY - r.top;
      if (ptr.px > -9000) {
        ptr.vx = ptr.x - ptr.px;
        ptr.vy = ptr.y - ptr.py;
      }
      ptr.active = true;
      section.classList.add('has-pointer');
      if (glow) glow.style.transform = 'translate(' + ptr.x + 'px,' + ptr.y + 'px)';
    }, { passive: true });

    section.addEventListener('pointerleave', () => {
      ptr.active = false;
      section.classList.remove('has-pointer');
    });

    addEventListener('resize', resize, { passive: true });

    if ('IntersectionObserver' in window) {
      const io = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          inView = entry.isIntersecting;
          if (inView && !reduceMotion) start();
          else if (!inView) stop();
        });
      }, { rootMargin: '200px 0px' });
      io.observe(section);
    } else {
      start();
    }

    resize();
    if (reduceMotion) {
      draw(performance.now());
    } else {
      start();
    }
  })();

  /* ----------------------------------------------------------------------
     Narrow screens: ensure the hero art doesn't tilt the layout
     ---------------------------------------------------------------------- */
  addEventListener('resize', () => {
    if (innerWidth < 900) {
      $$('[data-tilt]').forEach((el) => { el.style.transform = ''; });
    }
  }, { passive: true });
})();
