/* Port of lily_bouquet.py -- tunables (1:1 with the Python constants). */
window.LB = window.LB || {};
(function (L) {
  'use strict';

  const C = L.config = {
    WIDTH: 1080, HEIGHT: 1920,
    FPS: 30,
    LOOP_SECONDS: 11.0,
    START_ANGLE: 30.0,
    BACKGROUND: [6, 6, 12],
    SEED: 4,

    INTRO_SECONDS: 4.0,
    INTRO_FLIGHT: 0.22,
    INTRO_DOTS: 40000,
    INTRO_DOT_SIZE: 2.6,
    INTRO_TURNS: 1.3,
    INTRO_GLOW: 0.14,
    BLOOM_START: 0.52, BLOOM_END: 1.0,

    LILY_RINGS: [[3, 27.0, 30.0], [6, 70.0, 0.0]],
    LILY_LENGTH: 1.22,
    PETAL_WIDTH: 0.33,
    SEPAL_WIDTH: 0.22,
    DEW_PER_PETAL: 4,
    ROSE_SIZE: 0.43,
    ROSE_CREAM_RATIO: 0.40,
    LEAF_COUNT: 26,
    BREATH: 0.05,

    BUTTERFLY: true,
    BUTTERFLY_COUNT: 5,
    BUTTERFLY_SPAN: 1.35,
    BUTTERFLY_FLAPS: 30,

    CLOSEUP_LILY: 1,
    CLOSEUP_ZOOM: 2.3,
    CLOSEUP_TIMES: [0.16, 0.42, 0.62, 0.88],
    CLOSEUP_SLOWDOWN: 0.62,

    CAMERA_TILT: 30.0,
    CAMERA_DISTANCE: 17.0,
    VIEW_WIDTH: 6.7,
    CENTER_HEIGHT: 1.05,

    CHAR_SIZE: 10,
    LINE_HEIGHT: 0.95,
    BOLD: true,
    CELL_FILL: 0.56,
    BRIGHTNESS: 1.22,
    OUTLINE: 0.55,
    PREVIEW_DETAIL: 0.45,

    LILY_WHITE: [238, 240, 255], LILY_PINK: [140, 122, 248], LILY_DEEP: [74, 26, 176],
    LILY_SPOT: [36, 8, 92], LILY_THROAT: [150, 214, 212],
    PETAL_SHADOW: [146, 136, 232],
    FILAMENT_COLOR: [214, 220, 244], ANTHER_COLOR: [164, 60, 16], STIGMA_COLOR: [122, 92, 186],
    ROSE_PINK: [150, 170, 230], ROSE_PINK_DARK: [38, 52, 112],
    ROSE_CREAM: [214, 232, 238], ROSE_CREAM_DARK: [62, 92, 112],
    LEAF_LIGHT: [104, 158, 74], LEAF_DARK: [16, 46, 26],
    PAPER_LIGHT: [150, 166, 210], PAPER_DARK: [48, 56, 92],
    RIBBON_LIGHT: [255, 236, 226], RIBBON_DARK: [176, 120, 124],
    MORPHO_LIGHT: [120, 222, 255], MORPHO_BLUE: [26, 120, 246], MORPHO_EDGE: [22, 34, 84],
    DUST_COLOR: [150, 226, 255],

    USERNAME: 'dimash.dev',
    HUD_SIZE: 25,
    HUD_MARGIN: 56,
    HUD_COLOR: 'rgb(190,190,190)',
    HUD_DIM: 'rgb(130,130,130)',
    FONT_STACK: '"JetBrains Mono","Cascadia Mono",Consolas,"DejaVu Sans Mono",Menlo,"Courier New",monospace',

    PAPER_GRAIN: 1.5
  };

  /* material ids */
  L.M = {
    EMPTY: 0, LILY: 1, STAMEN: 2, ROSE: 3, LEAF: 4,
    PAPER: 5, RIBBON: 6, WING: 7, DEW: 8
  };

  L.TOKENS = [
    [' ', ' ', ' '],
    ['~;', 'lily()', 'bloom{}lily()'],
    ['i;', 'ij', '01'],
    ['(;)', 'rose()', 'rose(){}'],
    [';,', 'leaf;', 'leaf()'],
    [':;', 'wrap=', 'paper[]='],
    ['=-', 'bow()', 'ribbon[]'],
    ['\\/', 'fly()', 'morpho{}'],
    ['o', 'o', '@']
  ];

  L.TAU = Math.PI * 2;
  L.GOLDEN = Math.PI * (3 - Math.sqrt(5));
  L.DOME_CENTER = [0.0, -0.45, 0.0];
  C.KEY_LIGHT = (function (v) {
    const n = Math.hypot(v[0], v[1], v[2]); return [v[0] / n, v[1] / n, v[2] / n];
  })([-0.50, 0.68, 0.54]);
  C.RIM_LIGHT = (function (v) {
    const n = Math.hypot(v[0], v[1], v[2]); return [v[0] / n, v[1] / n, v[2] / n];
  })([0.80, 0.35, 0.10]);
})(window.LB);
