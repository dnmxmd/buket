/* Small numeric helpers standing in for the numpy pieces the Python port used. */
(function (L) {
  'use strict';
  const TAU = L.TAU;

  const clamp = (x, a, b) => (x < a ? a : (x > b ? b : x));
  function smoothstep(lo, hi, x) {
    const t = clamp((x - lo) / (hi - lo), 0, 1);
    return t * t * (3 - 2 * t);
  }
  const lerp = (a, b, t) => a + (b - a) * t;
  function mix3(a, b, t) {
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  }
  function pmod(x, m) { return ((x % m) + m) % m; }

  /* np.interp over a sorted xp */
  function interp(x, xp, fp) {
    const n = xp.length;
    if (x <= xp[0]) return fp[0];
    if (x >= xp[n - 1]) return fp[n - 1];
    let lo = 0, hi = n - 1;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (xp[mid] <= x) lo = mid; else hi = mid; }
    const t = (x - xp[lo]) / (xp[hi] - xp[lo]);
    return fp[lo] + (fp[hi] - fp[lo]) * t;
  }

  /* ---- deterministic rng (not bit-identical to numpy's PCG64, but seeded) ---- */
  class RNG {
    constructor(seed) {
      this.s = (seed >>> 0) || 1;
      for (let i = 0; i < 8; i++) this.random();
      this.spare = null;
    }
    random() {
      this.s = (this.s + 0x6D2B79F5) >>> 0;
      let t = this.s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }
    uniform(a, b) { return a + (b - a) * this.random(); }
    uniformArr(a, b, n) {
      const out = new Float64Array(n);
      for (let i = 0; i < n; i++) out[i] = a + (b - a) * this.random();
      return out;
    }
    randomArr(n) {
      const out = new Float64Array(n);
      for (let i = 0; i < n; i++) out[i] = this.random();
      return out;
    }
    normal() {
      if (this.spare !== null) { const v = this.spare; this.spare = null; return v; }
      let u = 0, v = 0, s = 0;
      do { u = this.random() * 2 - 1; v = this.random() * 2 - 1; s = u * u + v * v; }
      while (s === 0 || s >= 1);
      const f = Math.sqrt(-2 * Math.log(s) / s);
      this.spare = v * f;
      return u * f;
    }
    normalArr(n) {
      const out = new Float64Array(n);
      for (let i = 0; i < n; i++) out[i] = this.normal();
      return out;
    }
    /* n unit vectors, as a flat Float64Array of n*3 */
    unitVectors(n) {
      const out = new Float64Array(n * 3);
      for (let i = 0; i < n; i++) {
        const x = this.normal(), y = this.normal(), z = this.normal();
        const k = 1 / Math.max(Math.hypot(x, y, z), 1e-9);
        out[i * 3] = x * k; out[i * 3 + 1] = y * k; out[i * 3 + 2] = z * k;
      }
      return out;
    }
  }

  /* ---- vectors ---- */
  const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross3 = (a, b) => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0]
  ];
  function unit3(v) {
    const n = Math.max(Math.hypot(v[0], v[1], v[2]), 1e-9);
    return [v[0] / n, v[1] / n, v[2] / n];
  }
  const add3 = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const mul3 = (a, k) => [a[0] * k, a[1] * k, a[2] * k];

  function direction(polar, azimuth) {
    return [Math.sin(polar) * Math.sin(azimuth), Math.cos(polar), Math.sin(polar) * Math.cos(azimuth)];
  }

  /* rows of the returned matrix are the local basis: world = local @ frame */
  function flowerFrame(axis, spin) {
    const ref = Math.abs(axis[1]) > 0.9 ? [0, 0, 1] : [0, 1, 0];
    const side = unit3(cross3(ref, axis));
    const other = cross3(side, axis);
    const c = Math.cos(spin), s = Math.sin(spin);
    return [
      [c * side[0] + s * other[0], c * side[1] + s * other[1], c * side[2] + s * other[2]],
      [axis[0], axis[1], axis[2]],
      [c * other[0] - s * side[0], c * other[1] - s * side[1], c * other[2] - s * side[2]]
    ];
  }

  /* A @ B for 3x3 */
  function matmul(A, B) {
    const R = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
      R[i][j] = A[i][0] * B[0][j] + A[i][1] * B[1][j] + A[i][2] * B[2][j];
    }
    return R;
  }
  /* v @ M */
  function vecMat(v, M) {
    return [
      v[0] * M[0][0] + v[1] * M[1][0] + v[2] * M[2][0],
      v[0] * M[0][1] + v[1] * M[1][1] + v[2] * M[2][1],
      v[0] * M[0][2] + v[1] * M[1][2] + v[2] * M[2][2]
    ];
  }
  function transpose(M) {
    return [[M[0][0], M[1][0], M[2][0]], [M[0][1], M[1][1], M[2][1]], [M[0][2], M[1][2], M[2][2]]];
  }

  /* ---- paths ---- */
  function bezier(p, n) {
    const out = new Float64Array(n * 3);
    for (let i = 0; i < n; i++) {
      const t = n === 1 ? 0 : i / (n - 1), u = 1 - t;
      const a = u * u * u, b = 3 * t * u * u, c = 3 * t * t * u, d = t * t * t;
      for (let k = 0; k < 3; k++) {
        out[i * 3 + k] = a * p[0][k] + b * p[1][k] + c * p[2][k] + d * p[3][k];
      }
    }
    return out;
  }
  function pathLength(path) {
    const n = path.length / 3;
    let total = 0;
    for (let i = 1; i < n; i++) {
      total += Math.hypot(path[i * 3] - path[(i - 1) * 3],
        path[i * 3 + 1] - path[(i - 1) * 3 + 1],
        path[i * 3 + 2] - path[(i - 1) * 3 + 2]);
    }
    return total;
  }
  function resample(path, n) {
    const m = path.length / 3;
    const out = new Float64Array(n * 3);
    const xp = new Float64Array(m);
    for (let i = 0; i < m; i++) xp[i] = m === 1 ? 0 : i / (m - 1);
    const col = new Float64Array(m);
    for (let k = 0; k < 3; k++) {
      for (let i = 0; i < m; i++) col[i] = path[i * 3 + k];
      for (let i = 0; i < n; i++) out[i * 3 + k] = interp(n === 1 ? 0 : i / (n - 1), xp, col);
    }
    return out;
  }

  /* central-difference gradient along a flat (m,3) curve, direction only */
  function curveTangents(center, m) {
    const out = new Float64Array(m * 3);
    for (let i = 0; i < m; i++) {
      const a = Math.max(i - 1, 0), b = Math.min(i + 1, m - 1);
      const t = unit3([
        center[b * 3] - center[a * 3],
        center[b * 3 + 1] - center[a * 3 + 1],
        center[b * 3 + 2] - center[a * 3 + 2]
      ]);
      out[i * 3] = t[0]; out[i * 3 + 1] = t[1]; out[i * 3 + 2] = t[2];
    }
    return out;
  }

  /* normals of a (rows, cols, 3) sheet; sign/scale matches np.cross(grad0, grad1) */
  function sheetNormals(grid, rows, cols) {
    const out = new Float32Array(rows * cols * 3);
    const at = (i, j, k) => grid[(i * cols + j) * 3 + k];
    for (let i = 0; i < rows; i++) {
      const i0 = Math.max(i - 1, 0), i1 = Math.min(i + 1, rows - 1);
      for (let j = 0; j < cols; j++) {
        const j0 = Math.max(j - 1, 0), j1 = Math.min(j + 1, cols - 1);
        const ax = at(i1, j, 0) - at(i0, j, 0), ay = at(i1, j, 1) - at(i0, j, 1), az = at(i1, j, 2) - at(i0, j, 2);
        const bx = at(i, j1, 0) - at(i, j0, 0), by = at(i, j1, 1) - at(i, j0, 1), bz = at(i, j1, 2) - at(i, j0, 2);
        let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
        const n = Math.max(Math.hypot(nx, ny, nz), 1e-9);
        const o = (i * cols + j) * 3;
        out[o] = nx / n; out[o + 1] = ny / n; out[o + 2] = nz / n;
      }
    }
    return out;
  }

  function spreadOrder(rows, cols) {
    const out = new Float64Array(rows * cols);
    for (let i = 0; i < rows; i++) {
      const a = i * 0.7548776662;
      for (let j = 0; j < cols; j++) out[i * cols + j] = (a + j * 0.5698402910) % 1.0;
    }
    return out;
  }
  function flatOrder(n) {
    const out = new Float64Array(n);
    for (let i = 0; i < n; i++) out[i] = (i * 0.6180339887) % 1.0;
    return out;
  }

  /* np.array_split(arange(n), k) -> [[start,end), ...] */
  function arraySplit(n, k) {
    const out = [];
    const base = Math.floor(n / k), extra = n % k;
    let start = 0;
    for (let i = 0; i < k; i++) {
      const len = base + (i < extra ? 1 : 0);
      out.push([start, start + len]);
      start += len;
    }
    return out;
  }

  /* ---- the point accumulator (Points in the Python source) ---- */
  class Points {
    constructor() {
      this.parts = [];
      this.done = [];
      this.chunks = [];
      this.raw = [];
      this.total = 0;
    }
    /** pos/nrm: flat n*3; color: flat n*3 or a single [r,g,b]; order: flat n */
    add(pos, nrm, color, material, order) {
      const n = pos.length / 3;
      if (!n) { this.parts.push({ pos: new Float32Array(0), nrm: new Float32Array(0), color: new Float32Array(0), material, order: new Float64Array(0), n: 0 }); return; }
      let col;
      if (color.length === 3 && n !== 1) {
        col = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) { col[i * 3] = color[0]; col[i * 3 + 1] = color[1]; col[i * 3 + 2] = color[2]; }
      } else if (color.length === 3) {
        col = Float32Array.from(color);
      } else {
        col = color;
      }
      this.parts.push({
        pos: pos instanceof Float32Array ? pos : Float32Array.from(pos),
        nrm: nrm instanceof Float32Array ? nrm : Float32Array.from(nrm),
        color: col, material, order: order || flatOrder(n), n
      });
    }
    close(axis, hidden) {
      axis = axis || [0, 0, 0];
      hidden = hidden === undefined ? -1.0 : hidden;
      let n = 0;
      for (const p of this.parts) n += p.n;
      this.raw.push(this.parts.map(p => p.pos));
      const pos = new Float32Array(n * 3), nrm = new Float32Array(n * 3), color = new Float32Array(n * 3);
      const material = new Int8Array(n), order = new Float64Array(n);
      let at = 0;
      for (const p of this.parts) {
        pos.set(p.pos, at * 3); nrm.set(p.nrm, at * 3); color.set(p.color, at * 3);
        material.fill(p.material, at, at + p.n);
        order.set(p.order, at);
        at += p.n;
      }
      this.parts = [];
      const rank = new Int32Array(n);
      for (let i = 0; i < n; i++) rank[i] = i;
      const idx = Array.from(rank);
      idx.sort((a, b) => order[a] - order[b]);           /* stable in modern engines */
      const sp = new Float32Array(n * 3), sn = new Float32Array(n * 3), sc = new Float32Array(n * 3);
      const sm = new Int8Array(n);
      let lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
      for (let i = 0; i < n; i++) {
        const j = idx[i];
        for (let k = 0; k < 3; k++) {
          const v = pos[j * 3 + k];
          sp[i * 3 + k] = v; sn[i * 3 + k] = nrm[j * 3 + k]; sc[i * 3 + k] = color[j * 3 + k];
          if (v < lo[k]) lo[k] = v;
          if (v > hi[k]) hi[k] = v;
        }
        sm[i] = material[j];
      }
      const center = [0, 0, 0];
      for (let k = 0; k < 3; k++) center[k] = 0.5 * (lo[k] + hi[k]);
      let radius = 0;
      for (let i = 0; i < n; i++) {
        const r = Math.hypot(sp[i * 3] - center[0], sp[i * 3 + 1] - center[1], sp[i * 3 + 2] - center[2]);
        if (r > radius) radius = r;
      }
      this.done.push({ pos: sp, nrm: sn, color: sc, material: sm, n });
      this.chunks.push({ start: this.total, count: n, center, radius, axis, hidden });
      this.total += n;
    }
    build() {
      let n = 0;
      for (const d of this.done) n += d.n;
      const pos = new Float32Array(n * 3), nrm = new Float32Array(n * 3), color = new Float32Array(n * 3);
      const material = new Int8Array(n);
      let at = 0;
      for (const d of this.done) {
        pos.set(d.pos, at * 3); nrm.set(d.nrm, at * 3); color.set(d.color, at * 3);
        material.set(d.material, at);
        at += d.n;
      }
      return { pos, nrm, color, material, chunks: this.chunks, n };
    }
  }

  /* tube(path, radius, spacing) -> {pos, nrm, rows, cols} */
  function tube(path, radius, spacing) {
    const n = Math.max(3, Math.floor(pathLength(path) / spacing));
    const center = resample(path, n);
    const profile = Array.isArray(radius) ? radius : [radius];
    const xp = new Float64Array(profile.length);
    for (let i = 0; i < profile.length; i++) xp[i] = profile.length === 1 ? 0 : i / (profile.length - 1);
    const r = new Float64Array(n);
    let rmax = 0;
    for (let i = 0; i < n; i++) {
      r[i] = interp(n === 1 ? 0 : i / (n - 1), xp, profile);
      if (r[i] > rmax) rmax = r[i];
    }
    const m = Math.max(6, Math.floor(TAU * rmax / spacing));
    const tangent = curveTangents(center, n);
    const pos = new Float32Array(n * m * 3), nrm = new Float32Array(n * m * 3);
    for (let i = 0; i < n; i++) {
      const t = [tangent[i * 3], tangent[i * 3 + 1], tangent[i * 3 + 2]];
      const side = unit3(cross3(t, [0.31, 0.22, 0.92]));
      const up = cross3(side, t);
      for (let j = 0; j < m; j++) {
        const a = TAU * j / m, ca = Math.cos(a), sa = Math.sin(a);
        const o = (i * m + j) * 3;
        for (let k = 0; k < 3; k++) {
          const nv = side[k] * ca + up[k] * sa;
          nrm[o + k] = nv;
          pos[o + k] = center[i * 3 + k] + nv * r[i];
        }
      }
    }
    return { pos, nrm, rows: n, cols: m };
  }

  L.util = {
    clamp, smoothstep, lerp, mix3, pmod, interp, RNG,
    dot3, cross3, unit3, add3, sub3, mul3, direction, flowerFrame,
    matmul, vecMat, transpose, bezier, pathLength, resample, curveTangents,
    sheetNormals, spreadOrder, flatOrder, arraySplit, Points, tube
  };
})(window.LB);
