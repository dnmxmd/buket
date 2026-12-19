/* Turns the cell grid into glyphs on a canvas. */
(function (L) {
  'use strict';
  const C = L.config, TAU = L.TAU;
  const U = L.util;

  class Painter {
    constructor(width, height, onProgress) {
      this.k = width / C.WIDTH;
      this.width = width; this.height = height;
      this.canvas = document.createElement('canvas');
      this.canvas.width = width; this.canvas.height = height;
      this.ctx = this.canvas.getContext('2d', { alpha: false });

      const size = Math.max(8, Math.round(C.CHAR_SIZE * this.k));
      this.fontSize = size;
      this.font = (C.BOLD ? 'bold ' : '') + size + 'px ' + C.FONT_STACK;
      const probe = document.createElement('canvas').getContext('2d');
      probe.font = this.font;
      const metrics = probe.measureText('0');
      this.cellW = Math.max(1, Math.round(metrics.width));
      this.cellH = Math.max(1, Math.round(size * C.LINE_HEIGHT));
      this.hudFont = Math.max(11, Math.round(C.HUD_SIZE * this.k)) + 'px ' + C.FONT_STACK;

      this.scene = new L.Scene(width, height, this.cellW, this.cellH, onProgress);
      this._buildAtlas(metrics);
      this.image = this.ctx.createImageData(width, height);
      const d = this.image.data;
      for (let i = 0; i < d.length; i += 4) {
        d[i] = C.BACKGROUND[0]; d[i + 1] = C.BACKGROUND[1]; d[i + 2] = C.BACKGROUND[2]; d[i + 3] = 255;
      }
    }

    _buildAtlas(metrics) {
      const chars = Array.from(new Set(L.TOKENS.flat().join(''))).sort();
      this.chars = chars;
      this.blank = chars.indexOf(' ');
      const cw = this.cellW, ch = this.cellH;
      const cell = document.createElement('canvas');
      cell.width = cw; cell.height = ch;
      const g = cell.getContext('2d', { willReadFrequently: true });
      g.font = this.font;
      g.textBaseline = 'alphabetic';
      g.fillStyle = '#fff';
      const asc = metrics.fontBoundingBoxAscent || this.fontSize * 0.8;
      const desc = metrics.fontBoundingBoxDescent || this.fontSize * 0.2;
      const baseline = (ch - (asc + desc)) / 2 + asc;
      this.atlas = [];
      for (const chr of chars) {
        g.clearRect(0, 0, cw, ch);
        g.fillText(chr, 0, baseline);
        const px = g.getImageData(0, 0, cw, ch).data;
        const glyph = new Uint8Array(cw * ch);
        for (let y = 0; y < ch; y++) {
          for (let x = 0; x < cw; x++) {
            const ink = px[(y * cw + x) * 4 + 3] / 255;
            glyph[x * ch + y] = Math.round(255 * (C.CELL_FILL + (1 - C.CELL_FILL) * ink));
          }
        }
        this.atlas.push(glyph);
      }
      const flat = L.TOKENS.flat();
      this.tokenLen = new Int32Array(flat.map(t => t.length));
      const widest = Math.max(...this.tokenLen);
      this.tokens = new Int32Array(flat.length * widest);
      this.tokenStride = widest;
      flat.forEach((text, i) => {
        for (let j = 0; j < text.length; j++) this.tokens[i * widest + j] = chars.indexOf(text[j]);
      });
    }

    draw(seconds) {
      const phase = TAU * U.pmod((seconds - C.INTRO_SECONDS) / C.LOOP_SECONDS, 1.0);
      const t = C.INTRO_SECONDS > 0 ? seconds / C.INTRO_SECONDS : 1.0;
      const frame = this.scene.render(phase, t);
      const { color, material } = frame;
      const rows = this.scene.rows, cols = this.scene.cols;
      const cw = this.cellW, ch = this.cellH, W = this.width, H = this.height;
      const data = this.image.data;
      const bg = C.BACKGROUND;
      const stride = this.tokenStride;
      let letters = 0;

      for (let row = 0; row < rows; row++) {
        const y0 = row * ch;
        if (y0 >= H) break;
        const rowOffset = 5 * row;
        for (let col = 0; col < cols; col++) {
          const x0 = col * cw;
          if (x0 >= W) break;
          const o = (row * cols + col) * 3;
          const r = color[o], gg = color[o + 1], b = color[o + 2];
          const light = r * 0.30 + gg * 0.59 + b * 0.11;
          let glyph;
          if (light < 6) {
            glyph = this.atlas[this.blank];
          } else {
            const token = material[row * cols + col] * 3 + (light > 52 ? 1 : 0) + (light > 118 ? 1 : 0);
            const len = this.tokenLen[token];
            const ci = this.tokens[token * stride + ((col + rowOffset) % len)];
            glyph = this.atlas[ci];
            if (ci !== this.blank) letters++;
          }
          const maxY = Math.min(ch, H - y0), maxX = Math.min(cw, W - x0);
          for (let gy = 0; gy < maxY; gy++) {
            let p = ((y0 + gy) * W + x0) * 4;
            for (let gx = 0; gx < maxX; gx++) {
              const ink = glyph[gx * ch + gy] / 255;
              const pr = r * ink, pg = gg * ink, pb = b * ink;
              data[p] = pr > bg[0] ? pr : bg[0];
              data[p + 1] = pg > bg[1] ? pg : bg[1];
              data[p + 2] = pb > bg[2] ? pb : bg[2];
              p += 4;
            }
          }
        }
      }

      if (frame.dots) {
        this.scene.intro.draw(this.image, W, H, frame.dots.flying, frame.dots.targets, frame.dots.tints);
      }
      this.ctx.putImageData(this.image, 0, 0);
      this._drawHud(frame.angle, frame.bloom, letters);
      return frame;
    }

    _drawHud(angle, bloom, letters) {
      const ctx = this.ctx;
      ctx.font = this.hudFont;
      ctx.textBaseline = 'alphabetic';
      const margin = Math.round(C.HUD_MARGIN * this.k);
      const line = Math.round(Math.max(11, Math.round(C.HUD_SIZE * this.k)) * 1.2 * 1.25);
      const deg = U.pmod(angle, 360).toFixed(2).padStart(6, '0');
      const lines = [
        [C.USERNAME, C.HUD_COLOR]
        // ['rotation ' + deg + '\u00b0   bloom ' + Math.round(bloom * 100).toString().padStart(3, ' ') + '%', C.HUD_DIM],
        // ['letters ' + letters.toLocaleString('en-US'), C.HUD_DIM]
      ];
      const top = this.height - margin - line * lines.length;
      lines.forEach(([text, col], i) => {
        ctx.fillStyle = col;
        ctx.fillText(text, margin, top + i * line + line * 0.78);
      });
    }
  }

  L.Painter = Painter;
})(window.LB);
