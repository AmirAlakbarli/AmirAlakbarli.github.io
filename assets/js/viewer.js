/* Hero illustration — a procedurally generated, satellite-style landscape tile.
   A scan line sweeps across it, revealing a water segmentation mask (cyan) and
   bounding boxes around wheat parcels (amber). Everything is generated in the
   browser from a seed; no model or real imagery is involved. */
(function () {
  'use strict';

  var canvas = document.getElementById('viewer-canvas');
  if (!canvas || !canvas.getContext) return;
  var ctx = canvas.getContext('2d');
  var stage = canvas.parentElement;
  var regenBtn = document.getElementById('viewer-regen');
  var statusEl = document.getElementById('viewer-status');
  var fileEl = document.getElementById('viewer-file');
  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  var GW = 200, GH = 160;            // generation grid (5:4, same as the stage)
  var SEG = [63, 224, 208];          // #3fe0d0
  var DET = '#ffc24b';
  var SCAN_MS = 2000;
  var FIRST_SEED = 1994;

  var state = null;
  var progress = 0;
  var raf = 0;
  var dpr = 1;

  /* ---------- Seeded randomness ---------- */
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function hash2(a, b, s) {
    var h = (Math.imul(a, 374761393) + Math.imul(b, 668265263) + Math.imul(s, 1442695041)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  }

  function makeNoise(rand) {
    var p = new Uint8Array(256), perm = new Uint8Array(512), val = new Float32Array(256), i, j, t;
    for (i = 0; i < 256; i++) { p[i] = i; val[i] = rand(); }
    for (i = 255; i > 0; i--) { j = (rand() * (i + 1)) | 0; t = p[i]; p[i] = p[j]; p[j] = t; }
    for (i = 0; i < 512; i++) perm[i] = p[i & 255];
    return function (x, y) {
      var xi = Math.floor(x), yi = Math.floor(y);
      var xf = x - xi, yf = y - yi;
      var X = xi & 255, Y = yi & 255;
      var a = val[perm[X + perm[Y]]], b = val[perm[X + 1 + perm[Y]]];
      var c = val[perm[X + perm[Y + 1]]], d = val[perm[X + 1 + perm[Y + 1]]];
      var u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
      return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
    };
  }

  function fbm(n, x, y, oct) {
    var sum = 0, amp = 1, norm = 0, f = 1;
    for (var o = 0; o < oct; o++) { sum += amp * n(x * f, y * f); norm += amp; amp *= 0.5; f *= 2.02; }
    return sum / norm;
  }

  function lerp(a, b, t) { return a + (b - a) * t; }

  /* ---------- Tile generation ---------- */
  var CROPS = [
    [204, 180, 98],   // 0 wheat (golden)
    [104, 140, 64],   // 1 green crop
    [140, 160, 86],   // 2 young crop
    [152, 130, 94],   // 3 ploughed / fallow
    [82, 114, 58]     // 4 dense green
  ];
  var CROP_SHARE = [0.3, 0.24, 0.14, 0.2, 0.12];

  function generate(seed) {
    var rand = mulberry32(seed);
    var nE = makeNoise(rand), nW = makeNoise(rand), nM = makeNoise(rand), nF = makeNoise(rand), nT = makeNoise(rand);
    var N = GW * GH;
    var elev = new Float32Array(N), moist = new Float32Array(N), fieldMask = new Float32Array(N);
    var sc = 3.1 / GW, ox = rand() * 60, oy = rand() * 60;
    var x, y, i, e, lo = Infinity, hi = -Infinity;

    for (y = 0; y < GH; y++) {
      for (x = 0; x < GW; x++) {
        var fx = x * sc + ox, fy = y * sc + oy;
        var wx = fbm(nW, fx * 0.8, fy * 0.8, 3) - 0.5;
        var wy = fbm(nW, fx * 0.8 + 19.7, fy * 0.8 + 7.3, 3) - 0.5;
        e = fbm(nE, fx + 1.5 * wx, fy + 1.5 * wy, 5);
        i = y * GW + x;
        elev[i] = e;
        if (e < lo) lo = e;
        if (e > hi) hi = e;
        moist[i] = fbm(nM, fx * 1.2 + 31, fy * 1.2 + 11, 3);
        fieldMask[i] = fbm(nF, fx * 1.5 + 5, fy * 1.5 + 23, 3);
      }
    }
    var span = (hi - lo) || 1;
    for (i = 0; i < N; i++) elev[i] = (elev[i] - lo) / span;

    // Water level at a random quantile, so every tile has some water.
    var sorted = Float32Array.from(elev).sort();
    var waterLevel = sorted[Math.floor((0.13 + rand() * 0.13) * (N - 1))];

    // Rotated strips of agricultural parcels; each strip has its own parcel length.
    var ang = (rand() - 0.5) * 0.7, ca = Math.cos(ang), sa = Math.sin(ang);
    var pwBase = 13 + rand() * 6, ph = 7.5 + rand() * 3;

    function cropFor(row, col) {
      var h = hash2(row, col, seed), acc = 0;
      for (var k = 0; k < CROP_SHARE.length; k++) { acc += CROP_SHARE[k]; if (h < acc) return k; }
      return CROP_SHARE.length - 1;
    }

    var img = new Uint8ClampedArray(N * 4);
    var water = new Uint8Array(N);
    var parcels = {};
    var waterCount = 0;

    for (y = 0; y < GH; y++) {
      for (x = 0; x < GW; x++) {
        i = y * GW + x;
        e = elev[i];
        var r, g, b;
        var ex = elev[y * GW + Math.min(GW - 1, x + 1)] - elev[y * GW + Math.max(0, x - 1)];
        var ey = elev[Math.min(GH - 1, y + 1) * GW + x] - elev[Math.max(0, y - 1) * GW + x];
        var shade = Math.max(0.7, Math.min(1.25, 1 - (ex + ey) * 6));   // light from the north-west
        var grain = 0.95 + nT(x * 0.9, y * 0.9) * 0.07 + (rand() - 0.5) * 0.05;

        if (e < waterLevel) {
          water[i] = 1;
          waterCount++;
          var depth = Math.min(1, ((waterLevel - e) / (waterLevel + 1e-6)) * 3);
          r = lerp(48, 17, depth); g = lerp(88, 40, depth); b = lerp(96, 58, depth);
          shade = 1;
          grain = 0.985 + (rand() - 0.5) * 0.03;
        } else {
          var h = (e - waterLevel) / (1 - waterLevel);   // 0 at the shore, 1 on the ridges
          if (h < 0.035) {
            r = 178; g = 166; b = 130;                       // shoreline
          } else {
            var u = x * ca + y * sa, v = -x * sa + y * ca;
            var row = Math.floor(v / ph);
            var rowW = pwBase * (0.6 + hash2(row, 99, seed) * 0.9);
            var uu = u / rowW + hash2(row, 7, seed) * 3;
            var col = Math.floor(uu);
            var fu = uu - col, fv = v / ph - row;
            if (h < 0.5 && fieldMask[i] > 0.47) {
              if (fu * rowW < 1 || fv * ph < 0.9) {
                r = 122; g = 113; b = 88;                    // field boundaries & tracks
              } else {
                var k = cropFor(row, col);
                var cc = CROPS[k];
                var jit = (hash2(row, col, seed + 7) - 0.5) * 18;
                r = cc[0] + jit; g = cc[1] + jit; b = cc[2] + jit * 0.6;
                shade = 1 + (shade - 1) * 0.35;              // fields are flat
                if (k === 0) {
                  var id = row + ':' + col;
                  var P = parcels[id] || (parcels[id] = { x0: x, y0: y, x1: x, y1: y, n: 0, row: row, col: col });
                  if (x < P.x0) P.x0 = x;
                  if (y < P.y0) P.y0 = y;
                  if (x > P.x1) P.x1 = x;
                  if (y > P.y1) P.y1 = y;
                  P.n++;
                }
              }
            } else {
              var t1 = Math.min(1, h * 1.4);
              if (moist[i] > 0.52) { r = lerp(108, 56, t1); g = lerp(132, 82, t1); b = lerp(76, 50, t1); }
              else { r = lerp(172, 120, t1); g = lerp(158, 114, t1); b = lerp(112, 82, t1); }
              if (h > 0.78) {
                var rk = (h - 0.78) / 0.22;
                r = lerp(r, 152, rk); g = lerp(g, 145, rk); b = lerp(b, 132, rk);
              }
            }
          }
        }
        var o = i * 4;
        img[o] = r * shade * grain;
        img[o + 1] = g * shade * grain;
        img[o + 2] = b * shade * grain;
        img[o + 3] = 255;
      }
    }

    // A few small settlements near the lowlands.
    for (var s = 0, tries = 0; s < 3 && tries < 400; tries++) {
      var vx = 8 + Math.floor(rand() * (GW - 16)), vy = 8 + Math.floor(rand() * (GH - 16));
      var vi = vy * GW + vx, vh = (elev[vi] - waterLevel) / (1 - waterLevel);
      if (water[vi] || vh < 0.05 || vh > 0.4) continue;
      s++;
      for (var bnum = 0; bnum < 16; bnum++) {
        var bx = Math.round(vx + (rand() + rand() + rand() - 1.5) * 7);
        var by = Math.round(vy + (rand() + rand() + rand() - 1.5) * 6);
        var roof = rand() < 0.65 ? [214, 208, 194] : [182, 106, 78];
        for (var dy = 0; dy < 2; dy++) {
          for (var dx = 0; dx < 2; dx++) {
            var px = bx + dx, py = by + dy;
            if (px < 0 || py < 0 || px >= GW || py >= GH) continue;
            var pi = py * GW + px;
            if (water[pi]) continue;
            img[pi * 4] = roof[0]; img[pi * 4 + 1] = roof[1]; img[pi * 4 + 2] = roof[2];
          }
        }
      }
    }

    // Water mask with a crisp outline.
    var mask = new Uint8ClampedArray(N * 4);
    for (y = 0; y < GH; y++) {
      for (x = 0; x < GW; x++) {
        i = y * GW + x;
        if (!water[i]) continue;
        var edge = (x > 0 && !water[i - 1]) || (x < GW - 1 && !water[i + 1]) ||
                   (y > 0 && !water[i - GW]) || (y < GH - 1 && !water[i + GW]);
        var m = i * 4;
        mask[m] = SEG[0]; mask[m + 1] = SEG[1]; mask[m + 2] = SEG[2];
        mask[m + 3] = edge ? 255 : 84;
      }
    }

    // Pick a handful of well-formed wheat parcels as detections.
    var candidates = Object.keys(parcels).map(function (k) { return parcels[k]; }).filter(function (p) {
      var w = p.x1 - p.x0 + 1, hgt = p.y1 - p.y0 + 1;
      return p.n >= 45 && w >= 8 && hgt >= 6 && p.x0 > 2 && p.y0 > 2 && p.x1 < GW - 3 && p.y1 < GH - 3 &&
             p.n > 0.33 * w * hgt;
    });
    candidates.sort(function (a, b) { return hash2(a.row, a.col, seed + 3) - hash2(b.row, b.col, seed + 3); });
    var boxes = [];
    for (var c = 0; c < candidates.length && boxes.length < 5; c++) {
      var cand = candidates[c];
      var clash = boxes.some(function (bxx) {
        return !(cand.x1 + 4 < bxx.x0 || cand.x0 - 4 > bxx.x1 || cand.y1 + 6 < bxx.y0 || cand.y0 - 6 > bxx.y1);
      });
      if (!clash) {
        boxes.push({ x0: cand.x0, y0: cand.y0, x1: cand.x1, y1: cand.y1, conf: 0.86 + rand() * 0.12 });
      }
    }

    var base = document.createElement('canvas');
    base.width = GW; base.height = GH;
    base.getContext('2d').putImageData(new ImageData(img, GW, GH), 0, 0);
    var maskCanvas = document.createElement('canvas');
    maskCanvas.width = GW; maskCanvas.height = GH;
    maskCanvas.getContext('2d').putImageData(new ImageData(mask, GW, GH), 0, 0);

    return { seed: seed, base: base, mask: maskCanvas, boxes: boxes, waterFrac: waterCount / N };
  }

  /* ---------- Rendering ---------- */
  function draw(p) {
    if (!state) return;
    var w = canvas.width, h = canvas.height;
    var sx = w / GW, sy = h / GH;
    ctx.clearRect(0, 0, w, h);
    ctx.imageSmoothingEnabled = true;
    if ('imageSmoothingQuality' in ctx) ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(state.base, 0, 0, w, h);

    var scanX = Math.round(p * w);
    if (scanX > 0) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, scanX, h);
      ctx.clip();
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(state.mask, 0, 0, w, h);
      // Faint inference-tile grid over the processed area.
      ctx.strokeStyle = 'rgba(255,255,255,0.10)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (var gx = 1; gx < 5; gx++) { var lx = Math.round(gx * w / 5) + 0.5; ctx.moveTo(lx, 0); ctx.lineTo(lx, h); }
      for (var gy = 1; gy < 4; gy++) { var ly = Math.round(gy * h / 4) + 0.5; ctx.moveTo(0, ly); ctx.lineTo(w, ly); }
      ctx.stroke();
      ctx.restore();
    }

    var fontPx = Math.max(9, Math.round(10 * dpr));
    ctx.font = '600 ' + fontPx + 'px "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
    ctx.textBaseline = 'alphabetic';
    ctx.lineWidth = Math.max(1.5, 1.5 * dpr);
    state.boxes.forEach(function (b) {
      var x0 = Math.round(b.x0 * sx), y0 = Math.round(b.y0 * sy);
      var x1 = Math.round((b.x1 + 1) * sx), y1 = Math.round((b.y1 + 1) * sy);
      if (scanX < x1) return;
      ctx.strokeStyle = DET;
      ctx.strokeRect(x0 + 0.5, y0 + 0.5, x1 - x0 - 1, y1 - y0 - 1);
      var label = 'wheat ' + b.conf.toFixed(2);
      var pad = 4 * dpr, th = Math.round(fontPx + 5 * dpr);
      var tw = Math.ceil(ctx.measureText(label).width + pad * 2);
      var lx = Math.min(x0, w - tw), ly = y0 - th;
      if (ly < 0) ly = y1;
      ctx.fillStyle = DET;
      ctx.fillRect(lx, ly, tw, th);
      ctx.fillStyle = '#1d1604';
      ctx.fillText(label, lx + pad, ly + th - Math.round(4 * dpr));
    });

    if (p > 0 && p < 1) {
      var trail = 56 * dpr;
      var grd = ctx.createLinearGradient(scanX - trail, 0, scanX, 0);
      grd.addColorStop(0, 'rgba(63,224,208,0)');
      grd.addColorStop(1, 'rgba(63,224,208,0.30)');
      ctx.fillStyle = grd;
      ctx.fillRect(scanX - trail, 0, trail, h);
      ctx.fillStyle = 'rgba(190,255,248,0.95)';
      ctx.fillRect(scanX - dpr, 0, Math.max(2, 2 * dpr), h);
    }
  }

  function resize() {
    var rect = stage.getBoundingClientRect();
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    var w = Math.max(1, Math.round(rect.width * dpr));
    var h = Math.max(1, Math.round(rect.height * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
      draw(progress);
    }
  }

  function finish() {
    if (statusEl && state) {
      statusEl.textContent = 'water ' + (state.waterFrac * 100).toFixed(1) + '% · ' +
        state.boxes.length + (state.boxes.length === 1 ? ' wheat field' : ' wheat fields');
    }
    if (regenBtn) regenBtn.removeAttribute('aria-busy');
  }

  function run() {
    cancelAnimationFrame(raf);
    if (reduceMotion.matches) {
      progress = 1;
      draw(1);
      finish();
      return;
    }
    var start = null;
    var step = function (now) {
      if (start === null) start = now;
      var t = Math.min(1, (now - start) / SCAN_MS);
      progress = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
      draw(progress);
      if (t < 1) raf = requestAnimationFrame(step);
      else finish();
    };
    raf = requestAnimationFrame(step);
  }

  function newTile(seed) {
    if (regenBtn) regenBtn.setAttribute('aria-busy', 'true');
    if (statusEl) statusEl.textContent = 'scanning…';
    cancelAnimationFrame(raf);
    // Let the busy state paint before the (short) generation work.
    setTimeout(function () {
      state = generate(seed);
      progress = 0;
      if (fileEl) fileEl.textContent = 'tile_' + String(seed % 10000).padStart(4, '0') + '.tif · segmentation';
      resize();
      draw(0);
      run();
    }, 20);
  }

  if (regenBtn) {
    regenBtn.addEventListener('click', function () {
      newTile(1 + Math.floor(Math.random() * 999999));
    });
  }

  if ('ResizeObserver' in window) {
    new ResizeObserver(resize).observe(stage);
  } else {
    window.addEventListener('resize', resize);
  }

  // Start the first scan once the viewer is on screen.
  var started = false;
  function start() {
    if (started) return;
    started = true;
    newTile(FIRST_SEED);
  }
  if ('IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (entries) {
      if (entries.some(function (en) { return en.isIntersecting; })) { start(); io.disconnect(); }
    }, { threshold: 0.2 });
    io.observe(stage);
  } else {
    start();
  }
})();
