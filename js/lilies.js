/* The lilies: petals are stored as parameters and re-swept every frame as they bloom. */
(function (L) {
  'use strict';
  const C = L.config, M = L.M, TAU = L.TAU, DOME = L.DOME_CENTER;
  const U = L.util;
  const { smoothstep, mix3, flowerFrame, interp, bezier, cross3, Points, tube, spreadOrder } = U;

  const STEPS = 320;

  class Lilies {
    constructor(axes, spacing) {
      const rng = new U.RNG(C.SEED + 2);
      const count = this.count = axes.length;
      this.axes = axes;
      this.frames = axes.map(a => flowerFrame(a, rng.uniform(0, TAU)));
      this.origins = axes.map(a => [DOME[0] + a[0] * 1.80, DOME[1] + a[1] * 1.80, DOME[2] + a[2] * 1.80]);
      this.size = new Float32Array(count);
      this.offset = new Float64Array(count);
      for (let i = 0; i < count; i++) {
        this.size[i] = rng.uniform(0.95, 1.06);
        this.offset[i] = rng.uniform(0, TAU);
      }
      this.chunks = [];

      const perLily = [];
      let start = 0;
      for (let lily = 0; lily < count; lily++) {
        const parts = [];
        for (let k = 0; k < 6; k++) {
          parts.push(this._petal(lily, k, rng, spacing));
          parts.push(this._dew(lily, k, rng, spacing));
        }
        let n = 0;
        for (const p of parts) n += p.n;
        const joined = this._merge(parts, n);
        const idx = new Array(n);
        for (let i = 0; i < n; i++) idx[i] = i;
        idx.sort((a, b) => joined.order[a] - joined.order[b]);
        perLily.push(this._reorder(joined, idx, n));
        const a = axes[lily], o = this.origins[lily];
        this.chunks.push({
          start, count: n, center: [o[0] + a[0] * 0.45, o[1] + a[1] * 0.45, o[2] + a[2] * 0.45],
          radius: 1.30, axis: a, hidden: -0.75
        });
        start += n;
      }
      this.petals = start;
      this._concat(perLily, start);

      const stam = this._stamens(spacing * 1.35);
      this.stamenPos = stam.pos;
      this.stamenNrm = stam.nrm;
      this.stamenCount = stam.n;
      for (let lily = 0; lily < count; lily++) {
        const a = axes[lily], o = this.origins[lily];
        this.chunks.push({
          start, count: stam.n, center: [o[0] + a[0] * 0.45, o[1] + a[1] * 0.45, o[2] + a[2] * 0.45],
          radius: 0.70, axis: a, hidden: -0.75
        });
        start += stam.n;
      }
      this.total = start;

      const color = new Float32Array(start * 3);
      const material = new Int8Array(start);
      const owner = new Int32Array(start);
      color.set(this.petalColor, 0);
      material.set(this.petalMaterial, 0);
      owner.set(this.lily, 0);
      for (let lily = 0; lily < count; lily++) {
        const at = this.petals + lily * stam.n;
        color.set(stam.color, at * 3);
        material.set(stam.material, at);
        owner.fill(lily, at, at + stam.n);
      }
      this.color = color;
      this.material = material;
      this.owner = owner;
      this.petalColor = null;
      this.petalMaterial = null;

      /* scratch for curves */
      const rowsTotal = count * 2 * (STEPS + 1);
      this.cSin = new Float32Array(rowsTotal);
      this.cCos = new Float32Array(rowsTotal);
      this.cR = new Float32Array(rowsTotal);
      this.cH = new Float32Array(rowsTotal);
      this.cBloom = new Float32Array(count);
      this._closed = new Float64Array(STEPS + 1);
      this._opened = [new Float64Array(STEPS + 1), new Float64Array(STEPS + 1)];
      const knots = [0, 0.2, 0.4, 0.6, 0.8, 1.0];
      for (let i = 0; i <= STEPS; i++) {
        const s = i / STEPS;
        this._closed[i] = interp(s, knots, [24, 14, 4, -4, -10, -15]);
        this._opened[0][i] = interp(s, knots, [22, 38, 56, 76, 108, 158]);
        this._opened[1][i] = interp(s, knots, [26, 43, 64, 88, 124, 176]);
      }
    }

    /* ---------- geometry fields ---------- */

    _surface(s, v, width, wavePhase) {
      const shape = Math.pow(Math.max(Math.sin(Math.PI * Math.pow(0.07 + 0.93 * s, 0.95)), 0.0), 0.80);
      const wave = 17 * s + wavePhase + 1.2 * Math.sign(v);
      let lift = (0.17 * v * v - 0.055 * Math.exp(-Math.pow(v / 0.16, 2))) * shape * width / 0.29;
      lift += 0.050 * Math.sin(wave) * Math.pow(Math.abs(v), 2.5) * shape;
      const tiltV = -(0.80 * v + 0.55 * Math.sign(v) * Math.exp(-Math.pow((Math.abs(v) - 0.12) / 0.14, 2))
        + 0.10 * Math.sin(v * 30.0) * (1 - v * v));
      const tiltS = -0.48 * Math.cos(wave) * Math.pow(Math.abs(v), 2.5);
      return [shape, lift, tiltV, tiltS];
    }

    _petalColor(s, v) {
      const av = Math.abs(v);
      const edge = 0.80 + 0.06 * Math.sin(23 * s + 2.0 * Math.sign(v)) - 0.22 * smoothstep(0.55, 1.0, s);
      const blush = smoothstep(edge + 0.14, edge - 0.40, av) * (0.25 + 0.75 * smoothstep(1.04, 0.62, s));
      let color = mix3(C.LILY_WHITE, C.LILY_PINK, blush);
      const heart = Math.exp(-Math.pow(v / (0.46 - 0.22 * s), 2)) * smoothstep(1.02, 0.50, s);
      color = mix3(color, C.LILY_DEEP, 0.80 * heart);
      const vein = 0.5 + 0.5 * Math.cos(v * 30.0 * (1.0 - 0.15 * s));
      color = mix3(color, C.LILY_DEEP, 0.20 * Math.pow(vein, 3) * blush);
      const rib = Math.exp(-Math.pow(v / 0.055, 2)) * smoothstep(0.95, 0.60, s);
      color = mix3(color, C.LILY_WHITE, 0.28 * rib);
      const nectar = smoothstep(0.30, 0.12, s) * Math.exp(-Math.pow(v / 0.30, 2));
      color = mix3(color, C.LILY_WHITE, 0.55 * smoothstep(0.26, 0.10, s));
      color = mix3(color, C.LILY_THROAT, nectar);
      const k = 0.60 + 0.40 * smoothstep(0.0, 0.20, s);
      return [color[0] * k, color[1] * k, color[2] * k];
    }

    _blank(n) {
      return {
        n,
        lily: new Int32Array(n), row: new Int32Array(n), step: new Int32Array(n),
        phi: new Float32Array(n), across: new Float32Array(n), lift: new Float32Array(n),
        tiltV: new Float32Array(n), tiltS: new Float32Array(n),
        color: new Float32Array(n * 3), material: new Int8Array(n), order: new Float64Array(n)
      };
    }

    _petal(lily, k, rng, spacing) {
      const kind = k % 2;
      const width = kind ? C.SEPAL_WIDTH : C.PETAL_WIDTH;
      this.wavePhase = rng.uniform(0, TAU);
      const ns = Math.floor(C.LILY_LENGTH / spacing);
      const nv = Math.max(7, Math.floor(2 * width / spacing));
      const n = ns * nv;
      const f = this._blank(n);
      const order = spreadOrder(ns, nv);

      const freckles = kind ? 30 : 46;
      const fs = new Float64Array(freckles), fv = new Float64Array(freckles), size = new Float64Array(freckles);
      for (let i = 0; i < freckles; i++) {
        fs[i] = 0.16 + 0.48 * Math.pow(rng.random(), 0.9);
        fv[i] = rng.uniform(-0.70, 0.70);
        size[i] = rng.uniform(0.010, 0.018);
      }
      const phi = TAU * k / 6;

      for (let i = 0; i < ns; i++) {
        const s = ns === 1 ? 0 : i / (ns - 1);
        for (let j = 0; j < nv; j++) {
          const v = nv === 1 ? 0 : -1 + 2 * j / (nv - 1);
          const idx = i * nv + j;
          let [shape, lift, tiltV, tiltS] = this._surface(s, v, width, this.wavePhase);
          let color = this._petalColor(s, v);

          let peak = 0, bestDs = 0, bestDv = 0, bestSize = 1;
          for (let t = 0; t < freckles; t++) {
            const ds = (s - fs[t]) * C.LILY_LENGTH / 1.5;
            const dv = (v - fv[t]) * width;
            const bump = Math.exp(-(ds * ds + dv * dv) / (size[t] * size[t]));
            if (bump > peak) { peak = bump; bestDs = ds; bestDv = dv; bestSize = size[t]; }
          }
          lift += 0.014 * peak;
          tiltV += 0.9 * peak * bestDv / bestSize;
          tiltS += 0.9 * peak * bestDs / bestSize;
          color = mix3(color, C.LILY_SPOT, 0.92 * Math.min(1.25 * peak, 1.0));

          f.lily[idx] = lily;
          f.row[idx] = lily * 2 + kind;
          f.step[idx] = Math.round(s * STEPS);
          f.phi[idx] = phi;
          f.across[idx] = v * shape * width;
          f.lift[idx] = lift;
          f.tiltV[idx] = tiltV;
          f.tiltS[idx] = tiltS;
          f.color[idx * 3] = color[0]; f.color[idx * 3 + 1] = color[1]; f.color[idx * 3 + 2] = color[2];
          f.material[idx] = M.LILY;
          f.order[idx] = order[idx];
        }
      }
      return f;
    }

    _dew(lily, k, rng, spacing) {
      const kind = k % 2;
      const width = kind ? C.SEPAL_WIDTH : C.PETAL_WIDTH;
      const drops = C.DEW_PER_PETAL;
      const atS = new Float64Array(drops), atV = new Float64Array(drops), radius = new Float64Array(drops);
      for (let i = 0; i < drops; i++) {
        atS[i] = rng.uniform(0.34, 0.90);
        atV[i] = rng.uniform(-0.75, 0.75);
        radius[i] = rng.uniform(0.016, 0.034);
      }
      const g = Math.max(5, Math.floor(2 * 0.034 / (spacing * 0.8)));
      const disk = [];
      for (let i = 0; i < g; i++) {
        const a = g === 1 ? 0 : -1 + 2 * i / (g - 1);
        for (let j = 0; j < g; j++) {
          const b = g === 1 ? 0 : -1 + 2 * j / (g - 1);
          if (Math.hypot(a, b) <= 1.0) disk.push([a, b]);
        }
      }
      const n = disk.length * drops;
      const f = this._blank(n);
      const phi = TAU * k / 6;
      let idx = 0;
      for (let d = 0; d < drops; d++) {
        const [shape, lift] = this._surface(atS[d], atV[d], width, this.wavePhase);
        const baseColor = this._petalColor(atS[d], atV[d]);
        for (let t = 0; t < disk.length; t++) {
          const a = disk[t][0], b = disk[t][1];
          const s = U.clamp(atS[d] + a * radius[d] / C.LILY_LENGTH, 0, 1);
          const dome = Math.sqrt(Math.max(1.0 - a * a - b * b, 0.0));
          let color = mix3(baseColor, [255, 250, 255], 0.12 + 0.50 * smoothstep(0.2, 1.0, -a));
          const shadeK = 0.74 + 0.26 * dome;
          f.lily[idx] = lily;
          f.row[idx] = lily * 2 + kind;
          f.step[idx] = Math.round(s * STEPS);
          f.phi[idx] = phi;
          f.across[idx] = atV[d] * shape * width + b * radius[d];
          f.lift[idx] = lift + 0.008 + 0.75 * radius[d] * dome;
          f.tiltV[idx] = 1.1 * b;
          f.tiltS[idx] = 1.1 * a;
          f.color[idx * 3] = color[0] * shadeK;
          f.color[idx * 3 + 1] = color[1] * shadeK;
          f.color[idx * 3 + 2] = color[2] * shadeK;
          f.material[idx] = M.DEW;
          idx++;
        }
      }
      for (let i = 0; i < n; i++) f.order[i] = i / n;
      return f;
    }

    _merge(parts, n) {
      const out = this._blank(n);
      let at = 0;
      for (const p of parts) {
        out.lily.set(p.lily, at); out.row.set(p.row, at); out.step.set(p.step, at);
        out.phi.set(p.phi, at); out.across.set(p.across, at); out.lift.set(p.lift, at);
        out.tiltV.set(p.tiltV, at); out.tiltS.set(p.tiltS, at);
        out.color.set(p.color, at * 3); out.material.set(p.material, at); out.order.set(p.order, at);
        at += p.n;
      }
      return out;
    }

    _reorder(f, idx, n) {
      const out = this._blank(n);
      for (let i = 0; i < n; i++) {
        const j = idx[i];
        out.lily[i] = f.lily[j]; out.row[i] = f.row[j]; out.step[i] = f.step[j];
        out.phi[i] = f.phi[j]; out.across[i] = f.across[j]; out.lift[i] = f.lift[j];
        out.tiltV[i] = f.tiltV[j]; out.tiltS[i] = f.tiltS[j];
        out.color[i * 3] = f.color[j * 3]; out.color[i * 3 + 1] = f.color[j * 3 + 1]; out.color[i * 3 + 2] = f.color[j * 3 + 2];
        out.material[i] = f.material[j];
      }
      return out;
    }

    _concat(perLily, n) {
      const all = this._merge(perLily, n);
      this.lily = all.lily; this.row = all.row; this.step = all.step;
      this.across = all.across; this.lift = all.lift;
      this.tiltV = all.tiltV; this.tiltS = all.tiltS;
      this.petalColor = all.color; this.petalMaterial = all.material;
      this.cosPhi = new Float32Array(n); this.sinPhi = new Float32Array(n);
      for (let i = 0; i < n; i++) { this.cosPhi[i] = Math.cos(all.phi[i]); this.sinPhi[i] = Math.sin(all.phi[i]); }
    }

    _stamens(spacing) {
      const points = new Points();
      const up = [0, 1, 0];
      for (let k = 0; k < 7; k++) {
        const angle = TAU * (k + 0.5) / 6;
        const isPistil = k === 6;
        const out = [Math.cos(angle), 0, Math.sin(angle)];
        const reach = isPistil ? 0.90 : 0.72;
        const spread = isPistil ? 0.14 : 0.46;
        const path = bezier([
          [0, 0.05, 0],
          [out[0] * 0.17 * spread, reach * 0.4, out[2] * 0.17 * spread],
          [out[0] * 0.38 * spread, reach * 0.8, out[2] * 0.38 * spread],
          [out[0] * spread, reach, out[2] * spread]
        ], 24);
        const radius = isPistil ? [0.022, 0.018, 0.020] : [0.018, 0.013, 0.009];
        const t = tube(path, radius, spacing * 0.8);
        points.add(t.pos, t.nrm, C.FILAMENT_COLOR, M.STAMEN, spreadOrder(t.rows, t.cols));
        const tip = [path[23 * 3], path[23 * 3 + 1], path[23 * 3 + 2]];
        if (isPistil) {
          const ball = new U.RNG(2).unitVectors(900);
          const pos = new Float32Array(900 * 3), nrm = new Float32Array(900 * 3);
          const scale = [0.058, 0.035, 0.058];
          for (let i = 0; i < 900; i++) {
            const lobes = 1.0 + 0.22 * Math.cos(3 * Math.atan2(ball[i * 3 + 2], ball[i * 3]));
            for (let c = 0; c < 3; c++) {
              nrm[i * 3 + c] = ball[i * 3 + c];
              pos[i * 3 + c] = tip[c] + ball[i * 3 + c] * scale[c] * lobes;
            }
          }
          points.add(pos, nrm, C.STIGMA_COLOR, M.STAMEN, U.flatOrder(900));
        } else {
          const tangent = cross3(up, out);
          const bar = new Float64Array(14 * 3);
          for (let i = 0; i < 14; i++) {
            const along = -1 + 2 * i / 13;
            for (let c = 0; c < 3; c++) {
              bar[i * 3 + c] = tip[c] + 0.100 * along * tangent[c] - 0.030 * along * along * up[c];
            }
          }
          const b = tube(bar, [0.016, 0.036, 0.040, 0.036, 0.016], spacing * 0.7);
          points.add(b.pos, b.nrm, C.ANTHER_COLOR, M.STAMEN, spreadOrder(b.rows, b.cols));
        }
      }
      points.close();
      return points.build();
    }

    /* ---------- per-frame sweep ---------- */

    curves(bloom) {
      const count = this.count, span = STEPS + 1;
      const step = C.LILY_LENGTH / STEPS;
      const sin = this.cSin, cos = this.cCos, r = this.cR, h = this.cH;
      for (let lily = 0; lily < count; lily++) {
        const b = bloom[lily];
        this.cBloom[lily] = b;
        for (let kind = 0; kind < 2; kind++) {
          const base = (lily * 2 + kind) * span;
          let sumS = 0, sumC = 0;
          const closed = this._closed, opened = this._opened[kind];
          for (let i = 0; i < span; i++) {
            const deg = closed[i] + (opened[i] - closed[i]) * b;
            const theta = deg * Math.PI / 180;
            const st = Math.sin(theta), ct = Math.cos(theta);
            sumS += st; sumC += ct;
            sin[base + i] = st; cos[base + i] = ct;
            r[base + i] = Math.max(0.05 + sumS * step, 0.01);
            h[base + i] = sumC * step;
          }
        }
      }
      return { sin, cos, r, h, bloom: this.cBloom, span };
    }
  }

  Lilies.STEPS = STEPS;
  L.Lilies = Lilies;
})(window.LB);
