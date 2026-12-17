/* Static geometry: paper cone, ribbon, foliage and roses. */
(function (L) {
  'use strict';
  const C = L.config, M = L.M, TAU = L.TAU, GOLDEN = L.GOLDEN, DOME = L.DOME_CENTER;
  const U = L.util;
  const { smoothstep, mix3, interp, unit3, cross3, direction, flowerFrame, sheetNormals,
    spreadOrder, arraySplit, Points, tube, bezier, pathLength, resample } = U;

  /* lily axes on two rings, then roses greedily packed into the gaps */
  function arrange(rng) {
    const lilies = [];
    for (const [count, polar, turn] of C.LILY_RINGS) {
      for (let k = 0; k < count; k++) {
        lilies.push(direction(
          (polar + rng.uniform(-3, 3)) * Math.PI / 180,
          TAU * k / count + (turn + rng.uniform(-4, 4)) * Math.PI / 180));
      }
    }
    const raw = rng.unitVectors(9000);
    const limit = Math.cos(93.0 * Math.PI / 180);
    const clearCos = Math.cos(0.30), roseCos = Math.cos(0.42);
    const roses = [];
    for (let i = 0; i < 9000; i++) {
      const s = [raw[i * 3], raw[i * 3 + 1], raw[i * 3 + 2]];
      if (!(s[1] > limit)) continue;
      let best = -Infinity;
      for (const d of lilies) { const v = s[0] * d[0] + s[1] * d[1] + s[2] * d[2]; if (v > best) best = v; }
      if (!(best < clearCos)) continue;
      let ok = true;
      for (const o of roses) { if (!(s[0] * o[0] + s[1] * o[1] + s[2] * o[2] < roseCos)) { ok = false; break; } }
      if (ok) roses.push(s);
    }
    return { lilies, roses };
  }

  /* cheap occlusion test: keep points that top a depth cell from any of 31 views */
  function visibleFromOutside(pos, n, size) {
    const seen = new Uint8Array(n);
    const views = [[0, 0]];
    for (const polar of [0.45, 0.90, 1.35]) for (let k = 0; k < 10; k++) views.push([polar, TAU * k / 10]);
    const x = new Float64Array(n), y = new Float64Array(n), depth = new Float64Array(n);
    for (const [polar, azimuth] of views) {
      const frame = flowerFrame(direction(polar, azimuth), 0.0);
      let xmin = Infinity, ymin = Infinity, xmax = -Infinity, ymax = -Infinity;
      for (let i = 0; i < n; i++) {
        const px = pos[i * 3], py = pos[i * 3 + 1], pz = pos[i * 3 + 2];
        const a = px * frame[0][0] + py * frame[0][1] + pz * frame[0][2];
        const b = px * frame[1][0] + py * frame[1][1] + pz * frame[1][2];
        const c = px * frame[2][0] + py * frame[2][1] + pz * frame[2][2];
        x[i] = a; depth[i] = b; y[i] = c;
        if (a < xmin) xmin = a; if (a > xmax) xmax = a;
        if (c < ymin) ymin = c; if (c > ymax) ymax = c;
      }
      const cols = Math.floor((xmax - xmin) / size) + 1;
      const rows = Math.floor((ymax - ymin) / size) + 1;
      const top = new Float64Array(rows * cols).fill(-Infinity);
      const cell = new Int32Array(n);
      for (let i = 0; i < n; i++) {
        const col = Math.floor((x[i] - xmin) / size), row = Math.floor((y[i] - ymin) / size);
        const c = row * cols + col;
        cell[i] = c;
        if (depth[i] > top[c]) top[c] = depth[i];
      }
      for (let i = 0; i < n; i++) if (depth[i] >= top[cell[i]] - 0.04) seen[i] = 1;
    }
    return seen;
  }

  function buildRose(points, axis, light, dark, spin, spacing, lilyDirs, kept) {
    const frame = flowerFrame(axis, spin);
    const origin = [DOME[0] + axis[0] * 1.60, DOME[1] + axis[1] * 1.60, DOME[2] + axis[2] * 1.60];
    const petals = 17;
    const coverLo = Math.cos(0.50), coverHi = Math.cos(0.18);
    for (let k = 0; k < petals; k++) {
      const q = k / (petals - 1);
      const reach = C.ROSE_SIZE * (0.95 + 0.22 * q);
      const span = 1.35 - 0.50 * q;
      const ns = Math.max(6, Math.floor(0.75 * reach / spacing));
      const nu = Math.max(6, Math.floor(2 * span * C.ROSE_SIZE * (0.25 + 0.75 * q) / spacing));
      const lean = (3 + 62 * Math.pow(q, 1.15)) * Math.PI / 180;
      const sinLean = Math.sin(lean), cosLean = Math.cos(lean);
      const grid = new Float32Array(ns * nu * 3);
      const color = new Float32Array(ns * nu * 3);
      const base = 0.08 * Math.sin(k * 2.1);
      for (let i = 0; i < ns; i++) {
        const s = 0.25 + 0.75 * (ns === 1 ? 0 : i / (ns - 1));
        const curl = 0.55 * q * smoothstep(0.62, 1.0, s);
        const tone = U.clamp(smoothstep(0.62, 1.0, s) * (0.85 + 0.15 * q) + base, 0, 1);
        const tint = mix3(dark, light, tone);
        for (let j = 0; j < nu; j++) {
          const u = nu === 1 ? 0 : -1 + 2 * j / (nu - 1);
          const edge = 1.0 - 0.20 * Math.pow(Math.abs(u), 2.6);
          let radius = 0.035 + 0.11 * q + reach * s * edge * sinLean * 0.80 + 0.11 * curl;
          radius += 0.03 * u * (1 - 0.4 * q);
          const height = reach * s * edge * cosLean * (1.0 - 0.12 * q) - 0.09 * curl + 0.06 * (1 - q);
          const angle = GOLDEN * k + u * span;
          const lx = radius * Math.cos(angle), ly = height, lz = radius * Math.sin(angle);
          const o = (i * nu + j) * 3;
          const px = origin[0] + lx * frame[0][0] + ly * frame[1][0] + lz * frame[2][0];
          const py = origin[1] + lx * frame[0][1] + ly * frame[1][1] + lz * frame[2][1];
          const pz = origin[2] + lx * frame[0][2] + ly * frame[1][2] + lz * frame[2][2];
          grid[o] = px; grid[o + 1] = py; grid[o + 2] = pz;
          const dx = px - DOME[0], dy = py - DOME[1], dz = pz - DOME[2];
          const dn = Math.max(Math.hypot(dx, dy, dz), 1e-9);
          let cover = -Infinity;
          for (let t = 0; t < lilyDirs.length; t++) {
            const d = lilyDirs[t];
            const v = (dx * d[0] + dy * d[1] + dz * d[2]) / dn;
            if (v > cover) cover = v;
          }
          const fade = (1.0 - 0.28 * smoothstep(coverLo, coverHi, cover)) *
            (1.0 - 0.45 * smoothstep(0.70, 1.22, radius / C.ROSE_SIZE));
          color[o] = tint[0] * fade; color[o + 1] = tint[1] * fade; color[o + 2] = tint[2] * fade;
        }
      }
      const nrm = sheetNormals(grid, ns, nu);
      const order = spreadOrder(ns, nu);
      const keep = kept ? kept[k] : null;
      addMasked(points, grid, nrm, color, order, keep, ns * nu, M.ROSE);
    }
    points.close(axis, -0.60);
  }

  function addMasked(points, pos, nrm, color, order, keep, n, material) {
    if (!keep) { points.add(pos, nrm, color, material, order); return; }
    let m = 0;
    for (let i = 0; i < n; i++) if (keep[i]) m++;
    const p = new Float32Array(m * 3), q = new Float32Array(m * 3), c = new Float32Array(m * 3);
    const o = new Float64Array(m);
    let at = 0;
    for (let i = 0; i < n; i++) {
      if (!keep[i]) continue;
      for (let k = 0; k < 3; k++) {
        p[at * 3 + k] = pos[i * 3 + k]; q[at * 3 + k] = nrm[i * 3 + k]; c[at * 3 + k] = color[i * 3 + k];
      }
      o[at] = order[i];
      at++;
    }
    points.add(p, q, c, material, o);
  }

  /* which rose points are worth keeping at all, measured on one upright sample */
  function roseVisibility(spacing) {
    const sample = new Points();
    buildRose(sample, [0, 1, 0], C.ROSE_PINK, C.ROSE_PINK_DARK, 0.0, spacing, [[0, 1, 0]], null);
    const parts = sample.raw[0];
    let n = 0;
    for (const p of parts) n += p.length / 3;
    const all = new Float32Array(n * 3);
    let at = 0;
    for (const p of parts) { all.set(p, at); at += p.length; }
    const seen = visibleFromOutside(all, n, spacing * 2.0);
    const out = [];
    at = 0;
    for (const p of parts) { const len = p.length / 3; out.push(seen.subarray(at, at + len)); at += len; }
    return out;
  }

  function buildLeaves(points, rng, spacing, roseDirs, lilyDirs) {
    const count = Math.floor(TAU * 2 * 1.56 * 1.56 / Math.pow(1.3 * spacing, 2));
    const dirs = new Float64Array(count * 3);
    const turns = new Float64Array(count);
    const colors = new Float32Array(count * 3);
    let kept = 0;
    const idx = new Int32Array(count);
    for (let i = 0; i < count; i++) {
      const height = 1.0 - 2.0 * (i + 0.5) / count;
      const turn = GOLDEN * i, ring = Math.sqrt(Math.max(1.0 - height * height, 0));
      const d = [ring * Math.sin(turn), height, ring * Math.cos(turn)];
      if (!(height > -0.37)) continue;
      const t = Math.atan2(d[0], d[2]);
      const polar = Math.acos(U.clamp(d[1], -1, 1));
      const tone = 0.28 + 0.22 * Math.sin(9 * t + 14 * polar) * Math.sin(17 * polar - 4 * t);
      const col = mix3(C.LEAF_DARK, C.LEAF_LIGHT, tone);
      dirs[kept * 3] = d[0]; dirs[kept * 3 + 1] = d[1]; dirs[kept * 3 + 2] = d[2];
      turns[kept] = t;
      colors[kept * 3] = col[0] * 0.6; colors[kept * 3 + 1] = col[1] * 0.6; colors[kept * 3 + 2] = col[2] * 0.6;
      idx[kept] = i;
      kept++;
    }
    const nearest = new Int32Array(kept);
    for (let i = 0; i < kept; i++) {
      let best = -Infinity, pick = 0;
      for (let k = 0; k < roseDirs.length; k++) {
        const d = roseDirs[k];
        const v = dirs[i * 3] * d[0] + dirs[i * 3 + 1] * d[1] + dirs[i * 3 + 2] * d[2];
        if (v > best) { best = v; pick = k; }
      }
      nearest[i] = pick;
    }
    const gapCos = Math.cos(0.20);
    for (let k = 0; k < roseDirs.length; k++) {
      const axis = roseDirs[k];
      const picks = [];
      for (let i = 0; i < kept; i++) {
        if (nearest[i] !== k) continue;
        const v = dirs[i * 3] * axis[0] + dirs[i * 3 + 1] * axis[1] + dirs[i * 3 + 2] * axis[2];
        if (v < gapCos) picks.push(i);
      }
      const m = picks.length;
      const pos = new Float32Array(m * 3), nrm = new Float32Array(m * 3), col = new Float32Array(m * 3);
      for (let a = 0; a < m; a++) {
        const i = picks[a];
        for (let c = 0; c < 3; c++) {
          nrm[a * 3 + c] = dirs[i * 3 + c];
          pos[a * 3 + c] = DOME[c] + dirs[i * 3 + c] * 1.56;
          col[a * 3 + c] = colors[i * 3 + c];
        }
      }
      points.add(pos, nrm, col, M.LEAF, null);
      points.close(axis, -0.45);
    }

    const shadeCos = Math.cos(0.36);
    for (let k = 0; k < C.LEAF_COUNT; k++) {
      const azimuth = TAU * (k + rng.uniform(-0.3, 0.3)) / C.LEAF_COUNT;
      const axis = direction(rng.uniform(58, 86) * Math.PI / 180, azimuth);
      let blocked = -Infinity;
      for (const d of lilyDirs) {
        const v = d[0] * axis[0] + d[1] * axis[1] + d[2] * axis[2];
        if (v > blocked) blocked = v;
      }
      if (blocked > shadeCos) continue;
      let side = unit3(cross3(axis, [0, 1, 0]));
      const bend = rng.uniform(-0.5, 0.5);
      const twist = cross3(axis, side);
      side = unit3([side[0] + bend * twist[0], side[1] + bend * twist[1], side[2] + bend * twist[2]]);
      const back = cross3(side, axis);
      const length = rng.uniform(0.95, 1.25), width = rng.uniform(0.13, 0.19);
      const ns = Math.max(8, Math.floor(length / spacing));
      const nv = Math.max(5, Math.floor(2 * width / spacing));
      const grid = new Float32Array(ns * nv * 3), color = new Float32Array(ns * nv * 3);
      for (let i = 0; i < ns; i++) {
        const s = ns === 1 ? 0 : i / (ns - 1);
        const w = width * Math.pow(Math.max(Math.sin(Math.PI * Math.pow(s, 0.8)), 0), 0.8);
        for (let j = 0; j < nv; j++) {
          const v = nv === 1 ? 0 : -1 + 2 * j / (nv - 1);
          const o = (i * nv + j) * 3;
          const reach = 1.45 + length * s, across = w * v, lift = 0.22 * s * s + 0.05 * Math.abs(v);
          for (let c = 0; c < 3; c++) {
            grid[o + c] = DOME[c] + axis[c] * reach + side[c] * across + back[c] * lift;
          }
          const tone = U.clamp(0.35 + 0.45 * s - 0.35 * Math.exp(-Math.pow(v / 0.22, 2)) + rng.uniform(-0.1, 0.1), 0, 1);
          const col = mix3(C.LEAF_DARK, C.LEAF_LIGHT, tone);
          color[o] = col[0]; color[o + 1] = col[1]; color[o + 2] = col[2];
        }
      }
      points.add(grid, sheetNormals(grid, ns, nv), color, M.LEAF, spreadOrder(ns, nv));
      points.close();
    }
  }

  function buildPaper(points, spacing) {
    const stops = [0.0, 0.10, 0.16, 0.50, 0.78, 1.0, 1.2];
    const radii = [0.95, 0.42, 0.36, 1.34, 2.16, 2.76, 3.18];
    const heights = [-5.15, -4.42, -4.10, -2.10, -0.80, 0.02, 0.52];
    const layers = [[5, 0.2, 0.0], [6, 0.75, 0.09]];
    for (let layer = 0; layer < layers.length; layer++) {
      const [corners, turn, gap] = layers[layer];
      const cols = Math.floor(TAU * 2.5 / spacing);
      const rows = Math.floor(6.4 / spacing);
      const aArr = new Float64Array(cols), wedge = new Float64Array(cols), fold = new Float64Array(cols);
      for (let j = 0; j < cols; j++) {
        const a = TAU * j / cols;
        aArr[j] = a;
        wedge[j] = Math.abs(((a / TAU * corners + turn) % 1.0) * 2 - 1);
        fold[j] = Math.sin(a * corners * 3 + 1.4 * layer) + 0.5 * Math.sin(a * corners * 5 + 2.0);
      }
      const grid = new Float32Array(rows * cols * 3), color = new Float32Array(rows * cols * 3);
      const qq = new Float32Array(rows * cols), rr = new Float32Array(rows * cols);
      for (let i = 0; i < rows; i++) {
        const s = rows === 1 ? 0 : i / (rows - 1);
        const bodyTone = 0.62 + 0.22 * smoothstep(0.35, 1.0, s);
        const rim = 0.75 * smoothstep(0.975, 0.99, s);
        for (let j = 0; j < cols; j++) {
          const q = s * (0.84 + (0.25 - 0.05 * layer) * Math.pow(wedge[j], 1.2));
          let r = interp(q, stops, radii) + gap * smoothstep(0.2, 0.8, q);
          r = r * (1 + 0.040 * fold[j] * smoothstep(0.02, 0.35, q) * (1 - 0.45 * q)
            + 0.05 * fold[j] * smoothstep(0.12, 0.0, q));
          const y = interp(q, stops, heights) - 0.10 * layer * smoothstep(0.3, 0.9, q);
          const o = (i * cols + j) * 3;
          grid[o] = r * Math.sin(aArr[j]); grid[o + 1] = y; grid[o + 2] = r * Math.cos(aArr[j]);
          qq[i * cols + j] = q; rr[i * cols + j] = r;
          const tone = U.clamp(bodyTone + 0.10 * fold[j] - 0.45 * Math.exp(-Math.pow((q - 0.14) / 0.06, 2)), 0, 1);
          let col = mix3(C.PAPER_DARK, C.PAPER_LIGHT, tone);
          col = mix3(col, [255, 226, 232], rim);
          color[o] = col[0]; color[o + 1] = col[1]; color[o + 2] = col[2];
        }
      }
      const nrm = sheetNormals(grid, rows, cols);
      const order = spreadOrder(rows, cols);
      const keep = new Uint8Array(rows * cols);
      for (let i = 0; i < rows * cols; i++) keep[i] = ((order[i] * 7.0) % 1.0) < 1.15 * rr[i] / 2.9 ? 1 : 0;

      for (const [r0, r1] of arraySplit(rows, 14)) {
        for (const [c0, c1] of arraySplit(cols, 24)) {
          let m = 0, qsum = 0, asum = 0;
          for (let i = r0; i < r1; i++) for (let j = c0; j < c1; j++) {
            qsum += qq[i * cols + j];
            if (keep[i * cols + j]) m++;
          }
          for (let j = c0; j < c1; j++) asum += aArr[j];
          const pos = new Float32Array(m * 3), nn = new Float32Array(m * 3), cc = new Float32Array(m * 3);
          const oo = new Float64Array(m);
          let at = 0;
          for (let i = r0; i < r1; i++) for (let j = c0; j < c1; j++) {
            const idx = i * cols + j;
            if (!keep[idx]) continue;
            for (let k = 0; k < 3; k++) {
              pos[at * 3 + k] = grid[idx * 3 + k]; nn[at * 3 + k] = nrm[idx * 3 + k]; cc[at * 3 + k] = color[idx * 3 + k];
            }
            oo[at] = order[idx];
            at++;
          }
          points.add(pos, nn, cc, M.PAPER, oo);
          const middle = asum / (c1 - c0);
          const inner = qsum / ((r1 - r0) * (c1 - c0)) < 0.70;
          points.close(inner ? [Math.sin(middle), 0.0, Math.cos(middle)] : [0, 0, 0], -0.15);
        }
      }
    }
  }

  function buildRibbon(points, spacing) {
    const cols = Math.floor(TAU * 0.5 / spacing);
    const rows = Math.max(6, Math.floor(0.34 / spacing));
    const band = new Float32Array(rows * cols * 3), tint = new Float32Array(rows * cols * 3);
    for (let i = 0; i < rows; i++) {
      const h = rows === 1 ? 0 : -1 + 2 * i / (rows - 1);
      const r = 0.44 + 0.03 * Math.cos(h * 2.5);
      const tone = U.clamp(0.80 + 0.2 * Math.sin(h * 9), 0, 1);
      const col = mix3(C.RIBBON_DARK, C.RIBBON_LIGHT, tone);
      for (let j = 0; j < cols; j++) {
        const a = TAU * j / cols, o = (i * cols + j) * 3;
        band[o] = r * Math.sin(a); band[o + 1] = -4.22 + 0.17 * h; band[o + 2] = r * Math.cos(a);
        tint[o] = col[0]; tint[o + 1] = col[1]; tint[o + 2] = col[2];
      }
    }
    points.add(band, sheetNormals(band, rows, cols), tint, M.RIBBON, spreadOrder(rows, cols));

    const front = [0.0, -4.20, 0.52];
    for (const sign of [-1, 1]) {
      const loop = bezier([[0, 0, 0], [sign * 0.85, 0.80, 0.16], [sign * 1.45, -0.25, 0.20], [0, 0, 0.10]], 60);
      const tail = bezier([[0, 0, 0.05], [sign * 0.20, -0.35, 0.22], [sign * 0.28, -0.75, 0.20],
        [sign * 0.62, -1.22, 0.30]], 40);
      for (const [path, width, isLoop] of [[loop, 0.17, true], [tail, 0.13, false]]) {
        const n = Math.floor(pathLength(path) / spacing);
        const center = resample(path, n);
        const nv = Math.max(6, Math.floor(2 * width / spacing));
        const grid = new Float32Array(n * nv * 3), color = new Float32Array(n * nv * 3);
        for (let i = 0; i < n; i++) {
          const t = n === 1 ? 0 : i / (n - 1);
          const a = Math.max(i - 1, 0), b = Math.min(i + 1, n - 1);
          const g = [center[b * 3] - center[a * 3], center[b * 3 + 1] - center[a * 3 + 1], center[b * 3 + 2] - center[a * 3 + 2]];
          const flat = unit3(cross3(g, [0, 0, 1]));
          const across = unit3([0.75 * flat[0], 0.75 * flat[1], 0.75 * flat[2] + 0.66]);
          const pinch = isLoop ? smoothstep(1.0, 0.7, t) : 1.0;
          const w = width * (0.35 + 0.65 * smoothstep(0, 0.3, t) * pinch);
          for (let j = 0; j < nv; j++) {
            const v = nv === 1 ? 0 : -1 + 2 * j / (nv - 1);
            const o = (i * nv + j) * 3;
            for (let k = 0; k < 3; k++) grid[o + k] = front[k] + center[i * 3 + k] + across[k] * w * v;
            const tone = U.clamp(0.55 + 0.45 * Math.abs(v) + 0.2 * Math.sin(5 * t), 0, 1);
            const col = mix3(C.RIBBON_DARK, C.RIBBON_LIGHT, tone);
            color[o] = col[0]; color[o + 1] = col[1]; color[o + 2] = col[2];
          }
        }
        points.add(grid, sheetNormals(grid, n, nv), color, M.RIBBON, spreadOrder(n, nv));
      }
    }
    const knotRng = new U.RNG(1);
    const ball = knotRng.unitVectors(900);
    const pos = new Float32Array(900 * 3), nrm = new Float32Array(900 * 3);
    const size = [0.13, 0.15, 0.11], shift = [0, 0, 0.08];
    for (let i = 0; i < 900; i++) {
      for (let k = 0; k < 3; k++) {
        nrm[i * 3 + k] = ball[i * 3 + k];
        pos[i * 3 + k] = front[k] + shift[k] + ball[i * 3 + k] * size[k];
      }
    }
    points.add(pos, nrm, C.RIBBON_LIGHT, M.RIBBON, U.flatOrder(900));
    points.close();
  }

  L.build = { arrange, visibleFromOutside, buildRose, roseVisibility, buildLeaves, buildPaper, buildRibbon, addMasked };
})(window.LB);
