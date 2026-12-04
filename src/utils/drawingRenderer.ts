import { CandleBar } from '../types/chart';
import { DrawingAnchor, DrawingObject } from '../types/drawings';
import { formatPrice } from './indicators';

export interface PixelPoint {
  x: number;
  y: number;
}

export type ToPixelFn = (anchor: DrawingAnchor) => PixelPoint | null;

const FIB_LEVELS = [
  { level: 0, color: '#787b86' },
  { level: 0.236, color: '#f23645' },
  { level: 0.382, color: '#ff9800' },
  { level: 0.5, color: '#4caf50' },
  { level: 0.618, color: '#089981' },
  { level: 0.786, color: '#00bcd4' },
  { level: 1, color: '#2962ff' },
];

const PATTERN_LABELS: Record<string, string[]> = {
  xabcd_pattern: ['X', 'A', 'B', 'C', 'D'],
  cypher_pattern: ['X', 'A', 'B', 'C', 'D'],
  head_shoulders: ['1', 'LS', '2', 'H', '3', 'RS', '4'],
  abcd_pattern: ['A', 'B', 'C', 'D'],
  triangle_pattern: ['A', 'B', 'C', 'D'],
  three_drives: ['1', 'A', '2', 'B', '3', 'C', '4'],
  elliott_impulse: ['0', '1', '2', '3', '4', '5'],
  elliott_correction: ['0', 'A', 'B', 'C'],
  elliott_triangle: ['0', 'A', 'B', 'C', 'D', 'E'],
  elliott_double: ['0', 'W', 'X', 'Y'],
  elliott_triple: ['0', 'W', 'X', 'Y', 'X', 'Z'],
};

function distToSegment(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - x1, py - y1);
  let t = ((px - x1) * dx + (py - y1) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function extendLineToBounds(
  p1: PixelPoint,
  p2: PixelPoint,
  w: number,
  h: number,
  bothWays: boolean
): [PixelPoint, PixelPoint] {
  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  if (Math.abs(dx) < 1e-6 && Math.abs(dy) < 1e-6) return [p1, p2];
  const scale = Math.max(w, h) * 3;
  const len = Math.hypot(dx, dy);
  const ux = (dx / len) * scale;
  const uy = (dy / len) * scale;
  const start = bothWays ? { x: p1.x - ux, y: p1.y - uy } : p1;
  const end = { x: p1.x + ux, y: p1.y + uy };
  return [start, end];
}

function drawArrowHead(
  ctx: CanvasRenderingContext2D,
  from: PixelPoint,
  to: PixelPoint,
  size = 10
) {
  const angle = Math.atan2(to.y - from.y, to.x - from.x);
  ctx.beginPath();
  ctx.moveTo(to.x, to.y);
  ctx.lineTo(
    to.x - size * Math.cos(angle - Math.PI / 7),
    to.y - size * Math.sin(angle - Math.PI / 7)
  );
  ctx.moveTo(to.x, to.y);
  ctx.lineTo(
    to.x - size * Math.cos(angle + Math.PI / 7),
    to.y - size * Math.sin(angle + Math.PI / 7)
  );
  ctx.stroke();
}

function drawPill(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  lines: string[],
  bgColor: string,
  textColor = '#ffffff'
) {
  ctx.save();
  ctx.font = '500 11px Inter, -apple-system, sans-serif';
  const paddingX = 7;
  const lineH = 15;
  const maxW = Math.max(...lines.map((l) => ctx.measureText(l).width));
  const boxW = maxW + paddingX * 2;
  const boxH = lines.length * lineH + 6;
  ctx.fillStyle = bgColor;
  ctx.beginPath();
  ctx.roundRect(x, y, boxW, boxH, 4);
  ctx.fill();

  ctx.fillStyle = textColor;
  ctx.textBaseline = 'top';
  lines.forEach((line, idx) => {
    ctx.fillText(line, x + paddingX, y + 4 + idx * lineH);
  });
  ctx.restore();
}

function rgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return `rgba(41, 98, 255, ${alpha})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function renderDrawing(
  ctx: CanvasRenderingContext2D,
  drawing: DrawingObject,
  toPx: ToPixelFn,
  plotW: number,
  plotH: number,
  bars: CandleBar[],
  precision: number,
  isSelected: boolean,
  isHovered: boolean,
  isPreview = false
) {
  const pts = drawing.anchors.map(toPx);
  if (pts.some((p) => p === null)) return;
  const p = pts as PixelPoint[];
  if (p.length === 0) return;

  ctx.save();
  ctx.strokeStyle = drawing.color;
  ctx.fillStyle = drawing.color;
  ctx.lineWidth = drawing.lineWidth;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (isPreview) ctx.globalAlpha = 0.85;

  const tool = drawing.tool;

  // 1) Lines
  if (tool === 'trendline' && p.length >= 2) {
    ctx.beginPath();
    ctx.moveTo(p[0].x, p[0].y);
    ctx.lineTo(p[1].x, p[1].y);
    ctx.stroke();
  } else if ((tool === 'ray' || tool === 'extended_line') && p.length >= 2) {
    const [a, b] = extendLineToBounds(p[0], p[1], plotW, plotH, tool === 'extended_line');
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  } else if (tool === 'info_line' && p.length >= 2) {
    ctx.beginPath();
    ctx.moveTo(p[0].x, p[0].y);
    ctx.lineTo(p[1].x, p[1].y);
    ctx.stroke();
    const diff = drawing.anchors[1].price - drawing.anchors[0].price;
    const pct = drawing.anchors[0].price
      ? (diff / drawing.anchors[0].price) * 100
      : 0;
    const barCount = Math.round(drawing.anchors[1].logical - drawing.anchors[0].logical);
    const angle = (-Math.atan2(p[1].y - p[0].y, p[1].x - p[0].x) * 180) / Math.PI;
    drawPill(
      ctx,
      (p[0].x + p[1].x) / 2 + 8,
      (p[0].y + p[1].y) / 2 - 20,
      [
        `${diff >= 0 ? '+' : ''}${formatPrice(diff, precision)} (${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%)`,
        `${barCount} bars · ${angle.toFixed(1)}°`,
      ],
      drawing.color
    );
  } else if (tool === 'trend_angle' && p.length >= 2) {
    ctx.beginPath();
    ctx.moveTo(p[0].x, p[0].y);
    ctx.lineTo(p[1].x, p[1].y);
    ctx.stroke();
    ctx.save();
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(p[0].x, p[0].y);
    ctx.lineTo(p[0].x + Math.max(50, Math.abs(p[1].x - p[0].x)), p[0].y);
    ctx.stroke();
    ctx.restore();
    const rad = Math.atan2(p[1].y - p[0].y, p[1].x - p[0].x);
    const deg = (-rad * 180) / Math.PI;
    ctx.beginPath();
    ctx.arc(p[0].x, p[0].y, 28, Math.min(0, rad), Math.max(0, rad));
    ctx.stroke();
    ctx.font = '600 11px Inter, sans-serif';
    ctx.fillText(`${deg.toFixed(1)}°`, p[0].x + 34, p[0].y - 6);
  } else if (tool === 'horizontal_line') {
    ctx.beginPath();
    ctx.moveTo(0, p[0].y);
    ctx.lineTo(plotW, p[0].y);
    ctx.stroke();
    drawPill(
      ctx,
      Math.max(4, plotW - 76),
      p[0].y - 11,
      [formatPrice(drawing.anchors[0].price, precision)],
      drawing.color
    );
  } else if (tool === 'horizontal_ray') {
    ctx.beginPath();
    ctx.moveTo(p[0].x, p[0].y);
    ctx.lineTo(plotW, p[0].y);
    ctx.stroke();
  } else if (tool === 'vertical_line') {
    ctx.beginPath();
    ctx.moveTo(p[0].x, 0);
    ctx.lineTo(p[0].x, plotH);
    ctx.stroke();
  } else if (tool === 'crossline') {
    ctx.beginPath();
    ctx.moveTo(0, p[0].y);
    ctx.lineTo(plotW, p[0].y);
    ctx.moveTo(p[0].x, 0);
    ctx.lineTo(p[0].x, plotH);
    ctx.stroke();
  }

  // 2) Channels & Pitchforks
  else if (
    (tool === 'parallel_channel' ||
      tool === 'flat_top_bottom' ||
      tool === 'disjoint_channel' ||
      tool === 'fib_channel') &&
    p.length >= 2
  ) {
    const p2 = p[2] ?? { x: p[0].x, y: p[0].y - 50 };
    const dy = p2.y - p[0].y;
    const dx = tool === 'disjoint_channel' ? p2.x - p[0].x : 0;
    const q1 = { x: p[0].x + dx, y: p[0].y + dy };
    const q2 = { x: p[1].x + dx, y: tool === 'flat_top_bottom' ? q1.y : p[1].y + dy };

    ctx.fillStyle = rgba(drawing.color, 0.12);
    ctx.beginPath();
    ctx.moveTo(p[0].x, p[0].y);
    ctx.lineTo(p[1].x, p[1].y);
    ctx.lineTo(q2.x, q2.y);
    ctx.lineTo(q1.x, q1.y);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(p[0].x, p[0].y);
    ctx.lineTo(p[1].x, p[1].y);
    ctx.moveTo(q1.x, q1.y);
    ctx.lineTo(q2.x, q2.y);
    ctx.stroke();

    ctx.save();
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo((p[0].x + q1.x) / 2, (p[0].y + q1.y) / 2);
    ctx.lineTo((p[1].x + q2.x) / 2, (p[1].y + q2.y) / 2);
    ctx.stroke();
    ctx.restore();
  } else if (tool === 'regression_trend' && p.length >= 2) {
    const startIdx = Math.max(0, Math.round(Math.min(drawing.anchors[0].logical, drawing.anchors[1].logical)));
    const endIdx = Math.min(bars.length - 1, Math.round(Math.max(drawing.anchors[0].logical, drawing.anchors[1].logical)));
    if (endIdx > startIdx + 1) {
      const slice = bars.slice(startIdx, endIdx + 1);
      const n = slice.length;
      const meanX = (n - 1) / 2;
      const meanY = slice.reduce((a, b) => a + b.close, 0) / n;
      let num = 0;
      let den = 0;
      slice.forEach((b, i) => {
        num += (i - meanX) * (b.close - meanY);
        den += (i - meanX) * (i - meanX);
      });
      const slope = den ? num / den : 0;
      const intercept = meanY - slope * meanX;
      const variance =
        slice.reduce((acc, b, i) => {
          const pred = slope * i + intercept;
          return acc + (b.close - pred) ** 2;
        }, 0) / n;
      const std = Math.sqrt(variance) * 2;
      const sPt = toPx({ logical: startIdx, price: intercept });
      const ePt = toPx({ logical: endIdx, price: slope * (n - 1) + intercept });
      const sUp = toPx({ logical: startIdx, price: intercept + std });
      const eUp = toPx({ logical: endIdx, price: slope * (n - 1) + intercept + std });
      const sDn = toPx({ logical: startIdx, price: intercept - std });
      const eDn = toPx({ logical: endIdx, price: slope * (n - 1) + intercept - std });
      if (sPt && ePt && sUp && eUp && sDn && eDn) {
        ctx.fillStyle = rgba(drawing.color, 0.12);
        ctx.beginPath();
        ctx.moveTo(sUp.x, sUp.y);
        ctx.lineTo(eUp.x, eUp.y);
        ctx.lineTo(eDn.x, eDn.y);
        ctx.lineTo(sDn.x, sDn.y);
        ctx.closePath();
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(sUp.x, sUp.y);
        ctx.lineTo(eUp.x, eUp.y);
        ctx.moveTo(sDn.x, sDn.y);
        ctx.lineTo(eDn.x, eDn.y);
        ctx.stroke();
        ctx.save();
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(sPt.x, sPt.y);
        ctx.lineTo(ePt.x, ePt.y);
        ctx.stroke();
        ctx.restore();
      }
    } else {
      ctx.beginPath();
      ctx.moveTo(p[0].x, p[0].y);
      ctx.lineTo(p[1].x, p[1].y);
      ctx.stroke();
    }
  } else if (
    (tool === 'pitchfork' || tool === 'schiff_pitchfork' || tool === 'mod_schiff_pitchfork') &&
    p.length >= 2
  ) {
    const a0 = p[0];
    const a1 = p[1];
    const a2 = p[2] ?? { x: a1.x, y: a1.y + 60 };
    const mid12 = { x: (a1.x + a2.x) / 2, y: (a1.y + a2.y) / 2 };
    const origin =
      tool === 'schiff_pitchfork'
        ? { x: a0.x, y: (a0.y + a1.y) / 2 }
        : tool === 'mod_schiff_pitchfork'
        ? { x: (a0.x + a1.x) / 2, y: (a0.y + a1.y) / 2 }
        : a0;
    const [mStart, mEnd] = extendLineToBounds(origin, mid12, plotW, plotH, false);
    const mdx = mEnd.x - origin.x;
    const mdy = mEnd.y - origin.y;
    ctx.beginPath();
    ctx.moveTo(a1.x, a1.y);
    ctx.lineTo(a2.x, a2.y);
    ctx.moveTo(mStart.x, mStart.y);
    ctx.lineTo(mEnd.x, mEnd.y);
    ctx.moveTo(a1.x, a1.y);
    ctx.lineTo(a1.x + mdx, a1.y + mdy);
    ctx.moveTo(a2.x, a2.y);
    ctx.lineTo(a2.x + mdx, a2.y + mdy);
    ctx.stroke();
  }

  // 3) Fibonacci & Gann
  else if (tool === 'fib_retracement' && p.length >= 2) {
    const leftX = Math.min(p[0].x, p[1].x);
    const rightX = Math.max(p[0].x, p[1].x, leftX + 120);
    const pr0 = drawing.anchors[0].price;
    const pr1 = drawing.anchors[1].price;
    const y0 = p[0].y;
    const y1 = p[1].y;

    ctx.save();
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(p[0].x, p[0].y);
    ctx.lineTo(p[1].x, p[1].y);
    ctx.stroke();
    ctx.restore();

    FIB_LEVELS.forEach((f, idx) => {
      const y = y1 + (y0 - y1) * f.level;
      const priceVal = pr1 + (pr0 - pr1) * f.level;
      if (idx > 0) {
        const prevY = y1 + (y0 - y1) * FIB_LEVELS[idx - 1].level;
        ctx.fillStyle = rgba(f.color, 0.08);
        ctx.fillRect(leftX, Math.min(y, prevY), rightX - leftX, Math.abs(y - prevY));
      }
      ctx.strokeStyle = f.color;
      ctx.beginPath();
      ctx.moveTo(leftX, y);
      ctx.lineTo(rightX, y);
      ctx.stroke();

      ctx.fillStyle = f.color;
      ctx.font = '600 11px Inter, sans-serif';
      ctx.fillText(
        `${f.level} (${formatPrice(priceVal, precision)})`,
        leftX + 4,
        y - 4
      );
    });
  } else if (tool === 'fib_extension' && p.length >= 2) {
    const p2 = p[2] ?? p[1];
    const leftX = Math.min(p[0].x, p[1].x, p2.x);
    const rightX = Math.max(p2.x + 140, leftX + 180);
    const spanY = p[1].y - p[0].y;
    const spanP = drawing.anchors[1].price - drawing.anchors[0].price;
    const baseP = (drawing.anchors[2] ?? drawing.anchors[1]).price;
    ctx.beginPath();
    ctx.moveTo(p[0].x, p[0].y);
    ctx.lineTo(p[1].x, p[1].y);
    ctx.lineTo(p2.x, p2.y);
    ctx.stroke();

    [0, 0.382, 0.618, 1, 1.618, 2.618].forEach((lvl, idx) => {
      const y = p2.y + spanY * lvl;
      const col = FIB_LEVELS[idx % FIB_LEVELS.length].color;
      ctx.strokeStyle = col;
      ctx.beginPath();
      ctx.moveTo(p2.x, y);
      ctx.lineTo(rightX, y);
      ctx.stroke();
      ctx.fillStyle = col;
      ctx.font = '600 11px Inter, sans-serif';
      ctx.fillText(`${lvl} (${formatPrice(baseP + spanP * lvl, precision)})`, p2.x + 4, y - 4);
    });
  } else if (tool === 'fib_time_zone' && p.length >= 2) {
    const step = p[1].x - p[0].x;
    [0, 1, 2, 3, 5, 8, 13, 21, 34].forEach((fib) => {
      const x = p[0].x + step * fib;
      if (x >= 0 && x <= plotW) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, plotH);
        ctx.stroke();
        ctx.font = '600 10px Inter, sans-serif';
        ctx.fillText(String(fib), x + 3, 14);
      }
    });
  } else if (tool === 'fib_trend_time' && p.length >= 2) {
    const origin = p[2] ?? p[1];
    const baseSpan = p[1].x - p[0].x;
    ctx.save();
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(p[0].x, p[0].y);
    ctx.lineTo(p[1].x, p[1].y);
    if (p[2]) ctx.lineTo(p[2].x, p[2].y);
    ctx.stroke();
    ctx.restore();
    [0, 0.382, 0.5, 0.618, 1, 1.618, 2.618].forEach((fib) => {
      const x = origin.x + baseSpan * fib;
      if (x >= 0 && x <= plotW) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, plotH);
        ctx.stroke();
        ctx.font = '600 10px Inter, sans-serif';
        ctx.fillText(String(fib), x + 3, 14);
      }
    });
  } else if ((tool === 'fib_fan' || tool === 'gann_fan') && p.length >= 2) {
    const dx = p[1].x - p[0].x;
    const dy = p[1].y - p[0].y;
    const ratios = tool === 'gann_fan' ? [0.125, 0.25, 0.5, 1, 2, 4] : [0.382, 0.5, 0.618, 1];
    ratios.forEach((r) => {
      const target = { x: p[0].x + dx, y: p[0].y + dy * r };
      const [a, b] = extendLineToBounds(p[0], target, plotW, plotH, false);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    });
  } else if (tool === 'pitchfan' && p.length >= 2) {
    const p2 = p[2] ?? { x: p[1].x, y: p[1].y + 60 };
    [0, 0.25, 0.382, 0.5, 0.618, 0.75, 1].forEach((t) => {
      const target = {
        x: p[1].x + (p2.x - p[1].x) * t,
        y: p[1].y + (p2.y - p[1].y) * t,
      };
      const [a, b] = extendLineToBounds(p[0], target, plotW, plotH, false);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    });
  } else if (tool === 'fib_wedge' && p.length >= 2) {
    const p2 = p[2] ?? { x: p[1].x, y: p[0].y };
    const r = Math.max(Math.hypot(p[1].x - p[0].x, p[1].y - p[0].y), Math.hypot(p2.x - p[0].x, p2.y - p[0].y));
    const a1 = Math.atan2(p[1].y - p[0].y, p[1].x - p[0].x);
    const a2 = Math.atan2(p2.y - p[0].y, p2.x - p[0].x);
    ctx.beginPath();
    ctx.moveTo(p[0].x, p[0].y);
    ctx.lineTo(p[1].x, p[1].y);
    ctx.moveTo(p[0].x, p[0].y);
    ctx.lineTo(p2.x, p2.y);
    ctx.stroke();
    [0.382, 0.5, 0.618, 0.786, 1].forEach((lvl) => {
      ctx.beginPath();
      ctx.arc(p[0].x, p[0].y, r * lvl, Math.min(a1, a2), Math.max(a1, a2));
      ctx.stroke();
    });
  } else if (tool === 'fib_spiral' && p.length >= 2) {
    const r0 = Math.max(6, Math.hypot(p[1].x - p[0].x, p[1].y - p[0].y) * 0.25);
    const startAngle = Math.atan2(p[1].y - p[0].y, p[1].x - p[0].x);
    ctx.beginPath();
    for (let i = 0; i <= 180; i++) {
      const theta = (i / 180) * Math.PI * 4.5;
      const radius = r0 * Math.pow(1.618, theta / (Math.PI / 2)) * 0.2;
      if (radius > Math.max(plotW, plotH)) break;
      const x = p[0].x + Math.cos(startAngle + theta) * radius;
      const y = p[0].y + Math.sin(startAngle + theta) * radius;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  } else if ((tool === 'fib_circles' || tool === 'fib_arcs') && p.length >= 2) {
    const rBase = Math.hypot(p[1].x - p[0].x, p[1].y - p[0].y);
    [0.236, 0.382, 0.5, 0.618, 0.786, 1, 1.618].forEach((lvl) => {
      ctx.beginPath();
      ctx.arc(p[0].x, p[0].y, rBase * lvl, 0, tool === 'fib_arcs' ? Math.PI : Math.PI * 2);
      ctx.stroke();
    });
  } else if (
    (tool === 'gann_box' || tool === 'gann_square' || tool === 'gann_square_fixed') &&
    p.length >= 2
  ) {
    const x = Math.min(p[0].x, p[1].x);
    const y = Math.min(p[0].y, p[1].y);
    const w = Math.abs(p[1].x - p[0].x);
    const h = Math.abs(p[1].y - p[0].y);
    ctx.fillStyle = rgba(drawing.color, 0.06);
    ctx.fillRect(x, y, w, h);
    ctx.strokeRect(x, y, w, h);
    [0.25, 0.5, 0.75].forEach((r) => {
      ctx.beginPath();
      ctx.moveTo(x + w * r, y);
      ctx.lineTo(x + w * r, y + h);
      ctx.moveTo(x, y + h * r);
      ctx.lineTo(x + w, y + h * r);
      ctx.stroke();
    });
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + w, y + h);
    ctx.moveTo(x + w, y);
    ctx.lineTo(x, y + h);
    ctx.stroke();
  }

  // 4) Patterns / Elliott Waves / Cycles
  else if (PATTERN_LABELS[tool]) {
    const labels = PATTERN_LABELS[tool];
    ctx.beginPath();
    p.forEach((pt, idx) => {
      if (idx === 0) ctx.moveTo(pt.x, pt.y);
      else ctx.lineTo(pt.x, pt.y);
    });
    ctx.stroke();

    // Shade XAB / BCD triangles for harmonic patterns
    if (p.length >= 3) {
      ctx.fillStyle = rgba(drawing.color, 0.14);
      ctx.beginPath();
      ctx.moveTo(p[0].x, p[0].y);
      ctx.lineTo(p[1].x, p[1].y);
      ctx.lineTo(p[2].x, p[2].y);
      ctx.closePath();
      ctx.fill();
    }
    if (p.length >= 5) {
      ctx.fillStyle = rgba(drawing.color, 0.14);
      ctx.beginPath();
      ctx.moveTo(p[2].x, p[2].y);
      ctx.lineTo(p[3].x, p[3].y);
      ctx.lineTo(p[4].x, p[4].y);
      ctx.closePath();
      ctx.fill();
    }

    p.forEach((pt, idx) => {
      const lbl = labels[idx] ?? String(idx + 1);
      drawPill(ctx, pt.x - 9, pt.y - 24, [lbl], drawing.color);
    });
  } else if (tool === 'cyclic_lines' && p.length >= 2) {
    const step = Math.max(8, Math.abs(p[1].x - p[0].x));
    for (let x = p[0].x; x <= plotW; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, plotH);
      ctx.stroke();
    }
  } else if (tool === 'time_cycles' && p.length >= 2) {
    const diameter = Math.max(12, Math.abs(p[1].x - p[0].x));
    const r = diameter / 2;
    for (let cx = p[0].x + r; cx - r <= plotW; cx += diameter) {
      ctx.beginPath();
      ctx.arc(cx, plotH, r, Math.PI, 0);
      ctx.stroke();
    }
  } else if (tool === 'sine_line' && p.length >= 2) {
    const period = Math.max(20, Math.abs(p[1].x - p[0].x) * 2);
    const amp = (p[1].y - p[0].y) / 2;
    const midY = (p[0].y + p[1].y) / 2;
    ctx.beginPath();
    for (let x = p[0].x; x <= plotW; x += 2) {
      const y = midY + Math.sin(((x - p[0].x) / period) * Math.PI * 2) * amp;
      if (x === p[0].x) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  // 5) Forecasting / Volume-based / Measurers
  else if (tool === 'long_position' || tool === 'short_position') {
    const isLong = tool === 'long_position';
    const entryAnchor = drawing.anchors[0];
    const entryPrice = entryAnchor.price;
    const tpPrice = drawing.tpPrice ?? entryPrice * (isLong ? 1.03 : 0.97);
    const slPrice = drawing.slPrice ?? entryPrice * (isLong ? 0.985 : 1.015);
    const widthBars = Math.max(6, drawing.endLogicalOffset ?? 20);
    const tpPx = toPx({ logical: entryAnchor.logical + widthBars, price: tpPrice });
    const slPx = toPx({ logical: entryAnchor.logical + widthBars, price: slPrice });
    if (tpPx && slPx) {
      const leftX = p[0].x;
      const rightX = Math.max(leftX + 56, tpPx.x);
      const w = rightX - leftX;

      // Profit zone
      ctx.fillStyle = 'rgba(8, 153, 129, 0.22)';
      ctx.fillRect(leftX, Math.min(p[0].y, tpPx.y), w, Math.abs(tpPx.y - p[0].y));
      // Stop zone
      ctx.fillStyle = 'rgba(242, 54, 69, 0.22)';
      ctx.fillRect(leftX, Math.min(p[0].y, slPx.y), w, Math.abs(slPx.y - p[0].y));

      // Entry line
      ctx.strokeStyle = '#787b86';
      ctx.beginPath();
      ctx.moveTo(leftX, p[0].y);
      ctx.lineTo(rightX, p[0].y);
      ctx.stroke();

      const risk = Math.abs(entryPrice - slPrice);
      const reward = Math.abs(tpPrice - entryPrice);
      const rr = risk > 0 ? (reward / risk).toFixed(2) : '-';
      const tpPct = ((reward / entryPrice) * 100).toFixed(2);
      const slPct = ((risk / entryPrice) * 100).toFixed(2);

      drawPill(
        ctx,
        leftX + 6,
        tpPx.y - 18,
        [`Target: ${formatPrice(tpPrice, precision)} (+${tpPct}%)`],
        '#089981'
      );
      drawPill(ctx, leftX + 6, p[0].y - 10, [`R/R: ${rr}`], '#434651');
      drawPill(
        ctx,
        leftX + 6,
        slPx.y + 4,
        [`Stop: ${formatPrice(slPrice, precision)} (-${slPct}%)`],
        '#f23645'
      );

      if ((isSelected || isHovered) && !isPreview) {
        [
          { x: rightX, y: tpPx.y },
          { x: rightX, y: slPx.y },
          { x: rightX, y: p[0].y },
        ].forEach((hp) => {
          ctx.fillStyle = '#ffffff';
          ctx.strokeStyle = '#2962ff';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(hp.x, hp.y, 4.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        });
      }
    }
  } else if (tool === 'position_forecast' && p.length >= 2) {
    const p0 = p[0];
    const p1 = p[1];
    const isUp = drawing.anchors[1].price >= drawing.anchors[0].price;
    const col = isUp ? '#089981' : '#f23645';

    // Forecast confidence cone
    ctx.fillStyle = rgba(col, 0.14);
    ctx.beginPath();
    ctx.moveTo(p0.x, p0.y);
    ctx.lineTo(p1.x, p1.y - 22);
    ctx.lineTo(p1.x, p1.y + 22);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = col;
    ctx.save();
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.moveTo(p0.x, p0.y);
    ctx.lineTo(p1.x, p1.y);
    ctx.stroke();
    ctx.restore();
    drawArrowHead(ctx, p0, p1, 10);

    const diff = drawing.anchors[1].price - drawing.anchors[0].price;
    const pct = drawing.anchors[0].price ? (diff / drawing.anchors[0].price) * 100 : 0;
    const barCount = Math.round(drawing.anchors[1].logical - drawing.anchors[0].logical);
    drawPill(
      ctx,
      p1.x + 8,
      p1.y - 18,
      [
        `Forecast: ${formatPrice(drawing.anchors[1].price, precision)}`,
        `${diff >= 0 ? '+' : ''}${pct.toFixed(2)}% · ${barCount} bars`,
      ],
      col
    );
  } else if (tool === 'bars_pattern' && p.length >= 2) {
    const l0 = Math.round(Math.min(drawing.anchors[0].logical, drawing.anchors[1].logical));
    const l1 = Math.round(Math.max(drawing.anchors[0].logical, drawing.anchors[1].logical));
    const startIdx = Math.max(0, l0);
    const endIdx = Math.min(bars.length - 1, l1);

    // 원본 선택 구간 표시 박스
    const selLeft = toPx({ logical: startIdx, price: drawing.anchors[0].price })?.x ?? Math.min(p[0].x, p[1].x);
    const selRight = toPx({ logical: endIdx, price: drawing.anchors[1].price })?.x ?? Math.max(p[0].x, p[1].x);
    ctx.save();
    ctx.fillStyle = rgba(drawing.color, 0.1);
    ctx.strokeStyle = rgba(drawing.color, 0.65);
    ctx.setLineDash([4, 3]);
    ctx.fillRect(selLeft, Math.min(p[0].y, p[1].y), Math.max(4, selRight - selLeft), Math.max(12, Math.abs(p[1].y - p[0].y)));
    ctx.strokeRect(selLeft, Math.min(p[0].y, p[1].y), Math.max(4, selRight - selLeft), Math.max(12, Math.abs(p[1].y - p[0].y)));
    ctx.restore();

    // 선택 구간의 실제 캔들을 복제해 3번째 앵커(또는 바로 오른쪽)에 투영
    const slice = bars.slice(startIdx, endIdx + 1);
    if (slice.length > 0) {
      const targetLogicalStart = p[2] ? drawing.anchors[2].logical : endIdx + 1;
      const targetPriceStart = p[2] ? drawing.anchors[2].price : slice[0].open;
      const baseOriginPrice = slice[0].open || 1;
      const scaleRatio = targetPriceStart / baseOriginPrice;

      slice.forEach((b, i) => {
        const oPx = toPx({ logical: targetLogicalStart + i, price: b.open * scaleRatio });
        const cPx = toPx({ logical: targetLogicalStart + i, price: b.close * scaleRatio });
        const hPx = toPx({ logical: targetLogicalStart + i, price: b.high * scaleRatio });
        const lPx = toPx({ logical: targetLogicalStart + i, price: b.low * scaleRatio });
        const nextPx = toPx({ logical: targetLogicalStart + i + 1, price: b.close * scaleRatio });
        if (!oPx || !cPx || !hPx || !lPx) return;
        const barW = nextPx ? Math.max(3, Math.min(12, Math.abs(nextPx.x - oPx.x) * 0.7)) : 5;
        const isUp = b.close >= b.open;
        const col = isUp ? 'rgba(8, 153, 129, 0.65)' : 'rgba(242, 54, 69, 0.65)';

        ctx.strokeStyle = col;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(oPx.x, hPx.y);
        ctx.lineTo(oPx.x, lPx.y);
        ctx.stroke();

        ctx.fillStyle = col;
        const bodyTop = Math.min(oPx.y, cPx.y);
        const bodyH = Math.max(1.5, Math.abs(cPx.y - oPx.y));
        ctx.fillRect(oPx.x - barW / 2, bodyTop, barW, bodyH);
      });
    }
  } else if (tool === 'ghost_feed' && p.length >= 2) {
    const startL = drawing.anchors[0].logical;
    const endL = drawing.anchors[1].logical;
    const startP = drawing.anchors[0].price;
    const endP = drawing.anchors[1].price;
    const span = Math.max(6, Math.min(40, Math.round(Math.abs(endL - startL))));
    const dir = endL >= startL ? 1 : -1;
    const stepL = (endL - startL) / span;
    const stepP = (endP - startP) / span;
    let curP = startP;

    for (let i = 0; i < span; i++) {
      const wave = Math.sin(i * 1.45) * Math.abs(endP - startP) * 0.08;
      const open = curP;
      const close = startP + stepP * (i + 1) + wave;
      const high = Math.max(open, close) + Math.abs(stepP) * 0.7 + startP * 0.0015;
      const low = Math.min(open, close) - Math.abs(stepP) * 0.7 - startP * 0.0015;
      const lx = startL + stepL * i * (dir === 1 ? 1 : 1);

      const oPx = toPx({ logical: lx, price: open });
      const cPx = toPx({ logical: lx, price: close });
      const hPx = toPx({ logical: lx, price: high });
      const lPx = toPx({ logical: lx, price: low });
      if (oPx && cPx && hPx && lPx) {
        const isUp = close >= open;
        const col = isUp ? 'rgba(41, 98, 255, 0.6)' : 'rgba(120, 123, 134, 0.55)';
        ctx.strokeStyle = col;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(oPx.x, hPx.y);
        ctx.lineTo(oPx.x, lPx.y);
        ctx.stroke();
        ctx.fillStyle = col;
        ctx.fillRect(oPx.x - 2.5, Math.min(oPx.y, cPx.y), 5, Math.max(2, Math.abs(cPx.y - oPx.y)));
      }
      curP = close;
    }
  } else if (tool === 'sector' && p.length >= 2) {
    const p2 = p[2] ?? { x: p[1].x, y: p[0].y };
    const r = Math.max(12, Math.hypot(p[1].x - p[0].x, p[1].y - p[0].y));
    const a1 = Math.atan2(p[1].y - p[0].y, p[1].x - p[0].x);
    const a2 = Math.atan2(p2.y - p[0].y, p2.x - p[0].x);
    ctx.fillStyle = rgba(drawing.color, 0.16);
    ctx.beginPath();
    ctx.moveTo(p[0].x, p[0].y);
    ctx.arc(p[0].x, p[0].y, r, a1, a2, false);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (tool === 'anchored_vwap') {
    const startIdx = Math.max(0, Math.round(drawing.anchors[0].logical));
    let cumPV = 0;
    let cumV = 0;
    ctx.beginPath();
    let started = false;
    for (let i = startIdx; i < bars.length; i++) {
      const b = bars[i];
      const typical = (b.high + b.low + b.close) / 3;
      const vol = Math.max(1, b.volume);
      cumPV += typical * vol;
      cumV += vol;
      const vwap = cumPV / cumV;
      const pt = toPx({ logical: i, price: vwap });
      if (!pt) continue;
      if (!started) {
        ctx.moveTo(pt.x, pt.y);
        started = true;
      } else {
        ctx.lineTo(pt.x, pt.y);
      }
    }
    ctx.stroke();
    drawPill(ctx, p[0].x + 6, p[0].y - 22, ['AVWAP'], drawing.color);
  } else if (tool === 'fixed_volume_profile' || tool === 'anchored_volume_profile') {
    const startIdx = Math.max(0, Math.round(drawing.anchors[0].logical));
    const endIdx =
      tool === 'anchored_volume_profile' || p.length < 2
        ? bars.length - 1
        : Math.min(bars.length - 1, Math.round(Math.max(drawing.anchors[0].logical, drawing.anchors[1].logical)));
    const loIdx = Math.min(startIdx, endIdx);
    const hiIdx = Math.max(startIdx, endIdx);
    const slice = bars.slice(loIdx, hiIdx + 1);
    if (slice.length > 0) {
      const minP = Math.min(...slice.map((b) => b.low));
      const maxP = Math.max(...slice.map((b) => b.high));
      const buckets = 24;
      const stepP = (maxP - minP) / buckets || 1;
      const vols = new Array(buckets).fill(0) as number[];
      slice.forEach((b) => {
        const idx = Math.min(buckets - 1, Math.max(0, Math.floor((b.close - minP) / stepP)));
        vols[idx] += b.volume;
      });
      const maxVol = Math.max(...vols, 1);
      const pocIdx = vols.indexOf(maxVol);
      const leftPt = toPx({ logical: loIdx, price: maxP });
      const rightPt = toPx({ logical: hiIdx, price: minP });
      if (leftPt && rightPt) {
        const boxW = Math.max(80, Math.min(180, Math.abs(rightPt.x - leftPt.x) * 0.45));
        vols.forEach((v, i) => {
          const pLow = minP + i * stepP;
          const pHigh = pLow + stepP;
          const yTop = toPx({ logical: loIdx, price: pHigh })?.y;
          const yBot = toPx({ logical: loIdx, price: pLow })?.y;
          if (yTop === undefined || yBot === undefined) return;
          const barW = (v / maxVol) * boxW;
          ctx.fillStyle = i === pocIdx ? 'rgba(242, 54, 69, 0.55)' : rgba(drawing.color, 0.35);
          ctx.fillRect(leftPt.x, Math.min(yTop, yBot), barW, Math.max(2, Math.abs(yBot - yTop) - 1));
        });
      }
    }
  } else if (
    (tool === 'price_range' ||
      tool === 'date_range' ||
      tool === 'date_price_range' ||
      tool === 'measure_ruler' ||
      tool === 'zoom_in') &&
    p.length >= 2
  ) {
    const x = Math.min(p[0].x, p[1].x);
    const y = Math.min(p[0].y, p[1].y);
    const w = Math.abs(p[1].x - p[0].x);
    const h = Math.abs(p[1].y - p[0].y);
    const isUp = drawing.anchors[1].price >= drawing.anchors[0].price;
    const boxCol = tool === 'zoom_in' ? '#2962ff' : isUp ? '#089981' : '#f23645';

    ctx.fillStyle = rgba(boxCol, 0.16);
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = boxCol;
    ctx.strokeRect(x, y, w, h);

    if (tool !== 'zoom_in') {
      const diff = drawing.anchors[1].price - drawing.anchors[0].price;
      const pct = drawing.anchors[0].price ? (diff / drawing.anchors[0].price) * 100 : 0;
      const barCount = Math.round(drawing.anchors[1].logical - drawing.anchors[0].logical);
      const lines: string[] = [];
      if (tool !== 'date_range') {
        lines.push(`${diff >= 0 ? '+' : ''}${formatPrice(diff, precision)} (${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%)`);
      }
      if (tool !== 'price_range') {
        lines.push(`${barCount} bars`);
      }
      drawPill(ctx, x + w / 2 - 48, p[1].y + (isUp ? -42 : 8), lines, boxCol);
    }
  }

  // 6) Brushes, Arrows & Geometric Shapes
  else if ((tool === 'brush' || tool === 'highlighter') && p.length >= 2) {
    ctx.save();
    if (tool === 'highlighter') {
      ctx.lineWidth = Math.max(14, drawing.lineWidth * 6);
      ctx.globalAlpha = 0.32;
    }
    ctx.beginPath();
    p.forEach((pt, idx) => {
      if (idx === 0) ctx.moveTo(pt.x, pt.y);
      else ctx.lineTo(pt.x, pt.y);
    });
    ctx.stroke();
    ctx.restore();
  } else if ((tool === 'arrow' || tool === 'arrow_marker') && p.length >= 2) {
    ctx.beginPath();
    ctx.moveTo(p[0].x, p[0].y);
    ctx.lineTo(p[1].x, p[1].y);
    ctx.stroke();
    drawArrowHead(ctx, p[0], p[1], tool === 'arrow_marker' ? 14 : 10);
  } else if (tool === 'arrow_up' || tool === 'arrow_down') {
    const up = tool === 'arrow_up';
    ctx.fillStyle = up ? '#089981' : '#f23645';
    ctx.beginPath();
    if (up) {
      ctx.moveTo(p[0].x, p[0].y - 10);
      ctx.lineTo(p[0].x - 8, p[0].y + 6);
      ctx.lineTo(p[0].x + 8, p[0].y + 6);
    } else {
      ctx.moveTo(p[0].x, p[0].y + 10);
      ctx.lineTo(p[0].x - 8, p[0].y - 6);
      ctx.lineTo(p[0].x + 8, p[0].y - 6);
    }
    ctx.closePath();
    ctx.fill();
  } else if (tool === 'rectangle' && p.length >= 2) {
    const x = Math.min(p[0].x, p[1].x);
    const y = Math.min(p[0].y, p[1].y);
    const w = Math.abs(p[1].x - p[0].x);
    const h = Math.abs(p[1].y - p[0].y);
    ctx.fillStyle = rgba(drawing.color, 0.14);
    ctx.fillRect(x, y, w, h);
    ctx.strokeRect(x, y, w, h);
  } else if (tool === 'rotated_rectangle' && p.length >= 2) {
    const p2 = p[2] ?? { x: p[1].x, y: p[1].y + 40 };
    const dx = p[1].x - p[0].x;
    const dy = p[1].y - p[0].y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    const proj = (p2.x - p[0].x) * nx + (p2.y - p[0].y) * ny;
    const q0 = { x: p[0].x + nx * proj, y: p[0].y + ny * proj };
    const q1 = { x: p[1].x + nx * proj, y: p[1].y + ny * proj };
    ctx.fillStyle = rgba(drawing.color, 0.14);
    ctx.beginPath();
    ctx.moveTo(p[0].x, p[0].y);
    ctx.lineTo(p[1].x, p[1].y);
    ctx.lineTo(q1.x, q1.y);
    ctx.lineTo(q0.x, q0.y);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if ((tool === 'circle' || tool === 'ellipse') && p.length >= 2) {
    const cx = (p[0].x + p[1].x) / 2;
    const cy = (p[0].y + p[1].y) / 2;
    const rx = tool === 'circle' ? Math.hypot(p[1].x - p[0].x, p[1].y - p[0].y) / 2 : Math.abs(p[1].x - p[0].x) / 2;
    const ry = tool === 'circle' ? rx : p[2] ? Math.max(6, Math.hypot(p[2].x - cx, p[2].y - cy)) : Math.abs(p[1].y - p[0].y) / 2;
    ctx.fillStyle = rgba(drawing.color, 0.14);
    ctx.beginPath();
    ctx.ellipse(cx, cy, Math.max(2, rx), Math.max(2, ry), 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (tool === 'triangle' && p.length >= 2) {
    const p2 = p[2] ?? { x: p[0].x - (p[1].x - p[0].x), y: p[1].y };
    ctx.fillStyle = rgba(drawing.color, 0.14);
    ctx.beginPath();
    ctx.moveTo(p[0].x, p[0].y);
    ctx.lineTo(p[1].x, p[1].y);
    ctx.lineTo(p2.x, p2.y);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (tool === 'arc' && p.length >= 2) {
    const p2 = p[2] ?? { x: (p[0].x + p[1].x) / 2, y: Math.min(p[0].y, p[1].y) - 40 };
    ctx.beginPath();
    ctx.moveTo(p[0].x, p[0].y);
    ctx.quadraticCurveTo(p2.x, p2.y, p[1].x, p[1].y);
    ctx.stroke();
  } else if ((tool === 'path' || tool === 'polyline' || tool === 'curve' || tool === 'double_curve') && p.length >= 2) {
    ctx.beginPath();
    if (tool === 'curve' && p.length >= 3) {
      ctx.moveTo(p[0].x, p[0].y);
      ctx.quadraticCurveTo(p[1].x, p[1].y, p[2].x, p[2].y);
    } else if (tool === 'double_curve' && p.length >= 4) {
      ctx.moveTo(p[0].x, p[0].y);
      ctx.bezierCurveTo(p[1].x, p[1].y, p[2].x, p[2].y, p[3].x, p[3].y);
    } else {
      p.forEach((pt, idx) => {
        if (idx === 0) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      });
    }
    ctx.stroke();
    if (tool === 'path' && p.length >= 2) {
      drawArrowHead(ctx, p[p.length - 2], p[p.length - 1], 10);
    }
  }

  // 7) Text, Annotations, Content & Stickers
  else if (tool === 'sticker_icon') {
    ctx.font = '24px Segoe UI Emoji, Apple Color Emoji, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(drawing.emoji ?? '🚀', p[0].x, p[0].y);
  } else if (
    tool === 'text' ||
    tool === 'note' ||
    tool === 'price_note' ||
    tool === 'pin' ||
    tool === 'table' ||
    tool === 'callout' ||
    tool === 'comment' ||
    tool === 'price_label' ||
    tool === 'signpost' ||
    tool === 'flag_mark' ||
    tool === 'content_image' ||
    tool === 'content_post' ||
    tool === 'content_idea'
  ) {
    const label =
      drawing.text ||
      (tool === 'price_label' || tool === 'price_note'
        ? formatPrice(drawing.anchors[0].price, precision)
        : tool === 'flag_mark'
        ? '🚩 Flag'
        : tool === 'pin'
        ? '📌 Pin'
        : tool === 'content_idea'
        ? '💡 Idea'
        : '메모');

    if (tool === 'table') {
      const cells = [label, 'Price', formatPrice(drawing.anchors[0].price, precision)];
      drawPill(ctx, p[0].x, p[0].y - 16, cells, drawing.color);
    } else if ((tool === 'callout' || tool === 'price_note') && p.length >= 2) {
      ctx.beginPath();
      ctx.moveTo(p[0].x, p[0].y);
      ctx.lineTo(p[1].x, p[1].y);
      ctx.stroke();
      drawPill(ctx, p[1].x, p[1].y - 12, [label], drawing.color);
    } else if (tool === 'text') {
      ctx.font = '600 13px Inter, sans-serif';
      ctx.fillStyle = drawing.color;
      ctx.fillText(label, p[0].x, p[0].y);
    } else {
      drawPill(ctx, p[0].x, p[0].y - 12, [label], drawing.color);
    }
  }

  // Anchor Handles (when selected or hovered)
  if ((isSelected || isHovered) && !isPreview && tool !== 'brush' && tool !== 'highlighter') {
    p.forEach((pt) => {
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#2962ff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    });
  }

  ctx.restore();
}

export function hitTestAnchor(
  px: number,
  py: number,
  drawing: DrawingObject,
  toPx: ToPixelFn
): number {
  if (drawing.tool === 'brush' || drawing.tool === 'highlighter') return -1;

  if (drawing.tool === 'long_position' || drawing.tool === 'short_position') {
    const isLong = drawing.tool === 'long_position';
    const entry = drawing.anchors[0];
    const tp = drawing.tpPrice ?? entry.price * (isLong ? 1.03 : 0.97);
    const sl = drawing.slPrice ?? entry.price * (isLong ? 0.985 : 1.015);
    const widthBars = Math.max(6, drawing.endLogicalOffset ?? 20);
    const entryPx = toPx(entry);
    const tpPx = toPx({ logical: entry.logical + widthBars, price: tp });
    const slPx = toPx({ logical: entry.logical + widthBars, price: sl });
    const rightX = entryPx && tpPx ? Math.max(entryPx.x + 56, tpPx.x) : 0;

    if (tpPx && Math.hypot(px - rightX, py - tpPx.y) <= 9) return 100; // TP handle
    if (slPx && Math.hypot(px - rightX, py - slPx.y) <= 9) return 101; // SL handle
    if (entryPx && Math.hypot(px - rightX, py - entryPx.y) <= 9) return 102; // Width handle
  }

  for (let i = 0; i < drawing.anchors.length; i++) {
    const pt = toPx(drawing.anchors[i]);
    if (!pt) continue;
    if (Math.hypot(px - pt.x, py - pt.y) <= 8) return i;
  }
  return -1;
}

export function hitTestDrawing(
  px: number,
  py: number,
  drawing: DrawingObject,
  toPx: ToPixelFn,
  plotW: number,
  plotH: number
): boolean {
  const pts = drawing.anchors.map(toPx);
  if (pts.some((p) => p === null)) return false;
  const p = pts as PixelPoint[];
  if (p.length === 0) return false;

  const tool = drawing.tool;
  const tol = 8;

  if (tool === 'horizontal_line') return Math.abs(py - p[0].y) <= tol;
  if (tool === 'horizontal_ray') return px >= p[0].x - tol && Math.abs(py - p[0].y) <= tol;
  if (tool === 'vertical_line') return Math.abs(px - p[0].x) <= tol;
  if (tool === 'crossline') return Math.abs(py - p[0].y) <= tol || Math.abs(px - p[0].x) <= tol;

  if (tool === 'long_position' || tool === 'short_position') {
    const isLong = tool === 'long_position';
    const entry = drawing.anchors[0];
    const tp = drawing.tpPrice ?? entry.price * (isLong ? 1.03 : 0.97);
    const sl = drawing.slPrice ?? entry.price * (isLong ? 0.985 : 1.015);
    const widthBars = Math.max(6, drawing.endLogicalOffset ?? 20);
    const tpPx = toPx({ logical: entry.logical + widthBars, price: tp });
    const slPx = toPx({ logical: entry.logical + widthBars, price: sl });
    if (tpPx && slPx) {
      const minY = Math.min(tpPx.y, slPx.y, p[0].y);
      const maxY = Math.max(tpPx.y, slPx.y, p[0].y);
      const rightX = Math.max(p[0].x + 56, tpPx.x);
      return px >= p[0].x - 6 && px <= rightX + 6 && py >= minY - 6 && py <= maxY + 6;
    }
  }

  if (
    (tool === 'rectangle' ||
      tool === 'rotated_rectangle' ||
      tool === 'gann_box' ||
      tool === 'gann_square' ||
      tool === 'gann_square_fixed' ||
      tool === 'price_range' ||
      tool === 'date_range' ||
      tool === 'date_price_range' ||
      tool === 'fib_retracement') &&
    p.length >= 2
  ) {
    const x1 = Math.min(p[0].x, p[1].x);
    const x2 = Math.max(p[0].x, p[1].x);
    const y1 = Math.min(p[0].y, p[1].y);
    const y2 = Math.max(p[0].y, p[1].y);
    return px >= x1 - tol && px <= x2 + tol && py >= y1 - tol && py <= y2 + tol;
  }

  if (p.length === 1) {
    return Math.hypot(px - p[0].x, py - p[0].y) <= 22;
  }

  if ((tool === 'ray' || tool === 'extended_line') && p.length >= 2) {
    const [a, b] = extendLineToBounds(p[0], p[1], plotW, plotH, tool === 'extended_line');
    return distToSegment(px, py, a.x, a.y, b.x, b.y) <= tol;
  }

  for (let i = 0; i < p.length - 1; i++) {
    if (distToSegment(px, py, p[i].x, p[i].y, p[i + 1].x, p[i + 1].y) <= tol) {
      return true;
    }
  }
  return false;
}
