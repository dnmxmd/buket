# lily bouquet — browser port

A front-end port of `lily_bouquet.py`: a rotating lily bouquet with a blue morpho
butterfly, rendered as a cloud of ~250k shaded points that are folded into a grid of
source-code characters.

Open `index.html` in a browser. It runs from the file system, but a static server is
nicer (`python3 -m http.server`, then visit the port).

## What it does

4 seconds of dust flying in along the butterfly's entry path and settling into the
bouquet, then an 11 second loop: the camera orbits with an eased slow-down, the lilies
breathe, and one pass pushes in on lily #1 for a close-up.

## Controls

| key | action |
| --- | --- |
| `space` | play / pause |
| `r` | restart the loop |
| `s` | start / stop a WebM recording of the canvas |
| `p` | save the current frame as PNG |
| `h` | hide the side panel |
| `f` | fullscreen |

The resolution slider rebuilds the scene at a different canvas size — the character grid
and the point spacing are both derived from it, so lower values are much faster.

## Layout

| file | role |
| --- | --- |
| `js/config.js` | every tunable from the Python header, plus the material ids and token table |
| `js/core.js` | the numpy-shaped helpers: seeded RNG, vectors, frames, bezier/resample, sheet normals, the `Points` accumulator, `tube` |
| `js/build.js` | static geometry — wrapping paper, ribbon and bow, foliage, roses (with the occlusion pre-pass) |
| `js/lilies.js` | lilies stored as per-point parameters and re-swept each frame along the bloom curves |
| `js/butterfly.js` | the morpho's wings, flight path and flap, and the intro dust |
| `js/scene.js` | chunk culling, projection, per-cell depth buffer, shading, gap filling |
| `js/painter.js` | glyph atlas and the cell grid -> pixels composition, plus the HUD |
| `js/main.js` | sizing, the animation loop, keys, capture |

## Differences from the Python original

- **Video export** is a WebM capture of the live canvas (`s`) rather than an ffmpeg
  encode, since a browser has no ffmpeg. Frame-exact lossless export is the one thing
  the port cannot reproduce.
- **Randomness** uses a seeded mulberry32 generator, not numpy's PCG64. The structure,
  counts and distributions match, but the individual freckles, dew drops and leaf angles
  land in different places than the Python render.
- **Threads**: the Python version spreads shading over a thread pool. This runs on one
  thread and leans on the same adaptive `detail` fallback to hold the frame rate.
- Everything else — the camera, bloom curves, lighting model, material tokens, depth
  bias, gap closing, contact shading, close-up timing and the HUD — follows the source.
