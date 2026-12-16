(function (PF) {
const {
  TABLE,
  INITIAL_UPGRADES,
  UPGRADE_DEFS,
  getUpgradeCost,
  getStageSpec,
  createMapPockets,
  getLifeClearBonusPerLife,
  getSpriteDataUrl,
  sound,
  buildMapWalls,
  isPointInsideMap,
  stepPhysics,
  getEffectivePocketRadius,
  getEffectiveObjectBallRadius,
  LunarBallRenderer,
} = PF;

const STORAGE_BEST_KEY = 'lunar_forge_best_score_v3';
const STORAGE_CLEARED_KEY = 'lunar_forge_max_cleared_stage_v1';
const STORAGE_REACHED_KEY = 'lunar_pocket_max_reached_stage_v1';

function safeGetStorage(key) {
  try { return localStorage.getItem(key); } catch (_) { return null; }
}

function safeSetStorage(key, val) {
  try { localStorage.setItem(key, String(val)); } catch (_) {}
}

class LunarForgeGame {
  constructor() {
    this.canvas = document.getElementById('gameCanvas');
    this.renderer = new LunarBallRenderer(this.canvas);
    this.bestScore = Number(safeGetStorage(STORAGE_BEST_KEY) || 5000);

    // Migrate previous cleared-stage save seamlessly (+1 -> reached stage)
    const legacyCleared = Number(safeGetStorage(STORAGE_CLEARED_KEY) || 0);
    const storedReached = Number(safeGetStorage(STORAGE_REACHED_KEY) || 1);
    this.maxReachedStage = Math.max(1, storedReached, legacyCleared > 0 ? legacyCleared + 1 : 1);
    if (this.maxReachedStage > storedReached) {
      safeSetStorage(STORAGE_REACHED_KEY, this.maxReachedStage);
    }

    this.selectedContinueStage = this.maxReachedStage;
    this.activeTab = 'cue';

    this._cacheDOM();
    this._bindEvents();
    this.startNewGame(1, true);

    this._lastFrame = performance.now();
    requestAnimationFrame((t) => this._loop(t));
  }

  _cacheDOM() {
    this.dom = {
      titleOverlay: document.getElementById('titleOverlay'),
      btnTitleStart: document.getElementById('btnTitleStart'),
      titleContinueBox: document.getElementById('titleContinueBox'),
      btnContPrev: document.getElementById('btnContPrev'),
      btnContNext: document.getElementById('btnContNext'),
      lblContStage: document.getElementById('lblContStage'),
      btnTitleContinue: document.getElementById('btnTitleContinue'),

      shopOverlay: document.getElementById('shopOverlay'),
      shopGold: document.getElementById('shopGold'),
      shopGrid: document.getElementById('shopGrid'),
      shopFooterTip: document.getElementById('shopFooterTip'),
      shopTabs: Array.from(document.querySelectorAll('.pixel-tab[data-tab]')),
      btnCloseShop: document.getElementById('btnCloseShop'),
      btnShopNextStage: document.getElementById('btnShopNextStage'),

      stageClearOverlay: document.getElementById('stageClearOverlay'),
      scTitle: document.getElementById('scTitle'),
      scScore: document.getElementById('scScore'),
      scLivesLeft: document.getElementById('scLivesLeft'),
      scLifeGold: document.getElementById('scLifeGold'),
      scTotalGold: document.getElementById('scTotalGold'),
      btnScShop: document.getElementById('btnScShop'),
      btnScNext: document.getElementById('btnScNext'),

      gameOverOverlay: document.getElementById('gameOverOverlay'),
      goReason: document.getElementById('goReason'),
      goStage: document.getElementById('goStage'),
      goTotal: document.getElementById('goTotal'),
      goBestShot: document.getElementById('goBestShot'),
      goPotted: document.getElementById('goPotted'),
      goContinueBox: document.getElementById('goContinueBox'),
      btnGoPrev: document.getElementById('btnGoPrev'),
      btnGoNext: document.getElementById('btnGoNext'),
      lblGoContStage: document.getElementById('lblGoContStage'),
      btnGoContinue: document.getElementById('btnGoContinue'),
      btnGoRetry: document.getElementById('btnGoRetry'),

      helpOverlay: document.getElementById('helpOverlay'),
      btnCloseHelp: document.getElementById('btnCloseHelp'),
      btnHelpStart: document.getElementById('btnHelpStart'),
    };
  }

  _recordReachedStage(stageNum) {
    if (stageNum > this.maxReachedStage) {
      this.maxReachedStage = stageNum;
      this.selectedContinueStage = this.maxReachedStage;
      safeSetStorage(STORAGE_REACHED_KEY, this.maxReachedStage);
    }
  }

  _syncContinueUI() {
    const hasProgress = this.maxReachedStage >= 2;
    if (this.selectedContinueStage > this.maxReachedStage) {
      this.selectedContinueStage = this.maxReachedStage;
    }
    if (this.selectedContinueStage < 1) this.selectedContinueStage = 1;

    const stageLabel = `STAGE ${String(this.selectedContinueStage).padStart(2, '0')}`;
    const spec = getStageSpec(this.selectedContinueStage);
    const fullLabel = `${stageLabel} · ${spec.label}`;

    this.dom.titleContinueBox.classList.toggle('hidden', !hasProgress);
    this.dom.goContinueBox.classList.toggle('hidden', !hasProgress);

    if (hasProgress) {
      this.dom.lblContStage.textContent = fullLabel;
      this.dom.lblGoContStage.textContent = fullLabel;
      this.dom.btnContPrev.disabled = this.selectedContinueStage <= 1;
      this.dom.btnContNext.disabled = this.selectedContinueStage >= this.maxReachedStage;
      this.dom.btnGoPrev.disabled = this.selectedContinueStage <= 1;
      this.dom.btnGoNext.disabled = this.selectedContinueStage >= this.maxReachedStage;
    }
  }

  _shiftContinueStage(delta) {
    if (this.maxReachedStage < 2) return;
    this.selectedContinueStage = Math.max(
      1,
      Math.min(this.maxReachedStage, this.selectedContinueStage + delta)
    );
    sound.playClick();
    this._syncContinueUI();
  }

  /**
   * Start a fresh run from stageNum (1 for New Game, or 1..maxReachedStage for Continue with 0 CR & 0 Score!).
   */
  startNewGame(startStage = 1, showTitle = false) {
    const safeStage = startStage <= 1 ? 1 : Math.min(startStage, this.maxReachedStage);

    this.state = {
      mode: 'challenge',
      phase: 'playing', // 'playing' | 'round_clear' | 'game_over'
      round: safeStage,
      roundScore: 0,
      totalScore: 0,
      bestScore: this.bestScore,
      bestSingleShot: 0,
      totalBallsPotted: 0,
      gold: 0,
      maxLives: TABLE.startLives,
      livesLeft: TABLE.startLives,
      stageTotalBalls: 6,
      streak: 0,
      shieldsLeft: 0,

      upgrades: { ...INITIAL_UPGRADES },
      map: getStageSpec(safeStage),
      walls: [],
      obstacles: [],
      pockets: [],
      balls: [],

      isMoving: false,
      shotInProgress: false,
      shotPottedCount: 0,
      shotScoreEarned: 0,
      shotComboBonusMul: 0,
      shotScratched: false,
      shotScratchShielded: false,

      chargingPower: false,
      activePointerId: null,
      powerSweepDir: 1,
      aimPower: 0,
      lastPowerOrbStep: 0,
      aimDirX: 0,
      aimDirY: -1,
      aimCursorX: TABLE.centerX,
      aimCursorY: TABLE.centerY - 80,
      aimHighlightPocketId: null,
      strikeAnim: 0,

      shopOpen: false,
      titleOpen: showTitle,

      particles: [],
      popups: [],
      shockwaves: [],
      shake: 0,
    };

    this._hideAllOverlays();
    this._syncContinueUI();
    if (showTitle) {
      this.state.titleOpen = true;
      this.dom.titleOverlay.classList.remove('hidden');
    }
    this._setupStageBoard();
    if (!showTitle) {
      this._spawnPopup(
        TABLE.centerX,
        TABLE.centerY,
        `ST.${String(safeStage).padStart(2, '0')} · ${this.state.map.label}`,
        '#ffd23f',
        11
      );
    }
  }

  _hideAllOverlays() {
    this.state.shopOpen = false;
    this.state.titleOpen = false;
    this.dom.titleOverlay.classList.add('hidden');
    this.dom.shopOverlay.classList.add('hidden');
    this.dom.stageClearOverlay.classList.add('hidden');
    this.dom.gameOverOverlay.classList.add('hidden');
    this.dom.helpOverlay.classList.add('hidden');
  }

  _dismissTitle(startStage) {
    sound.unlock();
    sound.playUpgrade();
    this.startNewGame(startStage, false);
  }

  _setupStageBoard() {
    this.state.map = getStageSpec(this.state.round);
    this.state.walls = buildMapWalls(this.state.map);
    this.state.obstacles = this.state.map.studs;
    this.state.pockets = createMapPockets(this.state.map);
    this._spawnStageBalls();
  }

  /**
   * 100% Deterministic stage ball spawning using each stage's handcrafted ball formation!
   */
  _spawnStageBalls() {
    const specBalls = this.state.map.balls;
    const ballCount = specBalls.length;
    this.state.stageTotalBalls = ballCount;
    const balls = [];

    // 1. Cue ball at deterministic stage shooter spot
    const cuePos = this._findSafePosition(
      this.state.map.cue[0],
      this.state.map.cue[1],
      TABLE.cueBallRadius,
      []
    );
    balls.push({
      id: 'cue',
      isCue: true,
      num: 0,
      kind: 'cue',
      x: cuePos.x,
      y: cuePos.y,
      vx: 0,
      vy: 0,
      r: TABLE.cueBallRadius,
      mass: 1 + this.state.upgrades.heavyCue * 0.14,
      pocketed: false,
      dropping: false,
      dropProgress: 0,
      trail: [],
      rollAngle: 0,
      rollDir: 0,
    });

    // 2. Deterministic special ball assignment (no random shuffling!)
    const kinds = new Array(ballCount).fill('normal');
    let cursor = 0;
    for (let k = 0; k < this.state.upgrades.goldBalls && cursor < ballCount; k++) {
      kinds[cursor++] = 'gold';
    }
    for (let k = 0; k < this.state.upgrades.bombBalls && cursor < ballCount; k++) {
      kinds[cursor++] = 'bomb';
    }
    for (let k = 0; k < this.state.upgrades.prismBalls && cursor < ballCount; k++) {
      kinds[cursor++] = 'prism';
    }

    const objR = getEffectiveObjectBallRadius(this.state.upgrades);
    for (let i = 0; i < ballCount; i++) {
      const [bx, by] = specBalls[i];
      const safe = this._findSafePosition(bx, by, objR, balls);
      balls.push({
        id: `b_${this.state.round}_${i + 1}`,
        isCue: false,
        num: (i % 15) + 1,
        kind: kinds[i],
        x: safe.x,
        y: safe.y,
        vx: 0,
        vy: 0,
        r: objR,
        mass: 1,
        pocketed: false,
        dropping: false,
        dropProgress: 0,
        cushionHits: 0,
        bumperHits: 0,
        ballHits: 0,
        bombDetonated: false,
        trail: [],
        rollAngle: 0,
        rollDir: 0,
      });
    }

    this.state.balls = balls;
  }

  _findSafePosition(prefX, prefY, r, existingBalls) {
    const isClear = (x, y) => {
      if (!isPointInsideMap(x, y, this.state.map, this.state.walls, r + 3)) {
        return false;
      }
      for (const p of this.state.pockets) {
        const pRad = getEffectivePocketRadius();
        if (Math.hypot(x - p.x, y - p.y) < pRad + r + 4) return false;
      }
      for (const obs of this.state.obstacles) {
        const hw = obs.w / 2 + r + 3;
        const hh = obs.h / 2 + r + 3;
        if (Math.abs(x - obs.x) < hw && Math.abs(y - obs.y) < hh) return false;
      }
      for (const b of existingBalls) {
        if (b.pocketed) continue;
        if (Math.hypot(x - b.x, y - b.y) < b.r + r + 1) return false;
      }
      return true;
    };

    if (isClear(prefX, prefY)) return { x: prefX, y: prefY };

    for (let radius = 8; radius <= 200; radius += 8) {
      const steps = Math.max(12, Math.round(radius / 3));
      for (let s = 0; s < steps; s++) {
        const ang = (s / steps) * Math.PI * 2;
        const tx = prefX + Math.cos(ang) * radius;
        const ty = prefY + Math.sin(ang) * radius;
        if (isClear(tx, ty)) return { x: tx, y: ty };
      }
    }
    return { x: TABLE.centerX, y: TABLE.centerY };
  }

  _canOpenShop() {
    return !this.state.isMoving && this.state.phase === 'round_clear';
  }

  _cancelCharge() {
    this.state.chargingPower = false;
    this.state.activePointerId = null;
    this.state.aimPower = 0;
  }

  _bindEvents() {
    this.canvas.addEventListener('pointerdown', (e) => this._onPointerDown(e));
    window.addEventListener('pointermove', (e) => this._onPointerMove(e));
    window.addEventListener('pointerup', (e) => this._onPointerUp(e));
    window.addEventListener('pointercancel', (e) => this._onPointerCancel(e));
    // Prevent browser context menu / mobile long-press popup WITHOUT canceling touch hold-to-charge!
    this.canvas.addEventListener('contextmenu', (e) => {
      e.preventDefault();
    });
    // Prevent iOS Safari scroll/zoom/callout interference on the table canvas
    this.canvas.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
    this.canvas.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });

    window.addEventListener('keydown', (e) => {
      if (this.state.titleOpen) {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          this._dismissTitle(1);
        }
        return;
      }
      if (e.key === '1' || e.key === '2') {
        const map = { '1': 'cue', '2': 'ball' };
        if (this._canOpenShop()) {
          this._openShop(map[e.key]);
        } else if (this.state.phase === 'playing' && !this.state.isMoving) {
          sound.playScratch();
          this._spawnPopup(TABLE.centerX, TABLE.centerY, '클리어 후 강화 가능!', '#ffd23f', 11);
        }
      } else if (e.key === 'Escape') {
        if (!this.dom.helpOverlay.classList.contains('hidden')) {
          this.dom.helpOverlay.classList.add('hidden');
        } else if (this.state.shopOpen) {
          this._closeShop();
        } else if (this.state.chargingPower) {
          this._cancelCharge();
        }
      }
    });

    // Title Screen & Continue buttons
    this.dom.btnTitleStart.addEventListener('click', () => this._dismissTitle(1));
    this.dom.btnContPrev.addEventListener('click', () => this._shiftContinueStage(-1));
    this.dom.btnContNext.addEventListener('click', () => this._shiftContinueStage(1));
    this.dom.btnTitleContinue.addEventListener('click', () => this._dismissTitle(this.selectedContinueStage));

    // Game Over Continue & Retry
    this.dom.btnGoPrev.addEventListener('click', () => this._shiftContinueStage(-1));
    this.dom.btnGoNext.addEventListener('click', () => this._shiftContinueStage(1));
    this.dom.btnGoContinue.addEventListener('click', () => {
      sound.playUpgrade();
      this.startNewGame(this.selectedContinueStage, false);
    });
    this.dom.btnGoRetry.addEventListener('click', () => {
      sound.playClick();
      this.startNewGame(1, false);
    });

    // Shop Tabs
    for (const tabBtn of this.dom.shopTabs) {
      tabBtn.addEventListener('click', () => {
        sound.playClick();
        this.activeTab = tabBtn.dataset.tab;
        this._renderShop();
      });
    }
    this.dom.btnCloseShop.addEventListener('click', () => {
      sound.playClick();
      this._closeShop();
    });
    this.dom.btnShopNextStage.addEventListener('click', () => {
      sound.playClick();
      this._startNextRound();
    });

    this.dom.btnScShop.addEventListener('click', () => {
      sound.playClick();
      this.dom.stageClearOverlay.classList.add('hidden');
      this._openShop('cue');
    });
    this.dom.btnScNext.addEventListener('click', () => {
      sound.playClick();
      this._startNextRound();
    });

    this.dom.btnCloseHelp.addEventListener('click', () => {
      sound.playClick();
      this.dom.helpOverlay.classList.add('hidden');
    });
    this.dom.btnHelpStart.addEventListener('click', () => {
      sound.playClick();
      this.dom.helpOverlay.classList.add('hidden');
    });
  }

  _openShop(tab) {
    if (!this._canOpenShop()) return;
    if (tab && UPGRADE_DEFS[tab]) this.activeTab = tab;
    this.state.chargingPower = false;
    this.state.shopOpen = true;
    this.dom.stageClearOverlay.classList.add('hidden');
    this.dom.shopOverlay.classList.remove('hidden');
    this._renderShop();
  }

  _closeShop() {
    this.state.shopOpen = false;
    this.dom.shopOverlay.classList.add('hidden');
  }

  _renderShop() {
    const s = this.state;
    this.dom.shopGold.textContent = String(s.gold).padStart(6, '0');
    this.dom.btnShopNextStage.classList.toggle('hidden', s.phase !== 'round_clear');

    for (const btn of this.dom.shopTabs) {
      btn.classList.toggle('active', btn.dataset.tab === this.activeTab);
    }

    const tips = {
      cue: '조준선·게이지 감속·파울 실드로 안정적인 플레이를 만들어 보세요!',
      ball: '목적구 유도와 슬림화는 흰 공에 영향을 주지 않아 안전합니다!',
    };
    this.dom.shopFooterTip.textContent = tips[this.activeTab];

    const grid = this.dom.shopGrid;
    grid.innerHTML = '';
    const defs = UPGRADE_DEFS[this.activeTab];

    for (const def of defs) {
      const lv = s.upgrades[def.id];
      const isMax = lv >= def.maxLv;
      const cost = isMax ? 0 : getUpgradeCost(def, lv);
      const affordable = !isMax && s.gold >= cost;

      const item = document.createElement('div');
      item.className = `shop-item ${isMax ? 'maxed' : affordable ? 'affordable' : ''}`;

      const currVal = def.formatVal(lv);
      const nextVal = isMax ? 'MAX' : def.formatVal(lv + 1);
      const iconUrl = getSpriteDataUrl(def.sprite);

      let ledHtml = '';
      for (let i = 0; i < def.maxLv; i++) {
        ledHtml += `<span class="led-seg ${i < lv ? `on-${this.activeTab}` : ''}"></span>`;
      }

      const btnClass = isMax ? 'pixel-btn' : affordable ? 'pixel-btn amber-btn' : 'pixel-btn';
      const btnText = isMax ? 'MAX' : `${cost} CR`;

      item.innerHTML = `
        <div class="si-top">
          <img class="si-icon" src="${iconUrl}" alt="" />
          <div class="si-meta">
            <div class="si-name">${def.name}</div>
            <div class="si-stat">Lv.${lv}/${def.maxLv} · ${currVal}${isMax ? '' : ` → <span class="next">${nextVal}</span>`}</div>
          </div>
        </div>
        <div class="si-desc">${def.desc}</div>
        <div class="si-bottom">
          <div class="led-bar">${ledHtml}</div>
          <button class="buy-btn ${btnClass}" ${!affordable ? 'disabled' : ''}>${btnText}</button>
        </div>
      `;

      const buyBtn = item.querySelector('.buy-btn');
      if (affordable) {
        buyBtn.addEventListener('click', () => this._buyUpgrade(def));
      }
      grid.appendChild(item);
    }
  }

  _buyUpgrade(def) {
    if (!this._canOpenShop()) return;
    const lv = this.state.upgrades[def.id];
    if (lv >= def.maxLv) return;
    const cost = getUpgradeCost(def, lv);
    if (this.state.gold < cost) return;

    this.state.gold -= cost;
    this.state.upgrades[def.id] = lv + 1;
    sound.playUpgrade();

    if (def.id === 'maxLives') {
      this.state.maxLives = TABLE.startLives + (lv + 1);
    }

    this._renderShop();
  }

  _handleConsoleButton(id) {
    sound.playClick();
    switch (id) {
      case 'shop_cue':
        this._openShop('cue');
        break;
      case 'next_stage':
        this._startNextRound();
        break;
      case 'toggle_sfx':
        sound.toggleMute();
        break;
      case 'open_help':
        this.dom.helpOverlay.classList.remove('hidden');
        break;
      case 'restart':
        this.startNewGame(1, true);
        break;
    }
  }

  _onPointerDown(e) {
    // PC mouse right-click cancels charge cleanly (never triggered by mobile touch long-press!)
    if (e.button === 2) {
      if (this.state.chargingPower) {
        this._cancelCharge();
        sound.playClick();
      }
      return;
    }
    sound.unlock();
    if (this.state.shopOpen || this.state.titleOpen) return;
    // Ignore secondary touches if already charging with primary finger
    if (this.state.chargingPower && this.state.activePointerId !== null) return;

    const pos = this.renderer.clientToScreen(e.clientX, e.clientY);

    const btn = this.renderer.hitTestButton(pos.x, pos.y);
    if (btn) {
      if (!btn.disabled) this._handleConsoleButton(btn.id);
      return;
    }

    if (this.state.phase !== 'playing' || this.state.isMoving) return;
    if (this.state.livesLeft <= 0) return;
    if (pos.y < TABLE.outerTop || pos.y > TABLE.outerBottom) return;

    const cueBall = this.state.balls.find((b) => b.isCue);
    if (!cueBall || cueBall.pocketed) return;

    const dx = pos.x - cueBall.x;
    const dy = pos.y - cueBall.y;
    const dist = Math.hypot(dx, dy);
    if (dist > 6) {
      this.state.aimDirX = dx / dist;
      this.state.aimDirY = dy / dist;
      this.state.aimCursorX = pos.x;
      this.state.aimCursorY = pos.y;
    }

    this.state.chargingPower = true;
    this.state.activePointerId = e.pointerId;
    this.state.powerSweepDir = 1;
    this.state.aimPower = 0.08;
    this.state.lastPowerOrbStep = 1;
    try { this.canvas.setPointerCapture(e.pointerId); } catch (_) {}
    sound.playPowerTick(0.1);
  }

  _onPointerMove(e) {
    if (this.state.shopOpen || this.state.titleOpen) return;
    if (this.state.chargingPower && this.state.activePointerId !== null && e.pointerId !== this.state.activePointerId) {
      return;
    }
    const pos = this.renderer.clientToScreen(e.clientX, e.clientY);

    const btn = this.renderer.hitTestButton(pos.x, pos.y);
    this.renderer.hoveredBtnId = btn ? btn.id : null;
    this.canvas.style.cursor = btn && !btn.disabled ? 'pointer' : 'crosshair';

    if (!this.state.isMoving && this.state.phase === 'playing') {
      const cueBall = this.state.balls.find((b) => b.isCue);
      const inTable = pos.y >= TABLE.outerTop && pos.y <= TABLE.outerBottom;
      if (cueBall && !cueBall.pocketed && (this.state.chargingPower || inTable)) {
        const dx = pos.x - cueBall.x;
        const dy = pos.y - cueBall.y;
        const d = Math.hypot(dx, dy);
        if (d > 6) {
          this.state.aimDirX = dx / d;
          this.state.aimDirY = dy / d;
          this.state.aimCursorX = pos.x;
          this.state.aimCursorY = pos.y;
        }
      }
    }
  }

  _onPointerUp(e) {
    if (!this.state.chargingPower) return;
    if (this.state.activePointerId !== null && e.pointerId !== this.state.activePointerId) return;
    const power = this.state.aimPower;
    this._cancelCharge();

    if (power >= 0.05) {
      this._fireShot(power);
    }
  }

  _onPointerCancel(e) {
    if (!this.state.chargingPower) return;
    if (this.state.activePointerId !== null && e.pointerId !== this.state.activePointerId) return;
    this._cancelCharge();
  }

  _fireShot(power01) {
    const cueBall = this.state.balls.find((b) => b.isCue);
    if (!cueBall || cueBall.pocketed) return;

    const maxSpeed = 520 * (1 + (this.state.upgrades.cuePower - 1) * 0.08);
    const speed = maxSpeed * (0.18 + 0.82 * power01);

    cueBall.vx = this.state.aimDirX * speed;
    cueBall.vy = this.state.aimDirY * speed;

    for (const b of this.state.balls) {
      b.cushionHits = 0;
      b.bumperHits = 0;
      b.ballHits = 0;
      b.trail = [];
    }

    this.state.isMoving = true;
    this.state.shotInProgress = true;
    this.state.shotPottedCount = 0;
    this.state.shotScoreEarned = 0;
    this.state.shotComboBonusMul = 0;
    this.state.shotScratched = false;
    this.state.shotScratchShielded = false;
    this.state.strikeAnim = 1;

    sound.playStrike(power01);
    this.state.shake = Math.max(this.state.shake, power01 * 3.5);
  }

  _triggerBombBlast(x, y, radius, strength) {
    this.state.shockwaves.push({ x, y, radius, progress: 0, color: 'rgba(255, 123, 28, ALPHA)' });
    this.state.shake = Math.max(this.state.shake, 8);
    sound.playExplosion();

    let affected = 0;
    for (const b of this.state.balls) {
      if (b.pocketed || b.dropping) continue;
      const dx = b.x - x;
      const dy = b.y - y;
      const dist = Math.hypot(dx, dy);
      if (dist > 1 && dist < radius) {
        const falloff = 1 - dist / radius;
        // Minimal knockback on Cue Ball (0.12) so bombs help pot object balls safely!
        const push = strength * (0.35 + 0.65 * falloff) * (b.isCue ? 0.12 : 1);
        b.vx += (dx / dist) * push;
        b.vy += (dy / dist) * push;
        if (!b.isCue) affected++;
      }
    }

    this._spawnBurst(x, y, '#ff7b1c', 22);
    if (affected > 0) {
      const bonus = 80 + affected * 35;
      this._awardPoints(bonus, 0, x, y - 16, `BOOM +${bonus}`, '#ff8c24');
    }
  }

  _handleBallCollision(a, b, impactSpeed, cx, cy) {
    if (impactSpeed > 14) {
      sound.playClack(impactSpeed / 380);
      if (impactSpeed > 120) {
        this._spawnBurst(cx, cy, '#ffd23f', Math.min(8, Math.floor(impactSpeed / 65)));
      }
    }

    for (const ball of [a, b]) {
      if (ball.kind === 'bomb' && !ball.bombDetonated && impactSpeed > 150) {
        ball.bombDetonated = true;
        this._triggerBombBlast(ball.x, ball.y, 110, 320);
      }
    }
  }

  _handlePocketed(ball, pocket) {
    if (ball.isCue) {
      this.state.shotScratched = true;
      sound.playScratch();
      this._spawnBurst(pocket.x, pocket.y, '#ff595e', 16);
      if (this.state.shieldsLeft > 0) {
        this.state.shieldsLeft -= 1;
        this.state.shotScratchShielded = true;
        this._spawnPopup(pocket.x, pocket.y - 14, 'SHIELD SAVE!', '#5ce1ff', 10);
      } else {
        this._spawnPopup(pocket.x, pocket.y - 14, 'SCRATCH!', '#ff595e', 10);
      }
      return;
    }

    if (ball.kind === 'bomb' && !ball.bombDetonated) {
      ball.bombDetonated = true;
      this._triggerBombBlast(pocket.x, pocket.y, 115, 300);
    }

    this.state.shotPottedCount += 1;
    this.state.totalBallsPotted += 1;

    if (ball.kind === 'prism') {
      this.state.shotComboBonusMul += 0.8;
    }

    const baseScore = 100 + (this.state.upgrades.ballValue - 1) * 35;
    let kindMul = 1;
    if (ball.kind === 'gold') kindMul = 2.0;
    else if (ball.kind === 'bomb') kindMul = 1.4;
    else if (ball.kind === 'prism') kindMul = 1.8;

    const n = this.state.shotPottedCount;
    const multiPotMul = 1 + (n - 1) * 0.45 + this.state.shotComboBonusMul;
    const rateMul = 1 + Math.min(2.5, this.state.streak * 0.25);

    let styleMul = 1;
    const tags = [];
    if (ball.cushionHits > 0) {
      styleMul += 0.5;
      tags.push('BANK');
    }
    if (ball.bumperHits > 0) {
      styleMul += 0.3;
      tags.push('BUMPER');
    }
    if (ball.ballHits > 0) {
      styleMul += 0.3;
      tags.push('COMBO');
    }
    if (n >= 2) tags.push(`${n}CHAIN`);

    const finalScore = Math.round(baseScore * kindMul * multiPotMul * rateMul * styleMul);

    // Money source #1: Potting object balls
    const baseCR = (24 + (this.state.upgrades.ballValue - 1) * 7) * (ball.kind === 'gold' ? 1.8 : 1.0);
    const comboCRMul = 1 + (n - 1) * 0.2;
    const finalGold = Math.round(baseCR * comboCRMul);

    sound.playPocket(n, ball.kind !== 'normal');
    const burstColor =
      ball.kind === 'gold' ? '#ffd23f' : ball.kind === 'prism' ? '#ff66d9' : '#4ee86c';
    this._spawnBurst(pocket.x, pocket.y, burstColor, 18);

    this._awardPoints(finalScore, finalGold, pocket.x, pocket.y - 14, `+${finalScore}`, burstColor);
    if (tags.length > 0) {
      this._spawnPopup(pocket.x, pocket.y - 30, tags.slice(0, 2).join(' '), '#ffffff', 8.5);
    }
  }

  _awardPoints(points, goldGain, x, y, label, color) {
    this.state.roundScore += points;
    this.state.totalScore += points;
    this.state.shotScoreEarned += points;
    this.state.gold += goldGain;

    if (this.state.totalScore > this.bestScore) {
      this.bestScore = this.state.totalScore;
      this.state.bestScore = this.bestScore;
      safeSetStorage(STORAGE_BEST_KEY, this.bestScore);
    }

    this._spawnPopup(x, y, label, color, points >= 600 ? 12 : 10.5);
    if (goldGain > 0) {
      this._spawnPopup(x + 22, y + 12, `+${goldGain}CR`, '#ffd23f', 8.5);
    }
  }

  _onShotFinished() {
    this.state.shotInProgress = false;
    if (this.state.shotScoreEarned > this.state.bestSingleShot) {
      this.state.bestSingleShot = this.state.shotScoreEarned;
    }

    const cueBall = this.state.balls.find((b) => b.isCue);
    if (cueBall && cueBall.pocketed) {
      const pos = this._findSafePosition(
        this.state.map.cue[0],
        this.state.map.cue[1],
        cueBall.r,
        this.state.balls
      );
      cueBall.x = pos.x;
      cueBall.y = pos.y;
      cueBall.vx = 0;
      cueBall.vy = 0;
      cueBall.pocketed = false;
      cueBall.dropping = false;
      cueBall.dropProgress = 0;
    }

    const unshieldedScratch = this.state.shotScratched && !this.state.shotScratchShielded;
    const missedShot = this.state.shotPottedCount === 0;

    if (unshieldedScratch || missedShot) {
      this.state.streak = 0;
      this.state.livesLeft = Math.max(0, this.state.livesLeft - 1);
      sound.playScratch();
      this.state.shake = Math.max(this.state.shake, 7);
      const msg = unshieldedScratch ? 'FOUL! LIFE -1' : 'MISS! LIFE -1';
      this._spawnPopup(TABLE.centerX, TABLE.centerY, msg, '#ff595e', 12);
    } else {
      this.state.streak += 1;
    }

    const remainingObjects = this.state.balls.filter((b) => !b.isCue && !b.pocketed).length;

    if (this.state.livesLeft <= 0) {
      this._triggerGameOver(remainingObjects);
    } else if (remainingObjects === 0) {
      this._triggerStageClear();
    }
  }

  _triggerStageClear() {
    this.state.phase = 'round_clear';

    // Immediately save the NEXT unlocked/reached stage so Continue lets you resume right there!
    this._recordReachedStage(this.state.round + 1);
    this._syncContinueUI();

    // Money source #2: Remaining Lives Bonus on Stage Clear
    const perLife = getLifeClearBonusPerLife(this.state.round);
    const lifeBonusGold = this.state.livesLeft * perLife;
    this.state.gold += lifeBonusGold;

    sound.playRoundClear();
    this._spawnBurst(TABLE.centerX, TABLE.centerY, '#4ee86c', 28);
    this._spawnBurst(TABLE.centerX, TABLE.centerY, '#ffd23f', 24);

    this.dom.scTitle.textContent = `STAGE ${String(this.state.round).padStart(2, '0')} CLEAR!`;
    this.dom.scScore.textContent = String(this.state.roundScore).padStart(7, '0');
    this.dom.scLivesLeft.textContent = `${this.state.livesLeft} LIFE (×${perLife})`;
    this.dom.scLifeGold.textContent = `+${String(lifeBonusGold).padStart(4, '0')} CR`;
    this.dom.scTotalGold.textContent = `${String(this.state.gold).padStart(5, '0')} CR`;
    this.dom.stageClearOverlay.classList.remove('hidden');
  }

  _startNextRound() {
    this.state.round += 1;
    this._recordReachedStage(this.state.round);
    this.state.phase = 'playing';
    this.state.roundScore = 0;
    this.state.maxLives = TABLE.startLives + this.state.upgrades.maxLives;
    this.state.livesLeft = this.state.maxLives;
    this.state.shieldsLeft = this.state.upgrades.scratchShield;

    this._hideAllOverlays();
    this._setupStageBoard();
    this._spawnPopup(
      TABLE.centerX,
      TABLE.centerY,
      `ST.${String(this.state.round).padStart(2, '0')} · ${this.state.map.label}`,
      '#5ce1ff',
      11
    );
  }

  _triggerGameOver(remainingObjects) {
    this.state.phase = 'game_over';
    sound.playScratch();
    this._syncContinueUI();
    this.dom.goReason.textContent = `목숨을 모두 잃었습니다! (남은 공 ${remainingObjects}개)`;
    this.dom.goStage.textContent = `STAGE ${String(this.state.round).padStart(2, '0')}`;
    this.dom.goTotal.textContent = String(this.state.totalScore).padStart(7, '0');
    this.dom.goBestShot.textContent = String(this.state.bestSingleShot).padStart(7, '0');
    this.dom.goPotted.textContent = String(this.state.totalBallsPotted).padStart(2, '0');
    this.dom.gameOverOverlay.classList.remove('hidden');
  }

  _spawnBurst(x, y, color, count = 14) {
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2;
      const spd = 65 + (i % 3) * 42;
      this.state.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        size: i % 2 === 0 ? 3 : 2,
        color,
        life: 0.42,
        maxLife: 0.42,
      });
    }
  }

  _spawnPopup(x, y, text, color = '#ffffff', size = 10.5) {
    let px = Math.max(TABLE.playLeft + 46, Math.min(TABLE.playRight - 46, x));
    let py = Math.max(TABLE.playTop + 14, Math.min(TABLE.playBottom - 14, y));

    for (let guard = 0; guard < 5; guard++) {
      const clash = this.state.popups.some(
        (p) => p.life > p.maxLife - 0.35 && Math.abs(p.x - px) < 74 && Math.abs(p.y - py) < 17
      );
      if (!clash) break;
      py = Math.max(TABLE.playTop + 12, py - 17);
    }

    this.state.popups.push({
      x: px,
      y: py,
      vy: -26,
      text,
      color,
      size,
      life: 1.2,
      maxLife: 1.2,
    });
  }

  _loop(nowMs) {
    const dt = Math.min(0.033, Math.max(0.001, (nowMs - this._lastFrame) / 1000));
    this._lastFrame = nowMs;

    this._update(dt);
    this.renderer.render(this.state, nowMs / 1000);

    requestAnimationFrame((t) => this._loop(t));
  }

  _update(dt) {
    const s = this.state;

    if (s.chargingPower) {
      // Gradual powerSlow upgrade slows the gauge sweep so timing exact shots gets easier!
      const sweepSpeed = 1.08 * (1 - s.upgrades.powerSlow * 0.08);
      s.aimPower += s.powerSweepDir * sweepSpeed * dt;
      if (s.aimPower >= 1) {
        s.aimPower = 1;
        s.powerSweepDir = -1;
      } else if (s.aimPower <= 0.08) {
        s.aimPower = 0.08;
        s.powerSweepDir = 1;
      }
      const orbStep = Math.max(1, Math.round(s.aimPower * 10));
      if (orbStep !== s.lastPowerOrbStep) {
        s.lastPowerOrbStep = orbStep;
        sound.playPowerTick(s.aimPower);
      }
    }

    if (s.strikeAnim > 0) s.strikeAnim = Math.max(0, s.strikeAnim - dt * 5.6);
    if (s.shake > 0) s.shake = Math.max(0, s.shake - dt * 26);

    if (s.isMoving) {
      for (const b of s.balls) {
        if (b.pocketed || b.dropping) continue;
        const spd = Math.hypot(b.vx, b.vy);
        if (spd > 105) {
          b.trail.push({ x: b.x, y: b.y });
          if (b.trail.length > 7) b.trail.shift();
        } else if (b.trail.length > 0) {
          b.trail.shift();
        }
      }

      const stillMoving = stepPhysics(s, dt, {
        onBallCollision: (a, b, spd, cx, cy) => this._handleBallCollision(a, b, spd, cx, cy),
        onCushion: (_ball, impact) => sound.playCushion(impact / 360),
        onBumper: (_ball, obs) => {
          sound.playBumper();
          this._spawnBurst(obs.x, obs.y, '#5ce1ff', 10);
        },
        onPocket: (ball, pocket) => this._handlePocketed(ball, pocket),
      });

      s.isMoving = stillMoving;
      if (!stillMoving && s.shotInProgress) {
        this._onShotFinished();
      }
    }

    for (let i = s.particles.length - 1; i >= 0; i--) {
      const pt = s.particles[i];
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vx *= Math.exp(-4.5 * dt);
      pt.vy *= Math.exp(-4.5 * dt);
      pt.life -= dt;
      if (pt.life <= 0) s.particles.splice(i, 1);
    }

    for (let i = s.shockwaves.length - 1; i >= 0; i--) {
      const sw = s.shockwaves[i];
      sw.progress += dt * 3.4;
      if (sw.progress >= 1) s.shockwaves.splice(i, 1);
    }

    for (let i = s.popups.length - 1; i >= 0; i--) {
      const pop = s.popups[i];
      pop.y += pop.vy * dt;
      pop.vy *= Math.exp(-2.4 * dt);
      pop.life -= dt;
      if (pop.life <= 0) s.popups.splice(i, 1);
    }
  }
}

window.addEventListener('DOMContentLoaded', () => {
  window.lunarForgeGame = new LunarForgeGame();
});
})(window.PF = window.PF || {});
