// Exact 2:1 isometric 6x6 road-intersection grid for the 5x5 block city.
export type Pt = { x: number; y: number };

export const STEP_X = 270;
export const STEP_Y = 135;
export const GRID = 6; // intersections per axis
export const BLOCKS = 5;

export const WORLD_W = 3600;
export const WORLD_H = 2050;
export const ORIGIN_X = 1800;
export const ORIGIN_Y = 400;

export function iso(gx: number, gy: number): Pt {
  return {
    x: ORIGIN_X + (gx - gy) * STEP_X,
    y: ORIGIN_Y + (gx + gy) * STEP_Y,
  };
}

export function nodeId(gx: number, gy: number) {
  return 'n' + gx + '_' + gy;
}

export type District = 'Precinct Core' | 'Downtown' | 'Route 9 Strip' | 'Industrial Yard' | 'Oak St. Suburbs';

export const DISTRICT_COLORS: Record<District, string> = {
  'Precinct Core': '#1a2740',
  'Downtown': '#1c2236',
  'Route 9 Strip': '#22202c',
  'Industrial Yard': '#1b2228',
  'Oak St. Suburbs': '#17261f',
};

// block [bx][by]
export const BLOCK_DISTRICT: District[][] = [
  ['Oak St. Suburbs', 'Oak St. Suburbs', 'Oak St. Suburbs', 'Oak St. Suburbs', 'Oak St. Suburbs'],
  ['Oak St. Suburbs', 'Precinct Core', 'Precinct Core', 'Industrial Yard', 'Industrial Yard'],
  ['Downtown', 'Downtown', 'Precinct Core', 'Industrial Yard', 'Industrial Yard'],
  ['Downtown', 'Downtown', 'Downtown', 'Industrial Yard', 'Industrial Yard'],
  ['Route 9 Strip', 'Route 9 Strip', 'Route 9 Strip', 'Route 9 Strip', 'Route 9 Strip'],
];

export type BldgKey = 'precinct' | 'bank' | 'diner' | 'gas' | 'warehouse' | 'store' | 'houses' | 'tower';

export interface Landmark {
  id: string;
  name: string;
  bx: number;
  by: number;
  bldg: BldgKey;
  district: District;
  x: number;
  y: number;
  node: string; // access intersection
  access: Pt;
}

const RAW: { id: string; name: string; bx: number; by: number; bldg: BldgKey }[] = [
  // Oak St. Suburbs (bx 0, and west edge)
  { id: 'oak', name: 'Oak St. Homes', bx: 0, by: 0, bldg: 'houses' },
  { id: 'maple', name: 'Maple Ave Homes', bx: 0, by: 1, bldg: 'houses' },
  { id: 'elmwood', name: 'Elmwood Estates', bx: 0, by: 2, bldg: 'houses' },
  { id: 'pine', name: 'Pine Court', bx: 0, by: 3, bldg: 'houses' },
  { id: 'willow', name: 'Willow Park Homes', bx: 0, by: 4, bldg: 'houses' },
  { id: 'cedar', name: 'Cedar Lane', bx: 1, by: 0, bldg: 'houses' },

  // Precinct Core
  { id: 'precinct', name: 'Precinct HQ', bx: 1, by: 1, bldg: 'precinct' },
  { id: 'cityhall', name: 'City Hall', bx: 1, by: 2, bldg: 'bank' },
  { id: 'courts', name: 'County Courts', bx: 2, by: 2, bldg: 'bank' },

  // Downtown
  { id: 'bank', name: 'First National Bank', bx: 2, by: 0, bldg: 'bank' },
  { id: 'tower', name: 'Union Tower', bx: 3, by: 0, bldg: 'tower' },
  { id: 'hotel', name: 'Grand Hotel', bx: 2, by: 1, bldg: 'tower' },
  { id: 'diner', name: 'Neon Diner', bx: 3, by: 1, bldg: 'diner' },
  { id: 'pawn', name: 'Pawn & Loan', bx: 3, by: 2, bldg: 'store' },

  // Industrial Yard
  { id: 'warehouse', name: 'East Warehouse', bx: 3, by: 3, bldg: 'warehouse' },
  { id: 'ninedepot', name: 'Route 9 Depot', bx: 4, by: 3, bldg: 'warehouse' },
  { id: 'railyard', name: 'Rail Yard', bx: 1, by: 3, bldg: 'warehouse' },
  { id: 'foundry', name: 'Old Foundry', bx: 2, by: 3, bldg: 'warehouse' },
  { id: 'docks', name: 'Canal Docks', bx: 1, by: 4, bldg: 'warehouse' },
  { id: 'scrap', name: 'Scrap Yard', bx: 2, by: 4, bldg: 'warehouse' },

  // Route 9 Strip
  { id: 'gas', name: 'Route 9 Gas', bx: 4, by: 0, bldg: 'gas' },
  { id: 'mart', name: 'Highway Mart', bx: 4, by: 1, bldg: 'store' },
  { id: 'motel', name: 'Starlite Motel', bx: 4, by: 2, bldg: 'diner' },
  { id: 'store', name: 'Corner Store', bx: 4, by: 4, bldg: 'store' },
  { id: 'freight', name: 'Freight Depot', bx: 3, by: 4, bldg: 'warehouse' },
];

export const LANDMARKS: Landmark[] = RAW.map((r) => {
  const c = iso(r.bx + 0.5, r.by + 0.5);
  // front (south) corner of the block is intersection (bx+1, by+1)
  const front = iso(r.bx + 1, r.by + 1);
  const x = c.x + (front.x - c.x) * 0.42;
  const y = c.y + (front.y - c.y) * 0.42;
  const node = nodeId(r.bx + 1, r.by + 1);
  return {
    ...r,
    district: BLOCK_DISTRICT[r.bx][r.by],
    x,
    y,
    node,
    access: front,
  };
});

export const PRECINCT_NODE = nodeId(2, 2);

type Link = { to: string; w: number };

function dist(a: Pt, b: Pt) { return Math.hypot(a.x - b.x, a.y - b.y); }

export class RoadGraph {
  nodes = new Map<string, Pt>();
  adj = new Map<string, Link[]>();
  gridOf = new Map<string, { gx: number; gy: number }>();

  constructor() {
    for (let gx = 0; gx < GRID; gx++) {
      for (let gy = 0; gy < GRID; gy++) {
        const id = nodeId(gx, gy);
        this.nodes.set(id, iso(gx, gy));
        this.adj.set(id, []);
        this.gridOf.set(id, { gx, gy });
      }
    }
    for (let gx = 0; gx < GRID; gx++) {
      for (let gy = 0; gy < GRID; gy++) {
        if (gx + 1 < GRID) this.link(nodeId(gx, gy), nodeId(gx + 1, gy));
        if (gy + 1 < GRID) this.link(nodeId(gx, gy), nodeId(gx, gy + 1));
      }
    }
  }

  link(a: string, b: string) {
    const w = dist(this.nodes.get(a)!, this.nodes.get(b)!);
    this.adj.get(a)!.push({ to: b, w });
    this.adj.get(b)!.push({ to: a, w });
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
    if (!prev.has(to)) return [from];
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

  allNodes(): string[] {
    return [...this.nodes.keys()];
  }
}
