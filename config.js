(function (PF) {
const SCREEN = {
  width: 400,
  height: 660,
};

const TABLE = {
  outerLeft: 18,
  outerTop: 92,
  outerRight: 382,
  outerBottom: 618,
  frame: 12,
  get playLeft() { return this.outerLeft + this.frame; },      // 30
  get playRight() { return this.outerRight - this.frame; },    // 370
  get playTop() { return this.outerTop + this.frame; },        // 104
  get playBottom() { return this.outerBottom - this.frame; },  // 606
  get playWidth() { return this.playRight - this.playLeft; },  // 340
  get playHeight() { return this.playBottom - this.playTop; }, // 502
  get centerX() { return (this.playLeft + this.playRight) / 2; }, // 200
  get centerY() { return (this.playTop + this.playBottom) / 2; }, // 355
  baseBallRadius: 9.5,
  cueBallRadius: 9.5,
  basePocketRadius: 21,
  startBallCount: 6,
  startLives: 3,
};

const STAGE_THEMES = [
  { name: 'LUNAR MAGENTA', bg: '#dc30d4', speckle: '#751270', crater: '#0b040d', felt: '#1f6200', feltEdge: '#134200' },
  { name: 'LUNAR PINK',    bg: '#f26ca8', speckle: '#8c2856', crater: '#14050c', felt: '#1d6104', feltEdge: '#124002' },
  { name: 'LUNAR GREEN',   bg: '#26b836', speckle: '#0d6318', crater: '#041407', felt: '#195c08', feltEdge: '#0e3b04' },
  { name: 'LUNAR MINT',    bg: '#9ef5c6', speckle: '#3c966a', crater: '#0a1f16', felt: '#1d6202', feltEdge: '#114200' },
];

function getStageTheme(stage) {
  return STAGE_THEMES[(Math.max(1, stage) - 1) % STAGE_THEMES.length];
}

const BALL_COLORS = [
  null,
  { main: '#2b68ff', hi: '#8ab4ff', dark: '#102d8a', stripe: false },
  { main: '#9a9614', hi: '#e6e15a', dark: '#545107', stripe: false },
  { main: '#2eb82e', hi: '#82f582', dark: '#115c11', stripe: false },
  { main: '#e040e0', hi: '#ff9eff', dark: '#751575', stripe: false },
  { main: '#eb4970', hi: '#ff9cb4', dark: '#7d1631', stripe: false },
  { main: '#f25c16', hi: '#ffab75', dark: '#802604', stripe: false },
  { main: '#c46c12', hi: '#f2b161', dark: '#633305', stripe: false },
  { main: '#242936', hi: '#6a748c', dark: '#08090d', stripe: false },
  { main: '#f2cc1c', hi: '#fff48f', dark: '#856c07', stripe: true },
  { main: '#38a6ff', hi: '#9ee0ff', dark: '#124e82', stripe: true },
  { main: '#ff4242', hi: '#ff9e9e', dark: '#801414', stripe: true },
  { main: '#a84dff', hi: '#dcadff', dark: '#4d1587', stripe: true },
  { main: '#ff8a24', hi: '#ffca8f', dark: '#8a4008', stripe: true },
  { main: '#2ee07b', hi: '#9effc6', dark: '#0d6e38', stripe: true },
  { main: '#e62e6b', hi: '#ff91b6', dark: '#730d2f', stripe: true },
];

const CUE_TIERS = [
  { name: 'STANDARD', minLv: 0,  shaft: '#f2d29b', butt: '#8c3b19', wrap: '#26130b', accent: '#ffd23f', glow: null },
  { name: 'CYBER',    minLv: 5,  shaft: '#d9ecff', butt: '#243c7a', wrap: '#0e1733', accent: '#5ce1ff', glow: '#5ce1ff' },
  { name: 'SOLAR',    minLv: 10, shaft: '#fff4a3', butt: '#a85b0c', wrap: '#472204', accent: '#ffd23f', glow: '#ffd23f' },
  { name: 'LUNAR EX', minLv: 15, shaft: '#f5ccff', butt: '#6c1fa8', wrap: '#24083d', accent: '#ff66d9', glow: '#ff66d9' },
];

// 12 Iconic Shaped Lunar Ball Table Geometries (keyed by ID so multiple stages reuse tables with unique ball layouts!)
const MAP_SHAPES = {
  classic: {
    name: 'CLASSIC',
    outer: [[30, 104], [370, 104], [370, 606], [30, 606]],
    inners: [],
    studs: [],
    pockets: [[38, 112], [362, 112], [32, 355], [368, 355], [38, 598], [362, 598]],
    cue: [200, 515],
  },
  h_arena: {
    name: 'H-ARENA',
    outer: [
      [30, 104], [370, 104], [370, 285], [282, 285],
      [282, 425], [370, 425], [370, 606], [30, 606],
      [30, 425], [118, 425], [118, 285], [30, 285],
    ],
    inners: [],
    studs: [],
    pockets: [[38, 112], [362, 112], [38, 277], [362, 277], [38, 598], [362, 598]],
    cue: [200, 520],
  },
  x_wedge: {
    name: 'X-WEDGE',
    outer: [
      [30, 104], [370, 104], [370, 245], [272, 355],
      [370, 465], [370, 606], [30, 606], [30, 465],
      [128, 355], [30, 245],
    ],
    inners: [],
    studs: [],
    pockets: [[38, 112], [362, 112], [38, 240], [362, 240], [38, 598], [362, 598]],
    cue: [200, 520],
  },
  z_zone: {
    name: 'Z-ZONE',
    outer: [
      [30, 104], [370, 104], [370, 245], [205, 455],
      [370, 455], [370, 606], [30, 606], [30, 455],
      [195, 245], [30, 245],
    ],
    inners: [],
    studs: [],
    pockets: [[38, 112], [362, 112], [38, 237], [362, 463], [38, 598], [362, 598]],
    cue: [200, 534],
  },
  octagon: {
    name: 'OCTAGON',
    outer: [
      [106, 104], [294, 104], [370, 180], [370, 530],
      [294, 606], [106, 606], [30, 530], [30, 180],
    ],
    inners: [],
    studs: [],
    pockets: [[114, 114], [286, 114], [36, 355], [364, 355], [114, 596], [286, 596]],
    cue: [200, 515],
  },
  v_shield: {
    name: 'V-SHIELD',
    outer: [
      [30, 104], [130, 104], [200, 192], [270, 104],
      [370, 104], [370, 475], [250, 606], [150, 606], [30, 475],
    ],
    inners: [],
    studs: [],
    pockets: [[38, 112], [362, 112], [38, 468], [362, 468], [156, 596], [244, 596]],
    cue: [200, 526],
  },
  cross: {
    name: 'CROSS +',
    outer: [
      [116, 104], [284, 104], [284, 210], [370, 210],
      [370, 500], [284, 500], [284, 606], [116, 606],
      [116, 500], [30, 500], [30, 210], [116, 210],
    ],
    inners: [],
    studs: [],
    pockets: [[124, 112], [276, 112], [38, 355], [362, 355], [124, 598], [276, 598]],
    cue: [200, 524],
  },
  donut: {
    name: 'DONUT O',
    outer: [
      [74, 104], [326, 104], [370, 148], [370, 562],
      [326, 606], [74, 606], [30, 562], [30, 148],
    ],
    inners: [[[152, 295], [248, 295], [248, 415], [152, 415]]],
    studs: [],
    pockets: [[80, 114], [320, 114], [36, 355], [364, 355], [80, 596], [320, 596]],
    cue: [200, 524],
  },
  arrow: {
    name: 'ARROW',
    outer: [
      [200, 104], [370, 265], [285, 265], [285, 606],
      [115, 606], [115, 265], [30, 265],
    ],
    inners: [],
    studs: [],
    pockets: [[200, 124], [48, 255], [352, 255], [124, 435], [124, 598], [276, 598]],
    cue: [200, 526],
  },
  pyramid: {
    name: 'PYRAMID',
    outer: [[200, 104], [370, 584], [350, 606], [50, 606], [30, 584]],
    inners: [],
    studs: [],
    pockets: [[200, 132], [116, 355], [284, 355], [52, 592], [200, 598], [348, 592]],
    cue: [200, 524],
  },
  stud40: {
    name: 'STUD-40',
    outer: [[30, 104], [370, 104], [370, 606], [30, 606]],
    inners: [],
    studs: [
      { x: 108, y: 215, w: 18, h: 18, kind: 'stud', flash: 0 },
      { x: 108, y: 265, w: 18, h: 18, kind: 'stud', flash: 0 },
      { x: 108, y: 315, w: 18, h: 18, kind: 'stud', flash: 0 },
      { x: 108, y: 365, w: 18, h: 18, kind: 'stud', flash: 0 },
      { x: 108, y: 415, w: 18, h: 18, kind: 'stud', flash: 0 },
      { x: 292, y: 215, w: 18, h: 18, kind: 'stud', flash: 0 },
      { x: 292, y: 265, w: 18, h: 18, kind: 'stud', flash: 0 },
      { x: 292, y: 315, w: 18, h: 18, kind: 'stud', flash: 0 },
      { x: 292, y: 365, w: 18, h: 18, kind: 'stud', flash: 0 },
      { x: 292, y: 415, w: 18, h: 18, kind: 'stud', flash: 0 },
    ],
    pockets: [[38, 112], [362, 112], [32, 355], [368, 355], [38, 598], [362, 598]],
    cue: [200, 522],
  },
  sawtooth: {
    name: 'SAWTOOTH',
    outer: [
      [30, 104], [370, 104], [370, 170], [342, 208], [370, 246],
      [342, 284], [370, 322], [342, 360], [370, 398], [342, 436],
      [370, 474], [342, 512], [370, 550], [370, 606], [30, 606],
      [30, 550], [58, 512], [30, 474], [58, 436], [30, 398],
      [58, 360], [30, 322], [58, 284], [30, 246], [58, 208], [30, 170],
    ],
    inners: [],
    studs: [],
    pockets: [[38, 112], [362, 112], [44, 360], [356, 360], [38, 598], [362, 598]],
    cue: [200, 522],
  },
};

// 24 Deterministic Handcrafted Lunar Ball Stages (same tables with distinct puzzle ball formations!)
const LUNAR_STAGES = [
  // 01: Classic 6-ball triangle
  { map: 'classic', label: 'CLASSIC TRI', cue: [200, 515], balls: [[200, 265], [189, 246], [211, 246], [178, 227], [200, 227], [222, 227]] },
  // 02: Classic Twin Wings (same Classic table, Lunar Ball Stage 02 rail-wing formation!)
  { map: 'classic', label: 'CLASSIC WING', cue: [200, 480], balls: [[86, 175], [86, 225], [86, 275], [314, 175], [314, 225], [314, 275]] },
  // 03: H-Arena Twin Trio
  { map: 'h_arena', label: 'H-ARENA DUO', cue: [200, 520], balls: [[110, 185], [134, 185], [122, 208], [266, 185], [290, 185], [278, 208]] },
  // 04: X-Wedge Diamond
  { map: 'x_wedge', label: 'X-DIAMOND', cue: [200, 520], balls: [[200, 170], [168, 204], [232, 204], [140, 238], [260, 238], [200, 238]] },
  // 05: Z-Zone Diagonal Slash
  { map: 'z_zone', label: 'Z-SLASH', cue: [200, 534], balls: [[120, 168], [165, 175], [215, 182], [265, 188], [238, 265], [190, 330]] },
  // 06: Octagon Upper Arc (7 balls)
  { map: 'octagon', label: 'OCTA ARC', cue: [200, 515], balls: [[112, 228], [138, 194], [168, 172], [200, 164], [232, 172], [262, 194], [288, 228]] },
  // 07: Classic Vertical Chain Spine (same Classic table, straight billiard chain!)
  { map: 'classic', label: 'CLASSIC LINE', cue: [200, 525], balls: [[200, 155], [200, 192], [200, 229], [200, 266], [200, 303], [162, 210], [238, 210]] },
  // 08: V-Shield V-Formation (7 balls)
  { map: 'v_shield', label: 'V-CHEVRON', cue: [200, 526], balls: [[200, 320], [168, 286], [232, 286], [136, 252], [264, 252], [104, 218], [296, 218]] },
  // 09: Cross + Plus Formation (7 balls)
  { map: 'cross', label: 'CROSS PLUS', cue: [200, 526], balls: [[200, 245], [200, 280], [200, 315], [165, 280], [235, 280], [120, 280], [280, 280]] },
  // 10: Donut O Orbital Ring (8 balls around center space hole!)
  { map: 'donut', label: 'DONUT RING', cue: [200, 524], balls: [[200, 215], [132, 240], [268, 240], [102, 310], [298, 310], [102, 395], [298, 395], [200, 456]] },
  // 11: H-Arena Horizontal Bar (same H-Arena, wide top + mid gate!)
  { map: 'h_arena', label: 'H-GATE BAR', cue: [200, 525], balls: [[100, 192], [140, 192], [180, 192], [220, 192], [260, 192], [300, 192], [176, 330], [224, 330]] },
  // 12: Arrow Spearhead (7 balls)
  { map: 'arrow', label: 'ARROWHEAD', cue: [200, 526], balls: [[200, 182], [166, 214], [234, 214], [132, 244], [268, 244], [176, 290], [224, 290]] },
  // 13: Pyramid Stacked Rows (7 balls)
  { map: 'pyramid', label: 'PYRAMID ROW', cue: [200, 526], balls: [[200, 224], [176, 272], [224, 272], [148, 326], [200, 326], [252, 326], [200, 372]] },
  // 14: Stud-40 Classic Arch (Stage 40 homage!)
  { map: 'stud40', label: 'STUD-40 ARCH', cue: [200, 526], balls: [[148, 175], [174, 158], [200, 175], [226, 158], [252, 175], [170, 232], [230, 232]] },
  // 15: Octagon Pocket Snipers (same Octagon, pocket-hugging layout!)
  { map: 'octagon', label: 'OCTA SNIPE', cue: [200, 515], balls: [[142, 158], [258, 158], [86, 265], [314, 265], [86, 355], [314, 355], [176, 242], [224, 242]] },
  // 16: Sawtooth Center Diamond (8 balls)
  { map: 'sawtooth', label: 'SAW DIAMOND', cue: [200, 526], balls: [[200, 176], [170, 210], [230, 210], [140, 244], [200, 244], [260, 244], [170, 278], [230, 278]] },
  // 17: X-Wedge Twin Gates (same X-Wedge, vertical rail clusters!)
  { map: 'x_wedge', label: 'X-TWIN RAIL', cue: [200, 520], balls: [[90, 165], [90, 205], [310, 165], [310, 205], [176, 240], [224, 240], [176, 355], [224, 355]] },
  // 18: Donut O Twin Pillars (same Donut, upper + lower symmetry!)
  { map: 'donut', label: 'DONUT TWIN', cue: [200, 530], balls: [[152, 190], [200, 190], [248, 190], [176, 224], [224, 224], [104, 355], [296, 355], [200, 456]] },
  // 19: Z-Zone Double Deck (same Z-Zone, upper bar + lower deck!)
  { map: 'z_zone', label: 'Z-DOUBLE', cue: [200, 536], balls: [[102, 172], [150, 172], [200, 172], [250, 172], [298, 172], [226, 268], [186, 336], [146, 404]] },
  // 20: Cross + Corner Guard (same Cross, 4 arms loaded!)
  { map: 'cross', label: 'CROSS ARMS', cue: [200, 528], balls: [[176, 166], [224, 166], [88, 290], [88, 355], [312, 290], [312, 355], [176, 268], [224, 268]] },
  // 21: V-Shield Crown (same V-Shield, twin high alcoves!)
  { map: 'v_shield', label: 'V-CROWN', cue: [200, 528], balls: [[94, 165], [94, 205], [306, 165], [306, 205], [155, 285], [200, 285], [245, 285], [200, 326]] },
  // 22: Arrow Corridor Line (same Arrow, central shaft charge!)
  { map: 'arrow', label: 'ARROW SHAFT', cue: [200, 532], balls: [[200, 175], [200, 212], [200, 249], [200, 286], [200, 323], [154, 226], [246, 226], [164, 360], [236, 360]] },
  // 23: Stud-40 Corridor Gauntlet (same Stud-40, lane ambush!)
  { map: 'stud40', label: 'STUD GAUNTLET', cue: [200, 530], balls: [[154, 195], [200, 195], [246, 195], [154, 265], [246, 265], [200, 315], [154, 365], [246, 365], [200, 415]] },
  // 24: Sawtooth Full 10-Ball Pyramid Finale!
  { map: 'sawtooth', label: 'SAW FINALE', cue: [200, 530], balls: [[200, 290], [188, 270], [212, 270], [176, 250], [200, 250], [224, 250], [164, 230], [188, 230], [212, 230], [236, 230]] },
];

function getStageSpec(stage) {
  const idx = (Math.max(1, stage) - 1) % LUNAR_STAGES.length;
  const spec = LUNAR_STAGES[idx];
  const shape = MAP_SHAPES[spec.map];
  return {
    stageNum: stage,
    label: spec.label,
    mapName: shape.name,
    outer: shape.outer,
    inners: shape.inners,
    studs: shape.studs.map((s) => ({ ...s, flash: 0 })),
    pockets: shape.pockets,
    cue: spec.cue || shape.cue,
    balls: spec.balls,
  };
}

function createMapPockets(map) {
  return map.pockets.map(([x, y], idx) => ({
    id: idx + 1,
    x,
    y,
    kind: 'fixed',
  }));
}

function getLifeClearBonusPerLife(stage) {
  return 55 + (Math.max(1, stage) - 1) * 18;
}

// Focused, gradual, helpful upgrades ONLY (Cue + Ball; NO hole upgrades so cue ball never scratches more!)
const INITIAL_UPGRADES = {
  // Cue
  aimGuide: 1,
  powerSlow: 0,
  cuePower: 1,
  maxLives: 0,
  scratchShield: 0,
  heavyCue: 0,

  // Ball
  ballMagnet: 0,
  slimBalls: 0,
  ballGlide: 1,
  ballValue: 1,
  goldBalls: 0,
  bombBalls: 0,
  prismBalls: 0,
};

const UPGRADE_DEFS = {
  cue: [
    {
      id: 'aimGuide',
      name: '벽 반사 조준선 확장',
      sprite: 'aimGuide',
      desc: '벽·사선·구조물 반사 경로와 목적구 진행선을 점진적으로 확장합니다.',
      maxLv: 6,
      baseCost: 60,
      costMul: 1.55,
      formatVal: (lv) => ['', '1벽반사', '1벽+충돌', '목적구반사', '2벽연속', '2벽+확장', '3벽레이저'][lv] || `Lv.${lv}`,
    },
    {
      id: 'powerSlow',
      name: '파워 게이지 정밀 감속',
      sprite: 'powerSlow',
      desc: '왕복하는 PWR 게이지 속도를 천천히 낮춰 원하는 힘으로 맞추기 쉽게 합니다.',
      maxLv: 5,
      baseCost: 55,
      costMul: 1.5,
      formatVal: (lv) => `속도 ${Math.round((1 - lv * 0.08) * 100)}%`,
    },
    {
      id: 'cuePower',
      name: '타격 파워 강화',
      sprite: 'cuePower',
      desc: '최대 샷 스피드와 브레이크 힘을 점진적으로 높입니다.',
      maxLv: 8,
      baseCost: 55,
      costMul: 1.48,
      formatVal: (lv) => `${Math.round(100 + (lv - 1) * 8)}%`,
    },
    {
      id: 'maxLives',
      name: '최대 목숨 증가',
      sprite: 'maxShots',
      desc: '최대 목숨(LIFE)이 늘어 생존력과 스테이지 클리어 잔여 목숨 보상이 커집니다.',
      maxLv: 5,
      baseCost: 90,
      costMul: 1.65,
      formatVal: (lv) => `${TABLE.startLives + lv} LIFE`,
    },
    {
      id: 'scratchShield',
      name: '파울 실드',
      sprite: 'scratchShield',
      desc: '흰 공이 홀에 빠져도 목숨 감소와 RATE 초기화를 막아줍니다.',
      maxLv: 3,
      baseCost: 95,
      costMul: 1.75,
      formatVal: (lv) => `${lv}회/스테이지`,
    },
    {
      id: 'heavyCue',
      name: '안정 큐볼',
      sprite: 'heavyCue',
      desc: '흰 공이 충돌 후 안정적으로 제어되어 엉뚱한 홀로 빠질 위험을 줄입니다.',
      maxLv: 5,
      baseCost: 75,
      costMul: 1.52,
      formatVal: (lv) => `질량 ${(1 + lv * 0.14).toFixed(2)}x`,
    },
  ],
  ball: [
    {
      id: 'ballMagnet',
      name: '목적구 홀 유도',
      sprite: 'ballMagnet',
      desc: '목적구에만 작동! 홀 근처를 스치는 목적구를 부드럽게 홀로 유도합니다. (흰 공 미적용)',
      maxLv: 6,
      baseCost: 70,
      costMul: 1.54,
      formatVal: (lv) => (lv === 0 ? 'OFF' : `유도 Lv.${lv}`),
    },
    {
      id: 'slimBalls',
      name: '슬림 목적구',
      sprite: 'slimBalls',
      desc: '목적구 크기만 살짝 줄여 좁은 각도와 홀 진입이 쉬워집니다. (흰 공 크기 유지)',
      maxLv: 5,
      baseCost: 75,
      costMul: 1.55,
      formatVal: (lv) => `목적구 ${Math.round((1 - lv * 0.03) * 100)}%`,
    },
    {
      id: 'ballGlide',
      name: '초탄성 & 구름 효율',
      sprite: 'ballGlide',
      desc: '벽 반발력과 구름 효율을 높여 긴 쿠션 샷이 끝까지 닿도록 돕습니다.',
      maxLv: 6,
      baseCost: 65,
      costMul: 1.5,
      formatVal: (lv) => `반발 ${Math.round((0.86 + (lv - 1) * 0.018) * 100)}%`,
    },
    {
      id: 'ballValue',
      name: '공 가치 증폭 (점수·돈)',
      sprite: 'ballValue',
      desc: '공을 넣을 때 얻는 점수와 CR(돈)을 꾸준히 높입니다.',
      maxLv: 8,
      baseCost: 60,
      costMul: 1.48,
      formatVal: (lv) => `${100 + (lv - 1) * 35}점 / ${24 + (lv - 1) * 7}CR`,
    },
    {
      id: 'goldBalls',
      name: '황금 공 변환',
      sprite: 'goldBalls',
      desc: '앞쪽 번호 목적구부터 2배 점수·1.8배 CR을 주는 황금 공으로 고정 변환합니다.',
      maxLv: 4,
      baseCost: 85,
      costMul: 1.55,
      formatVal: (lv) => `${lv}개`,
    },
    {
      id: 'bombBalls',
      name: '폭탄 공 변환',
      sprite: 'bombBalls',
      desc: '충돌·포켓 시 충격파로 주변 목적구를 홀 방향으로 밀어냅니다. (흰 공 영향 최소)',
      maxLv: 3,
      baseCost: 105,
      costMul: 1.65,
      formatVal: (lv) => `${lv}개`,
    },
    {
      id: 'prismBalls',
      name: '프리즘 공 변환',
      sprite: 'prismBalls',
      desc: '포켓 시 1.8배 점수와 함께 현재 샷 콤보 배율을 +0.8x 증폭합니다.',
      maxLv: 3,
      baseCost: 110,
      costMul: 1.65,
      formatVal: (lv) => `${lv}개`,
    },
  ],
};

function getUpgradeCost(def, currentLv) {
  const isZeroBased = INITIAL_UPGRADES[def.id] === 0;
  const step = isZeroBased ? currentLv : currentLv - 1;
  return Math.round((def.baseCost * Math.pow(def.costMul, step)) / 5) * 5;
}

Object.assign(PF, {
  SCREEN,
  TABLE,
  STAGE_THEMES,
  getStageTheme,
  BALL_COLORS,
  CUE_TIERS,
  MAP_SHAPES,
  LUNAR_STAGES,
  getStageSpec,
  createMapPockets,
  getLifeClearBonusPerLife,
  INITIAL_UPGRADES,
  UPGRADE_DEFS,
  getUpgradeCost,
});
})(window.PF = window.PF || {});
