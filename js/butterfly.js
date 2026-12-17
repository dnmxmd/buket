/* Morpho butterfly and the intro dust storm. */
(function (L) {
  'use strict';
  const C = L.config, M = L.M, TAU = L.TAU;
  const U = L.util;
  const { smoothstep, mix3, interp, unit3, cross3, tube } = U;

  class Butterfly {
    constructor(spacing) {
      const half = C.BUTTERFLY_SPAN / 2;
      const stepG = spacing * 0.75 / half;
      const g = [];
      for (let v = -1.1; v < 1.1 - 1e-12; v += stepG) g.push(v);
      const gx = g.filter(v => v > 0);
      const xs = [], zs = [], cols = [];
      for (const z of g) {
        for (const x of gx) {
          const r = Math.hypot(x, z);
          const a = Math.atan2(z, x) * 180 / Math.PI;
          const fore = interp(a, [-12, 2, 22, 42, 58, 72], [0.40, 0.74, 0.96, 1.08, 0.80, 0.0]);
          const hind = interp(a, [-84, -70, -48, -28, -8, 6], [0.0, 0.55, 0.80, 0.80, 0.66, 0.0]);
          const limit = Math.max(fore, hind);
          if (!(r < limit)) continue;
          const q = r / limit;
          let color = mix3(C.MORPHO_LIGHT, C.MORPHO_BLUE, smoothstep(0.10, 0.62, q));
          color = mix3(color, C.MORPHO_EDGE, smoothstep(0.80, 0.88, q));
          color = mix3(color, [230, 240, 255], smoothstep(0.90, 0.93, q) * (Math.sin(a * 0.42) > 0.75 ? 1 : 0));
          xs.push(x * half); zs.push(z * half);
          cols.push(color);
        }
      }
      const nw = xs.length;
      this.wingX = new Float32Array(xs);
      this.wingZ = new Float32Array(zs);
      this.wingN = nw;

      const parts = [];
      parts.push(tube(Float64Array.from([
        0, 0, -0.52 * half, 0, 0.02 * half, 0, 0, 0.02 * half, 0.46 * half
      ]), [0.02 * half, 0.06 * half, 0.07 * half, 0.10 * half, 0.07 * half, 0.05 * half], spacing * 0.6));
      for (const sign of [-1, 1]) {
        parts.push(tube(Float64Array.from([
          0, 0.03 * half, 0.42 * half,
          sign * 0.12 * half, 0.12 * half, 0.62 * half,
          sign * 0.24 * half, 0.16 * half, 0.80 * half
        ]), 0.012, spacing * 0.6));
      }
      let bn = 0;
      for (const p of parts) bn += p.pos.length / 3;
      this.body = new Float32Array(bn * 3);
      this.bodyN = new Float32Array(bn * 3);
      let at = 0;
      for (const p of parts) { this.body.set(p.pos, at); this.bodyN.set(p.nrm, at); at += p.pos.length; }
      this.bodyCount = bn;

      const n = nw * 2 + bn;
      this.count = n;
      this.color = new Float32Array(n * 3);
      this.material = new Int8Array(n).fill(M.WING);
      for (let i = 0; i < nw; i++) {
        for (let k = 0; k < 3; k++) {
          this.color[i * 3 + k] = cols[i][k];
          this.color[(nw + i) * 3 + k] = cols[i][k];
        }
      }
      for (let i = 0; i < bn; i++) {
        this.color[(2 * nw + i) * 3] = 92;
        this.color[(2 * nw + i) * 3 + 1] = 70;
        this.color[(2 * nw + i) * 3 + 2] = 62;
      }
      this.pos = new Float32Array(n * 3);
      this.nrm = new Float32Array(n * 3);
    }

    /* The lead butterfly keeps the original numbers; the rest vary around them. */
    static get BASE() {
      return { phase: 0, radiusX: 2.30, radiusZ: 1.90, height: 2.15, scale: 1.0, flaps: C.BUTTERFLY_FLAPS, tint: [1, 1, 1] };
    }

    static flights(count) {
      const out = [Butterfly.BASE];
      const rng = new U.RNG(11);
      const tints = [[0.82, 0.96, 1.14], [1.10, 0.92, 1.12], [0.78, 1.06, 1.08], [1.12, 1.10, 1.12]];
      for (let i = 1; i < count; i++) {
        out.push({
          phase: TAU * i / count + rng.uniform(-0.4, 0.4),
          radiusX: rng.uniform(1.65, 3.15),
          radiusZ: rng.uniform(1.35, 2.60),
          height: rng.uniform(0.85, 3.10),
          scale: rng.uniform(0.52, 0.86),
          flaps: C.BUTTERFLY_FLAPS * rng.uniform(0.78, 1.42),
          tint: tints[(i - 1) % tints.length]
        });
      }
      return out;
    }

    static path(seconds, flight) {
      const f = flight || Butterfly.BASE;
      const phase = TAU * seconds / C.LOOP_SECONDS + f.phase;
      const early = C.INTRO_SECONDS > 0 ? Math.max(0.0, -seconds / C.INTRO_SECONDS) : 0.0;
      const orbit = phase - TAU * C.INTRO_TURNS * Math.pow(early, 1.6);
      const height = f.height + 0.28 * Math.sin(2 * phase + 0.6) + 0.10 * Math.sin(5 * phase);
      return [
        f.radiusX * Math.sin(orbit) - 5.0 * Math.pow(early, 7),
        height - 6.6 * Math.pow(early, 1.4),
        (f.radiusZ + 0.5 * early) * Math.cos(orbit)
      ];
    }

    pose(seconds, flight) {
      const f = flight || Butterfly.BASE;
      const k = f.scale;
      const phase = TAU * seconds / C.LOOP_SECONDS + f.phase;
      const beat = Math.sin(f.flaps * phase);
      const flap = (24 + 40 * beat) * Math.PI / 180;
      const c = Math.cos(flap), s = Math.sin(flap);
      const p0 = Butterfly.path(seconds + 0.04, f), p1 = Butterfly.path(seconds - 0.04, f);
      const ahead = unit3([(p0[0] - p1[0]) * 1.0, (p0[1] - p1[1]) * 0.6, (p0[2] - p1[2]) * 1.0]);
      const side = unit3(cross3([-0.15, 1.0, 0.75], ahead));
      const mid = cross3(ahead, side);
      const frame = [side, mid, ahead];
      const here = Butterfly.path(seconds, f);
      const where = [here[0], here[1] - 0.05 * beat * k, here[2]];
      const nw = this.wingN, bn = this.bodyCount;
      const pos = this.pos, nrm = this.nrm;
      const place = (i, lx, ly, lz, nx, ny, nz) => {
        const o = i * 3;
        for (let k = 0; k < 3; k++) {
          pos[o + k] = lx * frame[0][k] + ly * frame[1][k] + lz * frame[2][k] + where[k];
          nrm[o + k] = nx * frame[0][k] + ny * frame[1][k] + nz * frame[2][k];
        }
      };
      for (let i = 0; i < nw; i++) {
        const x = this.wingX[i] * k, z = this.wingZ[i] * k;
        place(i, x * c, x * s, z, -s, c, 0);
        place(nw + i, -x * c, x * s, z, s, c, 0);
      }
      for (let i = 0; i < bn; i++) {
        place(2 * nw + i, this.body[i * 3] * k, this.body[i * 3 + 1] * k, this.body[i * 3 + 2] * k,
          this.bodyN[i * 3], this.bodyN[i * 3 + 1], this.bodyN[i * 3 + 2]);
      }
      return { pos, nrm };
    }
  }

  class Intro {
    constructor(size, arrive, weight, trail, dots) {
      const rng = new U.RNG(5);
      this.size = size;
      const n = arrive.length;
      this.arrive = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const jitter = rng.uniform(-0.03, 0.03);
        this.arrive[i] = C.INTRO_FLIGHT + U.clamp(arrive[i] + jitter, 0, 1) * (0.98 - C.INTRO_FLIGHT);
      }
      const want = Math.floor(dots * Math.min(1.0, 1.2 * size[0] / C.WIDTH));
      const key = new Float64Array(n);
      for (let i = 0; i < n; i++) key[i] = rng.random() / weight[i];
      const idx = new Int32Array(n);
      for (let i = 0; i < n; i++) idx[i] = i;
      const sorted = Array.from(idx).sort((a, b) => key[a] - key[b]);
      const take = Math.min(want, n);
      this.pick = Int32Array.from(sorted.slice(0, take));

      const m = this.pick.length;
      const steps = trail.length / 2;
      const moments = new Float64Array(steps);
      for (let i = 0; i < steps; i++) moments[i] = steps === 1 ? 0 : i / (steps - 1);
      const tx = new Float64Array(steps), ty = new Float64Array(steps);
      for (let i = 0; i < steps; i++) { tx[i] = trail[i * 2]; ty[i] = trail[i * 2 + 1]; }
      this.start = new Float32Array(m * 2);
      this.drift = new Float32Array(m * 2);
      for (let i = 0; i < m; i++) {
        const launch = this.arrive[this.pick[i]] - C.INTRO_FLIGHT;
        this.start[i * 2] = interp(launch, moments, tx) + rng.normal() * 0.022 * size[0];
        this.start[i * 2 + 1] = interp(launch, moments, ty) + rng.normal() * 0.022 * size[0];
      }
      for (let i = 0; i < m; i++) this.drift[i * 2] = rng.normal() * 0.10 * size[0];
      for (let i = 0; i < m; i++) this.drift[i * 2 + 1] = rng.uniform(0.02, 0.16) * size[0];
    }

    /* (t - arrive) * INTRO_SECONDS for one id */
    ageOf(t, id) { return (t - this.arrive[id]) * C.INTRO_SECONDS; }

    flying(t) {
      const out = [];
      for (let i = 0; i < this.pick.length; i++) {
        const p = 1.0 + (t - this.arrive[this.pick[i]]) / C.INTRO_FLIGHT;
        if (p > 0 && p < 1) out.push([i, p]);
      }
      out.sort((a, b) => this.pick[a[0]] - this.pick[b[0]]);
      return out;
    }

    draw(image, W, H, flying, targets, tints) {
      const dot = Math.max(1, Math.round(C.INTRO_DOT_SIZE * this.size[0] / C.WIDTH));
      const data = image.data;
      for (let i = 0; i < flying.length; i++) {
        const [slot, p] = flying[i];
        const ease = smoothstep(0.0, 1.0, p);
        const dx = this.start[slot * 2] * (1 - ease) + targets[i * 2] * ease
          + this.drift[slot * 2] * Math.sin(Math.PI * p);
        const dy = this.start[slot * 2 + 1] * (1 - ease) + targets[i * 2 + 1] * ease
          + this.drift[slot * 2 + 1] * Math.sin(Math.PI * p);
        const x = Math.round(dx), y = Math.round(dy);
        if (x < 0 || y < 0 || x >= W - dot || y >= H - dot) continue;
        const k = 0.85 * Math.pow(1.0 - p, 1.5);
        const r = U.clamp(tints[i * 3] + (C.DUST_COLOR[0] - tints[i * 3]) * k, 0, 255);
        const g = U.clamp(tints[i * 3 + 1] + (C.DUST_COLOR[1] - tints[i * 3 + 1]) * k, 0, 255);
        const b = U.clamp(tints[i * 3 + 2] + (C.DUST_COLOR[2] - tints[i * 3 + 2]) * k, 0, 255);
        for (let ox = 0; ox < dot; ox++) {
          for (let oy = 0; oy < dot; oy++) {
            const o = ((y + oy) * W + (x + ox)) * 4;
            data[o] = r; data[o + 1] = g; data[o + 2] = b; data[o + 3] = 255;
          }
        }
      }
    }
  }

  L.Butterfly = Butterfly;
  L.Intro = Intro;
})(window.LB);
