/* =====================================================================
   BloodLink — My profile (/Account/Profile)
   The page and its buttons are normal forms (Views/Profile/Index.cshtml and
   ProfileController). Here is only what the server can't do:
   1. open and close the windows   2. draw the certificate   3. the moving top part
   ===================================================================== */
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);

  /* ---------- 1. Windows: data-open="id" opens, data-close="id" closes ---------- */
  function openModal(id) {
    $(id).hidden = false;
    const first = $(id).querySelector('input:not([type=hidden])');
    if (first) first.focus();
    if (id === 'certBackdrop') showCertificate();
  }

  document.addEventListener('click', (e) => {
    const opener = e.target.closest('[data-open]');
    const closer = e.target.closest('[data-close]');
    if (opener) openModal(opener.dataset.open);
    else if (closer) $(closer.dataset.close).hidden = true;
    else if (e.target.classList.contains('backdrop')) e.target.hidden = true;   // the dark background
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') document.querySelectorAll('.backdrop').forEach((box) => { box.hidden = true; });
  });

  /* ---------- 2. The certificate: a picture drawn on a canvas ---------- */
  const box = $('certBackdrop');          // only when the donor has a certificate
  let certImage = null;

  async function makeCertificate() {
    if (certImage) return;
    await ensureFonts();
    certImage = drawCertificate(box.dataset).toDataURL('image/jpeg', 0.92);
  }
  async function showCertificate() {
    await makeCertificate();
    $('certPreview').src = certImage;
  }

  if (box) {
    $('certDownload').addEventListener('click', async () => {
      await makeCertificate();
      const link = document.createElement('a');
      link.href = certImage;
      link.download = 'BloodLink-Certificate-' + box.dataset.id + '.jpg';
      link.click();
    });
    if (box.dataset.show === 'yes') openModal('certBackdrop');   // the certificate is new
  }

  // Wait for the fonts, but not more than 1.5 seconds
  function ensureFonts() {
    if (!document.fonts || !document.fonts.load) return Promise.resolve();
    var loading = Promise.all([
      document.fonts.load('800 80px Manrope'),
      document.fonts.load('500 30px "DM Sans"')
    ]).catch(function () {});
    return Promise.race([loading, new Promise(function (r) { setTimeout(r, 1500); })]);
  }

  function drawDrop(g, cx, cy, size, white) {
    var s = size / 120;
    g.save();
    g.translate(cx - 50 * s, cy - 58 * s);
    g.scale(s, s);
    if (white) {
      g.fillStyle = '#ffffff';
    } else {
      var gr = g.createLinearGradient(12, 4, 88, 112);
      gr.addColorStop(0, '#ff4d6a'); gr.addColorStop(0.55, '#d11d3c'); gr.addColorStop(1, '#8e0b23');
      g.fillStyle = gr;
    }
    g.fill(new Path2D('M50 4C40 22 12 48 12 74a38 38 0 0 0 76 0C88 48 60 22 50 4Z'));
    g.fillStyle = white ? '#c91835' : 'rgba(255,255,255,.95)';
    g.fill(new Path2D('M50 96C36 86 30 78 30 69a10 10 0 0 1 20-5a10 10 0 0 1 20 5c0 9-6 17-20 27Z'));
    g.restore();
  }

  function drawCertificate(cert) {
    var W = 1600, H = 1130;
    var SANS = '"DM Sans", "Segoe UI", Tahoma, Arial, sans-serif';
    var HEAD = 'Manrope, "DM Sans", "Segoe UI", Arial, sans-serif';
    var c = document.createElement('canvas');
    c.width = W; c.height = H;
    var g = c.getContext('2d');

    function text(str, x, y, font, color, spacing) {
      g.font = font; g.fillStyle = color; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
      if ('letterSpacing' in g) g.letterSpacing = (spacing || 0) + 'px';
      g.fillText(str, x, y);
      if ('letterSpacing' in g) g.letterSpacing = '0px';
    }

    // background + faint blood cells
    var bg = g.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, '#fffdfd'); bg.addColorStop(1, '#fff0f3');
    g.fillStyle = bg; g.fillRect(0, 0, W, H);
    [[150, 180, 70], [1440, 1000, 60], [1390, 160, 46], [150, 1000, 50]].forEach(function (p) {
      var rg = g.createRadialGradient(p[0], p[1], p[2] * 0.1, p[0], p[1], p[2]);
      rg.addColorStop(0, '#f7a3b0'); rg.addColorStop(1, '#c91835');
      g.globalAlpha = 0.08; g.fillStyle = rg;
      g.beginPath(); g.arc(p[0], p[1], p[2], 0, Math.PI * 2); g.fill();
    });
    g.globalAlpha = 1;

    // double frame with corner dots
    g.lineWidth = 12; g.strokeStyle = '#c91835'; g.strokeRect(46, 46, W - 92, H - 92);
    g.lineWidth = 2; g.strokeStyle = '#e9a3ae'; g.strokeRect(74, 74, W - 148, H - 148);
    [[74, 74], [W - 74, 74], [74, H - 74], [W - 74, H - 74]].forEach(function (p) {
      g.fillStyle = '#fffafb'; g.beginPath(); g.arc(p[0], p[1], 15, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#c91835'; g.beginPath(); g.arc(p[0], p[1], 9, 0, Math.PI * 2); g.fill();
    });

    // header
    drawDrop(g, W / 2, 185, 120, false);
    text('BLOODLINK', W / 2, 292, '800 30px ' + HEAD, '#c91835', 10);
    text('Certificate of Appreciation', W / 2, 388, '800 80px ' + HEAD, '#22212b', -1);
    g.direction = 'rtl';
    text('شهادة شكر وتقدير', W / 2, 448, '600 38px ' + SANS, '#8e0b23', 0);
    g.direction = 'ltr';

    // recipient
    text('This certificate is proudly presented to', W / 2, 528, '500 28px ' + SANS, '#83838f', 0);
    var size = 104;
    g.font = '800 ' + size + 'px ' + HEAD;
    while (size > 44 && g.measureText(cert.name).width > 1120) {
      size -= 4;
      g.font = '800 ' + size + 'px ' + HEAD;
    }
    text(cert.name, W / 2, 628, '800 ' + size + 'px ' + HEAD, '#c91835', -1);
    g.strokeStyle = '#e9a3ae'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(W / 2 - 420, 660); g.lineTo(W / 2 + 420, 660); g.stroke();

    // reason
    var ml = (cert.donations * 450).toLocaleString('en-US');
    text('in recognition of completing ' + cert.donations + ' blood donations — ' + ml + ' ml of generosity.',
      W / 2, 728, '500 31px ' + SANS, '#4d4d5a', 0);
    text('Every drop you give is a second chance for someone else.', W / 2, 778, '500 27px ' + SANS, '#83838f', 0);

    // seal
    var sg = g.createRadialGradient(W / 2 - 20, 885, 10, W / 2, 905, 90);
    sg.addColorStop(0, '#ef5a73'); sg.addColorStop(1, '#a30c28');
    g.fillStyle = sg; g.beginPath(); g.arc(W / 2, 905, 86, 0, Math.PI * 2); g.fill();
    g.strokeStyle = 'rgba(255,255,255,.7)'; g.lineWidth = 4;
    g.beginPath(); g.arc(W / 2, 905, 73, 0, Math.PI * 2); g.stroke();
    drawDrop(g, W / 2, 905, 86, true);

    // date + signature
    function signature(x, value, label, font) {
      text(value, x, 916, font, '#22212b', 0);
      g.strokeStyle = '#c9a1ab'; g.lineWidth = 2;
      g.beginPath(); g.moveTo(x - 150, 934); g.lineTo(x + 150, 934); g.stroke();
      text(label, x, 972, '600 22px ' + SANS, '#9999a3', 2);
    }
    signature(330, cert.date, 'DATE', '600 34px ' + SANS);
    signature(W - 330, 'BloodLink Team', 'AUTHORIZED BY', 'italic 700 40px Georgia, "Times New Roman", serif');

    text('Certificate ID: ' + cert.id, W / 2, 1030, '500 20px ' + SANS, '#9999a3', 1);
    return c;
  }
})();

/* ---------- 3. The moving top part ---------- */
(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const hero = $('hero');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fineHover = matchMedia('(hover: hover) and (pointer: fine)').matches;

  /* --- the number of donations counts up from 0 --- */
  const number = $('heroDonations');       // only for donors
  if (number && !reduced) {
    const to = Number(number.textContent), start = performance.now();
    const step = (now) => {
      const p = Math.min(1, (now - start) / 900);
      number.textContent = Math.round(to * (1 - Math.pow(1 - p, 3)));
      if (p < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  /* --- 3D tilt on the heart visual --- */
  if (fineHover && !reduced) {
    document.querySelectorAll('[data-tilt]').forEach((el) => {
      el.addEventListener('pointermove', (e) => {
        const r = el.getBoundingClientRect();
        const x = (e.clientX - r.left) / r.width - 0.5;
        const y = (e.clientY - r.top) / r.height - 0.5;
        el.style.transform = `perspective(900px) rotateY(${x * 10}deg) rotateX(${-y * 10}deg)`;
      });
      el.addEventListener('pointerleave', () => { el.style.transform = ''; });
    });
  }
 
  /* --- floating red blood cells behind the hero --- */
  (function cells() {
    const c = $('heroCells');
    if (!c.getContext || reduced) return;
    const ctx = c.getContext('2d');
    let w = 0, h = 0, list = [], raf = 0, mx = -1e4, my = -1e4;
    const rand = (a, b) => a + Math.random() * (b - a);
 
    function resize() {
      const dpr = Math.min(2, devicePixelRatio || 1);
      const r = hero.getBoundingClientRect();
      w = r.width; h = r.height;
      c.width = w * dpr; c.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const n = Math.max(6, Math.min(16, Math.round((w * h) / 45000)));
      list = Array.from({ length: n }, () => ({
        x: rand(0, w), y: rand(0, h), r: rand(7, 17),
        vx: rand(-.15, .15), vy: rand(-.25, -.05),
        a: rand(0, 6.28), va: rand(-.004, .004),
        ph: rand(0, 6.28), vp: rand(.004, .012), al: rand(.07, .17)
      }));
    }
    function draw(p) {
      ctx.save();
      ctx.translate(p.x, p.y); ctx.rotate(p.a);
      ctx.scale(1, .5 + .5 * Math.abs(Math.cos(p.ph)));
      ctx.globalAlpha = p.al;
      const g = ctx.createRadialGradient(0, 0, p.r * .1, 0, 0, p.r);
      g.addColorStop(0, '#f7a3b0'); g.addColorStop(.45, '#e0485f');
      g.addColorStop(.82, '#c91835'); g.addColorStop(1, '#9e0c27');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(0, 0, p.r, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
    function tick() {
      ctx.clearRect(0, 0, w, h);
      for (const p of list) {
        const dx = p.x - mx, dy = p.y - my, d2 = dx * dx + dy * dy;
        if (d2 < 16900) { const d = Math.sqrt(d2) || 1, f = (130 - d) / 130 * .9; p.x += dx / d * f; p.y += dy / d * f; }
        p.x += p.vx; p.y += p.vy; p.a += p.va; p.ph += p.vp;
        if (p.y < -30) { p.y = h + 30; p.x = rand(0, w); }
        if (p.x < -30) p.x = w + 30;
        if (p.x > w + 30) p.x = -30;
        draw(p);
      }
      raf = requestAnimationFrame(tick);
    }
    resize();
    let t; addEventListener('resize', () => { clearTimeout(t); t = setTimeout(resize, 150); });
    hero.addEventListener('pointermove', (e) => { const r = hero.getBoundingClientRect(); mx = e.clientX - r.left; my = e.clientY - r.top; });
    hero.addEventListener('pointerleave', () => { mx = my = -1e4; });
    document.addEventListener('visibilitychange', () => { cancelAnimationFrame(raf); if (!document.hidden) raf = requestAnimationFrame(tick); });
    raf = requestAnimationFrame(tick);
  })();
})();