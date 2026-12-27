import {
  BLOCKS, BLOCK_DISTRICT, DISTRICT_COLORS, GRID, LANDMARKS, STEP_X, STEP_Y, WORLD_H, WORLD_W, iso, type Pt,
} from './graph';

const ROAD_W = 74;

function diamond(ctx: CanvasRenderingContext2D, cx: number, cy: number, hw: number, hh: number) {
  ctx.beginPath();
  ctx.moveTo(cx, cy - hh);
  ctx.lineTo(cx + hw, cy);
  ctx.lineTo(cx, cy + hh);
  ctx.lineTo(cx - hw, cy);
  ctx.closePath();
}

function drawTree(ctx: CanvasRenderingContext2D, x: number, y: number, s: number) {
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath();
  ctx.ellipse(x, y + 2, 9 * s, 4 * s, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#3a2a1c';
  ctx.fillRect(x - 2 * s, y - 8 * s, 4 * s, 10 * s);
  ctx.fillStyle = '#1d4a32';
  ctx.beginPath();
  ctx.moveTo(x, y - 30 * s);
  ctx.lineTo(x + 12 * s, y - 8 * s);
  ctx.lineTo(x - 12 * s, y - 8 * s);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#2f6b45';
  ctx.beginPath();
  ctx.moveTo(x, y - 26 * s);
  ctx.lineTo(x + 8 * s, y - 12 * s);
  ctx.lineTo(x - 8 * s, y - 12 * s);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#3f8556';
  ctx.fillRect(x - 2 * s, y - 22 * s, 3 * s, 3 * s);
}

function strokeRoads(ctx: CanvasRenderingContext2D, width: number, color: string) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  for (let gy = 0; gy < GRID; gy++) {
    const a = iso(0, gy);
    const b = iso(GRID - 1, gy);
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
  }
  for (let gx = 0; gx < GRID; gx++) {
    const a = iso(gx, 0);
    const b = iso(gx, GRID - 1);
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
  }
  ctx.stroke();
}

function dashedCenter(ctx: CanvasRenderingContext2D) {
  ctx.save();
  ctx.strokeStyle = 'rgba(214, 176, 84, 0.55)';
  ctx.lineWidth = 3;
  ctx.setLineDash([16, 14]);
  ctx.beginPath();
  for (let gy = 0; gy < GRID; gy++) {
    const a = iso(0, gy);
    const b = iso(GRID - 1, gy);
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
  }
  for (let gx = 0; gx < GRID; gx++) {
    const a = iso(gx, 0);
    const b = iso(gx, GRID - 1);
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
  }
  ctx.stroke();
  ctx.restore();
}

function crosswalks(ctx: CanvasRenderingContext2D) {
  ctx.save();
  ctx.fillStyle = 'rgba(226, 232, 240, 0.72)';
  const dirs = [
    { x: 1, y: 0.5 },
    { x: 1, y: -0.5 },
    { x: -1, y: 0.5 },
    { x: -1, y: -0.5 },
  ];
  for (let gx = 0; gx < GRID; gx++) {
    for (let gy = 0; gy < GRID; gy++) {
      const p = iso(gx, gy);
      for (const d of dirs) {
        // skip directions that leave the grid
        const ngx = gx + Math.sign(d.x) * (d.y > 0 ? 1 : 0);
        const ngy = gy + Math.sign(d.x) * (d.y < 0 ? 1 : 0);
        void ngx; void ngy;
        const len = Math.hypot(d.x * STEP_X, d.y * STEP_Y);
        const ux = (d.x * STEP_X) / len;
        const uy = (d.y * STEP_Y) / len;
        // only draw if neighbor exists along this road direction
        let ok = false;
        if (d.x > 0 && d.y > 0 && gx + 1 < GRID) ok = true;
        if (d.x > 0 && d.y < 0 && gy > 0) ok = true;
        if (d.x < 0 && d.y > 0 && gy + 1 < GRID) ok = true;
        if (d.x < 0 && d.y < 0 && gx > 0) ok = true;
        if (!ok) continue;
        const px = -uy;
        const py = ux;
        for (let s = -3; s <= 3; s++) {
          const cx = p.x + ux * 52 + px * s * 7;
          const cy = p.y + uy * 52 + py * s * 7;
          ctx.save();
          ctx.translate(cx, cy);
          ctx.rotate(Math.atan2(uy, ux));
          ctx.fillRect(-7, -2.1, 14, 4.2);
          ctx.restore();
        }
      }
    }
  }
  ctx.restore();
}

function streetlights(ctx: CanvasRenderingContext2D) {
  for (let gx = 0; gx < GRID; gx++) {
    for (let gy = 0; gy < GRID; gy++) {
      const p = iso(gx, gy);
      const spots = [
        { x: p.x + 46, y: p.y + 8 },
        { x: p.x - 46, y: p.y + 8 },
      ];
      for (const s of spots) {
        const g = ctx.createRadialGradient(s.x, s.y, 4, s.x, s.y, 78);
        g.addColorStop(0, 'rgba(255, 186, 92, 0.28)');
        g.addColorStop(0.45, 'rgba(255, 160, 70, 0.10)');
        g.addColorStop(1, 'rgba(255, 150, 60, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(s.x, s.y, 78, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#f6d28a';
        ctx.fillRect(s.x - 2, s.y - 16, 3, 16);
        ctx.fillStyle = '#ffe6a8';
        ctx.fillRect(s.x - 4, s.y - 19, 7, 4);
      }
    }
  }
}

export function renderCity(images: Record<string, HTMLImageElement>): HTMLCanvasElement {
  const cv = document.createElement('canvas');
  cv.width = WORLD_W;
  cv.height = WORLD_H;
  const ctx = cv.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;

  ctx.fillStyle = '#0b101b';
  ctx.fillRect(0, 0, WORLD_W, WORLD_H);

  // faint city haze
  const haze = ctx.createRadialGradient(WORLD_W / 2, WORLD_H * 0.48, 200, WORLD_W / 2, WORLD_H * 0.5, 1700);
  haze.addColorStop(0, 'rgba(28, 42, 72, 0.35)');
  haze.addColorStop(1, 'rgba(6, 8, 16, 0)');
  ctx.fillStyle = haze;
  ctx.fillRect(0, 0, WORLD_W, WORLD_H);

  // outer ground plate under the road grid
  const top = iso(0, 0);
  const right = iso(GRID - 1, 0);
  const bot = iso(GRID - 1, GRID - 1);
  const left = iso(0, GRID - 1);
  ctx.beginPath();
  ctx.moveTo(top.x, top.y - 70);
  ctx.lineTo(right.x + 120, right.y);
  ctx.lineTo(bot.x, bot.y + 90);
  ctx.lineTo(left.x - 120, left.y);
  ctx.closePath();
  ctx.fillStyle = '#101826';
  ctx.fill();

  // blocks
  for (let bx = 0; bx < BLOCKS; bx++) {
    for (let by = 0; by < BLOCKS; by++) {
      const c = iso(bx + 0.5, by + 0.5);
      const district = BLOCK_DISTRICT[bx][by];
      diamond(ctx, c.x, c.y, STEP_X - 8, STEP_Y - 4);
      ctx.fillStyle = DISTRICT_COLORS[district];
      ctx.fill();
      // sidewalk rim
      diamond(ctx, c.x, c.y, STEP_X - 46, STEP_Y - 23);
      ctx.fillStyle = 'rgba(51, 65, 85, 0.55)';
      ctx.fill();
      diamond(ctx, c.x, c.y, STEP_X - 62, STEP_Y - 31);
      ctx.fillStyle = district === 'Oak St. Suburbs' ? '#1a2c24' : '#1a2230';
      ctx.fill();
    }
  }

  // roads: curb then asphalt
  strokeRoads(ctx, ROAD_W + 10, '#334155');
  strokeRoads(ctx, ROAD_W, '#1c2330');
  dashedCenter(ctx);
  crosswalks(ctx);

  streetlights(ctx);
  return cv;
}


export interface CityProp {
  y: number;
  draw: (ctx: CanvasRenderingContext2D) => void;
}

export function cityProps(images: Record<string, HTMLImageElement>): CityProp[] {
  const props: CityProp[] = [];
  const order = [...LANDMARKS].sort((a, b) => (a.bx + a.by) - (b.bx + b.by) || a.bx - b.bx);
  for (const lm of order) {
    const img = images[lm.bldg];
    const c = iso(lm.bx + 0.5, lm.by + 0.5);
    const scale = lm.bldg === 'tower' ? 0.56 : 0.70;
    const w = img ? img.width * scale : 0;
    const h = img ? img.height * scale : 0;
    const drawY = c.y + 104 - h;
    // front tip of the lot is near c.y + 78
    props.push({
      y: c.y + 100,
      draw: (ctx) => {
        if (img) ctx.drawImage(img, c.x - w / 2, drawY, w, h);
        ctx.font = 'bold 15px Trebuchet MS, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const ly = c.y + 96;
        ctx.lineWidth = 4;
        ctx.strokeStyle = 'rgba(4, 8, 16, 0.85)';
        ctx.strokeText(lm.name, c.x, ly);
        ctx.fillStyle = lm.id === 'precinct' ? '#9fe7ff' : '#d5e4f5';
        ctx.fillText(lm.name, c.x, ly);
      },
    });
    const corners = [
      iso(lm.bx + 0.16, lm.by + 0.16),
      iso(lm.bx + 0.84, lm.by + 0.16),
      iso(lm.bx + 0.16, lm.by + 0.84),
      iso(lm.bx + 0.84, lm.by + 0.84),
    ];
    corners.forEach((p, i) => {
      if ((lm.bx + lm.by + i) % 2 === 0) {
        const sc = lm.district === 'Oak St. Suburbs' ? 1.15 : 0.9;
        props.push({ y: p.y + 6, draw: (ctx) => drawTree(ctx, p.x, p.y + 6, sc) });
      }
    });
  }
  return props;
}

export function districtAnchors(): { name: string; x: number; y: number }[] {
  const groups = new Map<string, { x: number; y: number; n: number }>();
  for (let bx = 0; bx < BLOCKS; bx++) {
    for (let by = 0; by < BLOCKS; by++) {
      const name = BLOCK_DISTRICT[bx][by];
      const c = iso(bx + 0.5, by + 0.5);
      const g = groups.get(name) || { x: 0, y: 0, n: 0 };
      g.x += c.x;
      g.y += c.y;
      g.n++;
      groups.set(name, g);
    }
  }
  return [...groups.entries()].map(([name, g]) => ({ name, x: g.x / g.n, y: g.y / g.n - 150 }));
}
