(function (PF) {
const {
  SCREEN,
  TABLE,
  BALL_COLORS,
  CUE_TIERS,
  getStageTheme,
  getEffectivePocketRadius,
  computeAimGuide,
} = PF;

class LunarBallRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.ctx.imageSmoothingEnabled = false;
    this.backdropCache = {};
    this.uiButtons = [];
    this.hoveredBtnId = null;
  }

  clientToScreen(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: ((clientX - rect.left) / rect.width) * SCREEN.width,
      y: ((clientY - rect.top) / rect.height) * SCREEN.height,
    };
  }

  _drawCosmicWallpaper(ctx, theme) {
    ctx.fillStyle = theme.bg;
    ctx.fillRect(0, 0, SCREEN.width, SCREEN.height);

    const tile = 32;
    for (let ty = 0; ty < SCREEN.height; ty += tile) {
      for (let tx = 0; tx < SCREEN.width; tx += tile) {
        ctx.fillStyle = theme.speckle;
        const pts = [
          [4, 6], [6, 4], [8, 6], [6, 8],
          [18, 12], [20, 10], [22, 12],
          [10, 22], [12, 24], [26, 26], [28, 24],
        ];
        for (const [px, py] of pts) {
          ctx.fillRect(tx + px, ty + py, 2, 2);
        }

        const hash = (tx * 73 + ty * 139) % 17;
        if (hash === 2 || hash === 11) {
          const cx = tx + 8 + (hash % 8);
          const cy = ty + 8 + ((hash * 3) % 10);
          ctx.fillStyle = theme.crater;
          ctx.fillRect(cx + 2, cy, 8, 6);
          ctx.fillRect(cx, cy + 2, 12, 4);
          ctx.fillStyle = theme.bg;
          ctx.fillRect(cx + 4, cy + 2, 2, 2);
          ctx.fillRect(cx + 8, cy + 2, 2, 2);
        }
      }
    }
  }

  _tracePolygon(ctx, poly) {
    ctx.beginPath();
    for (let i = 0; i < poly.length; i++) {
      if (i === 0) ctx.moveTo(poly[i][0], poly[i][1]);
      else ctx.lineTo(poly[i][0], poly[i][1]);
    }
    ctx.closePath();
  }

  _strokeBeveledMetallicRim(ctx, poly, rimWidth) {
    ctx.save();
    ctx.lineJoin = 'miter';
    ctx.miterLimit = 4;

    // Outer hard black outline
    this._tracePolygon(ctx, poly);
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = rimWidth + 4;
    ctx.stroke();

    // Base mid-silver metallic rail body
    this._tracePolygon(ctx, poly);
    ctx.strokeStyle = '#8b94a0';
    ctx.lineWidth = rimWidth;
    ctx.stroke();

    // Directional chrome bevel per edge (bright on top/left facing, dark on bottom/right)
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i];
      const b = poly[(i + 1) % poly.length];
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const len = Math.hypot(dx, dy) || 1;
      const nx = dy / len;
      const ny = -dx / len;
      const lit = nx * -0.7 + ny * -0.7;

      ctx.beginPath();
      ctx.moveTo(a[0], a[1]);
      ctx.lineTo(b[0], b[1]);
      ctx.strokeStyle = lit > 0.15 ? '#eef2f7' : lit < -0.15 ? '#404652' : '#b4becb';
      ctx.lineWidth = Math.max(3, rimWidth - 6);
      ctx.stroke();
    }

    // Mid-rail black accent groove
    this._tracePolygon(ctx, poly);
    ctx.strokeStyle = '#181c24';
    ctx.lineWidth = Math.max(2, rimWidth - 11);
    ctx.stroke();

    // Crisp inner silver highlight + black cushion outline
    this._tracePolygon(ctx, poly);
    ctx.strokeStyle = '#d4dce6';
    ctx.lineWidth = 4;
    ctx.stroke();

    this._tracePolygon(ctx, poly);
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.restore();
  }

  _getStageBackdrop(stage, map) {
    const theme = getStageTheme(stage);
    const key = `${theme.name}_${map.mapName}`;
    if (this.backdropCache[key]) return this.backdropCache[key];

    const off = document.createElement('canvas');
    off.width = SCREEN.width;
    off.height = SCREEN.height;
    const ctx = off.getContext('2d');
    ctx.imageSmoothingEnabled = false;

    // 1. Vibrant Lunar Cosmic Starfield Wallpaper
    this._drawCosmicWallpaper(ctx, theme);

    // 2. Drop Shadow beneath Shaped Metallic Table
    ctx.save();
    ctx.translate(4, 4);
    this._tracePolygon(ctx, map.outer);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.45)';
    ctx.lineWidth = 22;
    ctx.lineJoin = 'miter';
    ctx.stroke();
    ctx.restore();

    // 3. Hard-Beveled Metallic Steel Frame around the Shaped Map!
    this._strokeBeveledMetallicRim(ctx, map.outer, 20);

    // 4. Rich Lunar Green Felt clipped cleanly inside the Map Polygon
    ctx.save();
    this._tracePolygon(ctx, map.outer);
    ctx.fillStyle = theme.felt;
    ctx.fill();
    ctx.clip();

    // Subtle pixel inner shadow along top/left edges of felt
    ctx.save();
    ctx.translate(3, 3);
    this._tracePolygon(ctx, map.outer);
    ctx.strokeStyle = theme.feltEdge;
    ctx.lineWidth = 8;
    ctx.stroke();
    ctx.restore();

    // Subtle horizontal baulk dotted guide near shooter zone
    ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
    const baulkY = Math.round(map.cue[1] - 24);
    for (let x = TABLE.playLeft + 8; x < TABLE.playRight - 8; x += 6) {
      ctx.fillRect(x, baulkY, 3, 2);
    }
    ctx.restore();

    // Re-stroke crisp 2px inner felt outline
    ctx.save();
    this._tracePolygon(ctx, map.outer);
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();

    // 5. Inner Cutout Holes (e.g., iconic Lunar Donut O center space cutout — clipped inside polygon so edge matches physics 1:1!)
    if (map.inners && map.inners.length > 0) {
      for (const inner of map.inners) {
        ctx.save();
        this._tracePolygon(ctx, inner);
        ctx.clip();
        this._drawCosmicWallpaper(ctx, theme);
        this._strokeBeveledMetallicRim(ctx, inner, 20);
        ctx.restore();

        ctx.save();
        this._tracePolygon(ctx, inner);
        ctx.strokeStyle = '#000000';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.restore();
      }
    }

    this.backdropCache[key] = off;
    return off;
  }

  render(state, nowSec) {
    const ctx = this.ctx;
    ctx.save();
    ctx.imageSmoothingEnabled = false;

    if (state.shake > 0.2) {
      const sx = Math.round((Math.random() - 0.5) * state.shake);
      const sy = Math.round((Math.random() - 0.5) * state.shake);
      ctx.translate(sx, sy);
    }

    // 1. Baked Cosmic Wallpaper + Shaped Vertical Lunar Ball Table
    ctx.drawImage(this._getStageBackdrop(state.round, state.map), 0, 0);

    // 2. Top Iconic Metallic Scoreboard
    this._drawTopScoreboard(ctx, state, nowSec);

    // 3. Random Field Vortex Pockets
    this._drawPockets(ctx, state, nowSec);

    // 4. Metallic Stage Obstacles (3D Pyramid Studs & Beveled Steel Islands/Walls!)
    this._drawObstacles(ctx, state);

    // 5. Shockwave Rings
    for (const sw of state.shockwaves) {
      const alpha = Math.max(0, 1 - sw.progress);
      ctx.save();
      ctx.beginPath();
      ctx.arc(Math.round(sw.x), Math.round(sw.y), Math.round(sw.radius * sw.progress), 0, Math.PI * 2);
      ctx.strokeStyle = sw.color.replace('ALPHA', alpha.toFixed(2));
      ctx.lineWidth = Math.max(2, Math.round(5 * alpha));
      ctx.stroke();
      ctx.restore();
    }

    // 6. Pixel Comet Trails
    for (const b of state.balls) {
      if (b.pocketed || !b.trail || b.trail.length < 2) continue;
      this._drawBallTrail(ctx, b);
    }

    // 7. Multi-Bounce Wall Aim Guide & Pixel Crosshair
    const cueBall = state.balls.find((b) => b.isCue);
    if (
      !state.isMoving &&
      cueBall &&
      !cueBall.pocketed &&
      state.phase === 'playing' &&
      !state.shopOpen &&
      !state.titleOpen
    ) {
      const guide = computeAimGuide(
        cueBall,
        state.aimDirX,
        state.aimDirY,
        state.balls,
        state.walls,
        state.obstacles,
        state.pockets,
        state.upgrades.aimGuide
      );
      state.aimHighlightPocketId = this._findAlignedPocket(guide, state);
      this._drawAimGuide(ctx, cueBall, guide, state, nowSec);
    } else {
      state.aimHighlightPocketId = null;
    }

    // 8. Crisp Pixel-Shaded Numbered Balls
    const sortedBalls = [...state.balls].sort((a, b) => (a.dropping ? -1 : 1) - (b.dropping ? -1 : 1));
    for (const b of sortedBalls) {
      if (b.pocketed) continue;
      this._drawBall(ctx, b, nowSec, state);
    }

    // 9. Retro Pixel Cue Stick & Local Power Charge Meter
    if (
      cueBall &&
      !cueBall.pocketed &&
      state.phase === 'playing' &&
      !state.shopOpen &&
      !state.titleOpen &&
      (!state.isMoving || state.strikeAnim > 0)
    ) {
      this._drawCueStick(ctx, cueBall, state);
      if (state.chargingPower) {
        this._drawLocalPowerBar(ctx, cueBall, state.aimPower);
      }
    }

    // 10. Pixel Spark Particles
    for (const pt of state.particles) {
      const s = pt.size > 2.5 ? 4 : 2;
      ctx.fillStyle = pt.color;
      ctx.fillRect(Math.round(pt.x - s / 2), Math.round(pt.y - s / 2), s, s);
    }

    // 11. Floating Pixel Arcade Score Popups
    for (const pop of state.popups) {
      const t = 1 - pop.life / pop.maxLife;
      const alpha = t < 0.72 ? 1 : Math.max(0, (1 - t) / 0.28);
      ctx.save();
      ctx.globalAlpha = alpha;
      const px = Math.round(pop.x);
      const py = Math.round(pop.y);
      ctx.font = `bold ${pop.size || 11}px 'Press Start 2P', 'Galmuri11', monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#000000';
      ctx.fillText(pop.text, px + 2, py + 2);
      ctx.fillText(pop.text, px - 1, py);
      ctx.fillText(pop.text, px + 1, py);
      ctx.fillText(pop.text, px, py - 1);
      ctx.fillText(pop.text, px, py + 1);
      ctx.fillStyle = pop.color || '#ffffff';
      ctx.fillText(pop.text, px, py);
      ctx.restore();
    }

    // 12. Bottom 2-Row Metallic Arcade Console
    this._drawBottomConsole(ctx, state, nowSec);

    ctx.restore();
  }

  _drawBevelPanel(ctx, x, y, w, h, fill = '#8b94a0', hi = '#eef2f7', lo = '#3f4552') {
    ctx.fillStyle = '#000000';
    ctx.fillRect(x - 2, y - 2, w + 4, h + 4);
    ctx.fillStyle = fill;
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = hi;
    ctx.fillRect(x, y, w - 2, 2);
    ctx.fillRect(x, y, 2, h - 2);
    ctx.fillStyle = lo;
    ctx.fillRect(x + 2, y + h - 2, w - 2, 2);
    ctx.fillRect(x + w - 2, y + 2, 2, h - 2);
  }

  _drawRecessedBay(ctx, x, y, w, h) {
    ctx.fillStyle = '#000000';
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = '#484f5c';
    ctx.fillRect(x + 2, y + 2, w - 4, h - 4);
    ctx.fillStyle = '#6f7887';
    ctx.fillRect(x + 3, y + 3, w - 5, h - 5);
    ctx.fillStyle = '#d8e0eb';
    ctx.fillRect(x + 2, y + h - 2, w - 3, 1.5);
    ctx.fillRect(x + w - 2, y + 2, 1.5, h - 3);
  }

  _drawPixelText(ctx, text, x, y, size = 10, color = '#ffffff', align = 'left', font = 'arcade') {
    ctx.save();
    ctx.font = font === 'kr'
      ? `bold ${size}px 'Galmuri11', 'Malgun Gothic', monospace`
      : `bold ${size}px 'Press Start 2P', 'Galmuri11', monospace`;
    ctx.textAlign = align;
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#000000';
    ctx.fillText(text, Math.round(x) + 1, Math.round(y) + 1);
    ctx.fillStyle = color;
    ctx.fillText(text, Math.round(x), Math.round(y));
    ctx.restore();
  }

  _drawHudOrb(ctx, cx, cy, r, mainColor, hiColor, darkColor, lit = true) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r + 1, 0, Math.PI * 2);
    ctx.fillStyle = '#000000';
    ctx.fill();

    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = lit ? darkColor : '#242933';
    ctx.fill();

    if (lit) {
      ctx.beginPath();
      ctx.arc(cx - 0.5, cy - 0.5, r - 1, 0, Math.PI * 2);
      ctx.fillStyle = mainColor;
      ctx.fill();
      ctx.fillStyle = hiColor;
      ctx.fillRect(Math.round(cx - r * 0.45), Math.round(cy - r * 0.5), 2, 2);
    }
    ctx.restore();
  }

  _drawTopScoreboard(ctx, state) {
    const hx = 10;
    const hy = 6;
    const hw = 380;
    const hh = 78;

    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.fillRect(hx + 3, hy + 4, hw, hh);
    this._drawBevelPanel(ctx, hx, hy, hw, hh, '#939ca8', '#f2f6fa', '#3e4450');

    // Chamfered corners
    ctx.fillStyle = '#000000';
    ctx.fillRect(hx - 2, hy - 2, 4, 4);
    ctx.fillRect(hx + hw - 2, hy - 2, 4, 4);
    ctx.fillRect(hx - 2, hy + hh - 2, 4, 4);
    ctx.fillRect(hx + hw - 2, hy + hh - 2, 4, 4);

    // Top-Left Bay: 1P Total Score, Credits (CR), HI Score
    this._drawRecessedBay(ctx, 16, 11, 180, 42);
    this._drawPixelText(ctx, '1', 22, 15, 9, '#ffffff');
    this._drawHudOrb(ctx, 36, 19, 4.5, '#a8ffd8', '#ffffff', '#2d8a64', true);
    this._drawPixelText(ctx, String(state.totalScore).padStart(7, '0'), 46, 15, 9, '#ffffff');

    this._drawPixelText(ctx, 'C', 22, 28, 9, '#ffd23f');
    this._drawHudOrb(ctx, 36, 32, 4.5, '#ffd23f', '#fff7ba', '#9c6c0c', true);
    const crStr = state.mode === 'sandbox' ? 'FREE' : `${String(state.gold).padStart(5, '0')}CR`;
    this._drawPixelText(ctx, crStr, 46, 28, 9, '#ffd23f');

    this._drawPixelText(ctx, `HI.${String(state.bestScore).padStart(7, '0')}`, 22, 41, 8, '#e2e8f0');

    // Top-Right Bay: STAGE, RATE, Remaining BALL count + Fixed/Extra Hole Count
    this._drawRecessedBay(ctx, 200, 11, 184, 42);
    const stageStr = state.mode === 'sandbox' ? 'FREE' : String(state.round).padStart(2, '0');
    this._drawPixelText(ctx, 'STAGE', 207, 15, 8.5, '#ffffff');
    this._drawPixelText(ctx, stageStr, 294, 15, 8.5, '#5ce1ff', 'right');

    const rateVal = Math.max(1, 1 + state.streak);
    const rateColor = rateVal >= 3 ? '#ffd23f' : rateVal >= 2 ? '#5ce1ff' : '#ffffff';
    this._drawPixelText(ctx, 'RATE', 306, 15, 8.5, '#ffffff');
    this._drawPixelText(ctx, String(rateVal).padStart(2, '0'), 378, 15, 8.5, rateColor, 'right');

    const ballsLeft = state.balls.filter((b) => !b.isCue && !b.pocketed).length;
    this._drawPixelText(ctx, 'BALL', 207, 29, 8.5, '#ffffff');
    this._drawPixelText(ctx, String(ballsLeft).padStart(2, '0'), 284, 29, 8.5, ballsLeft === 0 ? '#ffd23f' : '#4ee86c', 'right');
    this._drawPixelText(ctx, 'HOLE:6', 378, 29, 8, '#ff66d9', 'right');

    // Stage clear ball-progress strip
    const totalStageBalls = Math.max(1, state.stageTotalBalls || 6);
    const clearedPct = Math.min(1, (totalStageBalls - ballsLeft) / totalStageBalls);
    ctx.fillStyle = '#181c24';
    ctx.fillRect(206, 43, 172, 5);
    ctx.fillStyle = clearedPct >= 1 ? '#ffd23f' : '#3ee864';
    ctx.fillRect(206, 43, Math.round(172 * clearedPct), 5);

    // Bottom-Left Bay: LIFE Blue Orbs!
    this._drawRecessedBay(ctx, 16, 56, 164, 23);
    this._drawPixelText(ctx, 'LIFE', 21, 63, 8, state.livesLeft <= 1 && state.mode === 'challenge' ? '#ff595e' : '#ffffff');
    if (state.mode === 'sandbox') {
      this._drawPixelText(ctx, 'INF', 100, 63, 8.5, '#5ce1ff');
    } else {
      const maxOrbs = Math.min(8, Math.max(state.maxLives, state.livesLeft));
      for (let i = 0; i < maxOrbs; i++) {
        this._drawHudOrb(ctx, 64 + i * 13, 67, 4.2, '#3b5cff', '#b8d0ff', '#16247a', i < state.livesLeft);
      }
      if (state.livesLeft > 8) {
        this._drawPixelText(ctx, `+${state.livesLeft - 8}`, 175, 63, 7.5, '#5ce1ff', 'right');
      }
    }

    // Bottom-Right Bay: POWER + 10 Iconic Orange LED Orbs!
    this._drawRecessedBay(ctx, 184, 56, 200, 23);
    this._drawPixelText(ctx, 'PWR', 189, 63, 8, state.shieldsLeft > 0 ? '#5ce1ff' : '#ffffff');

    const litCount = state.chargingPower ? Math.max(1, Math.round(state.aimPower * 10)) : 0;
    for (let i = 0; i < 10; i++) {
      const ox = 228 + i * 16;
      const oy = 67;
      const lit = i < litCount;
      const isPeak = lit && i >= 8;
      this._drawHudOrb(
        ctx,
        ox,
        oy,
        5,
        isPeak ? '#ff3b1c' : '#ff7b14',
        isPeak ? '#fff59e' : '#ffd285',
        '#8f2e06',
        lit
      );
    }
  }

  _drawPockets(ctx, state, nowSec) {
    const { pockets, upgrades, aimHighlightPocketId } = state;

    for (const p of pockets) {
      const r = Math.round(getEffectivePocketRadius());
      const px = Math.round(p.x);
      const py = Math.round(p.y);
      const isAimLit = aimHighlightPocketId === p.id;

      ctx.save();

      // Object-ball Magnet or Aim-aligned subtle outer ring
      if (upgrades.ballMagnet > 0 || isAimLit) {
        const pulse = Math.floor(nowSec * 5 + p.id) % 2 === 0;
        const auraR = r + 4;
        ctx.beginPath();
        ctx.arc(px, py, auraR, 0, Math.PI * 2);
        ctx.setLineDash([4, 3]);
        ctx.strokeStyle = isAimLit
          ? '#4ee86c'
          : (pulse ? 'rgba(92,225,255,0.45)' : 'rgba(168,255,216,0.32)');
        ctx.lineWidth = isAimLit ? 2 : 1.4;
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Classic Lunar Ball Black & White Concentric Spiral Vortex Pocket
      ctx.beginPath();
      ctx.arc(px, py, r + 2, 0, Math.PI * 2);
      ctx.fillStyle = '#000000';
      ctx.fill();

      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();

      ctx.beginPath();
      ctx.arc(px, py, Math.max(4, r - 2), 0, Math.PI * 2);
      ctx.fillStyle = '#000000';
      ctx.fill();

      ctx.beginPath();
      ctx.arc(px, py, Math.max(3, r - 4), 0, Math.PI * 2);
      ctx.fillStyle = '#96a0ad';
      ctx.fill();

      ctx.strokeStyle = '#000000';
      ctx.lineWidth = 1.5;
      const rot = nowSec * 0.8 + p.id;
      for (let k = 0; k < 4; k++) {
        const a = rot + (k * Math.PI) / 2;
        ctx.beginPath();
        ctx.moveTo(px + Math.cos(a) * (r * 0.45), py + Math.sin(a) * (r * 0.45));
        ctx.lineTo(px + Math.cos(a) * (r - 2), py + Math.sin(a) * (r - 2));
        ctx.stroke();
      }

      ctx.beginPath();
      ctx.arc(px, py, Math.max(3, Math.round(r * 0.56)), 0, Math.PI * 2);
      ctx.fillStyle = '#050608';
      ctx.fill();

      ctx.restore();
    }
  }

  _drawObstacles(ctx, state) {
    if (!state.obstacles || state.obstacles.length === 0) return;

    for (const obs of state.obstacles) {
      const x = Math.round(obs.x - obs.w / 2);
      const y = Math.round(obs.y - obs.h / 2);
      const w = obs.w;
      const h = obs.h;
      const lit = obs.flash > 0.1;

      // Drop shadow onto green felt
      ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
      ctx.fillRect(x + 2, y + 2, w, h);

      // Hard black pixel outline
      ctx.fillStyle = '#000000';
      ctx.fillRect(x - 1, y - 1, w + 2, h + 2);

      if (obs.kind === 'stud') {
        // 3D 4-face metallic pyramid stud (Lunar Ball Stage 40 style!)
        ctx.fillStyle = lit ? '#ffffff' : '#eef2f7';
        ctx.beginPath();
        ctx.moveTo(x, y); ctx.lineTo(x + w, y); ctx.lineTo(x + w / 2, y + h / 2); ctx.closePath();
        ctx.fill();

        ctx.fillStyle = lit ? '#5ce1ff' : '#b2bcc9';
        ctx.beginPath();
        ctx.moveTo(x, y); ctx.lineTo(x + w / 2, y + h / 2); ctx.lineTo(x, y + h); ctx.closePath();
        ctx.fill();

        ctx.fillStyle = lit ? '#2e7bff' : '#58606e';
        ctx.beginPath();
        ctx.moveTo(x + w, y); ctx.lineTo(x + w, y + h); ctx.lineTo(x + w / 2, y + h / 2); ctx.closePath();
        ctx.fill();

        ctx.fillStyle = lit ? '#1d4ed8' : '#262b33';
        ctx.beginPath();
        ctx.moveTo(x, y + h); ctx.lineTo(x + w / 2, y + h / 2); ctx.lineTo(x + w, y + h); ctx.closePath();
        ctx.fill();

        ctx.fillStyle = '#000000';
        ctx.fillRect(x + w / 2 - 3, y + h / 2 - 3, 6, 6);
        ctx.fillStyle = lit ? '#ffd23f' : '#ffffff';
        ctx.fillRect(x + w / 2 - 2, y + h / 2 - 2, 4, 4);
      } else {
        // Beveled metallic island / steel wall block (Lunar Ball 60-stage style!)
        ctx.fillStyle = lit ? '#5ce1ff' : '#8b94a0';
        ctx.fillRect(x, y, w, h);

        ctx.fillStyle = lit ? '#ffffff' : '#eef2f7';
        ctx.fillRect(x, y, w - 2, 3);
        ctx.fillRect(x, y, 3, h - 2);

        ctx.fillStyle = lit ? '#1d4ed8' : '#3a404d';
        ctx.fillRect(x + 2, y + h - 3, w - 2, 3);
        ctx.fillRect(x + w - 3, y + 2, 3, h - 2);

        // Recessed inner chrome plate for wide islands/blocks
        if (w >= 32 && h >= 28) {
          ctx.fillStyle = '#000000';
          ctx.fillRect(x + 6, y + 6, w - 12, h - 12);
          ctx.fillStyle = lit ? '#1e3a8a' : '#2b303b';
          ctx.fillRect(x + 8, y + 8, w - 16, h - 16);
          ctx.fillStyle = '#5e6673';
          ctx.fillRect(x + 10, y + 10, w - 20, h - 20);
        }
      }
    }
  }

  _drawBallTrail(ctx, b) {
    ctx.save();
    for (let i = 1; i < b.trail.length; i++) {
      const pt = b.trail[i];
      const frac = i / b.trail.length;
      const sz = Math.max(2, Math.round(b.r * frac));
      ctx.globalAlpha = frac * 0.42;
      ctx.fillStyle =
        b.kind === 'gold'
          ? '#ffd23f'
          : b.kind === 'bomb'
            ? '#ff7b1c'
            : b.kind === 'prism'
              ? '#ff66d9'
              : '#c9f5ff';
      ctx.fillRect(Math.round(pt.x - sz / 2), Math.round(pt.y - sz / 2), sz, sz);
    }
    ctx.restore();
  }

  _drawBall(ctx, b, nowSec, state) {
    const dropScale = b.dropping ? Math.max(0.2, 1 - b.dropProgress * 0.8) : 1;
    const r = Math.max(2.5, b.r * dropScale);
    const bx = Math.round(b.x);
    const by = Math.round(b.y);

    ctx.save();
    if (b.dropping) ctx.globalAlpha = Math.max(0.15, 1 - b.dropProgress * 0.85);

    if (!b.dropping) {
      ctx.beginPath();
      ctx.arc(bx + 2, by + 2, r, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
      ctx.fill();
    }

    if (!b.dropping && b.kind && b.kind !== 'normal') {
      const pulse = Math.floor(nowSec * 6 + b.num) % 2 === 0;
      ctx.beginPath();
      ctx.arc(bx, by, r + 2.5, 0, Math.PI * 2);
      if (b.kind === 'gold') ctx.strokeStyle = pulse ? '#fff48f' : '#ffd23f';
      else if (b.kind === 'bomb') ctx.strokeStyle = pulse ? '#ff3b4e' : '#ff8c24';
      else if (b.kind === 'prism') ctx.strokeStyle = pulse ? '#5ce1ff' : '#ff66d9';
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    if (b.isCue && state.upgrades.heavyCue > 0 && !b.dropping) {
      ctx.beginPath();
      ctx.arc(bx, by, r + 2, 0, Math.PI * 2);
      ctx.strokeStyle = '#5ce1ff';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    ctx.beginPath();
    ctx.arc(bx, by, r + 1, 0, Math.PI * 2);
    ctx.fillStyle = '#000000';
    ctx.fill();

    let main = '#ffffff';
    let hi = '#ffffff';
    let dark = '#8899aa';
    let isStripe = false;

    if (b.isCue) {
      main = '#d4ffea';
      hi = '#ffffff';
      dark = '#5eb890';
    } else if (b.kind === 'gold') {
      main = '#ffd23f';
      hi = '#fff9c4';
      dark = '#a86b05';
    } else if (b.kind === 'bomb') {
      main = Math.floor(nowSec * 8) % 2 === 0 ? '#cc2436' : '#30141a';
      hi = '#ff8c24';
      dark = '#120709';
    } else if (b.kind === 'prism') {
      const h = (Math.floor(nowSec * 120) + b.num * 45) % 360;
      main = `hsl(${h}, 92%, 62%)`;
      hi = '#ffffff';
      dark = `hsl(${(h + 80) % 360}, 80%, 34%)`;
    } else {
      const pal = BALL_COLORS[b.num] || BALL_COLORS[1];
      main = pal.main;
      hi = pal.hi;
      dark = pal.dark;
      isStripe = pal.stripe;
    }

    ctx.save();
    ctx.beginPath();
    ctx.arc(bx, by, r, 0, Math.PI * 2);
    ctx.clip();

    ctx.fillStyle = dark;
    ctx.fillRect(bx - r, by - r, r * 2, r * 2);

    ctx.beginPath();
    ctx.arc(bx - 1, by - 1, r * 0.92, 0, Math.PI * 2);
    ctx.fillStyle = isStripe ? '#f4f7fc' : main;
    ctx.fill();

    if (isStripe) {
      ctx.fillStyle = main;
      ctx.fillRect(bx - r, by - Math.round(r * 0.54), r * 2, Math.round(r * 1.08));
    }

    ctx.fillStyle = hi;
    ctx.fillRect(Math.round(bx - r * 0.48), Math.round(by - r * 0.56), 3, 2);
    ctx.fillRect(Math.round(bx - r * 0.56), Math.round(by - r * 0.36), 2, 2);
    ctx.restore();

    if (!b.isCue && r >= 6) {
      if (b.kind === 'gold') {
        ctx.fillStyle = '#000000';
        ctx.fillRect(bx - 1, by - 4, 3, 9);
        ctx.fillRect(bx - 4, by - 1, 9, 3);
        ctx.fillStyle = '#fffbe0';
        ctx.fillRect(bx, by - 3, 1, 7);
        ctx.fillRect(bx - 3, by, 7, 1);
        ctx.fillRect(bx - 1, by - 1, 3, 3);
      } else {
        ctx.font = `bold ${r >= 9 ? 9 : 8}px 'Press Start 2P', monospace`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const label = b.kind === 'bomb' ? 'B' : b.kind === 'prism' ? 'P' : String(b.num);
        ctx.fillStyle = '#000000';
        ctx.fillText(label, bx + 1, by + 1.5);
        ctx.fillStyle = b.kind === 'bomb' ? '#ffd23f' : '#ffffff';
        ctx.fillText(label, bx, by + 0.5);
      }
    }

    ctx.restore();
  }

  _pointToSegDist(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const lenSq = dx * dx + dy * dy;
    if (lenSq < 1e-5) return Math.hypot(px - x1, py - y1);
    const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
    return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
  }

  _findAlignedPocket(guide, state) {
    if (!guide.targetSegments || guide.targetSegments.length === 0) return null;
    for (const seg of guide.targetSegments) {
      for (const p of state.pockets) {
        const pRad = getEffectivePocketRadius(p, state.upgrades);
        if (this._pointToSegDist(p.x, p.y, seg.x1, seg.y1, seg.x2, seg.y2) < pRad * 0.9) {
          return p.id;
        }
      }
    }
    return null;
  }

  _drawAimGuide(ctx, cueBall, guide, state, nowSec) {
    const aimLv = state.upgrades.aimGuide;
    const dashOff = -Math.floor(nowSec * 26);

    ctx.save();

    // 1. Draw Primary Cue Ray AND ALL Post-Wall Reflection Segments!
    for (const seg of guide.segments) {
      const isBounce = seg.bounceIndex > 0;
      ctx.beginPath();
      ctx.moveTo(Math.round(seg.x1), Math.round(seg.y1));
      ctx.lineTo(Math.round(seg.x2), Math.round(seg.y2));
      ctx.setLineDash(isBounce ? [4, 4] : [5, 4]);
      ctx.lineDashOffset = dashOff;

      if (!isBounce) {
        ctx.strokeStyle = state.chargingPower ? '#ffd23f' : 'rgba(255, 255, 255, 0.85)';
        ctx.lineWidth = state.chargingPower ? 2 : 1.5;
      } else if (seg.bounceIndex === 1) {
        // Post-wall reflection path! Bright arcade cyan so wall bounces pop clearly!
        ctx.strokeStyle = state.chargingPower ? '#5ce1ff' : 'rgba(92, 225, 255, 0.9)';
        ctx.lineWidth = 1.8;
      } else {
        // 2nd / 3rd wall bounce segments
        ctx.strokeStyle = 'rgba(255, 102, 217, 0.78)';
        ctx.lineWidth = 1.5;
      }
      ctx.stroke();
      ctx.setLineDash([]);

      // Draw crisp wall-bounce impact diamond + ghost outline at every wall collision point!
      if (seg.hitType === 'wall') {
        const wx = Math.round(seg.x2);
        const wy = Math.round(seg.y2);

        // Subtle ghost circle at wall contact
        ctx.beginPath();
        ctx.arc(wx, wy, cueBall.r, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(92, 225, 255, 0.42)';
        ctx.lineWidth = 1;
        ctx.stroke();

        // Bright pixel bounce vertex marker
        ctx.fillStyle = '#000000';
        ctx.fillRect(wx - 3, wy - 3, 6, 6);
        ctx.fillStyle = '#5ce1ff';
        ctx.fillRect(wx - 2, wy - 2, 4, 4);
      }
    }

    // 2. Ghost Ball & Object Ball Trajectory (+ Object Ball Wall Reflection!)
    if (guide.targetBall) {
      const gx = Math.round(guide.hitBallX);
      const gy = Math.round(guide.hitBallY);

      ctx.beginPath();
      ctx.arc(gx, gy, cueBall.r, 0, Math.PI * 2);
      ctx.strokeStyle = state.chargingPower ? '#ffd23f' : 'rgba(255, 255, 255, 0.8)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Target ball trajectory segments (including after wall reflection!)
      for (const tseg of guide.targetSegments) {
        const isObjBounce = tseg.bounceIndex > 0;
        ctx.beginPath();
        ctx.moveTo(Math.round(tseg.x1), Math.round(tseg.y1));
        ctx.lineTo(Math.round(tseg.x2), Math.round(tseg.y2));
        if (isObjBounce) {
          ctx.setLineDash([4, 3]);
          ctx.strokeStyle = state.aimHighlightPocketId ? '#4ee86c' : '#ff8c24';
          ctx.lineWidth = 1.8;
        } else {
          ctx.strokeStyle = state.aimHighlightPocketId ? '#4ee86c' : '#ffd23f';
          ctx.lineWidth = 2;
        }
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Cue ball tangent deflection (Lv 3+)
      if (aimLv >= 3 && (Math.abs(guide.cueDeflectX) > 0.01 || Math.abs(guide.cueDeflectY) > 0.01)) {
        const dLen = aimLv >= 5 ? 64 : 40;
        ctx.beginPath();
        ctx.moveTo(gx, gy);
        ctx.lineTo(Math.round(gx + guide.cueDeflectX * dLen), Math.round(gy + guide.cueDeflectY * dLen));
        ctx.setLineDash([3, 3]);
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
        ctx.lineWidth = 1.4;
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }

    // 3. Iconic Lunar Ball Pixel Crosshair (`✛`) — tracks live pointer even while holding & dragging!
    const cx = Math.round(state.aimCursorX);
    const cy = Math.round(state.aimCursorY);
    const clampedX = Math.max(TABLE.playLeft + 8, Math.min(TABLE.playRight - 8, cx));
    const clampedY = Math.max(TABLE.playTop + 8, Math.min(TABLE.playBottom - 8, cy));

    ctx.fillStyle = state.chargingPower ? '#ffd23f' : '#ffffff';
    ctx.fillRect(clampedX - 8, clampedY - 2, 16, 4);
    ctx.fillRect(clampedX - 2, clampedY - 8, 4, 16);
    ctx.fillStyle = '#000000';
    ctx.fillRect(clampedX - 7, clampedY - 1, 14, 2);
    ctx.fillRect(clampedX - 1, clampedY - 7, 2, 14);
    ctx.fillStyle = state.chargingPower ? '#ff3b4e' : '#ffffff';
    ctx.fillRect(clampedX - 1, clampedY - 1, 2, 2);

    ctx.restore();
  }

  _drawCueStick(ctx, cueBall, state) {
    const totalCueLv =
      state.upgrades.cuePower +
      state.upgrades.aimGuide +
      state.upgrades.powerSlow +
      state.upgrades.heavyCue;

    let tier = CUE_TIERS[0];
    for (const t of CUE_TIERS) {
      if (totalCueLv >= t.minLv) tier = t;
    }

    const angle = Math.atan2(state.aimDirY, state.aimDirX);
    const pullBack =
      state.strikeAnim > 0
        ? -7 * Math.sin(state.strikeAnim * Math.PI)
        : state.chargingPower
          ? state.aimPower * 42
          : 4;

    const tipOffset = cueBall.r + 6 + pullBack;
    const stickLen = 128;

    ctx.save();
    ctx.translate(Math.round(cueBall.x), Math.round(cueBall.y));
    ctx.rotate(angle + Math.PI);

    ctx.fillStyle = '#000000';
    ctx.fillRect(tipOffset - 1, -3, stickLen + 2, 6);
    ctx.fillStyle = '#5ce1ff';
    ctx.fillRect(tipOffset, -2, 4, 4);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(tipOffset + 4, -2, 4, 4);
    ctx.fillStyle = tier.shaft;
    ctx.fillRect(tipOffset + 8, -2, 62, 4);
    ctx.fillStyle = tier.accent;
    ctx.fillRect(tipOffset + 70, -2, 5, 4);
    ctx.fillStyle = tier.butt;
    ctx.fillRect(tipOffset + 75, -2.5, 53, 5);
    ctx.fillStyle = tier.wrap;
    ctx.fillRect(tipOffset + 90, -2.5, 24, 5);
    ctx.fillStyle = tier.accent;
    ctx.fillRect(tipOffset + stickLen - 4, -2.5, 4, 5);

    ctx.restore();
  }

  _drawLocalPowerBar(ctx, cueBall, power01) {
    const w = 54;
    const h = 8;
    const bx = Math.max(TABLE.playLeft + 4, Math.min(TABLE.playRight - w - 4, Math.round(cueBall.x - w / 2)));
    const by = cueBall.y + cueBall.r + 16 > TABLE.playBottom - 8
      ? Math.round(cueBall.y - cueBall.r - 18)
      : Math.round(cueBall.y + cueBall.r + 9);

    ctx.fillStyle = '#000000';
    ctx.fillRect(bx - 1, by - 1, w + 2, h + 2);
    ctx.fillStyle = '#1b2030';
    ctx.fillRect(bx, by, w, h);

    const lit = Math.max(1, Math.round(power01 * 10));
    for (let i = 0; i < 10; i++) {
      ctx.fillStyle = i < lit ? (i >= 8 ? '#ff3b4e' : i >= 5 ? '#ff8c24' : '#ffd23f') : '#2e3547';
      ctx.fillRect(bx + 2 + i * 5, by + 2, 4, 4);
    }
  }

  _drawBottomConsole(ctx, state, nowSec) {
    this.uiButtons = [];
    const x = 10;
    const y = 626;
    const w = 380;
    const h = 28;

    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.fillRect(x + 3, y + 3, w, h);
    this._drawBevelPanel(ctx, x, y, w, h, '#8b94a0', '#eef2f7', '#3f4552');

    const by = y + 4;
    if (state.phase === 'round_clear') {
      const flash = Math.floor(nowSec * 4) % 2 === 0;
      this._addConsoleButton(ctx, 'shop_cue', 15, by, 122, 20, '강화 공방', '#c98614', false, 9.5);
      this._addConsoleButton(ctx, 'next_stage', 141, by, 134, 20, '▶ NEXT STAGE', flash ? '#2b9c3e' : '#c98614', false, 9.5);
    } else {
      ctx.fillStyle = '#121626';
      ctx.fillRect(15, by, 260, 20);
      ctx.strokeStyle = '#000';
      ctx.strokeRect(15.5, by + 0.5, 259, 19);

      const statusText = state.chargingPower
        ? '드래그로 조준 · 놓으면 발사!'
        : state.isMoving
          ? 'SHOT 진행 중...'
          : `ST.${String(state.round).padStart(2, '0')} ${state.map.label}`;
      const statusColor = state.chargingPower ? '#ffd23f' : '#a8e6ff';
      this._drawPixelText(ctx, statusText, 145, by + 5, 9, statusColor, 'center', 'kr');
    }

    this._addConsoleButton(ctx, 'toggle_sfx', 280, by, 42, 20, PF.sound.muted ? 'OFF' : 'SFX', PF.sound.muted ? '#52525b' : '#3a6b7c', false, 9.5);
    this._addConsoleButton(ctx, 'open_help', 326, by, 26, 20, '?', '#545f75', false, 10);
    this._addConsoleButton(ctx, 'restart', 356, by, 29, 20, 'R', '#9c2c38', false, 10);
  }

  _addConsoleButton(ctx, id, x, y, w, h, label, bgColor, disabled, fontSize = 10) {
    const hovered = !disabled && this.hoveredBtnId === id;
    const fill = disabled ? '#3d424d' : bgColor;

    ctx.fillStyle = '#000000';
    ctx.fillRect(x, y, w, h);

    ctx.fillStyle = fill;
    ctx.fillRect(x + 1, y + 1, w - 2, h - 2);

    ctx.fillStyle = disabled ? '#555c6b' : hovered ? '#ffffff' : 'rgba(255,255,255,0.45)';
    ctx.fillRect(x + 1, y + 1, w - 3, 2);
    ctx.fillRect(x + 1, y + 1, 2, h - 3);

    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.fillRect(x + 2, y + h - 3, w - 3, 2);
    ctx.fillRect(x + w - 3, y + 2, 2, h - 3);

    const textColor = disabled ? '#7d8596' : hovered ? '#fff6a6' : '#ffffff';
    this._drawPixelText(ctx, label, x + w / 2, y + Math.floor((h - fontSize) / 2), fontSize, textColor, 'center', 'kr');

    this.uiButtons.push({ id, x, y, w, h, disabled });
    return x + w;
  }

  hitTestButton(sx, sy) {
    for (const btn of this.uiButtons) {
      if (sx >= btn.x && sx <= btn.x + btn.w && sy >= btn.y && sy <= btn.y + btn.h) {
        return btn;
      }
    }
    return null;
  }
}

PF.LunarBallRenderer = LunarBallRenderer;
})(window.PF = window.PF || {});
