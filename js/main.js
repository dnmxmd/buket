/* Wiring: sizing, the animation loop, keyboard controls and WebM capture. */
(function (L) {
  'use strict';
  const C = L.config;

  const stage = document.getElementById('stage');
  const loader = document.getElementById('loader');
  const loaderText = document.getElementById('loader-text');
  // the panel is commented out in index.html, so its elements may be missing
  const statusEl = document.getElementById('status') || document.createElement('div');
  const qualityEl = document.getElementById('quality');
  const qualityOut = document.getElementById('quality-value');

  let painter = null;
  let seconds = 0.0;
  let paused = false;
  let last = 0;
  let quality = qualityEl ? parseFloat(qualityEl.value) : 1;
  let recorder = null;
  let chunks = [];
  let rebuildTimer = 0;
  let frameMs = 0;

  function targetSize() {
    const vw = Math.max(window.innerWidth, 240);
    const vh = Math.max(window.innerHeight, 320);
    const fit = Math.min(vw * 0.96 / C.WIDTH, vh * 0.94 / C.HEIGHT) * quality;
    const width = Math.max(160, Math.round(C.WIDTH * fit / 2) * 2);
    const height = Math.max(284, Math.round(C.HEIGHT * fit / 2) * 2);
    return [width, height];
  }

  function build() {
    const [w, h] = targetSize();
    loader.classList.remove('hidden');
    loaderText.textContent = 'building geometry';
    /* let the loader paint before the blocking build */
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const started = performance.now();
      const next = new L.Painter(w, h, step => { loaderText.textContent = 'building ' + step; });
      if (painter && painter.canvas.parentNode) painter.canvas.remove();
      painter = next;
      stage.appendChild(painter.canvas);
      loader.classList.add('hidden');
      statusEl.textContent = painter.scene.n.toLocaleString('en-US') + ' points \u00b7 '
        + painter.scene.cols + '\u00d7' + painter.scene.rows + ' cells \u00b7 built in '
        + Math.round(performance.now() - started) + ' ms';
      last = 0;
    }));
  }

  function loop(now) {
    requestAnimationFrame(loop);
    if (!painter) return;
    if (!last) last = now;
    const dt = Math.max(0, Math.min((now - last) / 1000, 0.1));
    last = now;
    if (!paused) seconds += dt;
    const started = performance.now();
    painter.draw(seconds);
    const elapsed = (performance.now() - started) / 1000;
    frameMs = frameMs ? frameMs * 0.9 + elapsed * 1000 * 0.1 : elapsed * 1000;
    painter.scene.adapt(elapsed);
  }

  /* ---- controls ---- */
  function toggleRecording() {
    if (recorder) {
      recorder.stop();
      return;
    }
    if (!painter || typeof painter.canvas.captureStream !== 'function' || typeof MediaRecorder === 'undefined') {
      statusEl.textContent = 'recording is not supported in this browser';
      return;
    }
    const stream = painter.canvas.captureStream(C.FPS);
    const types = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
    const mime = types.find(t => MediaRecorder.isTypeSupported(t));
    recorder = new MediaRecorder(stream, mime ? { mimeType: mime, videoBitsPerSecond: 24000000 } : undefined);
    chunks = [];
    recorder.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
    recorder.onstop = () => {
      const blob = new Blob(chunks, { type: 'video/webm' });
      save(blob, 'lily_bouquet.webm');
      recorder = null;
      document.body.classList.remove('recording');
      statusEl.textContent = 'saved lily_bouquet.webm';
    };
    recorder.start();
    document.body.classList.add('recording');
    seconds = 0;
    statusEl.textContent = 'recording \u2014 press S again to stop and download';
  }

  function snapshot() {
    if (!painter) return;
    painter.canvas.toBlob(b => save(b, 'lily_bouquet.png'), 'image/png');
    statusEl.textContent = 'saved lily_bouquet.png';
  }

  function save(blob, name) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }

  window.addEventListener('keydown', e => {
    if (e.target.tagName === 'INPUT') return;
    const key = e.key.toLowerCase();
    if (key === ' ') { paused = !paused; e.preventDefault(); statusEl.textContent = paused ? 'paused' : 'playing'; }
    else if (key === 'r') { seconds = 0; statusEl.textContent = 'restarted'; }
    else if (key === 's') { toggleRecording(); }
    else if (key === 'p') { snapshot(); }
    else if (key === 'h') { document.body.classList.toggle('bare'); }
    else if (key === 'f') {
      if (document.fullscreenElement) document.exitFullscreen();
      else document.documentElement.requestFullscreen();
    }
  });

  if (qualityEl) {
    qualityEl.addEventListener('input', () => {
      quality = parseFloat(qualityEl.value);
      qualityOut.textContent = quality.toFixed(2) + '\u00d7';
      clearTimeout(rebuildTimer);
      rebuildTimer = setTimeout(build, 250);
    });
    qualityOut.textContent = quality.toFixed(2) + '\u00d7';
  }

  window.addEventListener('resize', () => {
    clearTimeout(rebuildTimer);
    rebuildTimer = setTimeout(() => {
      if (!painter) return;
      const [w, h] = targetSize();
      if (Math.abs(w - painter.width) > 8 || Math.abs(h - painter.height) > 8) build();
    }, 300);
  });

  document.querySelectorAll('[data-key]').forEach(el => {
    el.addEventListener('click', () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: el.dataset.key }));
    });
  });

  build();
  requestAnimationFrame(loop);
})(window.LB);
