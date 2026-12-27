// Decorative motion runs only while the start screen is visible.
(() => {
  const visible = () => document.body.classList.contains('landing');
  const sky = document.getElementById('aurora'),
    ctx = sky.getContext('2d');
  const planet = document.querySelector('.moon'),
    sat = document.getElementById('satellite');
  let w,
    h,
    night,
    mx = 0,
    my = 0,
    ax = 0,
    ay = 0;
  const { cos, sin, PI } = Math;
  function resize() {
    w = sky.clientWidth;
    h = sky.clientHeight;
    const d = Math.min(1.4, devicePixelRatio, 1800 / w);
    sky.width = Math.round(w * d);
    sky.height = Math.round(h * d);
    ctx.setTransform(d, 0, 0, d, 0, 0);
    night = document.documentElement.dataset.theme === 'dark';
  }
  window.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'mouse') {
      mx = e.clientX / innerWidth - 0.5;
      my = e.clientY / innerHeight - 0.5;
    }
  });
  document.addEventListener('pointerleave', () => {
    mx = my = 0;
  });
  const dots = Array.from({ length: 92 }, (_, i) => ({
    x: (i * 0.618034) % 1,
    y: (i * 0.35713) % 1,
    phase: i * 2.57,
    r: 0.6 + (i % 5) * 0.28,
  }));
  const paths = [
    [
      [55, 475],
      [149, 376],
      [205, 405],
      [291, 289],
      [334, 308],
      [391, 259],
    ],
    [
      [1045, 95],
      [1177, 129],
      [1230, 195],
      [1318, 165],
      [1390, 251],
      [1548, 221],
    ],
    [
      [1250, 554],
      [1340, 494],
      [1423, 550],
      [1513, 475],
    ],
  ];
  function sparkle(x, y, r) {
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.moveTo(x - r, y);
    ctx.quadraticCurveTo(x, y, x, y - r * 1.4);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.quadraticCurveTo(x, y, x, y + r * 1.4);
    ctx.quadraticCurveTo(x, y, x - r, y);
    ctx.fill();
  }
  function draw(t) {
    ax += (mx - ax) * 0.055;
    ay += (my - ay) * 0.055;
    ctx.clearRect(0, 0, w, h);
    // Three independently drifting bands, faded below the crest.
    const tones = night
      ? ['95,246,210', '106,168,255', '202,128,255']
      : ['112,250,255', '245,234,255', '255,178,213'];
    for (let j = 0; j < 3; j++) {
      const k = t * 0.46 + j * 1.5;
      ctx.save();
      ctx.translate(0, h * (0.04 + 0.055 * j + 0.02 * cos(k)));
      const ink = ctx.createLinearGradient(0, -h * 0.1, 0, h * 0.32);
      ink.addColorStop(0, 'rgba(' + tones[j] + ',0)');
      ink.addColorStop(0.55, 'rgba(' + tones[j] + ',' + (night ? 0.18 : 0.26) + ')');
      ink.addColorStop(1, 'rgba(' + tones[j] + ',0)');
      ctx.fillStyle = ink;
      ctx.beginPath();
      ctx.moveTo(-10, -h * 0.14);
      ctx.lineTo(w + 10, -h * 0.14);
      for (let x = w + 10; x >= -10; x -= 8) {
        const f = x / w + ax * 0.04;
        ctx.lineTo(
          x,
          h *
            (0.16 +
              0.09 * sin(f * 6 + k) +
              0.044 * sin(f * 11 - k * 0.77) +
              0.018 * cos(f * 17 + k)),
        );
      }
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    for (const d of dots) {
      const x = w * d.x + 10 * sin(d.phase + t * 0.18) + ax * 24,
        y = h * d.y * 0.56 + 7 * cos(d.phase + t * 0.32) + ay * 18;
      if (x > w * 0.27 && x < w * 0.73 && y > h * 0.2) continue;
      const light = (1 + sin(d.phase + t * (1 + d.r * 0.45))) * 0.5;
      ctx.globalAlpha = 0.22 + light * 0.75;
      if (d.r > 1.6) sparkle(x, y, 1.5 + light * 3.3);
      else {
        ctx.beginPath();
        ctx.arc(x, y, d.r, 0, 2 * PI);
        ctx.fillStyle = 'white';
        ctx.fill();
      }
    }
    // A pulse travels through each of the constellation maps.
    const span = w <= 800 ? 1.48 : 1;
    for (let i = 0; i < paths.length; i++) {
      const track = paths[i],
        p = ((t * 0.19 + i * 0.32) % 1) * (track.length - 1),
        n = Math.floor(p);
      const [x, y] = track[n],
        [nx, ny] = track[n + 1];
      const X = (v) => w * ((v / 1600 - 0.5) * span + 0.5),
        Y = (v) => (v * h) / 940;
      ctx.globalAlpha = 0.88;
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = '#fff';
      ctx.beginPath();
      ctx.moveTo(X(x), Y(y));
      const px = X(x + (nx - x) * (p - n)),
        py = Y(y + (ny - y) * (p - n));
      ctx.lineTo(px, py);
      ctx.stroke();
      sparkle(px, py, 4.3);
    }
    // Short meteor trails, kept above the title.
    for (const [delay, origin, dy] of [
      [0.36, 0.78, 0.19],
      [3.3, 0.46, 0.21],
      [6.35, 0.99, 0.13],
    ]) {
      const f = ((t + delay) % 9) / 1.55;
      if (f >= 1) continue;
      const x = w * (origin - f * 0.32),
        y = h * (-0.015 + f * dy);
      ctx.globalAlpha = sin(f * PI);
      const grad = ctx.createLinearGradient(x, y, x + w * 0.13, y - h * dy * 0.405);
      grad.addColorStop(0, '#fff');
      grad.addColorStop(1, '#ffffff00');
      ctx.strokeStyle = grad;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + w * 0.13, y - h * dy * 0.405);
      ctx.stroke();
      sparkle(x, y, 5);
    }
    ctx.globalAlpha = 1;
    planet.style.transform =
      'translate(' + (sin(t * 0.4) * 7 - ax * 20) + 'px,' + (cos(t * 0.68) * 9 - ay * 16) + 'px)';
    const a = t * 0.82 + 0.12,
      x = 133 * cos(a),
      y = 23 * sin(a);
    sat.setAttribute(
      'transform',
      'translate(1367 335) rotate(-20) translate(' +
        x +
        ' ' +
        y +
        ') scale(' +
        (1 + 0.22 * sin(a)) +
        ')',
    );
    sat.setAttribute('opacity', sin(a) < 0 && Math.abs(x) < 64 ? '0' : '1');
  }

  const root = document.documentElement,
    motion = document.getElementById('motion');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let manual = null;
  try {
    manual = localStorage.getItem('scenery-motion');
  } catch {}
  let paused = manual === null ? reduced.matches : manual === 'off';
  let request = 0,
    last = 0,
    elapsed = 0;
  function tick(now) {
    if (!last || now - last >= 1000 / 40 - 1) {
      if (last) elapsed += Math.min(0.08, (now - last) / 1000);
      draw(elapsed);
      last = now;
    }
    request = requestAnimationFrame(tick);
  }
  function refresh() {
    cancelAnimationFrame(request);
    last = 0;
    root.toggleAttribute('data-paused', paused);
    const action = paused ? 'Animer le décor' : 'Mettre le décor en pause';
    motion.setAttribute('aria-label', action);
    motion.title = action;
    document.getElementById('theme-toggle').title =
      root.dataset.theme === 'dark' ? 'Activer le thème clair' : 'Activer le thème sombre';
    if (!visible() || document.hidden) return;
    resize();
    draw(elapsed);
    if (!paused) request = requestAnimationFrame(tick);
  }
  motion.onclick = () => {
    paused = !paused;
    try {
      localStorage.setItem('scenery-motion', paused ? 'off' : 'on');
    } catch {}
    refresh();
  };
  reduced.addEventListener('change', () => {
    paused = reduced.matches;
    refresh();
  });
  const observer = new MutationObserver(refresh);
  observer.observe(document.body, { attributes: true, attributeFilter: ['class', 'data-view'] });
  observer.observe(root, { attributes: true, attributeFilter: ['data-theme'] });
  document.addEventListener('visibilitychange', refresh);
  window.addEventListener('resize', refresh);
  window.addEventListener('pageshow', refresh);
  document.fonts.ready.then(refresh);
  refresh();
})();
