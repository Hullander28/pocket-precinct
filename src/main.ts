import './style.css';
import {
  LANDMARKS, PRECINCT_NODE, RoadGraph, WORLD_H, WORLD_W, nodeId,
  type Landmark, type Pt,
} from './graph';
import { cityProps, districtAnchors, renderCity, type CityProp } from './city';
import { Soundscape } from './audio';

type UnitType = 'cruiser' | 'k9' | 'swat' | 'interceptor';
type UnitState = 'ready' | 'enroute' | 'onscene';
type Phase = 'title' | 'playing' | 'paused' | 'shop' | 'over';
type CallKind = 'traffic' | 'disturbance' | 'alarm' | 'burglary' | 'breakin' | 'footchase' | 'robbery' | 'standoff' | 'pursuit';
type CarKind = 'muscle' | 'van' | 'racer';
type SuspectKind = 'burglar' | 'armed';

interface UnitDef {
  type: UnitType;
  name: string;
  short: string;
  sprite: string;
  speed: number;
  cost: number;
}

const UNIT_DEFS: Record<UnitType, UnitDef> = {
  cruiser: { type: 'cruiser', name: 'Cruiser', short: 'CRUISER', sprite: './assets/unit_cruiser.png', speed: 230, cost: 250 },
  k9: { type: 'k9', name: 'K-9 Unit', short: 'K-9', sprite: './assets/unit_k9.png', speed: 250, cost: 350 },
  swat: { type: 'swat', name: 'SWAT Van', short: 'SWAT', sprite: './assets/unit_swat.png', speed: 190, cost: 500 },
  interceptor: { type: 'interceptor', name: 'Interceptor', short: 'INTERCEPT', sprite: './assets/unit_interceptor.png', speed: 330, cost: 400 },
};

interface CallDef {
  kind: CallKind;
  label: string;
  icon: string;
  armed: boolean;
  reward: number;
  resolve: number;
  life: number;
}

const CALLS: Record<CallKind, CallDef> = {
  traffic: { kind: 'traffic', label: 'Traffic Stop', icon: '▲', armed: false, reward: 80, resolve: 2.4, life: 30 },
  disturbance: { kind: 'disturbance', label: 'Disturbance', icon: '!', armed: false, reward: 90, resolve: 2.6, life: 29 },
  alarm: { kind: 'alarm', label: 'Alarm', icon: '◉', armed: false, reward: 110, resolve: 2.8, life: 28 },
  burglary: { kind: 'burglary', label: 'Burglary', icon: '⌂', armed: false, reward: 120, resolve: 3.2, life: 28 },
  breakin: { kind: 'breakin', label: 'Break-in', icon: '▣', armed: false, reward: 130, resolve: 3.4, life: 27 },
  footchase: { kind: 'footchase', label: 'Foot Chase', icon: '»', armed: false, reward: 140, resolve: 3.0, life: 26 },
  robbery: { kind: 'robbery', label: 'Armed Robbery', icon: '$', armed: true, reward: 200, resolve: 4.2, life: 27 },
  standoff: { kind: 'standoff', label: 'Standoff', icon: '✖', armed: true, reward: 220, resolve: 4.6, life: 26 },
  pursuit: { kind: 'pursuit', label: 'Highway Pursuit', icon: '➤', armed: true, reward: 180, resolve: 3.2, life: 25 },
};

const CAR_DEFS: Record<CarKind, { sprite: string; label: string; speed: number; reward: number; w: number }> = {
  muscle: { sprite: 'getaway', label: 'GETAWAY', speed: 150, reward: 180, w: 78 },
  van: { sprite: 'van', label: 'HEIST VAN', speed: 125, reward: 220, w: 82 },
  racer: { sprite: 'racer', label: 'STREET RACER', speed: 205, reward: 200, w: 80 },
};

interface Unit {
  id: number;
  type: UnitType;
  name: string;
  x: number;
  y: number;
  node: string;
  state: UnitState;
  path: Pt[];
  pathIdx: number;
  facing: number;
  targetCall: number | null;
  targetCar: number | null;
  targetSuspect: number | null;
  sceneT: number;
  sceneMax: number;
  bob: number;
}

interface Call {
  id: number;
  kind: CallKind;
  landmark: string;
  x: number;
  y: number;
  node: string;
  life: number;
  maxLife: number;
  assigned: number | null;
  priority: boolean;
  escalated: boolean;
  escalateT: number;
}

interface SuspectCar {
  id: number;
  kind: CarKind;
  x: number;
  y: number;
  node: string;
  prev: string | null;
  path: Pt[];
  pathIdx: number;
  facing: number;
  life: number;
  maxLife: number;
  slowT: number;
  chaser: number | null;
  smokeT: number;
}

interface Suspect {
  id: number;
  kind: SuspectKind;
  x: number;
  y: number;
  node: string;
  prev: string | null;
  path: Pt[];
  pathIdx: number;
  facing: number;
  fleeing: boolean;
  callId: number | null;
  life: number;
  maxLife: number;
  chaser: number | null;
  bob: number;
  ox: number;
  oy: number;
}

interface Popup { x: number; y: number; text: string; color: string; t: number; max: number; }
interface Burst { x: number; y: number; t: number; color: string; }
interface Smoke { x: number; y: number; t: number; }

interface RadioChoice { label: string; apply: () => void; }
interface RadioEvent { msg: string; a: RadioChoice; b: RadioChoice; }

const sound = new Soundscape();
const road = new RoadGraph();

const canvas = document.getElementById('game') as HTMLCanvasElement;
const ctx = canvas.getContext('2d')!;

const el = {
  topbar: document.getElementById('topbar')!,
  dock: document.getElementById('dock')!,
  nightLabel: document.getElementById('nightLabel')!,
  safetyFill: document.getElementById('safetyFill')!,
  cashLabel: document.getElementById('cashLabel')!,
  muteBtn: document.getElementById('muteBtn') as HTMLButtonElement,
  pauseBtn: document.getElementById('pauseBtn') as HTMLButtonElement,
  unitCards: document.getElementById('unitCards')!,
  nearestBtn: document.getElementById('nearestBtn') as HTMLButtonElement,
  title: document.getElementById('title')!,
  startBtn: document.getElementById('startBtn') as HTMLButtonElement,
  shop: document.getElementById('shop')!,
  shopBadge: document.getElementById('shopBadge')!,
  shopTitle: document.getElementById('shopTitle')!,
  shopCash: document.getElementById('shopCash')!,
  shopSummary: document.getElementById('shopSummary')!,
  shopGrid: document.getElementById('shopGrid')!,
  nextNightBtn: document.getElementById('nextNightBtn') as HTMLButtonElement,
  pauseOverlay: document.getElementById('pauseOverlay')!,
  resumeBtn: document.getElementById('resumeBtn') as HTMLButtonElement,
  overOverlay: document.getElementById('overOverlay')!,
  overText: document.getElementById('overText')!,
  retryBtn: document.getElementById('retryBtn') as HTMLButtonElement,
  radio: document.getElementById('radio')!,
  radioMsg: document.getElementById('radioMsg')!,
  radioA: document.getElementById('radioA') as HTMLButtonElement,
  radioB: document.getElementById('radioB') as HTMLButtonElement,
  hint: document.getElementById('hint')!,
  zoomControls: document.getElementById('zoomControls')!,
  zoomInBtn: document.getElementById('zoomInBtn') as HTMLButtonElement,
  zoomOutBtn: document.getElementById('zoomOutBtn') as HTMLButtonElement,
  zoomFitBtn: document.getElementById('zoomFitBtn') as HTMLButtonElement,
};

const images: Record<string, HTMLImageElement> = {};
function loadImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to load ' + src));
    img.src = src;
  });
}

let cityCanvas: HTMLCanvasElement | null = null;
let props: CityProp[] = [];
let districts: { name: string; x: number; y: number }[] = [];

let phase: Phase = 'title';
let night = 1;
let cash = 120;
let safety = 100;
let shiftT = 0;
let shiftDur = 78;
let spawnT = 2;
let nextCallId = 1;
let nextUnitId = 1;
let nextCarId = 1;
let nextSuspectId = 1;
let time = 0;
let cleared = 0;
let missed = 0;
let earned = 0;
let hintT = 0;

let units: Unit[] = [];
let calls: Call[] = [];
let cars: SuspectCar[] = [];
let suspects: Suspect[] = [];
let popups: Popup[] = [];
let bursts: Burst[] = [];
let smokes: Smoke[] = [];

let carSpawned = false;
let footSpawned = false;
let secondCar = false;

let selectedUnit: number | null = null;
let selectedCall: number | null = null;
let selectedCar: number | null = null;
let selectedSuspect: number | null = null;

let radioUsed = false;
let radioOpen = false;
let radioTimer = 0;
let activeRadio: RadioEvent | null = null;

const upgrades = { turbo: false, radar: false, fast: false };

let patrol: Unit | null = null;

// camera
let viewW = 1, viewH = 1, dpr = 1;
let scale = 1;
let fitScale = 1;
let targetScale: number | null = null;
let zoomAnchor: { sx: number; sy: number; wx: number; wy: number } | null = null;
let camX = 0, camY = 0;
let playTop = 44, playBottom = 78;
let velX = 0, velY = 0;
let glide: { x: number; y: number } | null = null;

const keys = new Set<string>();
// camera fit frames the city diamond (with building height) rather than the full canvas margins
const FIT_W = 3120;
const FIT_H = 1840;

function landmark(id: string) { return LANDMARKS.find((l) => l.id === id)!; }

function shiftDuration(n: number) {
  if (n <= 1) return 78;
  if (n === 2) return 80;
  if (n === 3) return 82;
  if (n === 4) return 84;
  return 86;
}

function spawnInterval(n: number) {
  const base = n <= 1 ? 8.2 : n === 2 ? 7.2 : n === 3 ? 6.3 : n === 4 ? 5.5 : n === 5 ? 5.0 : Math.max(3.6, 4.8 - (n - 6) * 0.15);
  return base;
}

function clockLabel() {
  const start = 21 * 60;
  const span = 8 * 60;
  const mins = start + (shiftDur <= 0 ? 0 : (shiftT / shiftDur) * span);
  let h = Math.floor(mins / 60) % 24;
  const m = Math.floor(mins % 60);
  const ap = h >= 12 && h < 24 ? 'PM' : 'AM';
  let h12 = h % 12; if (h12 === 0) h12 = 12;
  const nightName = night <= 5 ? 'NIGHT ' + night : 'ENDLESS ' + night;
  return nightName + ' · ' + h12 + ':' + String(m).padStart(2, '0') + ' ' + ap;
}

function makeUnit(type: UnitType, node: string): Unit {
  const p = road.nodes.get(node)!;
  const count = units.filter((u) => u.type === type).length + 1;
  const def = UNIT_DEFS[type];
  return {
    id: nextUnitId++,
    type,
    name: def.short + (count > 1 ? ' ' + count : ''),
    x: p.x,
    y: p.y,
    node,
    state: 'ready',
    path: [],
    pathIdx: 0,
    facing: 1,
    targetCall: null,
    targetCar: null,
    targetSuspect: null,
    sceneT: 0,
    sceneMax: 1,
    bob: Math.random() * 10,
  };
}

function clearSelection() {
  selectedUnit = null;
  selectedCall = null;
  selectedCar = null;
  selectedSuspect = null;
}

function resetRun() {
  night = 1;
  cash = 120;
  safety = 100;
  cleared = 0;
  missed = 0;
  earned = 0;
  upgrades.turbo = false;
  upgrades.radar = false;
  upgrades.fast = false;
  nextUnitId = 1;
  units = [];
  units.push(makeUnit('cruiser', PRECINCT_NODE));
  units.push(makeUnit('cruiser', nodeId(1, 2)));
  units.push(makeUnit('k9', nodeId(2, 1)));
  units[1].x -= 22; units[1].y += 8;
  units[2].x += 24; units[2].y += 6;
  calls = [];
  cars = [];
  suspects = [];
  popups = [];
  bursts = [];
  smokes = [];
  clearSelection();
}

function startShift(n: number) {
  night = n;
  shiftT = 0;
  shiftDur = shiftDuration(n);
  spawnT = 1.4;
  calls = [];
  cars = [];
  suspects = [];
  popups = [];
  bursts = [];
  smokes = [];
  carSpawned = false;
  footSpawned = false;
  secondCar = false;
  radioUsed = false;
  radioOpen = false;
  radioTimer = 0;
  activeRadio = null;
  el.radio.classList.add('hidden');
  cleared = 0;
  missed = 0;
  earned = 0;
  clearSelection();
  const spots = [PRECINCT_NODE, nodeId(1, 2), nodeId(2, 1), nodeId(2, 3), nodeId(3, 2), nodeId(1, 1)];
  units.forEach((u, i) => {
    const node = spots[i % spots.length];
    const p = road.nodes.get(node)!;
    u.node = node;
    u.x = p.x + (i % 2 === 0 ? -16 : 18);
    u.y = p.y + (i % 3) * 5;
    u.state = 'ready';
    u.path = [];
    u.targetCall = null;
    u.targetCar = null;
    u.targetSuspect = null;
    u.sceneT = 0;
  });
  phase = 'playing';
  showHud(true);
  resize();
  fitCity();
  // start a little closer than full fit? No: overview is the right start, but center on precinct.
  el.title.classList.add('hidden');
  el.shop.classList.add('hidden');
  el.pauseOverlay.classList.add('hidden');
  el.overOverlay.classList.add('hidden');
  setHint('Tap a unit, then a call. Pinch or +/− to zoom.', 5);
  sound.dispatch();
  rebuildDock();
  updateHud();
}

function showHud(on: boolean) {
  el.topbar.classList.toggle('hidden-ui', !on);
  el.dock.classList.toggle('hidden-ui', !on);
  el.zoomControls.classList.toggle('hidden-ui', !on);
}

function setHint(text: string, t: number) {
  el.hint.textContent = text;
  el.hint.classList.remove('hidden');
  hintT = t;
}

function callPool(n: number): CallKind[] {
  const pool: CallKind[] = ['traffic', 'disturbance', 'alarm', 'burglary'];
  if (n >= 1) pool.push('breakin');
  if (n >= 2) pool.push('footchase');
  if (n >= 3) pool.push('robbery', 'pursuit');
  if (n >= 4) pool.push('standoff', 'robbery');
  if (n >= 5) pool.push('standoff', 'pursuit', 'footchase');
  return pool;
}

function landmarkFor(kind: CallKind): Landmark {
  const prefs: Partial<Record<CallKind, string[]>> = {
    robbery: ['bank', 'store', 'gas', 'pawn', 'mart'],
    standoff: ['bank', 'warehouse', 'freight'],
    pursuit: ['gas', 'mart', 'ninedepot', 'motel'],
    breakin: ['warehouse', 'store', 'pawn', 'freight'],
    burglary: ['oak', 'maple', 'elmwood', 'pine', 'willow', 'cedar'],
    footchase: ['diner', 'oak', 'store', 'maple'],
    alarm: ['bank', 'store', 'warehouse', 'hotel', 'cityhall'],
    disturbance: ['diner', 'motel', 'oak', 'gas'],
    traffic: ['gas', 'mart', 'diner', 'ninedepot'],
  };
  const ids = prefs[kind] || LANDMARKS.map((l) => l.id);
  const free = ids.filter((id) => !calls.some((c) => c.landmark === id));
  const pool = free.length ? free : LANDMARKS.filter((l) => !calls.some((c) => c.landmark === l.id)).map((l) => l.id);
  const list = pool.length ? pool : ids;
  const pick = list[Math.floor(Math.random() * list.length)];
  return landmark(pick);
}

function suspectsForCall(kind: CallKind) {
  return kind === 'burglary' || kind === 'robbery' || kind === 'breakin' || kind === 'disturbance' || kind === 'footchase' || kind === 'standoff';
}

function spawnCall(forceKind?: CallKind, forceLandmark?: string) {
  if (calls.length >= 5) return;
  const pool = callPool(night);
  const kind = forceKind || pool[Math.floor(Math.random() * pool.length)];
  const lm = forceLandmark ? landmark(forceLandmark) : landmarkFor(kind);
  if (calls.some((c) => c.landmark === lm.id)) return;
  const def = CALLS[kind];
  const radar = upgrades.radar ? 5 : 0;
  const life = def.life + radar - Math.min(4, Math.max(0, night - 1));
  const call: Call = {
    id: nextCallId++,
    kind,
    landmark: lm.id,
    x: lm.x,
    y: lm.y,
    node: lm.node,
    life,
    maxLife: life,
    assigned: null,
    priority: def.armed,
    escalated: false,
    escalateT: 7 + Math.random() * 4,
  };
  calls.push(call);
  if (suspectsForCall(kind)) {
    const n = kind === 'robbery' || kind === 'standoff' || Math.random() < 0.45 ? 2 : 1;
    for (let i = 0; i < n; i++) spawnStandingSuspect(call, i, kind === 'robbery' || kind === 'standoff' ? 'armed' : 'burglar');
    if (kind === 'footchase') {
      for (const s of suspects.filter((s) => s.callId === call.id)) beginFlee(s);
    }
  }
  if (def.armed) sound.alert();
  else sound.squelch();
}

function spawnStandingSuspect(call: Call, i: number, kind: SuspectKind) {
  const s: Suspect = {
    id: nextSuspectId++,
    kind,
    x: call.x + (i === 0 ? -22 : 26),
    y: call.y + 16 + i * 6,
    node: call.node,
    prev: null,
    path: [],
    pathIdx: 0,
    facing: i === 0 ? -1 : 1,
    fleeing: false,
    callId: call.id,
    life: 999,
    maxLife: 999,
    chaser: null,
    bob: Math.random() * 6,
    ox: (i === 0 ? -22 : 26),
    oy: 16 + i * 6,
  };
  suspects.push(s);
}

function beginFlee(s: Suspect) {
  s.fleeing = true;
  s.callId = null;
  s.life = 26;
  s.maxLife = 26;
  s.node = road.nearestNode({ x: s.x, y: s.y });
  pickSuspectNext(s);
}

function pickWander(node: string, prev: string | null, x: number, y: number) {
  const nbs = road.neighbors(node).filter((n) => n !== prev);
  const opts = nbs.length ? nbs : road.neighbors(node);
  const next = opts[Math.floor(Math.random() * opts.length)] || node;
  const b = road.nodes.get(next)!;
  return { next, path: [{ x, y }, { ...b }] as Pt[] };
}

function pickSuspectNext(s: Suspect) {
  const w = pickWander(s.node, s.prev, s.x, s.y);
  s.prev = s.node;
  s.path = w.path;
  s.pathIdx = 0;
  s.node = w.next;
}

function spawnFootChase(near?: Pt) {
  const nodes = road.allNodes();
  let node = nodes[Math.floor(Math.random() * nodes.length)];
  if (near) node = road.nearestNode(near);
  const p = road.nodes.get(node)!;
  const s: Suspect = {
    id: nextSuspectId++,
    kind: Math.random() < 0.5 ? 'burglar' : 'armed',
    x: p.x,
    y: p.y,
    node,
    prev: null,
    path: [],
    pathIdx: 0,
    facing: 1,
    fleeing: true,
    callId: null,
    life: 28,
    maxLife: 28,
    chaser: null,
    bob: 0,
    ox: 0,
    oy: 0,
  };
  pickSuspectNext(s);
  suspects.push(s);
  footSpawned = true;
  sound.alert();
  setHint('Foot chase! Tap suspect, then K-9.', 4);
  popups.push({ x: p.x, y: p.y - 36, text: 'FOOT CHASE!', color: '#ff7a86', t: 0, max: 1.6 });
}

function carKindForNight(): CarKind {
  const r = Math.random();
  if (night <= 1) return r < 0.7 ? 'muscle' : 'van';
  if (r < 0.38) return 'muscle';
  if (r < 0.7) return 'van';
  return 'racer';
}

function spawnCar(kind?: CarKind) {
  if (cars.length >= 3) return;
  const k = kind || carKindForNight();
  const starts = [nodeId(5, 0), nodeId(5, 1), nodeId(4, 0), nodeId(5, 2), nodeId(0, 5), nodeId(5, 5), nodeId(0, 0)];
  const node = starts[Math.floor(Math.random() * starts.length)];
  const p = road.nodes.get(node)!;
  const car: SuspectCar = {
    id: nextCarId++,
    kind: k,
    x: p.x,
    y: p.y,
    node,
    prev: null,
    path: [],
    pathIdx: 0,
    facing: 1,
    life: 30,
    maxLife: 30,
    slowT: 0,
    chaser: null,
    smokeT: 0,
  };
  const w = pickWander(car.node, null, car.x, car.y);
  car.prev = car.node;
  car.path = w.path;
  car.pathIdx = 0;
  car.node = w.next;
  cars.push(car);
  carSpawned = true;
  sound.alert();
  setHint(CAR_DEFS[k].label + ' spotted! Tap it, then a unit.', 4);
  popups.push({ x: p.x, y: p.y - 34, text: CAR_DEFS[k].label + '!', color: '#ff5a6a', t: 0, max: 1.6 });
}

function speedMult(u: Unit, kind?: CallKind, chase: 'car' | 'foot' | null = null, carKind?: CarKind) {
  let m = 1;
  if (upgrades.turbo) m *= 1.22;
  if (u.type === 'k9' && kind && (kind === 'burglary' || kind === 'breakin' || kind === 'footchase')) m *= 1.6;
  if (u.type === 'k9' && chase === 'foot') m *= 2;
  if (u.type === 'swat' && kind && (kind === 'robbery' || kind === 'standoff')) m *= 2.2;
  if (u.type === 'swat' && chase === 'car' && carKind === 'van') m *= 1.8;
  if (u.type === 'interceptor' && ((kind && kind === 'pursuit') || chase === 'car')) m *= carKind === 'racer' ? 2 : 1.55;
  if (u.type === 'cruiser' && chase === 'car') m *= 1.12;
  return m;
}

function resolveMult(u: Unit, kind: CallKind) {
  let m = 1;
  if (upgrades.fast) m *= 1.45;
  if (u.type === 'k9' && (kind === 'burglary' || kind === 'breakin' || kind === 'footchase')) m *= 2;
  if (u.type === 'swat' && (kind === 'robbery' || kind === 'standoff')) m *= 2.5;
  if (u.type === 'interceptor' && kind === 'pursuit') m *= 2;
  if (u.type === 'cruiser' && (kind === 'traffic' || kind === 'disturbance' || kind === 'alarm')) m *= 1.25;
  return m;
}

function setPath(u: Unit, destNode: string) {
  const from = road.nearestNode({ x: u.x, y: u.y });
  const ids = road.path(from, destNode);
  const pts: Pt[] = [{ x: u.x, y: u.y }];
  for (const id of ids) {
    const p = road.nodes.get(id)!;
    const last = pts[pts.length - 1];
    if (Math.hypot(p.x - last.x, p.y - last.y) > 2) pts.push({ ...p });
  }
  u.path = pts;
  u.pathIdx = 0;
  u.node = destNode;
}

function releaseUnit(u: Unit) {
  u.state = 'ready';
  u.targetCall = null;
  u.targetCar = null;
  u.targetSuspect = null;
  u.path = [];
}

function dispatchToCall(unitId: number, callId: number) {
  const u = units.find((x) => x.id === unitId);
  const c = calls.find((x) => x.id === callId);
  if (!u || !c) return false;
  if (u.state !== 'ready') return false;
  if (c.assigned != null) return false;
  setPath(u, c.node);
  u.state = 'enroute';
  u.targetCall = c.id;
  u.targetCar = null;
  u.targetSuspect = null;
  c.assigned = u.id;
  clearSelection();
  sound.dispatch();
  sound.siren();
  rebuildDock();
  return true;
}

function dispatchToCar(unitId: number, carId: number) {
  const u = units.find((x) => x.id === unitId);
  const car = cars.find((c) => c.id === carId);
  if (!u || !car) return false;
  if (u.state !== 'ready') return false;
  if (u.type === 'k9') {
    setHint('K-9 units chase suspects on foot. Send a Cruiser, Interceptor, or SWAT.', 3);
    return false;
  }
  const dest = road.nearestNode({ x: car.x, y: car.y });
  setPath(u, dest);
  u.state = 'enroute';
  u.targetCall = null;
  u.targetCar = car.id;
  u.targetSuspect = null;
  car.chaser = u.id;
  clearSelection();
  sound.dispatch();
  sound.siren();
  rebuildDock();
  return true;
}

function dispatchToSuspect(unitId: number, sid: number) {
  const u = units.find((x) => x.id === unitId);
  const s = suspects.find((x) => x.id === sid);
  if (!u || !s || !s.fleeing) return false;
  if (u.state !== 'ready') return false;
  const dest = road.nearestNode({ x: s.x, y: s.y });
  setPath(u, dest);
  u.state = 'enroute';
  u.targetCall = null;
  u.targetCar = null;
  u.targetSuspect = s.id;
  s.chaser = u.id;
  clearSelection();
  sound.dispatch();
  sound.siren();
  rebuildDock();
  return true;
}

function bestUnit(filter: (u: Unit) => boolean, tx: number, ty: number, scoreMul: (u: Unit) => number): Unit | null {
  const ready = units.filter((u) => u.state === 'ready' && filter(u));
  if (!ready.length) return null;
  let best: Unit | null = null;
  let bestScore = Infinity;
  for (const u of ready) {
    const score = Math.hypot(u.x - tx, u.y - ty) / (UNIT_DEFS[u.type].speed * scoreMul(u));
    if (score < bestScore) { bestScore = score; best = u; }
  }
  return best;
}

function sendNearest() {
  if (selectedCar != null) {
    const car = cars.find((c) => c.id === selectedCar);
    if (!car) return;
    const u = bestUnit((u) => u.type !== 'k9', car.x, car.y, (u) => speedMult(u, undefined, 'car', car.kind));
    if (u) dispatchToCar(u.id, car.id);
    else setHint('No pursuit unit ready.', 2.5);
    return;
  }
  if (selectedSuspect != null) {
    const s = suspects.find((x) => x.id === selectedSuspect && x.fleeing);
    if (!s) return;
    const u = bestUnit(() => true, s.x, s.y, (u) => (u.type === 'k9' ? 2 : 1));
    if (u) dispatchToSuspect(u.id, s.id);
    else setHint('All units are busy.', 2);
    return;
  }
  const c = calls.find((x) => x.id === selectedCall);
  if (!c) return;
  if (c.assigned != null) { setHint('A unit is already responding.', 2); return; }
  const u = bestUnit(() => true, c.x, c.y, (u) => speedMult(u, c.kind));
  if (!u) { setHint('All units are busy.', 2); return; }
  dispatchToCall(u.id, c.id);
}

function advanceAlong(obj: { x: number; y: number; path: Pt[]; pathIdx: number; facing: number }, distMove: number): boolean {
  let left = distMove;
  while (left > 0 && obj.pathIdx < obj.path.length - 1) {
    const b = obj.path[obj.pathIdx + 1];
    const dx = b.x - obj.x;
    const dy = b.y - obj.y;
    const d = Math.hypot(dx, dy);
    if (d < 0.001) { obj.pathIdx++; continue; }
    if (Math.abs(dx) > 0.4) obj.facing = dx < 0 ? -1 : 1;
    if (d <= left) {
      obj.x = b.x; obj.y = b.y;
      left -= d;
      obj.pathIdx++;
    } else {
      obj.x += (dx / d) * left;
      obj.y += (dy / d) * left;
      left = 0;
    }
  }
  return obj.pathIdx >= obj.path.length - 1;
}

function arriveCall(u: Unit) {
  const c = calls.find((x) => x.id === u.targetCall);
  u.path = [];
  if (!c) { releaseUnit(u); return; }
  u.state = 'onscene';
  u.sceneMax = CALLS[c.kind].resolve / resolveMult(u, c.kind);
  u.sceneT = u.sceneMax;
}

function finishCall(u: Unit) {
  const c = calls.find((x) => x.id === u.targetCall);
  releaseUnit(u);
  if (!c) return;
  const reward = CALLS[c.kind].reward;
  cash += reward;
  earned += reward;
  cleared++;
  popups.push({ x: c.x, y: c.y - 18, text: '+$' + reward, color: '#ffe08a', t: 0, max: 1.4 });
  popups.push({ x: c.x, y: c.y - 42, text: 'CLEARED!', color: '#7dffb2', t: 0, max: 1.3 });
  bursts.push({ x: c.x, y: c.y, t: 0, color: '#7dffb2' });
  // standing suspects at the scene are arrested
  const held = suspects.filter((s) => s.callId === c.id && !s.fleeing);
  if (held.length) {
    popups.push({ x: c.x, y: c.y - 64, text: 'SUSPECT IN CUSTODY', color: '#9fe7ff', t: 0, max: 1.5 });
  }
  suspects = suspects.filter((s) => s.callId !== c.id || s.fleeing);
  calls = calls.filter((x) => x.id !== c.id);
  if (selectedCall === c.id) selectedCall = null;
  sound.cash();
  safety = Math.min(100, safety + 2);
}

function freeChasers(pred: (u: Unit) => boolean) {
  for (const u of units) if (pred(u)) releaseUnit(u);
}

function catchCar(u: Unit, car: SuspectCar) {
  const reward = Math.round(CAR_DEFS[car.kind].reward * 0.55);
  cash += reward;
  earned += reward;
  cleared++;
  bursts.push({ x: car.x, y: car.y, t: 0, color: '#ff5a6a' });
  const bail = car.kind !== 'racer' && (Math.random() < 0.5 || car.slowT > 0);
  popups.push({ x: car.x, y: car.y - 28, text: '+$' + reward, color: '#ffe08a', t: 0, max: 1.4 });
  if (bail) {
    popups.push({ x: car.x, y: car.y - 52, text: 'BAIL OUT!', color: '#ffb13b', t: 0, max: 1.6 });
    const n = car.kind === 'van' ? 2 : 1 + (Math.random() < 0.5 ? 1 : 0);
    for (let i = 0; i < n; i++) {
      const s: Suspect = {
        id: nextSuspectId++,
        kind: car.kind === 'van' ? 'armed' : 'burglar',
        x: car.x + (i === 0 ? -18 : 20),
        y: car.y + 8,
        node: road.nearestNode(car),
        prev: null,
        path: [],
        pathIdx: 0,
        facing: i === 0 ? -1 : 1,
        fleeing: true,
        callId: null,
        life: 24,
        maxLife: 24,
        chaser: null,
        bob: i,
        ox: 0,
        oy: 0,
      };
      pickSuspectNext(s);
      suspects.push(s);
    }
    setHint('Suspects bailed out on foot! Send a K-9 or Cruiser.', 3.5);
  } else {
    popups.push({ x: car.x, y: car.y - 52, text: 'BUSTED!', color: '#7dffb2', t: 0, max: 1.3 });
  }
  freeChasers((x) => x.targetCar === car.id);
  cars = cars.filter((c) => c.id !== car.id);
  if (selectedCar === car.id) selectedCar = null;
  releaseUnit(u);
  sound.cash();
}

function catchSuspect(u: Unit, s: Suspect) {
  const reward = 140;
  cash += reward;
  earned += reward;
  cleared++;
  popups.push({ x: s.x, y: s.y - 24, text: '+$' + reward, color: '#ffe08a', t: 0, max: 1.4 });
  popups.push({ x: s.x, y: s.y - 48, text: 'BUSTED!', color: '#7dffb2', t: 0, max: 1.3 });
  bursts.push({ x: s.x, y: s.y, t: 0, color: '#7dffb2' });
  freeChasers((x) => x.targetSuspect === s.id);
  suspects = suspects.filter((x) => x.id !== s.id);
  if (selectedSuspect === s.id) selectedSuspect = null;
  releaseUnit(u);
  sound.cash();
}

function missCall(c: Call) {
  missed++;
  safety -= c.priority ? 16 : 11;
  popups.push({ x: c.x, y: c.y - 20, text: 'MISSED', color: '#ff5a6a', t: 0, max: 1.4 });
  if (c.assigned != null) {
    const u = units.find((x) => x.id === c.assigned);
    if (u && (u.state === 'enroute' || u.state === 'onscene') && u.targetCall === c.id) releaseUnit(u);
  }
  // if suspects were standing and call missed, they flee
  for (const s of suspects) {
    if (s.callId === c.id && !s.fleeing) beginFlee(s);
  }
  calls = calls.filter((x) => x.id !== c.id);
  if (selectedCall === c.id) selectedCall = null;
  sound.miss();
}

function openRadio() {
  if (radioUsed) return;
  radioUsed = true;
  radioOpen = true;
  radioTimer = 12;
  const spikeCost = 60;
  activeRadio = {
    msg: night % 2 === 1 ? 'Suspects are running. Deploy a spike strip?' : 'Route 9 is heating up. Set a roadblock?',
    a: {
      label: night % 2 === 1 ? 'Spike Strip ($' + spikeCost + ')' : 'Roadblock ($' + spikeCost + ')',
      apply: () => {
        if (cash < spikeCost) { setHint('Not enough cash for that.', 2); return; }
        cash -= spikeCost;
        for (const car of cars) car.slowT = 8;
        for (const c of calls) c.life += 4;
        setHint('Spikes deployed. Suspect cars slowed, calls held longer.', 3);
        sound.buy();
      },
    },
    b: {
      label: 'Call Backup',
      apply: () => {
        for (const c of calls) c.life += 7;
        safety = Math.min(100, safety + 4);
        setHint('Backup called. Call timers extended.', 3);
        sound.dispatch();
      },
    },
  };
  el.radioMsg.textContent = activeRadio.msg;
  el.radioA.textContent = activeRadio.a.label;
  el.radioB.textContent = activeRadio.b.label;
  el.radio.classList.remove('hidden');
  sound.squelch();
}

function closeRadio() {
  radioOpen = false;
  activeRadio = null;
  el.radio.classList.add('hidden');
}

function endShift() {
  if (phase !== 'playing' && phase !== 'paused') return;
  closeRadio();
  if (safety <= 0) {
    phase = 'over';
    el.overText.textContent = 'Safety hit zero on night ' + night + '. Cleared ' + cleared + ' calls.';
    el.overOverlay.classList.remove('hidden');
    showHud(true);
    return;
  }
  phase = 'shop';
  showHud(false);
  el.hint.classList.add('hidden');
  hintT = 0;
  resize();
  el.shop.classList.remove('hidden');
  renderShop();
}

function failIfNeeded() {
  if (safety <= 0 && phase === 'playing') {
    safety = 0;
    endShift();
  }
}

interface ShopItem {
  id: string;
  name: string;
  desc: string;
  cost: number;
  img?: string;
  owned?: boolean;
  buy: () => void;
}

function fleetCount() { return units.length; }

function renderShop() {
  const next = night + 1;
  el.shopBadge.textContent = night >= 5 ? 'ENDLESS PATROL' : 'SHIFT COMPLETE';
  el.shopTitle.textContent = 'PRECINCT GARAGE';
  el.shopCash.textContent = '$' + cash;
  el.shopSummary.innerHTML = [
    'Night ' + night,
    'Cleared ' + cleared,
    'Missed ' + missed,
    'Earned $' + earned,
    'Safety ' + Math.round(safety) + '%',
  ].map((s) => '<div class="sum-chip">' + s + '</div>').join('');
  el.nextNightBtn.textContent = next <= 5 ? 'START NIGHT ' + next + ' ▶' : 'START ENDLESS ' + next + ' ▶';

  const items: ShopItem[] = [
    { id: 'cruiser', name: '+ Cruiser', desc: 'Balanced all-rounder', cost: 250, img: UNIT_DEFS.cruiser.sprite, buy: () => addUnit('cruiser') },
    { id: 'k9', name: '+ K-9', desc: '2x on burglaries & chases', cost: 350, img: UNIT_DEFS.k9.sprite, buy: () => addUnit('k9') },
    { id: 'interceptor', name: '+ Interceptor', desc: 'Fast highway pursuits', cost: 400, img: UNIT_DEFS.interceptor.sprite, buy: () => addUnit('interceptor') },
    { id: 'swat', name: '+ SWAT', desc: '2.5x armed robberies', cost: 500, img: UNIT_DEFS.swat.sprite, buy: () => addUnit('swat') },
    { id: 'turbo', name: 'Turbo Sirens', desc: '+22% fleet speed', cost: 180, owned: upgrades.turbo, buy: () => { upgrades.turbo = true; } },
    { id: 'radar', name: 'Dispatch Radar', desc: '+5s on every call', cost: 160, owned: upgrades.radar, buy: () => { upgrades.radar = true; } },
    { id: 'fast', name: 'Fast Processing', desc: 'Clear scenes faster', cost: 200, owned: upgrades.fast, buy: () => { upgrades.fast = true; } },
  ];
  el.shopGrid.innerHTML = '';
  for (const it of items) {
    const b = document.createElement('button');
    b.className = 'shop-item' + (it.owned ? ' owned' : '');
    const full = ['cruiser', 'k9', 'interceptor', 'swat'].includes(it.id) && fleetCount() >= 6;
    b.disabled = !!it.owned || cash < it.cost || full;
    b.innerHTML = (it.img ? '<img alt="" src="' + it.img + '"/>' : '<div style="height:42px;display:flex;align-items:center;justify-content:center;font-size:26px">★</div>') +
      '<div class="si-name">' + it.name + '</div>' +
      '<div class="si-desc">' + it.desc + '</div>' +
      '<div class="si-cost">' + (it.owned ? 'OWNED' : full ? 'FLEET FULL' : '$' + it.cost) + '</div>';
    b.addEventListener('click', () => {
      if (b.disabled) return;
      if (cash < it.cost) return;
      cash -= it.cost;
      it.buy();
      sound.buy();
      renderShop();
      rebuildDock();
    });
    el.shopGrid.appendChild(b);
  }
}

function addUnit(type: UnitType) {
  units.push(makeUnit(type, PRECINCT_NODE));
}

function updateHud() {
  el.nightLabel.textContent = clockLabel();
  el.cashLabel.textContent = '$' + cash;
  const s = Math.max(0, Math.min(100, safety));
  el.safetyFill.style.width = s + '%';
  el.safetyFill.classList.toggle('warn', s <= 55 && s > 28);
  el.safetyFill.classList.toggle('bad', s <= 28);
  el.muteBtn.textContent = sound.muted ? '🔇' : '🔊';
  const showNearest = (selectedCall != null || selectedCar != null || selectedSuspect != null) && phase === 'playing';
  el.nearestBtn.classList.toggle('hidden', !showNearest);
}

function rebuildDock() {
  el.unitCards.innerHTML = '';
  units.forEach((u, i) => {
    const b = document.createElement('button');
    b.className = 'unit-card' + (selectedUnit === u.id ? ' selected' : '');
    b.dataset.id = String(u.id);
    const pill = u.state === 'ready' ? 'READY' : u.state === 'enroute' ? 'EN ROUTE' : 'ON SCENE';
    b.innerHTML = '<img alt="" src="' + UNIT_DEFS[u.type].sprite + '"/>' +
      '<span class="unit-meta"><span class="unit-name"><span class="unit-key">' + (i + 1) + '</span>' + u.name + '</span>' +
      '<span class="pill ' + u.state + '">' + pill + '</span></span>';
    b.addEventListener('pointerdown', (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      sound.unlock();
      if (phase !== 'playing') return;
      onUnitChosen(u.id);
      drag = { kind: 'unit', id: u.id, x: ev.clientX, y: ev.clientY, moved: false, fromDock: true, camX, camY };
    });
    el.unitCards.appendChild(b);
  });
  updateHud();
}

function refreshDockStatus() {
  const cards = el.unitCards.querySelectorAll<HTMLButtonElement>('.unit-card');
  cards.forEach((card) => {
    const id = Number(card.dataset.id);
    const u = units.find((x) => x.id === id);
    if (!u) return;
    card.classList.toggle('selected', selectedUnit === u.id);
    const pill = card.querySelector('.pill');
    if (pill) {
      const label = u.state === 'ready' ? 'READY' : u.state === 'enroute' ? 'EN ROUTE' : 'ON SCENE';
      if (pill.textContent !== label) {
        pill.textContent = label;
        pill.className = 'pill ' + u.state;
      }
    }
  });
}

function tryDispatchSelectedUnitToTargets(): boolean {
  if (selectedUnit == null) return false;
  return false;
}

function onUnitChosen(id: number) {
  const u = units.find((x) => x.id === id);
  if (!u) return;
  if (selectedCar != null && cars.some((c) => c.id === selectedCar)) { dispatchToCar(id, selectedCar); return; }
  if (selectedSuspect != null && suspects.some((s) => s.id === selectedSuspect && s.fleeing)) { dispatchToSuspect(id, selectedSuspect); return; }
  if (selectedCall != null) {
    const c = calls.find((x) => x.id === selectedCall);
    if (c && c.assigned == null) { dispatchToCall(id, c.id); return; }
  }
  selectedUnit = selectedUnit === id ? null : id;
  selectedCall = null;
  selectedCar = null;
  selectedSuspect = null;
  rebuildDock();
}

function onCallChosen(id: number) {
  const c = calls.find((x) => x.id === id);
  if (!c) return;
  if (selectedUnit != null) {
    const u = units.find((x) => x.id === selectedUnit);
    if (u && u.state === 'ready' && c.assigned == null) { dispatchToCall(u.id, c.id); return; }
  }
  selectedCall = selectedCall === id ? null : id;
  selectedUnit = null;
  selectedCar = null;
  selectedSuspect = null;
  if (selectedCall != null) setHint(CALLS[c.kind].label + ' at ' + landmark(c.landmark).name + ' — tap a unit or SEND NEAREST', 3);
  rebuildDock();
}

function onCarChosen(id: number) {
  const car = cars.find((c) => c.id === id);
  if (!car) return;
  if (selectedUnit != null) { dispatchToCar(selectedUnit, id); return; }
  selectedCar = selectedCar === id ? null : id;
  selectedCall = null;
  selectedUnit = null;
  selectedSuspect = null;
  if (selectedCar != null) setHint(CAR_DEFS[car.kind].label + ' — tap a Cruiser, Interceptor, or SWAT', 3);
  rebuildDock();
}

function onSuspectChosen(id: number) {
  const s = suspects.find((x) => x.id === id);
  if (!s || !s.fleeing) return;
  if (selectedUnit != null) { dispatchToSuspect(selectedUnit, id); return; }
  selectedSuspect = selectedSuspect === id ? null : id;
  selectedCall = null;
  selectedUnit = null;
  selectedCar = null;
  if (selectedSuspect != null) setHint('Fleeing suspect — tap a K-9 or Cruiser, or SEND NEAREST', 3);
  rebuildDock();
}

// ---------- camera ----------
function availSize() {
  return { w: viewW, h: Math.max(120, viewH - playTop - playBottom) };
}

function maxZoom() {
  return Math.max(fitScale * 3.2, 1.05);
}

function resize() {
  dpr = Math.min(2, window.devicePixelRatio || 1);
  viewW = window.innerWidth;
  viewH = window.innerHeight;
  canvas.width = Math.floor(viewW * dpr);
  canvas.height = Math.floor(viewH * dpr);
  canvas.style.width = viewW + 'px';
  canvas.style.height = viewH + 'px';
  const hudOn = phase === 'playing' || phase === 'paused' || phase === 'over';
  const topbarH = hudOn ? el.topbar.getBoundingClientRect().height : 0;
  const dockH = hudOn ? el.dock.getBoundingClientRect().height : 0;
  playTop = topbarH;
  playBottom = dockH;
  const a = availSize();
  fitScale = Math.min(a.w / FIT_W, a.h / FIT_H) * 0.99;
  if (scale < fitScale || !Number.isFinite(scale)) scale = fitScale;
  if (scale > maxZoom()) scale = maxZoom();
  clampCam();
}

function fitCity() {
  scale = fitScale;
  targetScale = null;
  const a = availSize();
  camX = (WORLD_W - a.w / scale) / 2;
  camY = (WORLD_H - a.h / scale) / 2;
  velX = 0; velY = 0;
  glide = null;
  clampCam();
}

function clampCam() {
  const a = availSize();
  const visW = a.w / scale;
  const visH = a.h / scale;
  const padX = Math.min(180, visW * 0.18);
  const padY = Math.min(140, visH * 0.18);
  if (visW >= WORLD_W + padX * 2) camX = (WORLD_W - visW) / 2;
  else camX = Math.max(-padX, Math.min(WORLD_W - visW + padX, camX));
  if (visH >= WORLD_H + padY * 2) camY = (WORLD_H - visH) / 2;
  else camY = Math.max(-padY, Math.min(WORLD_H - visH + padY, camY));
}

function screenToWorld(sx: number, sy: number): Pt {
  return { x: camX + sx / scale, y: camY + (sy - playTop) / scale };
}

function worldToScreen(x: number, y: number): Pt {
  return { x: (x - camX) * scale, y: playTop + (y - camY) * scale };
}

function zoomAt(factor: number, sx: number, sy: number, smooth = false) {
  const before = screenToWorld(sx, sy);
  const next = Math.max(fitScale, Math.min(maxZoom(), scale * factor));
  if (smooth) {
    targetScale = next;
    zoomAnchor = { sx, sy, wx: before.x, wy: before.y };
    return;
  }
  scale = next;
  targetScale = null;
  camX = before.x - sx / scale;
  camY = before.y - (sy - playTop) / scale;
  clampCam();
}

function zoomBy(factor: number) {
  const a = availSize();
  zoomAt(factor, a.w / 2, playTop + a.h / 2, true);
}

function glideTo(x: number, y: number) {
  glide = { x, y };
  velX = 0; velY = 0;
}

function updateCamera(dt: number) {
  if (targetScale != null && zoomAnchor) {
    const diff = targetScale - scale;
    if (Math.abs(diff) < 0.001) {
      scale = targetScale;
      targetScale = null;
    } else {
      scale += diff * Math.min(1, dt * 12);
    }
    camX = zoomAnchor.wx - zoomAnchor.sx / scale;
    camY = zoomAnchor.wy - (zoomAnchor.sy - playTop) / scale;
    if (targetScale == null) zoomAnchor = null;
    clampCam();
  }

  // keyboard pan
  let kx = 0, ky = 0;
  if (keys.has('a') || keys.has('arrowleft')) kx -= 1;
  if (keys.has('d') || keys.has('arrowright')) kx += 1;
  if (keys.has('w') || keys.has('arrowup')) ky -= 1;
  if (keys.has('s') || keys.has('arrowdown')) ky += 1;
  const pads = navigator.getGamepads ? navigator.getGamepads() : [];
  const gp = pads && pads[0];
  if (gp) {
    const ax = gp.axes[0] || 0;
    const ay = gp.axes[1] || 0;
    if (Math.abs(ax) > 0.22) kx += ax;
    if (Math.abs(ay) > 0.22) ky += ay;
    if (gp.buttons[12]?.pressed) ky -= 1;
    if (gp.buttons[13]?.pressed) ky += 1;
    if (gp.buttons[14]?.pressed) kx -= 1;
    if (gp.buttons[15]?.pressed) kx += 1;
  }
  if (kx || ky) {
    glide = null;
    const spd = 620 / Math.max(0.35, scale) * scale; // screen px/s ~ 620
    camX += (kx * 620 * dt) / scale;
    camY += (ky * 620 * dt) / scale;
    void spd;
    clampCam();
  }

  if (glide) {
    const a = availSize();
    const tx = glide.x - (a.w / scale) / 2;
    const ty = glide.y - (a.h / scale) / 2;
    camX += (tx - camX) * Math.min(1, dt * 6);
    camY += (ty - camY) * Math.min(1, dt * 6);
    clampCam();
    if (Math.hypot(tx - camX, ty - camY) < 2) glide = null;
  } else if (!dragPanActive && (Math.abs(velX) > 2 || Math.abs(velY) > 2)) {
    camX += velX * dt;
    camY += velY * dt;
    velX *= Math.pow(0.08, dt);
    velY *= Math.pow(0.08, dt);
    clampCam();
  }
}

// ---------- update ----------
function update(dt: number) {
  time += dt;
  updateCamera(dt);
  if (hintT > 0) {
    hintT -= dt;
    if (hintT <= 0) el.hint.classList.add('hidden');
  }
  for (const p of popups) p.t += dt;
  popups = popups.filter((p) => p.t < p.max);
  for (const b of bursts) b.t += dt;
  bursts = bursts.filter((b) => b.t < 0.7);
  for (const s of smokes) s.t += dt;
  smokes = smokes.filter((s) => s.t < 0.8);

  if (phase === 'title') {
    updatePatrol(dt);
    return;
  }
  if (phase !== 'playing') return;

  shiftT += dt;
  if (shiftT >= shiftDur) { endShift(); return; }

  spawnT -= dt;
  if (spawnT <= 0) {
    spawnCall();
    spawnT = spawnInterval(night) * (0.85 + Math.random() * 0.3);
  }

  // Night 1 showcase: on-foot suspects early, a suspect car ~11s, a foot chase ~15s
  if (!carSpawned && shiftT > (night <= 1 ? 11 : 12)) spawnCar(night <= 1 ? 'muscle' : undefined);
  if (!footSpawned && shiftT > (night <= 1 ? 15 : 18)) {
    const c = calls.find((x) => suspectsForCall(x.kind));
    spawnFootChase(c ? { x: c.x, y: c.y } : undefined);
  }
  if (night >= 3 && carSpawned && !secondCar && shiftT > shiftDur * 0.55) {
    spawnCar(night >= 4 ? 'racer' : 'van');
    secondCar = true;
  }
  if (night >= 2 && shiftT > 6 && calls.length && !calls.some((c) => c.kind === 'burglary') && shiftT < 8) {
    spawnCall('burglary');
  }

  if (!radioUsed && shiftT > shiftDur * 0.38) openRadio();
  if (radioOpen) {
    radioTimer -= dt;
    if (radioTimer <= 0) closeRadio();
  }

  for (const c of [...calls]) {
    if (c.assigned == null) c.life -= dt;
    else {
      const u = units.find((x) => x.id === c.assigned);
      if (!u || u.state === 'enroute') c.life -= dt * 0.35;
    }
    if (!c.escalated && c.assigned == null && (c.kind === 'burglary' || c.kind === 'breakin' || c.kind === 'robbery')) {
      c.escalateT -= dt;
      if (c.escalateT <= 0 && Math.random() < 0.55) {
        c.escalated = true;
        const runners = suspects.filter((s) => s.callId === c.id && !s.fleeing);
        if (runners.length) {
          beginFlee(runners[0]);
          popups.push({ x: runners[0].x, y: runners[0].y - 30, text: 'ON THE RUN!', color: '#ff7a86', t: 0, max: 1.4 });
        }
      } else if (c.escalateT <= 0) {
        c.escalated = true;
      }
    }
    if (c.life <= 0) missCall(c);
  }

  for (const u of units) {
    u.bob += dt;
    if (u.state === 'enroute') {
      const c = u.targetCall != null ? calls.find((x) => x.id === u.targetCall) : undefined;
      const car = u.targetCar != null ? cars.find((x) => x.id === u.targetCar) : undefined;
      const sus = u.targetSuspect != null ? suspects.find((x) => x.id === u.targetSuspect) : undefined;
      if (u.targetCar != null && car) {
        const spd = UNIT_DEFS[u.type].speed * speedMult(u, undefined, 'car', car.kind);
        u.sceneT -= dt;
        if (u.sceneT <= 0 || u.pathIdx >= u.path.length - 1) {
          setPath(u, road.nearestNode({ x: car.x, y: car.y }));
          u.sceneT = 0.5;
        }
        advanceAlong(u, spd * dt);
        if (Math.hypot(u.x - car.x, u.y - car.y) < 46) catchCar(u, car);
      } else if (u.targetCar != null && !car) {
        releaseUnit(u);
      } else if (u.targetSuspect != null && sus && sus.fleeing) {
        const spd = UNIT_DEFS[u.type].speed * speedMult(u, undefined, 'foot');
        u.sceneT -= dt;
        if (u.sceneT <= 0 || u.pathIdx >= u.path.length - 1) {
          setPath(u, road.nearestNode({ x: sus.x, y: sus.y }));
          u.sceneT = 0.45;
        }
        advanceAlong(u, spd * dt);
        if (Math.hypot(u.x - sus.x, u.y - sus.y) < 40) catchSuspect(u, sus);
      } else if (u.targetSuspect != null && !sus) {
        releaseUnit(u);
      } else {
        const spd = UNIT_DEFS[u.type].speed * speedMult(u, c?.kind);
        const done = advanceAlong(u, spd * dt);
        if (done) arriveCall(u);
      }
    } else if (u.state === 'onscene') {
      u.sceneT -= dt;
      if (u.sceneT <= 0) finishCall(u);
    }
  }

  for (const car of [...cars]) {
    car.life -= dt;
    if (car.slowT > 0) car.slowT -= dt;
    const base = CAR_DEFS[car.kind].speed + night * 3;
    const spd = car.slowT > 0 ? base * 0.55 : base;
    const done = advanceAlong(car, spd * dt);
    if (done) {
      const w = pickWander(car.node, car.prev, car.x, car.y);
      car.prev = car.node;
      car.path = w.path;
      car.pathIdx = 0;
      car.node = w.next;
    }
    car.smokeT -= dt;
    if (car.smokeT <= 0) {
      car.smokeT = 0.16;
      smokes.push({ x: car.x - car.facing * 26, y: car.y + 10, t: 0 });
    }
    if (car.life <= 0) {
      safety -= 14;
      missed++;
      popups.push({ x: car.x, y: car.y - 20, text: 'ESCAPED', color: '#ff5a6a', t: 0, max: 1.5 });
      freeChasers((u) => u.targetCar === car.id);
      cars = cars.filter((c) => c.id !== car.id);
      if (selectedCar === car.id) selectedCar = null;
      sound.miss();
    }
  }

  for (const s of [...suspects]) {
    s.bob += dt;
    if (!s.fleeing) {
      const c = calls.find((x) => x.id === s.callId);
      if (!c) { suspects = suspects.filter((x) => x.id !== s.id); continue; }
      continue;
    }
    s.life -= dt;
    const done = advanceAlong(s, 78 * dt);
    if (done) pickSuspectNext(s);
    if (s.life <= 0) {
      safety -= 8;
      missed++;
      popups.push({ x: s.x, y: s.y - 18, text: 'GOT AWAY', color: '#ff5a6a', t: 0, max: 1.4 });
      freeChasers((u) => u.targetSuspect === s.id);
      suspects = suspects.filter((x) => x.id !== s.id);
      if (selectedSuspect === s.id) selectedSuspect = null;
      sound.miss();
    }
  }

  failIfNeeded();
  updateHud();
  refreshDockStatus();
}

function updatePatrol(dt: number) {
  if (!patrol) return;
  const done = advanceAlong(patrol, 120 * dt);
  if (done) {
    const nbs = road.neighbors(patrol.node);
    const next = nbs[Math.floor(Math.random() * nbs.length)] || PRECINCT_NODE;
    const b = road.nodes.get(next)!;
    patrol.path = [{ x: patrol.x, y: patrol.y }, { ...b }];
    patrol.pathIdx = 0;
    patrol.node = next;
  }
}

// ---------- render ----------
interface EdgeBadge { sx: number; sy: number; x: number; y: number; kind: 'call' | 'car' | 'foot'; priority: boolean; }
let badges: EdgeBadge[] = [];

function draw() {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = '#070b14';
  ctx.fillRect(0, 0, viewW, viewH);

  ctx.save();
  ctx.beginPath();
  ctx.rect(0, playTop, viewW, Math.max(0, viewH - playTop - playBottom));
  ctx.clip();

  ctx.translate(0, playTop);
  ctx.scale(scale, scale);
  ctx.translate(-camX, -camY);
  ctx.imageSmoothingEnabled = scale < 1.4;

  if (cityCanvas) ctx.drawImage(cityCanvas, 0, 0);
  else { ctx.fillStyle = '#0b101b'; ctx.fillRect(0, 0, WORLD_W, WORLD_H); }

  if (scale < fitScale * 1.55) drawDistrictLabels();

  const routeUnits = phase === 'title' && patrol ? [] : units;
  for (const u of routeUnits) {
    if (u.state === 'enroute' && u.path.length > 1) drawRoute(u);
  }

  for (const sm of smokes) drawSmoke(sm);
  for (const c of calls) drawCall(c);

  // depth-sort buildings with vehicles and suspects so units on the far side of a block
  // are hidden behind the building instead of appearing on its roof.
  const drawList = phase === 'title' && patrol ? [patrol] : units;
  const layers = [...props].sort((a, b) => a.y - b.y);
  for (const l of layers) l.draw(ctx);
  const actors: { y: number; draw: () => void }[] = [];
  for (const s of suspects) actors.push({ y: s.y, draw: () => drawSuspect(s) });
  for (const car of cars) actors.push({ y: car.y, draw: () => drawCar(car) });
  for (const u of drawList) actors.push({ y: u.y, draw: () => drawUnit(u, phase === 'title') });
  actors.sort((a, b) => a.y - b.y);
  for (const a of actors) a.draw();

  for (const b of bursts) drawBurst(b);
  for (const p of popups) drawPopup(p);

  ctx.restore();

  if (phase === 'playing' || phase === 'paused') drawEdgeBadges();
  else badges = [];
}

function drawDistrictLabels() {
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const px = Math.max(18, 28 / Math.max(scale, 0.15) * Math.min(scale, 0.5));
  void px;
  const size = 34 / Math.max(0.001, 1); // world units; scaled by camera
  ctx.font = '900 ' + size + 'px Trebuchet MS, sans-serif';
  for (const d of districts) {
    ctx.lineWidth = 8;
    ctx.strokeStyle = 'rgba(4, 8, 18, 0.55)';
    ctx.fillStyle = 'rgba(186, 220, 255, 0.42)';
    ctx.strokeText(d.name.toUpperCase(), d.x, d.y);
    ctx.fillText(d.name.toUpperCase(), d.x, d.y);
  }
  ctx.restore();
}

function drawRoute(u: Unit) {
  const pts = u.path.slice(Math.max(0, u.pathIdx));
  if (pts.length < 2) return;
  pts[0] = { x: u.x, y: u.y };
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.shadowColor = 'rgba(60, 200, 255, 0.95)';
  ctx.shadowBlur = 16;
  ctx.strokeStyle = 'rgba(70, 190, 255, 0.35)';
  ctx.lineWidth = Math.max(10, 5 / scale);
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.stroke();
  ctx.shadowBlur = 10;
  ctx.strokeStyle = '#6fe7ff';
  ctx.lineWidth = Math.max(4, 2.6 / scale);
  ctx.setLineDash([14, 10]);
  ctx.lineDashOffset = -time * 40;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.stroke();
  ctx.restore();
}

function drawCall(c: Call) {
  const pulse = 0.5 + 0.5 * Math.sin(time * 4 + c.id);
  const col = c.priority ? '255, 59, 78' : '255, 177, 59';
  const base = 26 + pulse * 8;
  ctx.save();
  for (let i = 0; i < 3; i++) {
    const r = base + i * 13 + ((time * 28 + i * 10) % 16);
    ctx.beginPath();
    ctx.ellipse(c.x, c.y + 6, r * 1.15, r * 0.62, 0, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(' + col + ',' + (0.8 - i * 0.18) + ')';
    ctx.lineWidth = 3.5;
    ctx.shadowColor = 'rgba(' + col + ',0.9)';
    ctx.shadowBlur = 14;
    ctx.stroke();
  }
  ctx.shadowBlur = 0;
  const bx = c.x;
  const by = c.y - 52;
  ctx.beginPath();
  ctx.arc(bx, by, 17, 0, Math.PI * 2);
  ctx.fillStyle = c.priority ? 'rgba(90, 10, 20, 0.92)' : 'rgba(50, 32, 6, 0.92)';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = c.priority ? '#ff5a6a' : '#ffc15a';
  ctx.stroke();
  const frac = Math.max(0, c.life / c.maxLife);
  ctx.beginPath();
  ctx.arc(bx, by, 21, -Math.PI / 2, -Math.PI / 2 + frac * Math.PI * 2);
  ctx.strokeStyle = frac < 0.3 ? '#ff3b4e' : '#7dffb2';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 16px Trebuchet MS, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(CALLS[c.kind].icon, bx, by + 1);
  if (selectedCall === c.id) {
    ctx.beginPath();
    ctx.ellipse(c.x, c.y + 6, 52, 28, 0, 0, Math.PI * 2);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 5]);
    ctx.stroke();
  }
  ctx.restore();
}

function drawSuspect(s: Suspect) {
  const pulse = 0.5 + 0.5 * Math.sin(time * 6 + s.id);
  const bob = Math.sin(s.bob * (s.fleeing ? 12 : 4)) * (s.fleeing ? 3.2 : 1.4);
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(s.x, s.y + 6, 18 + pulse * 4, 9 + pulse * 2, 0, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(255, 64, 84, 0.95)';
  ctx.lineWidth = 2.5;
  ctx.shadowColor = '#ff3b4e';
  ctx.shadowBlur = 10;
  ctx.stroke();
  ctx.restore();
  const img = images[s.kind];
  const h = 72;
  const w = img ? h * (img.width / img.height) : 28;
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath();
  ctx.ellipse(s.x, s.y + 8, 12, 5, 0, 0, Math.PI * 2);
  ctx.fill();
  if (img) {
    ctx.translate(s.x, s.y + bob);
    if (s.facing < 0) ctx.scale(-1, 1);
    ctx.drawImage(img, -w / 2, -h + 8, w, h);
  }
  ctx.restore();
  if (selectedSuspect === s.id) {
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(s.x, s.y + 6, 26, 14, 0, 0, Math.PI * 2);
    ctx.strokeStyle = '#fff';
    ctx.setLineDash([4, 4]);
    ctx.stroke();
    ctx.restore();
  }
}

function drawCar(car: SuspectCar) {
  const pulse = 0.5 + 0.5 * Math.sin(time * 6 + car.id);
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(car.x, car.y + 8, 34 + pulse * 6, 16 + pulse * 3, 0, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(255, 70, 90, 0.92)';
  ctx.lineWidth = 3;
  ctx.shadowColor = '#ff3b4e';
  ctx.shadowBlur = 12;
  ctx.stroke();
  ctx.restore();
  const img = images[CAR_DEFS[car.kind].sprite];
  drawSprite(img, car.x, car.y, car.facing, false, true, CAR_DEFS[car.kind].w + 8);
  if (selectedCar === car.id) {
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(car.x, car.y + 8, 44, 22, 0, 0, Math.PI * 2);
    ctx.strokeStyle = '#fff';
    ctx.setLineDash([4, 4]);
    ctx.stroke();
    ctx.restore();
  }
}

function drawUnit(u: Unit, sirenAlways: boolean) {
  const moving = u.state === 'enroute' || sirenAlways;
  drawSprite(images[u.type], u.x, u.y, u.facing, moving, true, 74);
  if (selectedUnit === u.id) {
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(u.x, u.y + 8, 32, 16, 0, 0, Math.PI * 2);
    ctx.strokeStyle = '#4de3ff';
    ctx.lineWidth = 2.5;
    ctx.shadowColor = '#4de3ff';
    ctx.shadowBlur = 10;
    ctx.stroke();
    ctx.restore();
  }
  if (u.state === 'onscene') {
    const frac = Math.max(0, u.sceneT / u.sceneMax);
    ctx.save();
    ctx.beginPath();
    ctx.arc(u.x, u.y - 32, 11, -Math.PI / 2, -Math.PI / 2 + (1 - frac) * Math.PI * 2);
    ctx.strokeStyle = '#ffd27a';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.restore();
  }
}

function drawSprite(img: HTMLImageElement | undefined, x: number, y: number, facing: number, siren: boolean, lights: boolean, w: number) {
  const h = img ? w * (img.height / img.width) : 40;
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.38)';
  ctx.beginPath();
  ctx.ellipse(x, y + 10, w * 0.38, 8, 0, 0, Math.PI * 2);
  ctx.fill();

  // sprites face right by default
  if (lights) {
    const dir = facing < 0 ? -1 : 1;
    const nose = x + dir * 28;
    const grad = ctx.createRadialGradient(nose, y + 2, 2, nose + dir * 28, y + 4, 48);
    grad.addColorStop(0, 'rgba(255, 244, 190, 0.36)');
    grad.addColorStop(1, 'rgba(255, 244, 190, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(nose, y);
    ctx.lineTo(nose + dir * 54, y - 14);
    ctx.lineTo(nose + dir * 54, y + 16);
    ctx.closePath();
    ctx.fill();
  }

  if (siren) {
    const blink = Math.sin(time * 14) > 0;
    const c1 = blink ? 'rgba(255, 40, 60, 0.75)' : 'rgba(40, 120, 255, 0.75)';
    const c2 = blink ? 'rgba(40, 120, 255, 0.75)' : 'rgba(255, 40, 60, 0.75)';
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const g1 = ctx.createRadialGradient(x - 6, y - 16, 1, x - 6, y - 16, 22);
    g1.addColorStop(0, c1);
    g1.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g1;
    ctx.beginPath(); ctx.arc(x - 6, y - 16, 22, 0, Math.PI * 2); ctx.fill();
    const g2 = ctx.createRadialGradient(x + 8, y - 16, 1, x + 8, y - 16, 22);
    g2.addColorStop(0, c2);
    g2.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g2;
    ctx.beginPath(); ctx.arc(x + 8, y - 16, 22, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  if (img) {
    ctx.save();
    ctx.translate(x, y);
    if (facing < 0) ctx.scale(-1, 1);
    ctx.drawImage(img, -w / 2, -h / 2 - 4, w, h);
    ctx.restore();
  }
  ctx.restore();
}

function drawSmoke(s: Smoke) {
  const k = s.t / 0.8;
  ctx.save();
  ctx.globalAlpha = 0.35 * (1 - k);
  ctx.fillStyle = '#c9d2de';
  ctx.beginPath();
  ctx.arc(s.x, s.y - k * 8, 5 + k * 12, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawBurst(b: Burst) {
  const k = b.t / 0.7;
  ctx.save();
  ctx.globalAlpha = 1 - k;
  ctx.strokeStyle = b.color;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(b.x, b.y, 12 + k * 46, 0, Math.PI * 2);
  ctx.stroke();
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + k;
    ctx.beginPath();
    ctx.moveTo(b.x + Math.cos(a) * (10 + k * 20), b.y + Math.sin(a) * (10 + k * 20));
    ctx.lineTo(b.x + Math.cos(a) * (18 + k * 42), b.y + Math.sin(a) * (18 + k * 42));
    ctx.stroke();
  }
  ctx.restore();
}

function drawPopup(p: Popup) {
  const k = p.t / p.max;
  ctx.save();
  ctx.globalAlpha = 1 - k * k;
  ctx.font = '900 20px Trebuchet MS, sans-serif';
  ctx.textAlign = 'center';
  ctx.lineWidth = Math.max(4, 2.6 / scale);
  ctx.strokeStyle = 'rgba(0,0,0,0.7)';
  ctx.fillStyle = p.color;
  const y = p.y - k * 28;
  ctx.strokeText(p.text, p.x, y);
  ctx.fillText(p.text, p.x, y);
  ctx.restore();
}

function drawEdgeBadges() {
  badges = [];
  const left = 28;
  const right = viewW - 86;
  const top = playTop + 28;
  const bottom = viewH - playBottom - 36;
  const items: { x: number; y: number; kind: EdgeBadge['kind']; priority: boolean }[] = [];
  for (const c of calls) items.push({ x: c.x, y: c.y, kind: 'call', priority: c.priority });
  for (const c of cars) items.push({ x: c.x, y: c.y, kind: 'car', priority: true });
  for (const s of suspects) if (s.fleeing) items.push({ x: s.x, y: s.y, kind: 'foot', priority: true });

  for (const it of items) {
    const p = worldToScreen(it.x, it.y);
    const inside = p.x >= 8 && p.x <= viewW - 8 && p.y >= playTop + 8 && p.y <= viewH - playBottom - 8;
    if (inside) continue;
    const cx = Math.max(left, Math.min(right, p.x));
    const cy = Math.max(top, Math.min(bottom, p.y));
    // keep badges out of the zoom button stack in the bottom-right corner
    const zr = el.zoomControls.getBoundingClientRect();
    let bx = cx, by = cy;
    if (bx > zr.left - 22 && by > zr.top - 22) {
      bx = zr.left - 26;
    }
    badges.push({ sx: bx, sy: by, x: it.x, y: it.y, kind: it.kind, priority: it.priority });
  }

  // separate overlapping badges a bit
  for (let i = 0; i < badges.length; i++) {
    for (let j = 0; j < i; j++) {
      const dx = badges[i].sx - badges[j].sx;
      const dy = badges[i].sy - badges[j].sy;
      if (Math.hypot(dx, dy) < 34) {
        badges[i].sy += 36;
        if (badges[i].sy > bottom) badges[i].sy -= 72;
      }
    }
  }

  for (const b of badges) {
    const pulse = 0.5 + 0.5 * Math.sin(time * 5);
    const ang = Math.atan2(b.y - screenToWorld(b.sx, b.sy).y, b.x - screenToWorld(b.sx, b.sy).x);
    ctx.save();
    ctx.translate(b.sx, b.sy);
    ctx.beginPath();
    ctx.arc(0, 0, 16 + pulse * 2, 0, Math.PI * 2);
    ctx.fillStyle = b.kind === 'call' && !b.priority ? 'rgba(70, 42, 6, 0.94)' : 'rgba(80, 12, 22, 0.94)';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = b.kind === 'call' && !b.priority ? '#ffc15a' : '#ff5a6a';
    ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.font = '900 14px Trebuchet MS, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const glyph = b.kind === 'call' ? '!' : b.kind === 'car' ? '▶' : '»';
    ctx.fillText(glyph, 0, 1);
    // arrow pointing toward target
    ctx.rotate(ang);
    ctx.fillStyle = b.kind === 'call' && !b.priority ? '#ffc15a' : '#ff7a86';
    ctx.beginPath();
    ctx.moveTo(22, 0);
    ctx.lineTo(14, -6);
    ctx.lineTo(14, 6);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}

// ---------- input ----------
interface Drag {
  kind: 'unit' | 'pan' | 'none';
  id: number;
  x: number;
  y: number;
  moved: boolean;
  fromDock: boolean;
  camX: number;
  camY: number;
}
let drag: Drag | null = null;
let dragPanActive = false;
const pointers = new Map<number, { x: number; y: number }>();
let pinch: { dist: number; scale: number } | null = null;
let lastMoveT = 0;
let lastMoveX = 0, lastMoveY = 0;

function hitUnit(w: Pt): Unit | null {
  let best: Unit | null = null;
  let bd = 40 / Math.max(0.55, Math.min(1.4, scale)) ;
  bd = Math.max(34, 28 / scale);
  for (const u of units) {
    const d = Math.hypot(u.x - w.x, u.y - w.y);
    if (d < bd) { bd = d; best = u; }
  }
  return best;
}
function hitCall(w: Pt): Call | null {
  let best: Call | null = null;
  let bd = Math.max(46, 30 / scale);
  for (const c of calls) {
    const d = Math.hypot(c.x - w.x, c.y - w.y);
    const d2 = Math.hypot(c.x - w.x, (c.y - 52) - w.y);
    const dd = Math.min(d, d2);
    if (dd < bd) { bd = dd; best = c; }
  }
  return best;
}
function hitCar(w: Pt): SuspectCar | null {
  let best: SuspectCar | null = null;
  let bd = Math.max(42, 28 / scale);
  for (const c of cars) {
    const d = Math.hypot(c.x - w.x, c.y - w.y);
    if (d < bd) { bd = d; best = c; }
  }
  return best;
}
function hitSuspect(w: Pt): Suspect | null {
  let best: Suspect | null = null;
  let bd = Math.max(34, 24 / scale);
  for (const s of suspects) {
    if (!s.fleeing) continue;
    const d = Math.hypot(s.x - w.x, s.y - w.y);
    if (d < bd) { bd = d; best = s; }
  }
  return best;
}
function hitBadge(sx: number, sy: number): EdgeBadge | null {
  for (const b of badges) {
    if (Math.hypot(b.sx - sx, b.sy - sy) < 24) return b;
  }
  return null;
}

function dispatchDrag(unitId: number, w: Pt) {
  const s = hitSuspect(w);
  if (s) { dispatchToSuspect(unitId, s.id); return true; }
  const car = hitCar(w);
  if (car) { dispatchToCar(unitId, car.id); return true; }
  const c = hitCall(w);
  if (c) { dispatchToCall(unitId, c.id); return true; }
  return false;
}

canvas.addEventListener('pointerdown', (ev) => {
  sound.unlock();
  if (phase !== 'playing') return;
  pointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
  canvas.setPointerCapture(ev.pointerId);
  if (pointers.size === 2) {
    const pts = [...pointers.values()];
    pinch = { dist: Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y), scale };
    drag = null;
    dragPanActive = false;
    return;
  }
  const badge = hitBadge(ev.clientX, ev.clientY);
  if (badge) {
    glideTo(badge.x, badge.y);
    drag = null;
    return;
  }
  const w = screenToWorld(ev.clientX, ev.clientY);
  const u = hitUnit(w);
  velX = 0; velY = 0;
  glide = null;
  if (u) {
    drag = { kind: 'unit', id: u.id, x: ev.clientX, y: ev.clientY, moved: false, fromDock: false, camX, camY };
    return;
  }
  drag = { kind: 'pan', id: -1, x: ev.clientX, y: ev.clientY, moved: false, fromDock: false, camX, camY };
  lastMoveT = performance.now();
  lastMoveX = ev.clientX;
  lastMoveY = ev.clientY;
});

canvas.addEventListener('pointermove', (ev) => {
  if (pointers.has(ev.pointerId)) pointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
  if (pinch && pointers.size >= 2) {
    const pts = [...pointers.values()];
    const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
    const midX = (pts[0].x + pts[1].x) / 2;
    const midY = (pts[0].y + pts[1].y) / 2;
    if (pinch.dist > 8) {
      const factor = d / pinch.dist;
      const before = screenToWorld(midX, midY);
      scale = Math.max(fitScale, Math.min(maxZoom(), pinch.scale * factor));
      camX = before.x - midX / scale;
      camY = before.y - (midY - playTop) / scale;
      // keep pinch anchored to current midpoint by recomputing from stored? using current before is ok if scale changes from current
      clampCam();
      pinch = { dist: d, scale };
    }
    return;
  }
  if (!drag) return;
  const dx = ev.clientX - drag.x;
  const dy = ev.clientY - drag.y;
  if (Math.hypot(dx, dy) >= 10) drag.moved = true;
  if (drag.kind === 'pan' && drag.moved) {
    dragPanActive = true;
    camX = drag.camX - dx / scale;
    camY = drag.camY - dy / scale;
    clampCam();
    const now = performance.now();
    const dtm = Math.max(8, now - lastMoveT) / 1000;
    velX = -((ev.clientX - lastMoveX) / scale) / dtm;
    velY = -((ev.clientY - lastMoveY) / scale) / dtm;
    lastMoveT = now;
    lastMoveX = ev.clientX;
    lastMoveY = ev.clientY;
  }
});

function endPointer(ev: PointerEvent) {
  pointers.delete(ev.pointerId);
  if (pointers.size < 2) pinch = null;
  if (!drag) { dragPanActive = false; return; }
  const d = drag;
  drag = null;
  dragPanActive = false;
  if (phase !== 'playing') return;
  if (d.moved && d.kind === 'pan') {
    velX = Math.max(-1800, Math.min(1800, velX));
    velY = Math.max(-1800, Math.min(1800, velY));
    return;
  }
  const w = screenToWorld(ev.clientX, ev.clientY);
  if (d.kind === 'unit') {
    if (d.moved) {
      if (dispatchDrag(d.id, w)) return;
      if (!d.fromDock) onUnitChosen(d.id);
      return;
    }
    if (!d.fromDock) onUnitChosen(d.id);
    return;
  }
  if (d.moved) return;
  const sus = hitSuspect(w);
  if (sus) { onSuspectChosen(sus.id); return; }
  const car = hitCar(w);
  if (car) { onCarChosen(car.id); return; }
  const c = hitCall(w);
  if (c) { onCallChosen(c.id); return; }
  const u = hitUnit(w);
  if (u) { onUnitChosen(u.id); return; }
  clearSelection();
  rebuildDock();
}

canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', (ev) => {
  pointers.delete(ev.pointerId);
  drag = null;
  pinch = null;
  dragPanActive = false;
});
window.addEventListener('pointerup', (ev) => {
  if (drag && drag.fromDock) endPointer(ev);
});

canvas.addEventListener('wheel', (ev) => {
  if (phase !== 'playing' && phase !== 'paused' && phase !== 'title') return;
  ev.preventDefault();
  const factor = Math.exp(-ev.deltaY * 0.0015);
  zoomAt(factor, ev.clientX, ev.clientY, false);
}, { passive: false });

el.zoomInBtn.addEventListener('click', () => { sound.unlock(); zoomBy(1.32); });
el.zoomOutBtn.addEventListener('click', () => { sound.unlock(); zoomBy(1 / 1.32); });
el.zoomFitBtn.addEventListener('click', () => { sound.unlock(); fitCity(); });

el.nearestBtn.addEventListener('click', () => { sound.unlock(); sendNearest(); });
el.startBtn.addEventListener('click', () => { sound.unlock(); resetRun(); startShift(1); });
el.nextNightBtn.addEventListener('click', () => { sound.unlock(); startShift(night + 1); });
el.retryBtn.addEventListener('click', () => {
  sound.unlock();
  el.overOverlay.classList.add('hidden');
  resetRun();
  phase = 'title';
  el.title.classList.remove('hidden');
  showHud(false);
  setupPatrol();
  resize();
  fitCity();
});
el.muteBtn.addEventListener('click', () => { sound.unlock(); sound.setMuted(!sound.muted); updateHud(); });
el.pauseBtn.addEventListener('click', () => togglePause());
el.resumeBtn.addEventListener('click', () => togglePause());
el.radioA.addEventListener('click', () => { if (activeRadio) activeRadio.a.apply(); closeRadio(); updateHud(); });
el.radioB.addEventListener('click', () => { if (activeRadio) activeRadio.b.apply(); closeRadio(); updateHud(); });

function togglePause() {
  if (phase === 'playing') {
    phase = 'paused';
    el.pauseOverlay.classList.remove('hidden');
    el.pauseBtn.textContent = '▶';
  } else if (phase === 'paused') {
    phase = 'playing';
    el.pauseOverlay.classList.add('hidden');
    el.pauseBtn.textContent = '❚❚';
  }
}

window.addEventListener('keydown', (ev) => {
  sound.unlock();
  const k = ev.key.toLowerCase();
  if (['arrowleft', 'arrowright', 'arrowup', 'arrowdown', 'w', 'a', 's', 'd'].includes(k)) {
    keys.add(k);
    if (k.startsWith('arrow')) ev.preventDefault();
  }
  if (ev.key === 'p' || ev.key === 'P' || ev.key === 'Escape') { togglePause(); return; }
  if (ev.key === 'm' || ev.key === 'M') { sound.setMuted(!sound.muted); updateHud(); return; }
  if (ev.key === '+' || ev.key === '=') { zoomBy(1.32); return; }
  if (ev.key === '-' || ev.key === '_') { zoomBy(1 / 1.32); return; }
  if (ev.key === 'f' || ev.key === 'F') { fitCity(); return; }
  if (phase === 'title' && (ev.key === 'Enter' || ev.key === ' ')) { resetRun(); startShift(1); return; }
  if (phase === 'shop' && (ev.key === 'Enter' || ev.key === ' ')) { startShift(night + 1); return; }
  if (phase !== 'playing') return;
  if (ev.key === ' ') { ev.preventDefault(); sendNearest(); return; }
  const n = Number(ev.key);
  if (n >= 1 && n <= 6 && units[n - 1]) onUnitChosen(units[n - 1].id);
});
window.addEventListener('keyup', (ev) => { keys.delete(ev.key.toLowerCase()); });

let padPrev: boolean[] = [];
function pollGamepad() {
  const pads = navigator.getGamepads ? navigator.getGamepads() : [];
  const gp = pads && pads[0];
  if (!gp) return;
  const pressed = gp.buttons.map((b) => b.pressed);
  const edge = (i: number) => pressed[i] && !padPrev[i];
  if (edge(9)) togglePause();
  if (phase === 'title' && edge(0)) { sound.unlock(); resetRun(); startShift(1); }
  if (phase === 'shop' && edge(0)) startShift(night + 1);
  if (phase === 'playing') {
    if (edge(0)) {
      if (selectedCall != null || selectedCar != null || selectedSuspect != null) sendNearest();
      else {
        const u = units.find((x) => x.state === 'ready');
        if (u) onUnitChosen(u.id);
      }
    }
    if (edge(1)) { clearSelection(); rebuildDock(); }
    if (edge(5)) {
      const idx = Math.max(0, units.findIndex((u) => u.id === selectedUnit));
      const next = units[(idx + 1) % units.length];
      if (next) onUnitChosen(next.id);
    }
    if (edge(4)) {
      if (calls.length) {
        const idx = calls.findIndex((c) => c.id === selectedCall);
        const next = calls[(idx + 1) % calls.length];
        onCallChosen(next.id);
      }
    }
    if (edge(7)) zoomBy(1.2);
    if (edge(6)) zoomBy(1 / 1.2);
  }
  padPrev = pressed;
}

window.addEventListener('resize', () => resize());
window.addEventListener('orientationchange', () => setTimeout(resize, 50));

function setupPatrol() {
  const p = road.nodes.get(PRECINCT_NODE)!;
  patrol = makeUnit('cruiser', PRECINCT_NODE);
  patrol.x = p.x;
  patrol.y = p.y;
  patrol.state = 'enroute';
  const next = nodeId(3, 2);
  patrol.path = [{ ...p }, { ...road.nodes.get(next)! }];
  patrol.pathIdx = 0;
  patrol.node = next;
}

(window as unknown as { __pp: unknown }).__pp = {
  state: () => ({
    phase, night, cash, safety, shiftT: +shiftT.toFixed(1), shiftDur,
    units: units.map((u) => ({ id: u.id, type: u.type, state: u.state, x: Math.round(u.x), y: Math.round(u.y), targetCall: u.targetCall, targetCar: u.targetCar, targetSuspect: u.targetSuspect })),
    calls: calls.map((c) => ({ id: c.id, kind: c.kind, landmark: c.landmark, x: Math.round(c.x), y: Math.round(c.y), assigned: c.assigned, life: +c.life.toFixed(1) })),
    cars: cars.map((c) => ({ id: c.id, kind: c.kind, x: Math.round(c.x), y: Math.round(c.y) })),
    suspects: suspects.map((s) => ({ id: s.id, kind: s.kind, fleeing: s.fleeing, callId: s.callId, x: Math.round(s.x), y: Math.round(s.y) })),
  }),
  start: () => { resetRun(); startShift(1); },
  spawnCall: (kind?: CallKind, lm?: string) => spawnCall(kind, lm),
  dispatch: (unitId: number, callId: number) => dispatchToCall(unitId, callId),
  dispatchFirst: () => {
    const c = calls.find((x) => x.assigned == null);
    const u = units.find((x) => x.state === 'ready');
    if (c && u) return dispatchToCall(u.id, c.id);
    return false;
  },
  dispatchCar: () => {
    const car = cars[0];
    const u = units.find((x) => x.state === 'ready' && x.type !== 'k9');
    if (car && u) return dispatchToCar(u.id, car.id);
    return false;
  },
  endShift: () => endShift(),
  spawnCar: (kind?: CarKind) => spawnCar(kind),
  spawnFoot: () => spawnFootChase(),
  spawnFootNearCar: () => { const c = cars[0]; spawnFootChase(c ? { x: c.x, y: c.y } : undefined); },
  setNight: (n: number) => { night = n; },
  cam: () => ({ camX, camY, scale, fitScale, maxZoom: maxZoom(), playTop, playBottom, viewW, viewH }),
  zoomIn: () => zoomBy(1.32),
  zoomOut: () => zoomBy(1 / 1.32),
  fit: () => fitCity(),
  setZoom: (mult: number) => {
    const a = availSize();
    const sx = a.w / 2;
    const sy = playTop + a.h / 2;
    const before = screenToWorld(sx, sy);
    scale = Math.max(fitScale, Math.min(maxZoom(), fitScale * mult));
    camX = before.x - sx / scale;
    camY = before.y - (sy - playTop) / scale;
    targetScale = null;
    clampCam();
  },
  lookAt: (x: number, y: number) => glideTo(x, y),
  worldToScreen: (x: number, y: number) => worldToScreen(x, y),
  nodes: () => road.allNodes().length,
  landmarks: () => LANDMARKS.length,
};

let last = performance.now();
function frame(now: number) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  pollGamepad();
  update(dt);
  draw();
  requestAnimationFrame(frame);
}

async function boot() {
  const entries: [string, string][] = [
    ['cruiser', './assets/unit_cruiser.png'],
    ['k9', './assets/unit_k9.png'],
    ['swat', './assets/unit_swat.png'],
    ['interceptor', './assets/unit_interceptor.png'],
    ['getaway', './assets/unit_getaway.png'],
    ['van', './assets/suspect_van.png'],
    ['racer', './assets/suspect_racer.png'],
    ['burglar', './assets/suspect_burglar.png'],
    ['armed', './assets/suspect_armed.png'],
    ['precinct', './assets/bldg_precinct.png'],
    ['bank', './assets/bldg_bank.png'],
    ['diner', './assets/bldg_diner.png'],
    ['gas', './assets/bldg_gas.png'],
    ['warehouse', './assets/bldg_warehouse.png'],
    ['store', './assets/bldg_store.png'],
    ['houses', './assets/bldg_houses.png'],
    ['tower', './assets/bldg_tower.png'],
  ];
  await Promise.all(entries.map(async ([k, src]) => { images[k] = await loadImage(src); }));
  cityCanvas = renderCity(images);
  props = cityProps(images);
  districts = districtAnchors();
  resetRun();
  setupPatrol();
  showHud(false);
  resize();
  fitCity();
  requestAnimationFrame(frame);
}

boot().catch((err) => {
  console.error(err);
});

void tryDispatchSelectedUnitToTargets;
