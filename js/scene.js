/* The scene: builds the bouquet once, then projects it into a character grid each frame. */
(function (L) {
  'use strict';
  const C = L.config, M = L.M, TAU = L.TAU;
  const U = L.util;
  const { smoothstep, mix3, clamp, unit3, matmul, transpose, Points } = U;

  const SHINE = [0, 0.13, 0.25, 0.04, 0.12, 0.10, 0.38, 0.30, 0.20];
  const AMBIENT = [0, 0.50, 0.54, 0.46, 0.38, 0.60, 0.58, 0.66, 0.62];

  class Scene {
    constructor(width, height, cellW, cellH, onProgress) {
      const say = onProgress || (() => {});
      this.cellW = cellW; this.cellH = cellH;
      this.cols = Math.ceil(width / cellW);
      this.rows = Math.ceil(height / cellH);
      this.width = width; this.height = height;
      this.cx = width / 2; this.cy = height / 2;
      this.focal = width * C.CAMERA_DISTANCE / C.VIEW_WIDTH;
      const coarse = 0.80 * cellW / this.focal * C.CAMERA_DISTANCE;
      const spacing = coarse / C.CLOSEUP_ZOOM;

      const arrangeRng = new U.RNG(C.SEED);
      const { lilies: lilyDirs, roses: roseDirs } = L.build.arrange(arrangeRng);
      const rng = new U.RNG(C.SEED + 1);
      const points = new Points();
      say('paper');
      L.build.buildPaper(points, spacing * C.PAPER_GRAIN);
      say('ribbon');
      L.build.buildRibbon(points, coarse / 1.5);
      say('leaves');
      L.build.buildLeaves(points, rng, spacing, roseDirs, lilyDirs);
      say('roses');
      const kept = L.build.roseVisibility(spacing * 1.1);
      for (const axis of roseDirs) {
        const cream = rng.random() < C.ROSE_CREAM_RATIO;
        const light = cream ? C.ROSE_CREAM : C.ROSE_PINK;
        const dark = cream ? C.ROSE_CREAM_DARK : C.ROSE_PINK_DARK;
        L.build.buildRose(points, axis, light, dark, rng.uniform(0, TAU), spacing * 1.1, lilyDirs, kept);
      }
      const fixedData = points.build();
      this.pos = fixedData.pos;
      this.nrm = fixedData.nrm;

      say('lilies');
      this.lilies = new L.Lilies(lilyDirs, spacing);
      this.butterfly = C.BUTTERFLY ? new L.Butterfly(coarse / 2.0) : null;
      this.flights = this.butterfly ? L.Butterfly.flights(Math.max(1, C.BUTTERFLY_COUNT || 1)) : [];

      this.fixed = fixedData.n;
      this.petalEnd = this.fixed + this.lilies.petals;
      this.bouquet = this.fixed + this.lilies.total;
      const flyCount = this.butterfly ? this.butterfly.count * this.flights.length : 0;
      this.flyCount = flyCount;
      const n = this.bouquet + flyCount;
      this.n = n;

      const color = new Float32Array(n * 3);
      const material = new Int8Array(n);
      color.set(fixedData.color, 0);
      material.set(fixedData.material, 0);
      color.set(this.lilies.color, this.fixed * 3);
      material.set(this.lilies.material, this.fixed);
      if (this.butterfly) {
        const base = this.butterfly.color, bn = this.butterfly.count;
        this.flights.forEach((f, fi) => {
          const at = this.bouquet + fi * bn;
          for (let i = 0; i < bn; i++) {
            for (let k = 0; k < 3; k++) {
              color[(at + i) * 3 + k] = clamp(base[i * 3 + k] * f.tint[k], 0, 255);
            }
          }
          material.fill(M.WING, at, at + bn);
        });
      }
      this.color = color;
      this.material = material;

      const chunks = fixedData.chunks.concat(
        this.lilies.chunks.map(c => Object.assign({}, c, { start: this.fixed + c.start })));
      const nc = chunks.length;
      this.nChunks = nc;
      this.chunkStart = new Int32Array(nc);
      this.chunkCount = new Int32Array(nc);
      this.chunkCenter = new Float32Array(nc * 3);
      this.chunkAxis = new Float32Array(nc * 3);
      this.chunkRadius = new Float32Array(nc);
      this.chunkHidden = new Float32Array(nc);
      this.chunkPaper = new Uint8Array(nc);
      chunks.forEach((c, i) => {
        this.chunkStart[i] = c.start; this.chunkCount[i] = c.count;
        this.chunkRadius[i] = c.radius; this.chunkHidden[i] = c.hidden;
        for (let k = 0; k < 3; k++) {
          this.chunkCenter[i * 3 + k] = c.center[k];
          this.chunkAxis[i * 3 + k] = c.axis[k];
        }
        this.chunkPaper[i] = this.material[c.start] === M.PAPER ? 1 : 0;
      });

      this.detail = 1.0;
      const hl = C.CLOSEUP_LILY;
      const ho = this.lilies.origins[hl], ha = this.lilies.frames[hl][1];
      this.hero = [ho[0] + ha[0] * 0.45, ho[1] + ha[1] * 0.45, ho[2] + ha[2] * 0.45];

      say('dust');
      const plan = this._introPlan();
      this.intro = new L.Intro([width, height], plan.arrive, plan.weight, this._trail(), C.INTRO_DOTS);

      /* per-frame scratch */
      this.idBuf = new Int32Array(n);
      this.posBuf = new Float32Array(n * 3);
      this.cellBuf = new Int32Array(n);
      this.depthBuf = new Float32Array(n);
      const total = this.rows * this.cols;
      this.near = new Float32Array(total);
      this.sumR = new Float64Array(total);
      this.sumG = new Float64Array(total);
      this.sumB = new Float64Array(total);
      this.hits = new Int32Array(total);
      this.sparkle = new Float32Array(total);
      this.cellMat = new Int32Array(total);
      this.outColor = new Float32Array(total * 3);
      this.gridNear = new Float32Array(total);
      this.bloomArr = new Float32Array(this.lilies.count);
      this.flyPos = new Float32Array(flyCount * 3);
      this.flyNrm = new Float32Array(flyCount * 3);
      this.dotTarget = new Float32Array(this.intro.pick.length * 2);
      this.dotTint = new Float32Array(this.intro.pick.length * 3);
    }

    _trail() {
      const tilt = C.CAMERA_TILT * Math.PI / 180;
      const steps = 240;
      const out = new Float32Array(steps * 2);
      for (let i = 0; i < steps; i++) {
        const t = i / (steps - 1);
        const p = L.Butterfly.path((t - 1.0) * C.INTRO_SECONDS, this.flights[0]);
        const zoom = this.focal / (C.CAMERA_DISTANCE - p[1] * Math.sin(tilt) - p[2] * Math.cos(tilt));
        const lifted = p[1] * Math.cos(tilt) - p[2] * Math.sin(tilt) + C.CENTER_HEIGHT;
        out[i * 2] = this.cx + zoom * p[0];
        out[i * 2 + 1] = this.cy - zoom * lifted;
      }
      return out;
    }

    _introPlan() {
      const n = this.bouquet;
      const arrive = new Float32Array(n), weight = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        let h;
        if (i < this.fixed) h = this.pos[i * 3 + 1];
        else h = this.lilies.origins[this.lilies.owner[i - this.fixed]][1];
        const climb = clamp((h + 5.2) / 7.0, 0, 1);
        const m = this.material[i];
        const isWrap = m === M.PAPER || m === M.RIBBON;
        const isLily = m === M.LILY || m === M.STAMEN || m === M.DEW;
        arrive[i] = isWrap ? 0.70 * climb : (isLily ? 0.02 + 0.80 * climb : 0.05 + 0.80 * climb);
        weight[i] = isLily ? 2.0 : 1.0;
      }
      return { arrive, weight };
    }

    bloom(phase, t) {
      const count = this.lilies.count;
      const out = this.bloomArr;
      for (let i = 0; i < count; i++) {
        const order = count === 1 ? 0.30 : 0.30 - 0.30 * i / (count - 1);
        const opened = smoothstep(0, 1, (t - C.BLOOM_START) / (C.BLOOM_END - C.BLOOM_START) * 1.30 - order);
        out[i] = opened * (1.0 - C.BREATH * (0.5 + 0.5 * Math.sin(2 * phase + this.lilies.offset[i])));
      }
      return out;
    }

    adapt(elapsed) {
      const change = elapsed > 0.85 / C.FPS ? 0.90 : 1.02;
      this.detail = Math.min(1.0, Math.max(C.PREVIEW_DETAIL, this.detail * change));
    }

    closeness(phase, t) {
      if (t < 1) return 0.0;
      const [begin, full, leave, end] = C.CLOSEUP_TIMES;
      const u = phase / TAU;
      return smoothstep(begin, full, u) * smoothstep(end, leave, u);
    }

    render(phase, t) {
      const seconds = t < 1 ? (t - 1.0) * C.INTRO_SECONDS : phase * C.LOOP_SECONDS / TAU;
      const yaw = phase + C.CLOSEUP_SLOWDOWN * Math.sin(phase) + C.START_ANGLE * Math.PI / 180;
      const tilt = C.CAMERA_TILT * Math.PI / 180;
      const cyw = Math.cos(yaw), syw = Math.sin(yaw), cxt = Math.cos(tilt), sxt = Math.sin(tilt);
      const view = [[1, 0, 0], [0, cxt, -sxt], [0, sxt, cxt]];
      const turn = transpose(matmul(view, [[cyw, 0, syw], [0, 1, 0], [-syw, 0, cyw]]));
      const viewT = transpose(view);
      const close = this.closeness(phase, t);
      const zoom = Math.pow(C.CLOSEUP_ZOOM, close);
      const shift = (1.0 - 1.0 / zoom) / (1.0 - 1.0 / C.CLOSEUP_ZOOM);
      const hero = U.vecMat(this.hero, turn);
      const panX = 0.0 * (1 - shift) + hero[0] * shift;
      const panY = -C.CENTER_HEIGHT * (1.0 - shift) + hero[1] * shift;
      const bloom = this.bloom(phase, t);
      const curves = this.lilies.curves(bloom);

      const lil = this.lilies;
      const nL = lil.count;
      const FT = [], OT = [];
      for (let i = 0; i < nL; i++) {
        FT.push(matmul(lil.frames[i], turn));
        OT.push(U.vecMat(lil.origins[i], turn));
      }

      if (this.butterfly) {
        const bn = this.butterfly.count;
        for (let fi = 0; fi < this.flights.length; fi++) {
          const pose = this.butterfly.pose(seconds, this.flights[fi]);
          const off = fi * bn;
          for (let i = 0; i < bn; i++) {
            const o = (off + i) * 3;
            for (let k = 0; k < 3; k++) {
              this.flyPos[o + k] = pose.pos[i * 3] * viewT[0][k] + pose.pos[i * 3 + 1] * viewT[1][k] + pose.pos[i * 3 + 2] * viewT[2][k];
              this.flyNrm[o + k] = pose.nrm[i * 3] * viewT[0][k] + pose.nrm[i * 3 + 1] * viewT[1][k] + pose.nrm[i * 3 + 2] * viewT[2][k];
            }
          }
        }
      }

      const forming = t < 1;
      const ranges = this._select(turn, zoom, panX, panY, forming);

      /* ---- pass 1: place and project ---- */
      const span = curves.span, cR = curves.r, cH = curves.h, cSin = curves.sin, cCos = curves.cos;
      const nStam = lil.stamenCount;
      const idBuf = this.idBuf, posBuf = this.posBuf, cellBuf = this.cellBuf, depthBuf = this.depthBuf;
      const total = this.rows * this.cols;
      const near = this.near;
      near.fill(Infinity);
      let m = 0;
      const cols = this.cols, rows = this.rows, cellW = this.cellW, cellH = this.cellH;
      const cxS = this.cx, cyS = this.cy, focal = this.focal, dist = C.CAMERA_DISTANCE;

      const pushPoint = (id, wx, wy, wz) => {
        const depth = dist - wz;
        const scale = focal * zoom / depth;
        const sx = cxS + scale * (wx - panX);
        const sy = cyS - scale * (wy - panY);
        const col = Math.floor(sx / cellW), row = Math.floor(sy / cellH);
        if (col < 0 || col >= cols || row < 0 || row >= rows) return;
        const cell = row * cols + col;
        idBuf[m] = id;
        posBuf[m * 3] = wx; posBuf[m * 3 + 1] = wy; posBuf[m * 3 + 2] = wz;
        cellBuf[m] = cell; depthBuf[m] = depth;
        if (depth < near[cell]) near[cell] = depth;
        m++;
      };

      for (let ri = 0; ri < ranges.length; ri += 2) {
        const a = ranges[ri], b = ranges[ri + 1];
        for (let id = a; id < b; id++) {
          if (forming && this.intro.ageOf(t, id) < 0) continue;
          if (id < this.fixed) {
            const px = this.pos[id * 3], py = this.pos[id * 3 + 1], pz = this.pos[id * 3 + 2];
            pushPoint(id,
              px * turn[0][0] + py * turn[1][0] + pz * turn[2][0],
              px * turn[0][1] + py * turn[1][1] + pz * turn[2][1],
              px * turn[0][2] + py * turn[1][2] + pz * turn[2][2]);
          } else if (id < this.petalEnd) {
            const j = id - this.fixed;
            const lily = lil.lily[j];
            const key = lil.row[j] * span + lil.step[j];
            const lift = lil.lift[j];
            const radial = cR[key] - lift * cCos[key];
            const hgt = cH[key] + lift * cSin[key];
            const across = lil.across[j] * (0.55 + 0.45 * bloom[lily]);
            const cp = lil.cosPhi[j], sp = lil.sinPhi[j];
            const k = lil.size[lily];
            const lx = (radial * cp - across * sp) * k, ly = hgt * k, lz = (radial * sp + across * cp) * k;
            const F = FT[lily], O = OT[lily];
            pushPoint(id,
              lx * F[0][0] + ly * F[1][0] + lz * F[2][0] + O[0],
              lx * F[0][1] + ly * F[1][1] + lz * F[2][1] + O[1],
              lx * F[0][2] + ly * F[1][2] + lz * F[2][2] + O[2]);
          } else if (id < this.bouquet) {
            const j = id - this.petalEnd;
            const lily = (j / nStam) | 0, point = j % nStam;
            const grow = 0.35 + 0.65 * bloom[lily];
            const k = lil.size[lily];
            const lx = lil.stamenPos[point * 3] * grow * grow * k;
            const ly = lil.stamenPos[point * 3 + 1] * grow * k;
            const lz = lil.stamenPos[point * 3 + 2] * grow * grow * k;
            const F = FT[lily], O = OT[lily];
            pushPoint(id,
              lx * F[0][0] + ly * F[1][0] + lz * F[2][0] + O[0],
              lx * F[0][1] + ly * F[1][1] + lz * F[2][1] + O[1],
              lx * F[0][2] + ly * F[1][2] + lz * F[2][2] + O[2]);
          }
        }
      }
      if (this.butterfly) {
        for (let i = 0; i < this.flyCount; i++) {
          pushPoint(this.bouquet + i, this.flyPos[i * 3], this.flyPos[i * 3 + 1], this.flyPos[i * 3 + 2]);
        }
      }

      /* ---- pass 2: keep the front layer, shade it, fold into cells ---- */
      const bias = 0.040 / Math.sqrt(zoom);
      this.sumR.fill(0); this.sumG.fill(0); this.sumB.fill(0);
      this.hits.fill(0); this.sparkle.fill(0); this.cellMat.fill(0);
      const sumR = this.sumR, sumG = this.sumG, sumB = this.sumB, hits = this.hits;
      const sparkle = this.sparkle, cellMat = this.cellMat;
      const KEY = C.KEY_LIGHT, RIM = C.RIM_LIGHT;
      const shadeTint = [C.PETAL_SHADOW[0] / 255 - 1, C.PETAL_SHADOW[1] / 255 - 1, C.PETAL_SHADOW[2] / 255 - 1];

      for (let i = 0; i < m; i++) {
        const cell = cellBuf[i], d = depthBuf[i];
        if (!(d <= near[cell] + bias)) continue;
        const id = idBuf[i];
        const px = posBuf[i * 3], py = posBuf[i * 3 + 1], pz = posBuf[i * 3 + 2];

        /* normal */
        let nx, ny, nz;
        if (id < this.fixed) {
          const a = this.nrm[id * 3], b = this.nrm[id * 3 + 1], c = this.nrm[id * 3 + 2];
          nx = a * turn[0][0] + b * turn[1][0] + c * turn[2][0];
          ny = a * turn[0][1] + b * turn[1][1] + c * turn[2][1];
          nz = a * turn[0][2] + b * turn[1][2] + c * turn[2][2];
        } else if (id < this.petalEnd) {
          const j = id - this.fixed;
          const lily = lil.lily[j];
          const key = lil.row[j] * span + lil.step[j];
          const sn = cSin[key], cs = cCos[key];
          const along = lil.tiltS[j], side = lil.tiltV[j];
          const radial = along * sn - cs, hgt = sn + along * cs;
          const cp = lil.cosPhi[j], sp = lil.sinPhi[j];
          const lx = radial * cp - side * sp, ly = hgt, lz = radial * sp + side * cp;
          const F = FT[lily];
          nx = lx * F[0][0] + ly * F[1][0] + lz * F[2][0];
          ny = lx * F[0][1] + ly * F[1][1] + lz * F[2][1];
          nz = lx * F[0][2] + ly * F[1][2] + lz * F[2][2];
          const nn = Math.max(Math.hypot(nx, ny, nz), 1e-9);
          nx /= nn; ny /= nn; nz /= nn;
        } else if (id < this.bouquet) {
          const j = id - this.petalEnd;
          const lily = (j / nStam) | 0, point = j % nStam;
          const a = lil.stamenNrm[point * 3], b = lil.stamenNrm[point * 3 + 1], c = lil.stamenNrm[point * 3 + 2];
          const F = FT[lily];
          nx = a * F[0][0] + b * F[1][0] + c * F[2][0];
          ny = a * F[0][1] + b * F[1][1] + c * F[2][1];
          nz = a * F[0][2] + b * F[1][2] + c * F[2][2];
        } else {
          const j = id - this.bouquet;
          nx = this.flyNrm[j * 3]; ny = this.flyNrm[j * 3 + 1]; nz = this.flyNrm[j * 3 + 2];
        }

        /* lighting */
        let vx = -px, vy = -py, vz = dist - pz;
        const vn = Math.max(Math.hypot(vx, vy, vz), 1e-9);
        vx /= vn; vy /= vn; vz /= vn;
        let facing = nx * vx + ny * vy + nz * vz;
        if (facing < 0) { nx = -nx; ny = -ny; nz = -nz; }
        const keyDot = nx * KEY[0] + ny * KEY[1] + nz * KEY[2];
        const diffuse = Math.max((keyDot + 0.35) / 1.35, 0.0);
        const rimDot = Math.max(nx * RIM[0] + ny * RIM[1] + nz * RIM[2], 0.0);
        const rim = rimDot * Math.pow(1.0 - Math.abs(facing), 2);
        let hx = KEY[0] + vx, hy = KEY[1] + vy, hz = KEY[2] + vz;
        const hn = Math.max(Math.hypot(hx, hy, hz), 1e-9);
        const mirror = Math.max((nx * hx + ny * hy + nz * hz) / hn, 0.0);
        const mat = this.material[id];
        const ambient = AMBIENT[mat];
        const light = ambient + (1.10 - ambient) * diffuse + 0.30 * rim;
        let r = this.color[id * 3] * light;
        let g = this.color[id * 3 + 1] * light;
        let b = this.color[id * 3 + 2] * light;
        if (mat === M.LILY || mat === M.DEW) {
          const shadow = clamp(1.05 - light, 0.0, 0.5) * 2.0;
          r *= 1.0 + shadow * shadeTint[0];
          g *= 1.0 + shadow * shadeTint[1];
          b *= 1.0 + shadow * shadeTint[2];
        }
        const spec = 255.0 * SHINE[mat] * Math.pow(mirror, 24);
        r += spec; g += spec; b += spec;

        if (forming && id < this.bouquet) {
          const fresh = Math.exp(-this.intro.ageOf(t, id) / C.INTRO_GLOW) * 0.7;
          r += (255 - r) * fresh; g += (244 - g) * fresh; b += (248 - b) * fresh;
        }

        sumR[cell] += r; sumG[cell] += g; sumB[cell] += b;
        hits[cell]++;
        if (mat === M.DEW) {
          const glint = smoothstep(0.90, 0.985, mirror);
          if (glint > 0.2 && glint > sparkle[cell]) sparkle[cell] = glint;
        }
        if (d === near[cell]) cellMat[cell] = mat;
      }

      /* ---- cells to colour ---- */
      const out = this.outColor, gridNear = this.gridNear;
      for (let i = 0; i < total; i++) gridNear[i] = isFinite(near[i]) ? near[i] : 99.0;
      const contact = this._contact(gridNear);
      for (let i = 0; i < total; i++) {
        const k = (hits[i] > 0 ? 1 / hits[i] : 1) * contact[i] * C.BRIGHTNESS;
        let r = sumR[i] * k, g = sumG[i] * k, b = sumB[i] * k;
        const sp = Math.min(sparkle[i], 1.0);
        if (sp > 0) { r += (255 - r) * sp; g += (255 - g) * sp; b += (255 - b) * sp; }
        out[i * 3] = r; out[i * 3 + 1] = g; out[i * 3 + 2] = b;
        if (sparkle[i] > 0.45) cellMat[i] = M.DEW;
      }
      this._closeGaps(gridNear, out, cellMat);
      for (let row = 0; row < rows; row++) {
        const fade = 1.0 - 0.92 * close * smoothstep(0.76, 0.93, (row + 0.5) / rows);
        if (fade === 1) continue;
        for (let col = 0; col < cols; col++) {
          const o = (row * cols + col) * 3;
          out[o] *= fade; out[o + 1] *= fade; out[o + 2] *= fade;
        }
      }
      for (let i = 0; i < total * 3; i++) out[i] = clamp(out[i], 0, 255);

      /* ---- intro dust ---- */
      let dots = null;
      if (forming) {
        const flying = this.intro.flying(t);
        const targets = this.dotTarget, tints = this.dotTint;
        for (let i = 0; i < flying.length; i++) {
          const id = this.intro.pick[flying[i][0]];
          let wx, wy, wz;
          if (id < this.fixed) {
            const px = this.pos[id * 3], py = this.pos[id * 3 + 1], pz = this.pos[id * 3 + 2];
            wx = px * turn[0][0] + py * turn[1][0] + pz * turn[2][0];
            wy = px * turn[0][1] + py * turn[1][1] + pz * turn[2][1];
            wz = px * turn[0][2] + py * turn[1][2] + pz * turn[2][2];
          } else if (id < this.petalEnd) {
            const j = id - this.fixed;
            const lily = lil.lily[j];
            const key = lil.row[j] * span + lil.step[j];
            const lift = lil.lift[j];
            const radial = cR[key] - lift * cCos[key];
            const hgt = cH[key] + lift * cSin[key];
            const across = lil.across[j] * (0.55 + 0.45 * bloom[lily]);
            const cp = lil.cosPhi[j], sp2 = lil.sinPhi[j], k = lil.size[lily];
            const lx = (radial * cp - across * sp2) * k, ly = hgt * k, lz = (radial * sp2 + across * cp) * k;
            const F = FT[lily], O = OT[lily];
            wx = lx * F[0][0] + ly * F[1][0] + lz * F[2][0] + O[0];
            wy = lx * F[0][1] + ly * F[1][1] + lz * F[2][1] + O[1];
            wz = lx * F[0][2] + ly * F[1][2] + lz * F[2][2] + O[2];
          } else {
            const j = id - this.petalEnd;
            const lily = (j / nStam) | 0, point = j % nStam;
            const grow = 0.35 + 0.65 * bloom[lily], k = lil.size[lily];
            const lx = lil.stamenPos[point * 3] * grow * grow * k;
            const ly = lil.stamenPos[point * 3 + 1] * grow * k;
            const lz = lil.stamenPos[point * 3 + 2] * grow * grow * k;
            const F = FT[lily], O = OT[lily];
            wx = lx * F[0][0] + ly * F[1][0] + lz * F[2][0] + O[0];
            wy = lx * F[0][1] + ly * F[1][1] + lz * F[2][1] + O[1];
            wz = lx * F[0][2] + ly * F[1][2] + lz * F[2][2] + O[2];
          }
          const depth = dist - wz, scale = focal * zoom / depth;
          targets[i * 2] = cxS + scale * (wx - panX);
          targets[i * 2 + 1] = cyS - scale * (wy - panY);
          const cr = this.color[id * 3], cg = this.color[id * 3 + 1], cb = this.color[id * 3 + 2];
          const peak = Math.max(cr, cg, cb, 1.0);
          const boost = Math.max(1.0, 185.0 / peak);
          tints[i * 3] = cr * boost; tints[i * 3 + 1] = cg * boost; tints[i * 3 + 2] = cb * boost;
        }
        dots = { flying, targets, tints };
      }

      let bloomMean = 0;
      for (let i = 0; i < nL; i++) bloomMean += bloom[i];
      bloomMean /= nL;
      return { color: out, material: cellMat, angle: yaw * 180 / Math.PI, bloom: bloomMean, dots, drawn: m };
    }

    _select(turn, zoom, panX, panY, forming) {
      const ranges = [];
      for (let i = 0; i < this.nChunks; i++) {
        const cx0 = this.chunkCenter[i * 3], cy0 = this.chunkCenter[i * 3 + 1], cz0 = this.chunkCenter[i * 3 + 2];
        const wx = cx0 * turn[0][0] + cy0 * turn[1][0] + cz0 * turn[2][0];
        const wy = cx0 * turn[0][1] + cy0 * turn[1][1] + cz0 * turn[2][1];
        const wz = cx0 * turn[0][2] + cy0 * turn[1][2] + cz0 * turn[2][2];
        const scale = this.focal * zoom / (C.CAMERA_DISTANCE - wz);
        const reach = this.chunkRadius[i] * scale * 1.15;
        if (!(Math.abs(scale * (wx - panX)) < this.cx + reach)) continue;
        if (!(Math.abs(scale * (wy - panY)) < this.cy + reach)) continue;
        const ax = this.chunkAxis[i * 3], ay = this.chunkAxis[i * 3 + 1], az = this.chunkAxis[i * 3 + 2];
        const az2 = ax * turn[0][2] + ay * turn[1][2] + az * turn[2][2];
        const paper = this.chunkPaper[i] === 1;
        if (!(az2 > this.chunkHidden[i] || (forming && paper))) continue;
        const grain = paper ? C.PAPER_GRAIN * C.PAPER_GRAIN : 1.0;
        const share = Math.min(1.0, 0.85 * this.detail * grain * Math.pow(zoom / C.CLOSEUP_ZOOM, 2));
        const take = Math.ceil(this.chunkCount[i] * share);
        ranges.push(this.chunkStart[i], this.chunkStart[i] + take);
      }
      return ranges;
    }

    _contact(near) {
      const rows = this.rows, cols = this.cols;
      const out = new Float32Array(rows * cols);
      for (let i = 0; i < rows; i++) {
        for (let j = 0; j < cols; j++) {
          const here = near[i * cols + j];
          let closest = Infinity;
          if (i > 0) closest = Math.min(closest, near[(i - 1) * cols + j]); else closest = Math.min(closest, 99.0);
          if (i < rows - 1) closest = Math.min(closest, near[(i + 1) * cols + j]); else closest = Math.min(closest, 99.0);
          if (j > 0) closest = Math.min(closest, near[i * cols + j - 1]); else closest = Math.min(closest, 99.0);
          if (j < cols - 1) closest = Math.min(closest, near[i * cols + j + 1]); else closest = Math.min(closest, 99.0);
          out[i * cols + j] = 1.0 - C.OUTLINE * smoothstep(0.10, 0.50, here - closest);
        }
      }
      return out;
    }

    _closeGaps(near, color, material) {
      const rows = this.rows, cols = this.cols;
      for (let pass = 0; pass < 2; pass++) {
        for (const axis of [1, 0]) {
          const dr = axis ? 0 : 1, dc = axis ? 1 : 0;
          const gaps = [];
          for (let i = 0; i < rows; i++) {
            for (let j = 0; j < cols; j++) {
              const bi = (i - dr + rows) % rows, bj = (j - dc + cols) % cols;
              const ai = (i + dr) % rows, aj = (j + dc) % cols;
              const before = near[bi * cols + bj], after = near[ai * cols + aj];
              const hi = Math.max(before, after);
              if (!(near[i * cols + j] > hi + 0.09)) continue;
              if (!(Math.abs(before - after) < 0.16)) continue;
              if (!(hi < 99.0)) continue;
              gaps.push(i * cols + j, bi * cols + bj, ai * cols + aj, hi);
            }
          }
          for (let g = 0; g < gaps.length; g += 4) {
            const here = gaps[g], b = gaps[g + 1], a = gaps[g + 2];
            color[here * 3] = 0.5 * (color[b * 3] + color[a * 3]);
            color[here * 3 + 1] = 0.5 * (color[b * 3 + 1] + color[a * 3 + 1]);
            color[here * 3 + 2] = 0.5 * (color[b * 3 + 2] + color[a * 3 + 2]);
            material[here] = material[b];
          }
          for (let g = 0; g < gaps.length; g += 4) near[gaps[g]] = gaps[g + 3];
        }
      }
    }
  }

  L.Scene = Scene;
})(window.LB);
