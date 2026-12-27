import './style.css';
import { LANDMARKS, MAP_H, MAP_W, RoadGraph, type Landmark, type LandmarkId, type Pt } from './graph';
import { Soundscape } from './audio';

type UnitType = 'cruiser' | 'k9' | 'swat' | 'interceptor';
type UnitState = 'ready' | 'enroute' | 'onscene';
type Phase = 'title' | 'playing' | 'paused' | 'shop' | 'over';
type CallKind = 'traffic' | 'disturbance' | 'alarm' | 'burglary' | 'breakin' | 'footchase' | 'robbery' | 'standoff' | 'pursuit';

interface UnitDef {
  type: UnitType;
  name: string;
  short: string;
  sprite: string;
  speed: number;
  cost: number;
}

const UNIT_DEFS: Record<UnitType, UnitDef> = {
  cruiser: { type: 'cruiser', name: 'Cruiser', short: 'CRUISER', sprite: './assets/unit_cruiser.png', speed: 155, cost: 250 },
  k9: { type: 'k9', name: 'K-9 Unit', short: 'K-9', sprite: './assets/unit_k9.png', speed: 170, cost: 350 },
  swat: { type: 'swat', name: 'SWAT Van', short: 'SWAT', sprite: './assets/unit_swat.png', speed: 125, cost: 500 },
  interceptor: { type: 'interceptor', name: 'Interceptor', short: 'INTERCEPT', sprite: './assets/unit_interceptor.png', speed: 230, cost: 400 },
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
  traffic: { kind: 'traffic', label: 'Traffic Stop', icon: '▲', armed: false, reward: 80, resolve: 2.4, life: 24 },
  disturbance: { kind: 'disturbance', label: 'Disturbance', icon: '!', armed: false, reward: 90, resolve: 2.6, life: 23 },
  alarm: { kind: 'alarm', label: 'Alarm', icon: '◉', armed: false, reward: 110, resolve: 2.8, life: 22 },
  burglary: { kind: 'burglary', label: 'Burglary', icon: '⌂', armed: false, reward: 120, resolve: 3.2, life: 21 },
  breakin: { kind: 'breakin', label: 'Break-in', icon: '▣', armed: false, reward: 130, resolve: 3.4, life: 21 },
  footchase: { kind: 'footchase', label: 'Foot Chase', icon: '»', armed: false, reward: 140, resolve: 3.0, life: 19 },
  robbery: { kind: 'robbery', label: 'Armed Robbery', icon: '$', armed: true, reward: 200, resolve: 4.2, life: 20 },
  standoff: { kind: 'standoff', label: 'Standoff', icon: '✖', armed: true, reward: 220, resolve: 4.6, life: 20 },
  pursuit: { kind: 'pursuit', label: 'Highway Pursuit', icon: '➤', armed: true, reward: 180, resolve: 3.2, life: 18 },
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
  facing: number; // 1 right, -1 left
  targetCall: number | null;
  targetGetaway: boolean;
  sceneT: number;
  sceneMax: number;
  bob: number;
}

interface Call {
  id: number;
  kind: CallKind;
  landmark: LandmarkId;
  x: number;
  y: number;
  access: Pt;
  node: string;
  life: number;
  maxLife: number;
  assigned: number | null;
  priority: boolean;
}

interface Getaway {
  active: boolean;
  x: number;
  y: number;
  node: string;
  path: Pt[];
  pathIdx: number;
  facing: number;
  life: number;
  maxLife: number;
  slowT: number;
  chaser: number | null;
  repath: number;
}

interface Popup {
  x: number;
  y: number;
  text: string;
  color: string;
  t: number;
  max: number;
}

interface Burst {
  x: number;
  y: number;
  t: number;
  color: string;
}

interface RadioChoice {
  label: string;
  apply: () => void;
}
interface RadioEvent {
  msg: string;
  a: RadioChoice;
  b: RadioChoice;
}

const graph = new RoadGraph();
const sound = new Soundscape();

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

const road = new RoadGraph();

let phase: Phase = 'title';
let night = 1;
let cash = 120;
let safety = 100;
let shiftT = 0;
let shiftDur = 70;
let spawnT = 2;
let nextCallId = 1;
let nextUnitId = 1;
let time = 0;
let cleared = 0;
let missed = 0;
let earned = 0;
let hintT = 0;

let units: Unit[] = [];
let calls: Call[] = [];
let popups: Popup[] = [];
let bursts: Burst[] = [];
let getaway: Getaway = emptyGetaway();
let getawaySpawned = false;

let selectedUnit: number | null = null;
let selectedCall: number | null = null;
let selectedGetaway = false;

let radioUsed = false;
let radioOpen = false;
let radioTimer = 0;
let activeRadio: RadioEvent | null = null;

const upgrades = { turbo: false, radar: false, fast: false };

let patrol: Unit | null = null;

// camera
let viewW = 1, viewH = 1, dpr = 1;
let scale = 1;
let camX = 0, camY = 0;
let portraitPan = false;
let playTop = 44, playBottom = 78;

function emptyGetaway(): Getaway {
  return { active: false, x: 0, y: 0, node: 'H', path: [], pathIdx: 0, facing: 1, life: 0, maxLife: 1, slowT: 0, chaser: null, repath: 0 };
}

function landmark(id: LandmarkId) { return LANDMARKS.find((l) => l.id === id)!; }

function shiftDuration(n: number) {
  if (n <= 1) return 68;
  if (n === 2) return 72;
  if (n === 3) return 75;
  if (n === 4) return 78;
  return 80;
}

function spawnInterval(n: number) {
  const base = n <= 1 ? 8.5 : n === 2 ? 7.4 : n === 3 ? 6.4 : n === 4 ? 5.6 : n === 5 ? 5.0 : Math.max(3.6, 4.8 - (n - 6) * 0.15);
  return base;
}

function clockLabel() {
  // 9:00 PM -> 5:00 AM across the shift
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
    facing: -1,
    targetCall: null,
    targetGetaway: false,
    sceneT: 0,
    sceneMax: 1,
    bob: Math.random() * 10,
  };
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
  units.push(makeUnit('cruiser', 'B'));
  units.push(makeUnit('cruiser', 'J'));
  units.push(makeUnit('k9', 'Q'));
  // spread parked units slightly so they don't stack
  units[1].x += 18; units[1].y += 6;
  calls = [];
  popups = [];
  bursts = [];
  getaway = emptyGetaway();
  selectedUnit = null;
  selectedCall = null;
  selectedGetaway = false;
}

function startShift(n: number) {
  night = n;
  shiftT = 0;
  shiftDur = shiftDuration(n);
  spawnT = 1.2;
  calls = [];
  popups = [];
  bursts = [];
  getaway = emptyGetaway();
  getawaySpawned = false;
  radioUsed = false;
  radioOpen = false;
  radioTimer = 0;
  activeRadio = null;
  el.radio.classList.add('hidden');
  cleared = 0;
  missed = 0;
  earned = 0;
  selectedUnit = null;
  selectedCall = null;
  selectedGetaway = false;
  for (const u of units) {
    u.state = 'ready';
    u.path = [];
    u.targetCall = null;
    u.targetGetaway = false;
    u.sceneT = 0;
  }
  // park fleet near precinct at shift start
  const spots = ['B', 'precinct', 'J', 'C', 'A'];
  units.forEach((u, i) => {
    const node = spots[i % spots.length];
    const p = road.nodes.get(node)!;
    u.node = node;
    u.x = p.x + (i % 2 === 0 ? -10 : 14);
    u.y = p.y + (i % 3) * 4;
  });
  phase = 'playing';
  showHud(true);
  resize();
  el.title.classList.add('hidden');
  el.shop.classList.add('hidden');
  el.pauseOverlay.classList.add('hidden');
  el.overOverlay.classList.add('hidden');
  setHint('Tap a unit, then tap a call ring.', 4.5);
  sound.dispatch();
  rebuildDock();
  updateHud();
}

function showHud(on: boolean) {
  el.topbar.classList.toggle('hidden-ui', !on);
  el.dock.classList.toggle('hidden-ui', !on);
}

function setHint(text: string, t: number) {
  el.hint.textContent = text;
  el.hint.classList.remove('hidden');
  hintT = t;
}

function callPool(n: number): CallKind[] {
  const pool: CallKind[] = ['traffic', 'disturbance', 'alarm', 'burglary'];
  if (n >= 2) pool.push('breakin', 'footchase');
  if (n >= 3) pool.push('robbery', 'pursuit');
  if (n >= 4) pool.push('standoff', 'robbery');
  if (n >= 5) pool.push('standoff', 'pursuit', 'footchase');
  return pool;
}

function landmarkFor(kind: CallKind): LandmarkId {
  const map: Partial<Record<CallKind, LandmarkId[]>> = {
    robbery: ['bank', 'store', 'gas'],
    standoff: ['bank', 'warehouse'],
    pursuit: ['highway', 'gas'],
    breakin: ['warehouse', 'store'],
    burglary: ['suburbs', 'store', 'warehouse'],
    footchase: ['diner', 'suburbs', 'store'],
    alarm: ['bank', 'store', 'warehouse'],
    disturbance: ['diner', 'suburbs', 'gas'],
    traffic: ['highway', 'diner', 'gas'],
  };
  const opts = map[kind] || LANDMARKS.map((l) => l.id);
  const free = opts.filter((id) => !calls.some((c) => c.landmark === id));
  const list = free.length ? free : opts.filter((id) => !calls.some((c) => c.landmark === id));
  const pick = (list.length ? list : opts)[Math.floor(Math.random() * (list.length ? list.length : opts.length))];
  return pick;
}

function spawnCall(forceKind?: CallKind) {
  if (calls.length >= 4) return;
  const pool = callPool(night);
  const kind = forceKind || pool[Math.floor(Math.random() * pool.length)];
  const lid = landmarkFor(kind);
  if (calls.some((c) => c.landmark === lid)) return;
  const lm = landmark(lid);
  const def = CALLS[kind];
  const radar = upgrades.radar ? 5 : 0;
  const life = def.life + radar - Math.min(4, Math.max(0, night - 1));
  calls.push({
    id: nextCallId++,
    kind,
    landmark: lid,
    x: lm.x,
    y: lm.y,
    access: { ...lm.access },
    node: lid,
    life,
    maxLife: life,
    assigned: null,
    priority: def.armed,
  });
  if (def.armed) sound.alert();
  else sound.squelch();
}

function spawnGetaway() {
  const starts = ['H', 'O', 'I', 'G'];
  const node = starts[Math.floor(Math.random() * starts.length)];
  const p = road.nodes.get(node)!;
  getaway = emptyGetaway();
  getaway.active = true;
  getaway.node = node;
  getaway.x = p.x;
  getaway.y = p.y;
  getaway.maxLife = 22;
  getaway.life = 22;
  pickGetawayNext(null);
  getawaySpawned = true;
  sound.alert();
  setHint('Getaway car spotted! Tap it, then a Cruiser or Interceptor.', 4);
  popups.push({ x: p.x, y: p.y - 30, text: 'GETAWAY!', color: '#ff5a6a', t: 0, max: 1.6 });
}

function pickGetawayNext(prev: string | null) {
  const nbs = road.neighbors(getaway.node).filter((n) => n !== prev);
  const opts = nbs.length ? nbs : road.neighbors(getaway.node);
  if (!opts.length) return;
  const next = opts[Math.floor(Math.random() * opts.length)];
  const a = road.nodes.get(getaway.node)!;
  const b = road.nodes.get(next)!;
  getaway.path = [{ x: getaway.x, y: getaway.y }, { ...b }];
  getaway.pathIdx = 0;
  getaway.node = next;
  void a;
}

function speedMult(u: Unit, kind?: CallKind, chasing = false) {
  let m = 1;
  if (upgrades.turbo) m *= 1.22;
  if (u.type === 'k9' && kind && (kind === 'burglary' || kind === 'breakin' || kind === 'footchase')) m *= 2;
  if (u.type === 'swat' && kind && (kind === 'robbery' || kind === 'standoff')) m *= 2.5;
  if (u.type === 'interceptor' && ((kind && kind === 'pursuit') || chasing)) m *= 2;
  if (u.type === 'cruiser' && chasing) m *= 1.15;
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

function dispatchToCall(unitId: number, callId: number) {
  const u = units.find((x) => x.id === unitId);
  const c = calls.find((x) => x.id === callId);
  if (!u || !c) return false;
  if (u.state !== 'ready') return false;
  if (c.assigned != null) return false;
  setPath(u, c.node);
  u.state = 'enroute';
  u.targetCall = c.id;
  u.targetGetaway = false;
  c.assigned = u.id;
  selectedUnit = null;
  selectedCall = null;
  selectedGetaway = false;
  sound.dispatch();
  sound.siren();
  rebuildDock();
  autoPanTo(c.x, c.y);
  return true;
}

function dispatchToGetaway(unitId: number) {
  const u = units.find((x) => x.id === unitId);
  if (!u || !getaway.active) return false;
  if (u.state !== 'ready') return false;
  if (u.type !== 'cruiser' && u.type !== 'interceptor') {
    setHint('Only Cruisers and Interceptors can chase a getaway car.', 3);
    return false;
  }
  const dest = road.nearestNode({ x: getaway.x, y: getaway.y });
  setPath(u, dest);
  u.state = 'enroute';
  u.targetCall = null;
  u.targetGetaway = true;
  getaway.chaser = u.id;
  selectedUnit = null;
  selectedCall = null;
  selectedGetaway = false;
  sound.dispatch();
  sound.siren();
  rebuildDock();
  return true;
}

function bestUnitForCall(c: Call): Unit | null {
  const ready = units.filter((u) => u.state === 'ready');
  if (!ready.length) return null;
  let best: Unit | null = null;
  let bestScore = Infinity;
  for (const u of ready) {
    const from = road.nearestNode({ x: u.x, y: u.y });
    const pts = road.pathPoints(from, c.node);
    const len = road.pathLength(pts) + Math.hypot(u.x - pts[0].x, u.y - pts[0].y);
    const spd = UNIT_DEFS[u.type].speed * speedMult(u, c.kind);
    const score = len / spd;
    if (score < bestScore) { bestScore = score; best = u; }
  }
  return best;
}

function bestUnitForGetaway(): Unit | null {
  const ready = units.filter((u) => u.state === 'ready' && (u.type === 'cruiser' || u.type === 'interceptor'));
  if (!ready.length) return null;
  ready.sort((a, b) => {
    const da = Math.hypot(a.x - getaway.x, a.y - getaway.y) / (UNIT_DEFS[a.type].speed * (a.type === 'interceptor' ? 2 : 1));
    const db = Math.hypot(b.x - getaway.x, b.y - getaway.y) / (UNIT_DEFS[b.type].speed * (b.type === 'interceptor' ? 2 : 1));
    return da - db;
  });
  return ready[0];
}

function sendNearest() {
  if (selectedGetaway && getaway.active) {
    const u = bestUnitForGetaway();
    if (u) dispatchToGetaway(u.id);
    else setHint('No Cruiser or Interceptor ready.', 2.5);
    return;
  }
  const c = calls.find((x) => x.id === selectedCall);
  if (!c) return;
  if (c.assigned != null) { setHint('A unit is already responding.', 2); return; }
  const u = bestUnitForCall(c);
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
  if (!c) {
    u.state = 'ready';
    u.targetCall = null;
    return;
  }
  u.state = 'onscene';
  const def = CALLS[c.kind];
  u.sceneMax = def.resolve / resolveMult(u, c.kind);
  u.sceneT = u.sceneMax;
}

function finishCall(u: Unit) {
  const c = calls.find((x) => x.id === u.targetCall);
  u.state = 'ready';
  u.targetCall = null;
  if (!c) return;
  const reward = CALLS[c.kind].reward;
  cash += reward;
  earned += reward;
  cleared++;
  popups.push({ x: c.x, y: c.y - 18, text: '+$' + reward, color: '#ffe08a', t: 0, max: 1.4 });
  popups.push({ x: c.x, y: c.y - 42, text: 'CLEARED!', color: '#7dffb2', t: 0, max: 1.3 });
  bursts.push({ x: c.x, y: c.y, t: 0, color: '#7dffb2' });
  calls = calls.filter((x) => x.id !== c.id);
  if (selectedCall === c.id) selectedCall = null;
  sound.cash();
  safety = Math.min(100, safety + 2);
}

function catchGetaway(u: Unit) {
  u.state = 'ready';
  u.targetGetaway = false;
  u.path = [];
  const reward = 180;
  cash += reward;
  earned += reward;
  cleared++;
  popups.push({ x: getaway.x, y: getaway.y - 24, text: '+$' + reward, color: '#ffe08a', t: 0, max: 1.4 });
  popups.push({ x: getaway.x, y: getaway.y - 46, text: 'BUSTED!', color: '#7dffb2', t: 0, max: 1.3 });
  bursts.push({ x: getaway.x, y: getaway.y, t: 0, color: '#ff5a6a' });
  getaway.active = false;
  getaway.chaser = null;
  selectedGetaway = false;
  sound.cash();
}

function missCall(c: Call) {
  missed++;
  safety -= c.priority ? 16 : 11;
  popups.push({ x: c.x, y: c.y - 20, text: 'MISSED', color: '#ff5a6a', t: 0, max: 1.4 });
  if (c.assigned != null) {
    const u = units.find((x) => x.id === c.assigned);
    if (u && (u.state === 'enroute' || u.state === 'onscene') && u.targetCall === c.id) {
      u.state = 'ready';
      u.targetCall = null;
      u.path = [];
    }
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
        if (getaway.active) getaway.slowT = 8;
        for (const c of calls) c.life += 4;
        setHint('Spikes deployed. Suspects slowed, calls held longer.', 3);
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
    const full = it.id.length < 12 && ['cruiser', 'k9', 'interceptor', 'swat'].includes(it.id) && fleetCount() >= 6;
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
  const u = makeUnit(type, 'precinct');
  units.push(u);
}

function updateHud() {
  el.nightLabel.textContent = clockLabel();
  el.cashLabel.textContent = '$' + cash;
  const s = Math.max(0, Math.min(100, safety));
  el.safetyFill.style.width = s + '%';
  el.safetyFill.classList.toggle('warn', s <= 55 && s > 28);
  el.safetyFill.classList.toggle('bad', s <= 28);
  el.muteBtn.textContent = sound.muted ? '🔇' : '🔊';
  const showNearest = (selectedCall != null || selectedGetaway) && phase === 'playing';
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
      drag = { kind: 'unit', id: u.id, x: ev.clientX, y: ev.clientY, moved: false, fromDock: true };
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

function onUnitChosen(id: number) {
  const u = units.find((x) => x.id === id);
  if (!u) return;
  if (selectedGetaway && getaway.active) {
    dispatchToGetaway(id);
    return;
  }
  if (selectedCall != null) {
    const c = calls.find((x) => x.id === selectedCall);
    if (c && c.assigned == null) {
      dispatchToCall(id, c.id);
      return;
    }
  }
  selectedUnit = selectedUnit === id ? null : id;
  selectedCall = null;
  selectedGetaway = false;
  if (selectedUnit != null) autoPanTo(u.x, u.y);
  rebuildDock();
}

function onCallChosen(id: number) {
  const c = calls.find((x) => x.id === id);
  if (!c) return;
  if (selectedUnit != null) {
    const u = units.find((x) => x.id === selectedUnit);
    if (u && u.state === 'ready' && c.assigned == null) {
      dispatchToCall(u.id, c.id);
      return;
    }
  }
  selectedCall = selectedCall === id ? null : id;
  selectedUnit = null;
  selectedGetaway = false;
  autoPanTo(c.x, c.y);
  if (selectedCall != null) setHint(CALLS[c.kind].label + ' — tap a unit or SEND NEAREST', 3);
  rebuildDock();
}

function onGetawayChosen() {
  if (!getaway.active) return;
  if (selectedUnit != null) {
    dispatchToGetaway(selectedUnit);
    return;
  }
  selectedGetaway = !selectedGetaway;
  selectedCall = null;
  selectedUnit = null;
  autoPanTo(getaway.x, getaway.y);
  rebuildDock();
}

// ---------- camera ----------
function resize() {
  dpr = Math.min(2, window.devicePixelRatio || 1);
  viewW = window.innerWidth;
  viewH = window.innerHeight;
  canvas.width = Math.floor(viewW * dpr);
  canvas.height = Math.floor(viewH * dpr);
  canvas.style.width = viewW + 'px';
  canvas.style.height = viewH + 'px';
  const hudOn = phase !== 'title' && phase !== 'shop';
  const topbarH = hudOn ? el.topbar.getBoundingClientRect().height : 0;
  const dockH = hudOn ? el.dock.getBoundingClientRect().height : 0;
  playTop = topbarH;
  playBottom = dockH;
  const availW = viewW;
  const availH = Math.max(120, viewH - playTop - playBottom);
  portraitPan = viewH > viewW && viewW < 700;
  if (portraitPan) {
    scale = availH / MAP_H;
    if (MAP_W * scale < availW) scale = Math.min(availW / MAP_W, availH / MAP_H);
  } else {
    scale = Math.min(availW / MAP_W, availH / MAP_H);
  }
  clampCam();
  if (!portraitPan) {
    camX = (MAP_W - availW / scale) / 2;
    camY = (MAP_H - availH / scale) / 2;
  }
}

function clampCam() {
  const availW = viewW;
  const availH = Math.max(120, viewH - playTop - playBottom);
  const visW = availW / scale;
  const visH = availH / scale;
  if (visW >= MAP_W) camX = (MAP_W - visW) / 2;
  else camX = Math.max(0, Math.min(MAP_W - visW, camX));
  if (visH >= MAP_H) camY = (MAP_H - visH) / 2;
  else camY = Math.max(0, Math.min(MAP_H - visH, camY));
}

function autoPanTo(x: number, _y: number) {
  if (!portraitPan) return;
  const visW = viewW / scale;
  camX = x - visW / 2;
  clampCam();
}

function screenToWorld(sx: number, sy: number): Pt {
  return { x: camX + sx / scale, y: camY + (sy - playTop) / scale };
}

// ---------- update ----------
function update(dt: number) {
  time += dt;
  if (hintT > 0) {
    hintT -= dt;
    if (hintT <= 0) el.hint.classList.add('hidden');
  }
  for (const p of popups) p.t += dt;
  popups = popups.filter((p) => p.t < p.max);
  for (const b of bursts) b.t += dt;
  bursts = bursts.filter((b) => b.t < 0.7);

  if (phase === 'title') {
    updatePatrol(dt);
    return;
  }
  if (phase !== 'playing') return;

  shiftT += dt;
  if (shiftT >= shiftDur) {
    endShift();
    return;
  }

  spawnT -= dt;
  if (spawnT <= 0) {
    spawnCall();
    spawnT = spawnInterval(night) * (0.85 + Math.random() * 0.3);
  }

  if (night >= 2 && !getawaySpawned && shiftT > 12) spawnGetaway();
  if (night >= 4 && getawaySpawned && !getaway.active && shiftT > shiftDur * 0.62 && !(getaway as Getaway & { second?: boolean }).second) {
    spawnGetaway();
    (getaway as Getaway & { second?: boolean }).second = true;
  }

  if (!radioUsed && shiftT > shiftDur * 0.38) openRadio();
  if (radioOpen) {
    radioTimer -= dt;
    if (radioTimer <= 0) closeRadio();
  }

  // calls
  for (const c of [...calls]) {
    if (c.assigned == null) c.life -= dt;
    else {
      const u = units.find((x) => x.id === c.assigned);
      if (!u || u.state === 'enroute') c.life -= dt * 0.35;
    }
    if (c.life <= 0) missCall(c);
  }

  // units
  for (const u of units) {
    u.bob += dt;
    if (u.state === 'enroute') {
      const c = u.targetCall != null ? calls.find((x) => x.id === u.targetCall) : undefined;
      const chasing = u.targetGetaway;
      const spd = UNIT_DEFS[u.type].speed * speedMult(u, c?.kind, chasing);
      if (chasing && getaway.active) {
        u.sceneT -= dt;
        if (u.sceneT <= 0 || u.pathIdx >= u.path.length - 1) {
          const dest = road.nearestNode({ x: getaway.x, y: getaway.y });
          setPath(u, dest);
          u.sceneT = 0.55;
        }
        advanceAlong(u, spd * dt);
        if (Math.hypot(u.x - getaway.x, u.y - getaway.y) < 34) catchGetaway(u);
      } else if (chasing && !getaway.active) {
        u.state = 'ready';
        u.targetGetaway = false;
        u.path = [];
      } else {
        const done = advanceAlong(u, spd * dt);
        if (done) arriveCall(u);
      }
    } else if (u.state === 'onscene') {
      u.sceneT -= dt;
      if (u.sceneT <= 0) finishCall(u);
    }
  }

  // getaway
  if (getaway.active) {
    getaway.life -= dt;
    if (getaway.slowT > 0) getaway.slowT -= dt;
    const spd = (getaway.slowT > 0 ? 70 : 125) + night * 4;
    const done = advanceAlong(getaway, spd * dt);
    if (done) pickGetawayNext(null);
    if (getaway.life <= 0) {
      getaway.active = false;
      safety -= 14;
      missed++;
      popups.push({ x: getaway.x, y: getaway.y - 20, text: 'ESCAPED', color: '#ff5a6a', t: 0, max: 1.5 });
      if (getaway.chaser != null) {
        const u = units.find((x) => x.id === getaway.chaser);
        if (u) { u.state = 'ready'; u.targetGetaway = false; u.path = []; }
      }
      getaway.chaser = null;
      selectedGetaway = false;
      sound.miss();
    }
  }

  failIfNeeded();
  updateHud();
  refreshDockStatus();
}

function updatePatrol(dt: number) {
  if (!patrol) return;
  const spd = 90;
  const done = advanceAlong(patrol, spd * dt);
  if (done) {
    const nbs = road.neighbors(patrol.node);
    const next = nbs[Math.floor(Math.random() * nbs.length)] || 'B';
    const b = road.nodes.get(next)!;
    patrol.path = [{ x: patrol.x, y: patrol.y }, { ...b }];
    patrol.pathIdx = 0;
    patrol.node = next;
  }
}

// ---------- render ----------
function draw() {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = '#050814';
  ctx.fillRect(0, 0, viewW, viewH);

  ctx.save();
  ctx.translate(0, playTop);
  ctx.scale(scale, scale);
  ctx.translate(-camX, -camY);
  ctx.imageSmoothingEnabled = false;

  const map = images.map;
  // Fill side margins with a darkened copy of the town so wide screens stay full-bleed.
  if (map) {
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const cover = Math.max(viewW / MAP_W, viewH / MAP_H) * 1.08;
    const bw = MAP_W * cover, bh = MAP_H * cover;
    ctx.filter = 'brightness(0.38) saturate(1.1) blur(6px)';
    ctx.drawImage(map, (viewW - bw) / 2, (viewH - bh) / 2, bw, bh);
    ctx.filter = 'none';
    ctx.restore();
    ctx.drawImage(map, 0, 0, MAP_W, MAP_H);
  } else { ctx.fillStyle = '#0b1530'; ctx.fillRect(0, 0, MAP_W, MAP_H); }

  // routes
  const routeUnits = phase === 'title' && patrol ? [] : units;
  for (const u of routeUnits) {
    if (u.state === 'enroute' && u.path.length > 1) drawRoute(u);
  }

  // calls
  for (const c of calls) drawCall(c);

  // getaway
  if (getaway.active) drawGetaway();

  // units
  const drawList = phase === 'title' && patrol ? [patrol] : units;
  for (const u of drawList) drawUnit(u, phase === 'title');

  for (const b of bursts) drawBurst(b);
  for (const p of popups) drawPopup(p);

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
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.stroke();
  ctx.shadowBlur = 10;
  ctx.strokeStyle = '#6fe7ff';
  ctx.lineWidth = 3.2;
  ctx.setLineDash([12, 9]);
  ctx.lineDashOffset = -time * 36;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.stroke();
  ctx.restore();
}

function drawCall(c: Call) {
  const pulse = 0.5 + 0.5 * Math.sin(time * 4 + c.id);
  const col = c.priority ? '255, 59, 78' : '255, 177, 59';
  const base = 22 + pulse * 8;
  ctx.save();
  for (let i = 0; i < 3; i++) {
    const r = base + i * 12 + ((time * 28 + i * 10) % 16);
    ctx.beginPath();
    ctx.arc(c.x, c.y, r, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(' + col + ',' + (0.75 - i * 0.18) + ')';
    ctx.lineWidth = 3;
    ctx.shadowColor = 'rgba(' + col + ',0.9)';
    ctx.shadowBlur = 14;
    ctx.stroke();
  }
  ctx.shadowBlur = 0;
  // badge
  const bx = c.x;
  const by = c.y - 46;
  ctx.beginPath();
  ctx.arc(bx, by, 16, 0, Math.PI * 2);
  ctx.fillStyle = c.priority ? 'rgba(90, 10, 20, 0.92)' : 'rgba(50, 32, 6, 0.92)';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = c.priority ? '#ff5a6a' : '#ffc15a';
  ctx.stroke();
  // countdown ring
  const frac = Math.max(0, c.life / c.maxLife);
  ctx.beginPath();
  ctx.arc(bx, by, 20, -Math.PI / 2, -Math.PI / 2 + frac * Math.PI * 2);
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
    ctx.arc(c.x, c.y, 40, 0, Math.PI * 2);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 4]);
    ctx.stroke();
  }
  ctx.restore();
}

function drawGetaway() {
  const pulse = 0.5 + 0.5 * Math.sin(time * 6);
  ctx.save();
  ctx.beginPath();
  ctx.arc(getaway.x, getaway.y, 26 + pulse * 6, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(255, 70, 90, 0.9)';
  ctx.lineWidth = 3;
  ctx.shadowColor = '#ff3b4e';
  ctx.shadowBlur = 12;
  ctx.stroke();
  ctx.restore();
  drawSprite(images.getaway, getaway.x, getaway.y, getaway.facing, false, false);
  if (selectedGetaway) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(getaway.x, getaway.y, 36, 0, Math.PI * 2);
    ctx.strokeStyle = '#fff';
    ctx.setLineDash([4, 4]);
    ctx.stroke();
    ctx.restore();
  }
}

function drawUnit(u: Unit, sirenAlways: boolean) {
  const moving = u.state === 'enroute' || sirenAlways;
  drawSprite(images[u.type], u.x, u.y, u.facing, moving, true);
  if (selectedUnit === u.id) {
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(u.x, u.y + 8, 28, 14, 0, 0, Math.PI * 2);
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
    ctx.arc(u.x, u.y - 28, 10, -Math.PI / 2, -Math.PI / 2 + (1 - frac) * Math.PI * 2);
    ctx.strokeStyle = '#ffd27a';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.restore();
  }
}

function drawSprite(img: HTMLImageElement | undefined, x: number, y: number, facing: number, siren: boolean, lights: boolean) {
  const w = 62;
  const h = img ? w * (img.height / img.width) : 40;
  ctx.save();
  // shadow
  ctx.fillStyle = 'rgba(0,0,0,0.38)';
  ctx.beginPath();
  ctx.ellipse(x, y + 10, 24, 8, 0, 0, Math.PI * 2);
  ctx.fill();

  // headlight cone. Sprites face left by default, so facing -1 means nose to the left.
  if (lights) {
    const dir = facing < 0 ? -1 : 1;
    const nose = x + dir * 26;
    const grad = ctx.createRadialGradient(nose, y + 2, 2, nose + dir * 28, y + 4, 46);
    grad.addColorStop(0, 'rgba(255, 244, 190, 0.38)');
    grad.addColorStop(1, 'rgba(255, 244, 190, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(nose, y);
    ctx.lineTo(nose + dir * 52, y - 14);
    ctx.lineTo(nose + dir * 52, y + 16);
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
    // sprite faces left; flip when moving right
    if (facing > 0) ctx.scale(-1, 1);
    ctx.drawImage(img, -w / 2, -h / 2 - 4, w, h);
    ctx.restore();
  }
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
    const r1 = 10 + k * 20;
    const r2 = 18 + k * 42;
    ctx.beginPath();
    ctx.moveTo(b.x + Math.cos(a) * r1, b.y + Math.sin(a) * r1);
    ctx.lineTo(b.x + Math.cos(a) * r2, b.y + Math.sin(a) * r2);
    ctx.stroke();
  }
  ctx.restore();
}

function drawPopup(p: Popup) {
  const k = p.t / p.max;
  ctx.save();
  ctx.globalAlpha = 1 - k * k;
  ctx.font = '900 18px Trebuchet MS, sans-serif';
  ctx.textAlign = 'center';
  ctx.lineWidth = 4;
  ctx.strokeStyle = 'rgba(0,0,0,0.7)';
  ctx.fillStyle = p.color;
  const y = p.y - k * 28;
  ctx.strokeText(p.text, p.x, y);
  ctx.fillText(p.text, p.x, y);
  ctx.restore();
}

// ---------- input ----------
interface Drag {
  kind: 'unit' | 'pan' | 'none';
  id: number;
  x: number;
  y: number;
  moved: boolean;
  fromDock: boolean;
  camStart?: number;
}
let drag: Drag | null = null;

function hitUnit(w: Pt): Unit | null {
  let best: Unit | null = null;
  let bd = 34;
  for (const u of units) {
    const d = Math.hypot(u.x - w.x, u.y - w.y);
    if (d < bd) { bd = d; best = u; }
  }
  return best;
}
function hitCall(w: Pt): Call | null {
  let best: Call | null = null;
  let bd = 48;
  for (const c of calls) {
    const d = Math.hypot(c.x - w.x, c.y - w.y);
    const d2 = Math.hypot(c.x - w.x, (c.y - 46) - w.y);
    const dd = Math.min(d, d2);
    if (dd < bd) { bd = dd; best = c; }
  }
  return best;
}
function hitGetaway(w: Pt) {
  return getaway.active && Math.hypot(getaway.x - w.x, getaway.y - w.y) < 36;
}

canvas.addEventListener('pointerdown', (ev) => {
  sound.unlock();
  if (phase === 'title') return;
  if (phase !== 'playing') return;
  const w = screenToWorld(ev.clientX, ev.clientY);
  const u = hitUnit(w);
  if (u) {
    drag = { kind: 'unit', id: u.id, x: ev.clientX, y: ev.clientY, moved: false, fromDock: false };
    canvas.setPointerCapture(ev.pointerId);
    return;
  }
  drag = { kind: portraitPan ? 'pan' : 'none', id: -1, x: ev.clientX, y: ev.clientY, moved: false, fromDock: false, camStart: camX };
  canvas.setPointerCapture(ev.pointerId);
});

canvas.addEventListener('pointermove', (ev) => {
  if (!drag) return;
  const dx = ev.clientX - drag.x;
  const dy = ev.clientY - drag.y;
  if (Math.hypot(dx, dy) > 8) drag.moved = true;
  if (drag.kind === 'pan' && drag.moved && portraitPan) {
    camX = (drag.camStart || 0) - dx / scale;
    clampCam();
  }
});

function endPointer(ev: PointerEvent) {
  if (!drag) return;
  const d = drag;
  drag = null;
  if (phase !== 'playing') return;
  const w = screenToWorld(ev.clientX, ev.clientY);
  if (d.kind === 'unit' && d.moved) {
    const c = hitCall(w);
    if (c) { dispatchToCall(d.id, c.id); return; }
    if (hitGetaway(w)) { dispatchToGetaway(d.id); return; }
    if (!d.fromDock) onUnitChosen(d.id);
    return;
  }
  if (d.kind === 'unit' && !d.moved) {
    if (!d.fromDock) onUnitChosen(d.id);
    return;
  }
  if (d.moved && d.kind === 'pan') return;
  if (hitGetaway(w)) { onGetawayChosen(); return; }
  const c = hitCall(w);
  if (c) { onCallChosen(c.id); return; }
  const u = hitUnit(w);
  if (u) { onUnitChosen(u.id); return; }
  selectedUnit = null;
  selectedCall = null;
  selectedGetaway = false;
  rebuildDock();
}

canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', () => { drag = null; });
window.addEventListener('pointerup', (ev) => {
  if (drag && drag.fromDock) endPointer(ev);
});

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
  if (ev.key === 'p' || ev.key === 'P' || ev.key === 'Escape') { togglePause(); return; }
  if (ev.key === 'm' || ev.key === 'M') { sound.setMuted(!sound.muted); updateHud(); return; }
  if (phase === 'title' && (ev.key === 'Enter' || ev.key === ' ')) { resetRun(); startShift(1); return; }
  if (phase === 'shop' && (ev.key === 'Enter' || ev.key === ' ')) { startShift(night + 1); return; }
  if (phase !== 'playing') return;
  if (ev.key === ' ') { ev.preventDefault(); sendNearest(); return; }
  const n = Number(ev.key);
  if (n >= 1 && n <= 6 && units[n - 1]) onUnitChosen(units[n - 1].id);
});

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
      // A: send nearest if call selected, else select first ready
      if (selectedCall != null || selectedGetaway) sendNearest();
      else {
        const u = units.find((x) => x.state === 'ready');
        if (u) onUnitChosen(u.id);
      }
    }
    if (edge(1)) { selectedUnit = null; selectedCall = null; selectedGetaway = false; rebuildDock(); }
    // dpad / shoulders cycle units
    if (edge(5) || edge(15)) {
      const idx = Math.max(0, units.findIndex((u) => u.id === selectedUnit));
      const next = units[(idx + 1) % units.length];
      if (next) onUnitChosen(next.id);
    }
    if (edge(4) || edge(14)) {
      if (calls.length) {
        const idx = calls.findIndex((c) => c.id === selectedCall);
        const next = calls[(idx + 1) % calls.length];
        onCallChosen(next.id);
      }
    }
  }
  padPrev = pressed;
}

window.addEventListener('resize', () => resize());
window.addEventListener('orientationchange', () => setTimeout(resize, 50));

function setupPatrol() {
  const p = road.nodes.get('B')!;
  patrol = makeUnit('cruiser', 'B');
  patrol.x = p.x;
  patrol.y = p.y;
  patrol.state = 'enroute';
  const next = 'C';
  patrol.path = [{ ...p }, { ...road.nodes.get(next)! }];
  patrol.pathIdx = 0;
  patrol.node = next;
}

// debug / verification hooks
(window as unknown as { __pp: unknown }).__pp = {
  state: () => ({
    phase, night, cash, safety, shiftT, shiftDur,
    units: units.map((u) => ({ id: u.id, type: u.type, state: u.state, x: Math.round(u.x), y: Math.round(u.y), targetCall: u.targetCall })),
    calls: calls.map((c) => ({ id: c.id, kind: c.kind, landmark: c.landmark, x: c.x, y: c.y, assigned: c.assigned, life: +c.life.toFixed(1) })),
    getaway: { active: getaway.active, x: Math.round(getaway.x), y: Math.round(getaway.y) },
  }),
  start: () => { resetRun(); startShift(1); },
  spawnCall: (kind?: CallKind) => spawnCall(kind),
  dispatch: (unitId: number, callId: number) => dispatchToCall(unitId, callId),
  dispatchFirst: () => {
    const c = calls.find((x) => x.assigned == null);
    const u = units.find((x) => x.state === 'ready');
    if (c && u) return dispatchToCall(u.id, c.id);
    return false;
  },
  endShift: () => endShift(),
  spawnGetaway: () => spawnGetaway(),
  setNight: (n: number) => { night = n; },
  cam: () => ({ camX, camY, scale, playTop, viewW, viewH, portraitPan }),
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
    ['map', './assets/town_map.png'],
    ['cruiser', './assets/unit_cruiser.png'],
    ['k9', './assets/unit_k9.png'],
    ['swat', './assets/unit_swat.png'],
    ['interceptor', './assets/unit_interceptor.png'],
    ['getaway', './assets/unit_getaway.png'],
  ];
  await Promise.all(entries.map(async ([k, src]) => { images[k] = await loadImage(src); }));
  resetRun();
  setupPatrol();
  showHud(false);
  resize();
  requestAnimationFrame(frame);
}

boot().catch((err) => {
  console.error(err);
});

void graph;
