(() => {
  "use strict";

  const canvas = document.getElementById("ascii-canvas");
  const ctx = canvas.getContext("2d", { alpha: false });
  const stageFrame = document.getElementById("stage-frame");
  const gridReadout = document.getElementById("grid-readout");
  const zoneReadout = document.getElementById("zone-readout");
  const hintBadge = document.getElementById("hint-badge");

  const btnPlay = document.getElementById("btn-play");
  const playIcon = document.getElementById("play-icon");
  const playLabel = document.getElementById("play-label");
  const btnGust = document.getElementById("btn-gust");
  const btnCopy = document.getElementById("btn-copy");
  const copyLabel = document.getElementById("copy-label");
  const windSlider = document.getElementById("wind-slider");
  const densitySlider = document.getElementById("density-slider");
  const themeChips = Array.from(document.querySelectorAll("[data-theme]"));
  // interactive engine
  const modeChips = Array.from(document.querySelectorAll("[data-mode]"));

  // High-detail tonal ramps tailored for Helianthus (sunflowers)
  const PETAL_RAMP = " .'`^\",:;!~+-=*#%@";
  const SEED_RAMP = " .,:;oO0@#%&*";
  const STEM_RAMP = " .,:;/|\\v*#%";
  const BOKEH_RAMP = "  .·,:;°o";
  const EDGE_CHARS = ["-", "\\", "|", "/"];
  const MOTE_CHARS = ["·", "*", "+", "°", "✦"];

  const state = {
    imgWidth: 0,
    imgHeight: 0,
    pixels: null,
    lumBuf: null,
    cols: 0,
    rows: 0,
    cellW: 8,
    cellH: 14,
    offsetX: 0,
    offsetY: 0,
    dpr: 1,
    cells: [],
    motes: [],
    ripples: [],
    gustWave: -1,
    theme: "botanical",
    mode: "breeze",
    windScale: 1,
    densityScale: parseFloat(densitySlider.value) || 1.2,
    playing: !window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    time: 0,
    lastTs: 0,
    lastRippleSpawn: 0,
    pointer: { active: false, x: 0, y: 0, vx: 0, vy: 0 },
  };

  function clamp(val, min, max) {
    return val < min ? min : val > max ? max : val;
  }

  function loadSourceImage() {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        const off = document.createElement("canvas");
        off.width = img.width;
        off.height = img.height;
        const octx = off.getContext("2d");
        octx.drawImage(img, 0, 0);
        const data = octx.getImageData(0, 0, img.width, img.height).data;

        const total = img.width * img.height;
        const lumBuf = new Float32Array(total);
        for (let i = 0; i < total; i++) {
          const idx = i * 4;
          lumBuf[i] =
            (0.2126 * data[idx] + 0.7152 * data[idx + 1] + 0.0722 * data[idx + 2]) / 255;
        }

        state.imgWidth = img.width;
        state.imgHeight = img.height;
        state.pixels = data;
        state.lumBuf = lumBuf;
        resolve();
      };
      img.onerror = reject;
      img.src = window.FLOWER_IMAGE_DATA;
    });
  }

  function classifyPixel(r, g, b, lum) {
    // Golden-yellow sunflower ray petals
    if (r > 125 && g > 78 && r > b * 1.42 && g > b * 1.2) {
      return "petal";
    }
    // Dark brown Fibonacci seed center & golden-brown floret rim
    if (r >= g && r > b * 1.16 && r < 145 && lum < 0.44) {
      return "seed";
    }
    // Green stems, calyx, and serrated leaves
    if (g > r * 1.03 && g > b * 1.08 && g > 38) {
      return "stem";
    }
    return "bokeh";
  }

  function sampleEdge(px, py) {
    const { lumBuf, imgWidth, imgHeight } = state;
    const x0 = Math.max(0, px - 1);
    const x1 = Math.min(imgWidth - 1, px + 1);
    const y0 = Math.max(0, py - 1);
    const y1 = Math.min(imgHeight - 1, py + 1);

    const gx = lumBuf[py * imgWidth + x1] - lumBuf[py * imgWidth + x0];
    const gy = lumBuf[y1 * imgWidth + px] - lumBuf[y0 * imgWidth + px];
    const mag = Math.hypot(gx, gy);
    const angle = Math.atan2(gy, gx);
    const tangent = angle + Math.PI / 2;
    const sector = Math.round(((tangent % Math.PI) + Math.PI) % Math.PI / (Math.PI / 4)) % 4;
    return { mag, edgeChar: EDGE_CHARS[sector] };
  }

  function buildGrid() {
    if (!state.pixels) return;

    const rect = stageFrame.getBoundingClientRect();
    const width = Math.max(240, rect.width);
    const height = Math.max(200, rect.height);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    state.dpr = dpr;

    const imgAspect = state.imgWidth / state.imgHeight;
    const padX = Math.max(10, width * 0.025);
    const padY = Math.max(10, height * 0.03);
    const availW = width - padX * 2;
    const availH = height - padY * 2;

    let drawW = availW;
    let drawH = drawW / imgAspect;
    if (drawH > availH) {
      drawH = availH;
      drawW = drawH * imgAspect;
    }

    const baseCellW = clamp(drawW / 145, 4.2, 8.8) / state.densityScale;
    const charAspect = 0.56;
    const cellW = clamp(baseCellW, 3.4, 12);
    const cellH = cellW / charAspect;

    const cols = Math.max(32, Math.floor(drawW / cellW));
    const rows = Math.max(18, Math.floor(drawH / cellH));

    state.cols = cols;
    state.rows = rows;
    state.cellW = drawW / cols;
    state.cellH = drawH / rows;
    state.offsetX = (width - drawW) * 0.5;
    state.offsetY = (height - drawH) * 0.5;

    gridReadout.textContent = `${cols} × ${rows}`;

    const cells = new Array(cols * rows);
    const { pixels, imgWidth, imgHeight } = state;

    for (let row = 0; row < rows; row++) {
      const ny = (row + 0.5) / rows;
      const py = Math.min(imgHeight - 1, Math.floor(ny * imgHeight));

      for (let col = 0; col < cols; col++) {
        const nx = (col + 0.5) / cols;
        const px = Math.min(imgWidth - 1, Math.floor(nx * imgWidth));
        const idx = (py * imgWidth + px) * 4;

        let r = pixels[idx];
        let g = pixels[idx + 1];
        let b = pixels[idx + 2];

        const lum = state.lumBuf[py * imgWidth + px];
        const kind = classifyPixel(r, g, b, lum);
        const { mag: edgeMag, edgeChar } = sampleEdge(px, py);

        let normLum = lum;
        if (kind === "petal") {
          normLum = clamp(Math.pow(lum, 0.88) * 1.15, 0.18, 1);
          r = clamp(Math.round(r * 1.06), 0, 255);
          g = clamp(Math.round(g * 1.03), 0, 255);
        } else if (kind === "seed") {
          // Preserve Fibonacci seed spiral texture in dark brown disc
          normLum = clamp(0.24 + lum * 1.45, 0.2, 0.96);
          r = clamp(Math.round(r * 1.25 + 18), 0, 255);
          g = clamp(Math.round(g * 1.12 + 10), 0, 255);
          b = clamp(Math.round(b * 0.95 + 4), 0, 255);
        } else if (kind === "stem") {
          normLum = clamp(lum * 1.08, 0.08, 0.94);
          g = clamp(Math.round(g * 1.06), 0, 255);
        } else {
          normLum = clamp(lum * 0.54, 0.02, 0.64);
          r = Math.round(r * 0.66);
          g = Math.round(g * 0.72);
          b = Math.round(b * 0.64);
        }

        cells[row * cols + col] = {
          nx,
          ny,
          r,
          g,
          b,
          lum: normLum,
          kind,
          edgeMag,
          edgeChar,
          phase: nx * 7.3 + ny * 5.1,
        };
      }
    }

    state.cells = cells;
  }

  function pickGlyph(cell, lumOffset) {
    if ((cell.kind === "petal" || cell.kind === "stem") && cell.edgeMag > 0.16 && lumOffset > -0.1) {
      return cell.edgeChar;
    }
    const l = clamp(cell.lum + lumOffset, 0, 1);
    const ramp =
      cell.kind === "petal"
        ? PETAL_RAMP
        : cell.kind === "seed"
          ? SEED_RAMP
          : cell.kind === "stem"
            ? STEM_RAMP
            : BOKEH_RAMP;
    const index = Math.min(ramp.length - 1, Math.floor(l * (ramp.length - 1)));
    return ramp[index];
  }

  function resolveColor(cell, lumOffset, spotlightScale) {
    const boost = (1 + lumOffset * 0.95) * spotlightScale;
    if (state.theme === "botanical") {
      const r = clamp(Math.round(cell.r * boost), 8, 255);
      const g = clamp(Math.round(cell.g * boost), 8, 255);
      const b = clamp(Math.round(cell.b * boost), 8, 255);
      return `rgb(${r},${g},${b})`;
    }

    const l = clamp((cell.lum + lumOffset * 0.6) * spotlightScale, 0.04, 1);
    if (state.theme === "amber") {
      const r = Math.round(52 + l * 203);
      const g = Math.round(32 + l * 166);
      const b = Math.round(8 + l * 68);
      return `rgb(${r},${g},${b})`;
    }

    if (state.theme === "neon") {
      if (cell.kind === "petal") {
        const r = Math.round(180 + l * 75);
        const g = Math.round(40 + l * 175);
        const b = Math.round(90 + l * 120);
        return `rgb(${r},${g},${b})`;
      }
      if (cell.kind === "seed") {
        const r = Math.round(135 + l * 115);
        const g = Math.round(25 + l * 65);
        const b = Math.round(175 + l * 80);
        return `rgb(${r},${g},${b})`;
      }
      if (cell.kind === "stem") {
        const r = Math.round(10 + l * 38);
        const g = Math.round(130 + l * 125);
        const b = Math.round(145 + l * 110);
        return `rgb(${r},${g},${b})`;
      }
      const r = Math.round(18 + l * 42);
      const g = Math.round(20 + l * 65);
      const b = Math.round(48 + l * 105);
      return `rgb(${r},${g},${b})`;
    }

    // Phosphor green
    const r = Math.round(12 + l * 128);
    const g = Math.round(52 + l * 203);
    const b = Math.round(24 + l * 136);
    return `rgb(${r},${g},${b})`;
  }

  function spawnMote(x, y, vx, vy, burst = false) {
    if (state.motes.length > 90) return;
    const speed = burst ? 65 : 22;
    const angle = Math.random() * Math.PI * 2;
    state.motes.push({
      x,
      y,
      vx: vx * 0.22 + Math.cos(angle) * speed * Math.random(),
      vy: vy * 0.14 + Math.sin(angle) * speed * Math.random() - (burst ? 18 : 14),
      life: 1,
      char: MOTE_CHARS[Math.floor(Math.random() * MOTE_CHARS.length)],
    });
  }

  function triggerRipple(x, y, strength = 1) {
    if (state.ripples.length > 8) state.ripples.shift();
    state.ripples.push({
      x,
      y,
      radius: 4,
      maxRadius: (Math.max(canvas.width, canvas.height) / state.dpr) * 0.55,
      strength,
      life: 1,
    });
  }

  function triggerGust() {
    state.gustWave = 0;
    hintBadge.classList.add("is-hidden");
  }

  function updateZoneReadout(x, y) {
    const { cols, rows, cells, cellW, cellH, offsetX, offsetY } = state;
    if (!cols || !rows) return;
    const col = Math.floor((x - offsetX) / cellW);
    const row = Math.floor((y - offsetY) / cellH);
    if (col < 0 || col >= cols || row < 0 || row >= rows) {
      zoneReadout.textContent = "Sunlit Garden";
      return;
    }
    const cell = cells[row * cols + col];
    if (cell.kind === "petal") {
      zoneReadout.textContent = "Petal • Helianthus";
    } else if (cell.kind === "seed") {
      zoneReadout.textContent = "Seed Disc • Fibonacci";
    } else if (cell.kind === "stem") {
      zoneReadout.textContent = "Stem & Foliage";
    } else {
      zoneReadout.textContent = "Sunlit Bokeh";
    }
  }

  function renderFrame(dt) {
    const { cols, rows, cells, cellW, cellH, offsetX, offsetY, dpr, time } = state;
    if (!cols || !rows) return;

    const width = canvas.width / dpr;
    const height = canvas.height / dpr;

    ctx.save();
    ctx.scale(dpr, dpr);

    ctx.fillStyle = "#080705";
    ctx.fillRect(0, 0, width, height);

    const fontSize = Math.max(6, Math.round(cellH * 0.96));
    ctx.font = `600 ${fontSize}px "JetBrains Mono", ui-monospace, monospace`;
    ctx.textBaseline = "middle";
    ctx.textAlign = "center";

    const wind = state.windScale;
    const ptr = state.pointer;
    const spotlightRadius = Math.min(width, height) * 0.28;

    let gustActive = false;
    if (state.gustWave >= 0) {
      state.gustWave += dt * 0.85;
      if (state.gustWave > 1.35) {
        state.gustWave = -1;
      } else {
        gustActive = true;
      }
    }

    for (let i = state.ripples.length - 1; i >= 0; i--) {
      const rp = state.ripples[i];
      rp.radius += dt * 260;
      rp.life = 1 - rp.radius / rp.maxRadius;
      if (rp.life <= 0) {
        state.ripples.splice(i, 1);
      }
    }

    for (let row = 0; row < rows; row++) {
      const baseY = offsetY + (row + 0.5) * cellH;
      const ny = (row + 0.5) / rows;
      const heightFactor = Math.pow(1 - ny * 0.85, 1.3);

      for (let col = 0; col < cols; col++) {
        const cell = cells[row * cols + col];
        const baseX = offsetX + (col + 0.5) * cellW;

        let swayX = 0;
        let swayY = 0;
        let lumOffset = 0;
        let spotlightScale = 1;

        if (cell.kind === "petal" || cell.kind === "seed" || cell.kind === "stem") {
          const wave =
            Math.sin(time * 1.45 + cell.ny * 3.1 + cell.nx * 1.6) * 0.65 +
            Math.sin(time * 2.6 + cell.phase * 0.4) * 0.35;
          swayX = wave * heightFactor * cellW * 0.95 * wind;
          swayY = Math.cos(time * 1.2 + cell.nx * 3.0) * heightFactor * cellH * 0.2 * wind;

          if (cell.kind === "petal" || cell.kind === "seed") {
            lumOffset = Math.sin(time * 2.2 + cell.phase) * 0.08 * Math.max(0.35, wind);
          }
        } else {
          swayX = Math.sin(time * 0.55 + cell.phase) * cellW * 0.25 * wind;
          lumOffset = Math.sin(time * 1.1 + cell.phase * 1.3) * 0.05;
        }

        if (gustActive) {
          const distToGust = Math.abs(cell.nx - state.gustWave);
          if (distToGust < 0.18) {
            const gStrength = Math.cos((distToGust / 0.18) * (Math.PI / 2));
            swayX += gStrength * heightFactor * cellW * 3.2;
            lumOffset += gStrength * 0.16;
          }
        }

        for (let i = 0; i < state.ripples.length; i++) {
          const rp = state.ripples[i];
          const dx = baseX - rp.x;
          const dy = baseY - rp.y;
          const dist = Math.hypot(dx, dy) || 1;
          const ringDist = Math.abs(dist - rp.radius);
          if (ringDist < 34) {
            const waveAmt = (1 - ringDist / 34) * rp.life * rp.strength;
            swayX += (dx / dist) * waveAmt * 14;
            swayY += (dy / dist) * waveAmt * 10;
            lumOffset += waveAmt * 0.35;
          }
        }

        if (ptr.active) {
          const dx = baseX - ptr.x;
          const dy = baseY - ptr.y;
          const distSq = dx * dx + dy * dy;

          if (state.mode === "spotlight") {
            const dist = Math.sqrt(distSq);
            const t = clamp(1 - dist / spotlightRadius, 0, 1);
            spotlightScale = 0.22 + t * 1.15;
            lumOffset += t * 0.22;
          } else if (distSq < spotlightRadius * spotlightRadius * 0.72) {
            const dist = Math.sqrt(distSq) || 1;
            const falloff = 1 - dist / (spotlightRadius * 0.85);
            const push = falloff * falloff * 18;
            swayX += (dx / dist) * push + ptr.vx * falloff * 0.25;
            swayY += (dy / dist) * push * 0.5 + ptr.vy * falloff * 0.14;
            if (cell.kind === "petal" || cell.kind === "seed") {
              lumOffset += falloff * 0.24;
            }
          }
        } else if (state.mode === "spotlight") {
          spotlightScale = 0.52;
        }

        const ch = pickGlyph(cell, lumOffset);
        if (ch === " ") continue;

        ctx.fillStyle = resolveColor(cell, lumOffset, spotlightScale);
        ctx.fillText(ch, baseX + swayX, baseY + swayY);
      }
    }

    for (let i = state.motes.length - 1; i >= 0; i--) {
      const m = state.motes[i];
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      m.vx += Math.sin(time * 3 + i) * 8 * dt;
      m.life -= dt * 0.7;
      if (m.life <= 0) {
        state.motes.splice(i, 1);
        continue;
      }
      ctx.fillStyle =
        state.theme === "phosphor"
          ? `rgba(187, 247, 208, ${m.life.toFixed(2)})`
          : state.theme === "neon"
            ? `rgba(103, 232, 249, ${m.life.toFixed(2)})`
            : `rgba(253, 224, 71, ${m.life.toFixed(2)})`;
      ctx.fillText(m.char, m.x, m.y);
    }

    ptr.vx *= 0.88;
    ptr.vy *= 0.88;

    ctx.restore();
  }

  function tick(ts) {
    if (!state.lastTs) state.lastTs = ts;
    const dt = Math.min(0.05, (ts - state.lastTs) / 1000);
    state.lastTs = ts;

    if (state.playing) {
      state.time += dt;
    }

    renderFrame(dt);
    requestAnimationFrame(tick);
  }

  function syncPlayButton() {
    btnPlay.setAttribute("aria-pressed", String(state.playing));
    playIcon.textContent = state.playing ? "❚❚" : "▶";
    playLabel.textContent = state.playing ? "Pause" : "Play";
  }

  function copyAsciiToClipboard() {
    const { cols, rows, cells } = state;
    if (!cols || !rows) return;

    const lines = [];
    for (let r = 0; r < rows; r++) {
      let line = "";
      for (let c = 0; c < cols; c++) {
        line += pickGlyph(cells[r * cols + c], 0);
      }
      lines.push(line);
    }

    navigator.clipboard.writeText(lines.join("\n")).then(() => {
      copyLabel.textContent = "Copied!";
      setTimeout(() => {
        copyLabel.textContent = "Copy";
      }, 1600);
    });
  }

  function setTheme(theme) {
    state.theme = theme;
    themeChips.forEach((c) => c.classList.toggle("is-active", c.dataset.theme === theme));
  }

  function bindEvents() {
    const ro = new ResizeObserver(() => buildGrid());
    ro.observe(stageFrame);

    btnPlay.addEventListener("click", () => {
      state.playing = !state.playing;
      syncPlayButton();
    });

    btnGust.addEventListener("click", triggerGust);
    btnCopy.addEventListener("click", copyAsciiToClipboard);

    themeChips.forEach((chip) => {
      chip.addEventListener("click", () => setTheme(chip.dataset.theme));
    });

    modeChips.forEach((chip) => {
      chip.addEventListener("click", () => {
        state.mode = chip.dataset.mode;
        modeChips.forEach((c) => c.classList.toggle("is-active", c === chip));
      });
    });

    windSlider.addEventListener("input", (e) => {
      state.windScale = parseFloat(e.target.value);
    });

    densitySlider.addEventListener("input", (e) => {
      state.densityScale = parseFloat(e.target.value);
      buildGrid();
    });

    const updatePointer = (clientX, clientY, isTap = false) => {
      const rect = canvas.getBoundingClientRect();
      const x = clientX - rect.left;
      const y = clientY - rect.top;

      if (state.pointer.active) {
        state.pointer.vx = clamp(x - state.pointer.x, -44, 44);
        state.pointer.vy = clamp(y - state.pointer.y, -44, 44);
        const speed = Math.hypot(state.pointer.vx, state.pointer.vy);
        if (speed > 4 && Math.random() < 0.5) {
          spawnMote(x, y, state.pointer.vx, state.pointer.vy, false);
        }
        if (state.mode === "ripple" && speed > 6 && performance.now() - state.lastRippleSpawn > 140) {
          triggerRipple(x, y, 0.55);
          state.lastRippleSpawn = performance.now();
        }
      }

      if (isTap) {
        triggerRipple(x, y, 1.15);
        for (let i = 0; i < 14; i++) {
          spawnMote(x, y, 0, 0, true);
        }
      }

      state.pointer.x = x;
      state.pointer.y = y;
      state.pointer.active = true;
      updateZoneReadout(x, y);
      hintBadge.classList.add("is-hidden");
    };

    canvas.addEventListener("pointermove", (e) => updatePointer(e.clientX, e.clientY, false));
    canvas.addEventListener("pointerdown", (e) => updatePointer(e.clientX, e.clientY, true));
    canvas.addEventListener("pointerleave", () => {
      state.pointer.active = false;
      zoneReadout.textContent = "Sunlit Garden";
    });

    window.addEventListener("keydown", (e) => {
      if (e.target.tagName === "INPUT") return;
      if (e.code === "Space") {
        e.preventDefault();
        state.playing = !state.playing;
        syncPlayButton();
      } else if (e.key === "g" || e.key === "G") {
        triggerGust();
      } else if (e.key === "c" || e.key === "C") {
        copyAsciiToClipboard();
      } else if (e.key === "1") {
        setTheme("botanical");
      } else if (e.key === "2") {
        setTheme("amber");
      } else if (e.key === "3") {
        setTheme("phosphor");
      } else if (e.key === "4") {
        setTheme("neon");
      }
    });
  }

  async function init() {
    syncPlayButton();
    await loadSourceImage();
    buildGrid();
    bindEvents();
    requestAnimationFrame(tick);
  }

  init();
})();
