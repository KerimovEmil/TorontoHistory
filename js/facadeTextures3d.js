/**
 * Procedural Architectural Facade Texture Generator for TorontoHistory 3D.
 *
 * Synthesizes crisp 256x256 power-of-two RGBA building facade textures on offscreen
 * HTML5 canvases for 6 Toronto architectural eras in both Daylight and Night Skyline
 * (illuminated window) variants, registered with MapLibre GL via map.addImage().
 */

function seededRand(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function drawBrickTexture(ctx, { base, mortar, winBg, winFrame, sill, cols, rows, litChance, night, seed }) {
  const rand = seededRand(seed);
  const W = 256;
  const H = 256;

  // Base masonry wall
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, W, H);

  // Subtle horizontal masonry courses
  ctx.fillStyle = mortar;
  for (let y = 0; y < H; y += 8) {
    ctx.globalAlpha = 0.22;
    ctx.fillRect(0, y, W, 1);
  }
  // Subtle brick color variation
  for (let y = 0; y < H; y += 8) {
    for (let x = 0; x < W; x += 24) {
      const offset = (y / 8) % 2 === 0 ? 0 : 12;
      ctx.globalAlpha = 0.08 + rand() * 0.1;
      ctx.fillStyle = rand() > 0.5 ? "#000000" : "#ffffff";
      ctx.fillRect((x + offset) % W, y + 1, 22, 6);
    }
  }
  ctx.globalAlpha = 1;

  // Cornice / stringcourse bands between floors
  const cellW = W / cols;
  const cellH = H / rows;

  for (let r = 0; r < rows; r++) {
    const fy = r * cellH;
    // Stone belt course
    ctx.fillStyle = sill;
    ctx.globalAlpha = night ? 0.45 : 0.72;
    ctx.fillRect(0, fy, W, 3);
    ctx.globalAlpha = 1;

    for (let c = 0; c < cols; c++) {
      const fx = c * cellW;
      const winW = cellW * 0.48;
      const winH = cellH * 0.58;
      const wx = fx + (cellW - winW) / 2;
      const wy = fy + cellH * 0.22;

      // Stone lintel & sill
      ctx.fillStyle = sill;
      ctx.fillRect(wx - 2, wy - 4, winW + 4, 4);
      ctx.fillRect(wx - 2, wy + winH, winW + 4, 3);

      // Window opening
      const isLit = night && rand() < litChance;
      ctx.fillStyle = isLit ? (rand() > 0.35 ? "#ffd78a" : "#ffe8b3") : winBg;
      ctx.fillRect(wx, wy, winW, winH);

      // Subtle sky reflection on unlit daytime glass
      if (!night) {
        const grad = ctx.createLinearGradient(wx, wy, wx, wy + winH);
        grad.addColorStop(0, "rgba(180,210,230,0.28)");
        grad.addColorStop(1, "rgba(20,30,40,0.12)");
        ctx.fillStyle = grad;
        ctx.fillRect(wx + 1, wy + 1, winW - 2, winH - 2);
      }

      // Sash frame & mullions
      ctx.strokeStyle = winFrame;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(wx, wy, winW, winH);
      ctx.beginPath();
      ctx.moveTo(wx + winW / 2, wy);
      ctx.lineTo(wx + winW / 2, wy + winH);
      ctx.moveTo(wx, wy + winH * 0.48);
      ctx.lineTo(wx + winW, wy + winH * 0.48);
      ctx.stroke();
    }
  }
}

function drawStoneArtDecoTexture(ctx, { stone, pier, glass, spandrel, cols, rows, litChance, night, seed }) {
  const rand = seededRand(seed);
  const W = 256;
  const H = 256;

  ctx.fillStyle = stone;
  ctx.fillRect(0, 0, W, H);

  const cellW = W / cols;
  const cellH = H / rows;

  // Vertical Art Deco limestone piers
  for (let c = 0; c < cols; c++) {
    const fx = c * cellW;
    ctx.fillStyle = pier;
    ctx.fillRect(fx, 0, 7, H);
    ctx.fillStyle = night ? "rgba(0,0,0,0.35)" : "rgba(0,0,0,0.14)";
    ctx.fillRect(fx + 7, 0, 2, H);
  }

  for (let r = 0; r < rows; r++) {
    const fy = r * cellH;
    // Spandrel band
    ctx.fillStyle = spandrel;
    ctx.fillRect(0, fy, W, cellH * 0.28);

    for (let c = 0; c < cols; c++) {
      const fx = c * cellW;
      const wx = fx + 10;
      const wy = fy + cellH * 0.3;
      const winW = cellW - 14;
      const winH = cellH * 0.62;

      const isLit = night && rand() < litChance;
      ctx.fillStyle = isLit ? (rand() > 0.3 ? "#ffdfa0" : "#fff1c7") : glass;
      ctx.fillRect(wx, wy, winW, winH);

      if (!night) {
        ctx.fillStyle = "rgba(210,228,240,0.22)";
        ctx.fillRect(wx, wy, winW, winH * 0.4);
      }

      // Recessed center mullion
      ctx.fillStyle = spandrel;
      ctx.fillRect(wx + winW / 2 - 1, wy, 2, winH);
    }
  }
}

function drawCurtainWallTexture(ctx, { frame, glassA, glassB, slab, cols, rows, litChance, night, seed }) {
  const rand = seededRand(seed);
  const W = 256;
  const H = 256;

  // Glass base
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, glassA);
  bg.addColorStop(1, glassB);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  const cellW = W / cols;
  const cellH = H / rows;

  for (let r = 0; r < rows; r++) {
    const fy = r * cellH;
    const floorLitBias = night ? (rand() > 0.35 ? litChance : litChance * 0.25) : 0;

    for (let c = 0; c < cols; c++) {
      const fx = c * cellW;
      const isLit = night && rand() < floorLitBias;
      if (isLit) {
        ctx.fillStyle = rand() > 0.4 ? "rgba(255, 224, 152, 0.92)" : "rgba(210, 236, 255, 0.85)";
        ctx.fillRect(fx + 2, fy + 7, cellW - 4, cellH - 10);
      } else if (!night) {
        // Subtle sky/cloud reflection variance across glass panes
        ctx.fillStyle = rand() > 0.5 ? "rgba(255,255,255,0.12)" : "rgba(18,38,54,0.12)";
        ctx.fillRect(fx + 2, fy + 7, cellW - 4, cellH - 10);
      }
    }

    // Horizontal floor slab spandrel
    ctx.fillStyle = slab;
    ctx.fillRect(0, fy, W, 6);
    ctx.fillStyle = frame;
    ctx.fillRect(0, fy + 6, W, 1.5);
  }

  // Crisp vertical aluminum/steel mullions
  ctx.fillStyle = frame;
  for (let c = 0; c < cols; c++) {
    ctx.fillRect(c * cellW, 0, 2, H);
  }
}

function createCanvasImageData(drawFn, opts) {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  drawFn(ctx, opts);
  const imgData = ctx.getImageData(0, 0, 256, 256);
  return { width: 256, height: 256, data: new Uint8Array(imgData.data.buffer) };
}

export function registerFacadeTextures(map) {
  const specs = [
    // Pre-1860 Georgian Brick & Stone
    {
      id: "facade_pre1860_day",
      fn: drawBrickTexture,
      opts: { base: "#a36148", mortar: "#d9ccb8", winBg: "#2a353d", winFrame: "#e8dfd0", sill: "#cfc1aa", cols: 4, rows: 4, litChance: 0, night: false, seed: 101 },
    },
    {
      id: "facade_pre1860_night",
      fn: drawBrickTexture,
      opts: { base: "#472c22", mortar: "#5c4a3e", winBg: "#141c24", winFrame: "#786e60", sill: "#5c5246", cols: 4, rows: 4, litChance: 0.42, night: true, seed: 101 },
    },
    // 1860–1914 Victorian Red & Buff Brick
    {
      id: "facade_victorian_day",
      fn: drawBrickTexture,
      opts: { base: "#9e4933", mortar: "#cbbca7", winBg: "#243038", winFrame: "#dfd4c3", sill: "#cbbca2", cols: 5, rows: 4, litChance: 0, night: false, seed: 202 },
    },
    {
      id: "facade_victorian_night",
      fn: drawBrickTexture,
      opts: { base: "#422018", mortar: "#544138", winBg: "#131b24", winFrame: "#6b5f52", sill: "#574b40", cols: 5, rows: 4, litChance: 0.48, night: true, seed: 202 },
    },
    // 1915–1945 Interwar Limestone & Art Deco
    {
      id: "facade_interwar_day",
      fn: drawStoneArtDecoTexture,
      opts: { stone: "#cfc4ae", pier: "#dcd2be", glass: "#2f414d", spandrel: "#8c816f", cols: 5, rows: 5, litChance: 0, night: false, seed: 303 },
    },
    {
      id: "facade_interwar_night",
      fn: drawStoneArtDecoTexture,
      opts: { stone: "#544f46", pier: "#615b50", glass: "#15202b", spandrel: "#3b362f", cols: 5, rows: 5, litChance: 0.52, night: true, seed: 303 },
    },
    // 1946–1975 Postwar Concrete & Miesian Modern
    {
      id: "facade_postwar_day",
      fn: drawCurtainWallTexture,
      opts: { frame: "#424a52", glassA: "#5b6d78", glassB: "#43535e", slab: "#9a968e", cols: 6, rows: 6, litChance: 0, night: false, seed: 404 },
    },
    {
      id: "facade_postwar_night",
      fn: drawCurtainWallTexture,
      opts: { frame: "#1c2229", glassA: "#16212c", glassB: "#101820", slab: "#363a40", cols: 6, rows: 6, litChance: 0.58, night: true, seed: 404 },
    },
    // 1976–2000 Late 20th c. Granite & Tinted Glass
    {
      id: "facade_late20c_day",
      fn: drawCurtainWallTexture,
      opts: { frame: "#5e5754", glassA: "#4a6170", glassB: "#384d5c", slab: "#8f847d", cols: 6, rows: 6, litChance: 0, night: false, seed: 505 },
    },
    {
      id: "facade_late20c_night",
      fn: drawCurtainWallTexture,
      opts: { frame: "#242121", glassA: "#15202b", glassB: "#101822", slab: "#3d3735", cols: 6, rows: 6, litChance: 0.62, night: true, seed: 505 },
    },
    // 2001–2025 Contemporary Toronto Blue-Green Glass Curtain Wall
    {
      id: "facade_modern_day",
      fn: drawCurtainWallTexture,
      opts: { frame: "#9eb3bf", glassA: "#6b9ab0", glassB: "#4b798f", slab: "#526875", cols: 7, rows: 7, litChance: 0, night: false, seed: 606 },
    },
    {
      id: "facade_modern_night",
      fn: drawCurtainWallTexture,
      opts: { frame: "#263642", glassA: "#162736", glassB: "#111f2b", slab: "#1f2e3b", cols: 7, rows: 7, litChance: 0.66, night: true, seed: 606 },
    },
  ];

  specs.forEach(({ id, fn, opts }) => {
    if (!map.hasImage(id)) {
      map.addImage(id, createCanvasImageData(fn, opts), { pixelRatio: 2 });
    }
  });
}

export const DAY_PATTERN_EXPR = [
  "step",
  ["get", "start_year"],
  "facade_pre1860_day",
  1860, "facade_victorian_day",
  1915, "facade_interwar_day",
  1946, "facade_postwar_day",
  1976, "facade_late20c_day",
  2001, "facade_modern_day",
];

export const NIGHT_PATTERN_EXPR = [
  "step",
  ["get", "start_year"],
  "facade_pre1860_night",
  1860, "facade_victorian_night",
  1915, "facade_interwar_night",
  1946, "facade_postwar_night",
  1976, "facade_late20c_night",
  2001, "facade_modern_night",
];

export const REALISTIC_ROOF_COLOR_EXPR = [
  "step",
  ["get", "start_year"],
  "#4c4944", // Pre-1860 dark slate
  1860, "#4c7264", // 1860–1914 oxidized copper / slate
  1915, "#6b6862", // 1915–1945 limestone / tar roof
  1946, "#7b7e80", // 1946–1975 gravel concrete
  1976, "#565e66", // 1976–2000 dark metallic roof
  2001, "#3f5969", // 2001–Present glass mechanical penthouse
];

export const REALISTIC_LEGEND = [
  { color: "#9e4933", label: "Georgian & Victorian Brick (<1915)" },
  { color: "#cfc4ae", label: "Interwar Limestone & Art Deco" },
  { color: "#5b6d78", label: "Postwar Concrete & Miesian Steel" },
  { color: "#6b9ab0", label: "21st-Century Glass Curtain Wall" },
  { color: "#4c7264", label: "Sculpted 3D Iconic Landmarks (9)" },
];
