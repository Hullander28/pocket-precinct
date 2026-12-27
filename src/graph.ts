// Road graph traced by eye from the 16-bit isometric town map (1280x720).
export type Pt = { x: number; y: number };

export const MAP_W = 1280;
export const MAP_H = 720;

export const NODES: Record<string, Pt> = {
  A: { x: 20, y: 300 },
  B: { x: 200, y: 340 },
  C: { x: 300, y: 300 },
  D: { x: 420, y: 250 },
  E: { x: 560, y: 270 },
  F: { x: 720, y: 250 },
  G: { x: 880, y: 220 },
  H: { x: 1030, y: 250 },
  I: { x: 1130, y: 290 },
  J: { x: 330, y: 400 },
  K: { x: 520, y: 420 },
  L: { x: 700, y: 430 },
  M: { x: 900, y: 470 },
  N: { x: 1080, y: 450 },
  O: { x: 1220, y: 420 },
  P: { x: 15, y: 640 },
  Q: { x: 255, y: 515 },
  R: { x: 420, y: 560 },
  S: { x: 640, y: 600 },
  T: { x: 860, y: 640 },
  U: { x: 1040, y: 660 },
  V: { x: 1180, y: 600 },
  W: { x: 222, y: 700 },
  X: { x: 160, y: 700 },
  Y: { x: 85, y: 655 },
  Z: { x: 1240, y: 565 },
};

export const EDGES: [string, string][] = [
  ['A', 'B'], ['B', 'C'], ['C', 'D'], ['D', 'E'], ['E', 'F'], ['F', 'G'], ['G', 'H'], ['H', 'I'],
  ['B', 'J'], ['J', 'K'], ['K', 'L'], ['L', 'M'], ['M', 'N'], ['N', 'O'], ['I', 'O'],
  ['J', 'Q'], ['Q', 'R'], ['R', 'S'], ['S', 'T'], ['T', 'U'], ['U', 'V'],
  ['K', 'R'], ['M', 'T'], ['N', 'V'], ['V', 'Z'],
  ['P', 'Y'], ['Y', 'X'], ['R', 'W'],
];

export type LandmarkId = 'precinct' | 'bank' | 'diner' | 'gas' | 'warehouse' | 'store' | 'suburbs' | 'highway';

export interface Landmark {
  id: LandmarkId;
  name: string;
  x: number;
  y: number;
  access: Pt;
}

export const LANDMARKS: Landmark[] = [
  { id: 'precinct', name: 'Precinct HQ', x: 175, y: 205, access: { x: 200, y: 340 } },
  { id: 'bank', name: 'First National Bank', x: 635, y: 165, access: { x: 635, y: 261 } },
  { id: 'diner', name: 'Neon Diner', x: 445, y: 335, access: { x: 445, y: 412 } },
  { id: 'gas', name: 'Gas Station', x: 875, y: 365, access: { x: 872, y: 464 } },
  { id: 'warehouse', name: 'Warehouse', x: 1165, y: 450, access: { x: 1160, y: 433 } },
  { id: 'store', name: 'Corner Store', x: 1015, y: 585, access: { x: 1012, y: 657 } },
  { id: 'suburbs', name: 'Oak St. Homes', x: 165, y: 505, access: { x: 255, y: 515 } },
  { id: 'highway', name: 'Route 9 Exit', x: 1115, y: 205, access: { x: 1112, y: 283 } },
];

type Link = { to: string; w: number };

function dist(a: Pt, b: Pt) { return Math.hypot(a.x - b.x, a.y - b.y); }

export class RoadGraph {
  nodes = new Map<string, Pt>();
  adj = new Map<string, Link[]>();

  constructor() {
    for (const [k, p] of Object.entries(NODES)) this.addNode(k, p);
    for (const [a, b] of EDGES) this.link(a, b);
    for (const lm of LANDMARKS) this.attach(lm.id, lm.access);
  }

  addNode(id: string, p: Pt) {
    this.nodes.set(id, { x: p.x, y: p.y });
    if (!this.adj.has(id)) this.adj.set(id, []);
  }

  link(a: string, b: string) {
    const pa = this.nodes.get(a)!;
    const pb = this.nodes.get(b)!;
    const w = dist(pa, pb);
    this.adj.get(a)!.push({ to: b, w });
    this.adj.get(b)!.push({ to: a, w });
  }

  // Insert a point onto the nearest road edge.
  attach(id: string, p: Pt) {
    let best: { a: string; b: string; q: Pt; d: number } | null = null;
    for (const [a, b] of EDGES) {
      const pa = NODES[a];
      const pb = NODES[b];
      const vx = pb.x - pa.x, vy = pb.y - pa.y;
      const len2 = vx * vx + vy * vy || 1;
      let t = ((p.x - pa.x) * vx + (p.y - pa.y) * vy) / len2;
      t = Math.max(0, Math.min(1, t));
      const q = { x: pa.x + vx * t, y: pa.y + vy * t };
      const d = dist(p, q);
      if (!best || d < best.d) best = { a, b, q, d };
    }
    const hit = best!;
    // If close to an existing node, reuse it.
    for (const end of [hit.a, hit.b]) {
      if (dist(this.nodes.get(end)!, hit.q) < 8) {
        this.addNode(id, this.nodes.get(end)!);
        this.link(id, end);
        return;
      }
    }
    this.addNode(id, hit.q);
    // split edge a-b
    const drop = (from: string, to: string) => {
      const arr = this.adj.get(from)!;
      const i = arr.findIndex((l) => l.to === to);
      if (i >= 0) arr.splice(i, 1);
    };
    drop(hit.a, hit.b);
    drop(hit.b, hit.a);
    this.link(hit.a, id);
    this.link(id, hit.b);
  }

  nearestNode(p: Pt): string {
    let best = '';
    let bd = Infinity;
    for (const [id, n] of this.nodes) {
      const d = dist(p, n);
      if (d < bd) { bd = d; best = id; }
    }
    return best;
  }

  path(from: string, to: string): string[] {
    if (from === to) return [from];
    const distM = new Map<string, number>();
    const prev = new Map<string, string>();
    const open = new Set<string>(this.nodes.keys());
    for (const id of open) distM.set(id, Infinity);
    distM.set(from, 0);
    while (open.size) {
      let u = '';
      let best = Infinity;
      for (const id of open) {
        const d = distM.get(id)!;
        if (d < best) { best = d; u = id; }
      }
      if (!u || best === Infinity) break;
      open.delete(u);
      if (u === to) break;
      for (const l of this.adj.get(u) || []) {
        const nd = best + l.w;
        if (nd < distM.get(l.to)!) {
          distM.set(l.to, nd);
          prev.set(l.to, u);
        }
      }
    }
    if (!prev.has(to) && from !== to) return [from];
    const out = [to];
    let cur = to;
    while (cur !== from) {
      const p = prev.get(cur);
      if (!p) break;
      out.push(p);
      cur = p;
    }
    out.reverse();
    return out;
  }

  pathPoints(from: string, to: string): Pt[] {
    return this.path(from, to).map((id) => ({ ...this.nodes.get(id)! }));
  }

  pathLength(pts: Pt[]): number {
    let s = 0;
    for (let i = 1; i < pts.length; i++) s += dist(pts[i - 1], pts[i]);
    return s;
  }

  neighbors(id: string): string[] {
    return (this.adj.get(id) || []).map((l) => l.to);
  }
}
