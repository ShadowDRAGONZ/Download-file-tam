// Procedural Ink-Wash Thanh Long (Azure Dragon) Model — Approved v4
// Continuous jade-to-obsidian ink-wash body, anatomically grounded ventral limbs,
// sculpted wavy-lip Eastern dragon head, golden constellation filigree & amber-orange qi wisps.

export interface SpineSample {
  x: number;
  y: number;
  tx: number;
  ty: number;
  nx: number;
  ny: number;
  angle: number;
  t: number;
}

export interface ThanhLongDrawOptions {
  alpha?: number;
  baseRadius?: number;
  headScale?: number;
  time?: number;
  showLimbs?: boolean;
  showConstellations?: boolean;
  showQiWisps?: boolean;
  flipY?: boolean;
  jawOpen?: number;
}

function catmullRom(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  );
}

/**
 * Samples a smooth Catmull-Rom spine from control points (index 0 = head, last = tail).
 */
export function sampleDragonSpine(
  rawPoints: ReadonlyArray<{ x: number; y: number }>,
  sampleCount = 44
): SpineSample[] {
  const n = rawPoints.length;
  if (n < 2) return [];
  const pts: Array<{ x: number; y: number }> = [];
  const segs = n - 1;
  for (let i = 0; i < sampleCount; i++) {
    const u = (i / Math.max(1, sampleCount - 1)) * segs;
    const seg = Math.min(segs - 1, Math.floor(u));
    const localT = u - seg;
    const p0 = rawPoints[Math.max(0, seg - 1)];
    const p1 = rawPoints[seg];
    const p2 = rawPoints[Math.min(n - 1, seg + 1)];
    const p3 = rawPoints[Math.min(n - 1, seg + 2)];
    pts.push({
      x: catmullRom(p0.x, p1.x, p2.x, p3.x, localT),
      y: catmullRom(p0.y, p1.y, p2.y, p3.y, localT),
    });
  }

  const out: SpineSample[] = [];
  for (let i = 0; i < pts.length; i++) {
    const prev = pts[Math.max(0, i - 1)];
    const next = pts[Math.min(pts.length - 1, i + 1)];
    // Tangent points from tail toward head (so index 0 faces forward along travel direction)
    let dx = prev.x - next.x;
    let dy = prev.y - next.y;
    if (i === 0) {
      dx = pts[0].x - pts[1].x;
      dy = pts[0].y - pts[1].y;
    } else if (i === pts.length - 1) {
      dx = pts[i - 1].x - pts[i].x;
      dy = pts[i - 1].y - pts[i].y;
    }
    const len = Math.hypot(dx, dy) || 1;
    const tx = dx / len;
    const ty = dy / len;
    const nx = -ty;
    const ny = tx;
    out.push({
      x: pts[i].x,
      y: pts[i].y,
      tx,
      ty,
      nx,
      ny,
      angle: Math.atan2(ty, tx),
      t: i / Math.max(1, pts.length - 1),
    });
  }
  return out;
}

/**
 * Draws a tapered organic brushstroke ribbon along a polyline.
 */
export function drawTaperedRibbon(
  ctx: CanvasRenderingContext2D,
  pts: ReadonlyArray<{ x: number; y: number }>,
  widthStart: number,
  widthEnd: number,
  color: string,
  alpha = 1
): void {
  if (pts.length < 2 || alpha <= 0.005) return;
  const left: Array<{ x: number; y: number }> = [];
  const right: Array<{ x: number; y: number }> = [];
  for (let i = 0; i < pts.length; i++) {
    const prev = pts[Math.max(0, i - 1)];
    const next = pts[Math.min(pts.length - 1, i + 1)];
    const dx = next.x - prev.x;
    const dy = next.y - prev.y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    const frac = i / (pts.length - 1);
    const halfW = (widthStart + (widthEnd - widthStart) * frac) * 0.5;
    left.push({ x: pts[i].x + nx * halfW, y: pts[i].y + ny * halfW });
    right.push({ x: pts[i].x - nx * halfW, y: pts[i].y - ny * halfW });
  }
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(left[0].x, left[0].y);
  for (let i = 1; i < left.length; i++) ctx.lineTo(left[i].x, left[i].y);
  for (let i = right.length - 1; i >= 0; i--) ctx.lineTo(right[i].x, right[i].y);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/**
 * Draws a calligraphic amber-orange qi flame wisp inspired by traditional Chinese ink painting.
 */
export function drawCalligraphicQiWisp(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  angle: number,
  length: number,
  thickness: number,
  alpha = 0.9
): void {
  if (alpha <= 0.01) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.globalAlpha *= alpha;

  // Outer amber-orange brush flicker
  ctx.fillStyle = '#f59e0b';
  ctx.beginPath();
  ctx.moveTo(-length * 0.45, 0);
  ctx.bezierCurveTo(
    -length * 0.12,
    -thickness * 1.15,
    length * 0.18,
    thickness * 0.65,
    length * 0.55,
    -thickness * 0.15
  );
  ctx.bezierCurveTo(
    length * 0.16,
    thickness * 1.1,
    -length * 0.14,
    -thickness * 0.25,
    -length * 0.45,
    0
  );
  ctx.closePath();
  ctx.fill();

  // Inner golden-white hot vein
  ctx.fillStyle = '#fef08a';
  ctx.globalAlpha *= 0.78;
  ctx.beginPath();
  ctx.moveTo(-length * 0.26, 0);
  ctx.quadraticCurveTo(length * 0.04, -thickness * 0.35, length * 0.34, -thickness * 0.08);
  ctx.quadraticCurveTo(length * 0.02, thickness * 0.28, -length * 0.26, 0);
  ctx.closePath();
  ctx.fill();

  ctx.restore();
}

/**
 * Draws a grounded, anatomically correct dragon limb anchored on the ventral side,
 * gripping down-and-forward with 4 curved obsidian claws + elbow flame tuft.
 */
function drawAnatomicalDragonLimb(
  ctx: CanvasRenderingContext2D,
  shoulderX: number,
  shoulderY: number,
  dirX: number,
  dirY: number,
  scale: number,
  alpha: number,
  isFront: boolean
): void {
  // Ensure limb ALWAYS extends downward-forward (ventral gravity), never inverted skyward
  const fwdX = dirX >= 0 ? 1 : -1;
  const upperLen = (isFront ? 28 : 25) * scale;
  const foreLen = (isFront ? 24 : 22) * scale;

  // Upper arm angles downward & slightly backward from ventral shoulder
  const elbowX = shoulderX - fwdX * upperLen * 0.32;
  const elbowY = shoulderY + upperLen * 0.88 + Math.max(0, dirY * 6 * scale);

  // Forearm drives downward & forward into a fierce gripping talon
  const wristX = elbowX + fwdX * foreLen * 0.76;
  const wristY = elbowY + foreLen * 0.68;

  ctx.save();
  ctx.globalAlpha *= alpha;

  // Elbow jade-smoke flame tuft sweeping backward
  ctx.fillStyle = '#2c7a7b';
  ctx.beginPath();
  ctx.moveTo(elbowX, elbowY - 3 * scale);
  ctx.quadraticCurveTo(
    elbowX - fwdX * 16 * scale,
    elbowY - 12 * scale,
    elbowX - fwdX * 26 * scale,
    elbowY - 4 * scale
  );
  ctx.quadraticCurveTo(
    elbowX - fwdX * 14 * scale,
    elbowY + 5 * scale,
    elbowX + fwdX * 2 * scale,
    elbowY + 4 * scale
  );
  ctx.closePath();
  ctx.fill();

  // Upper arm tapered obsidian-jade silhouette
  const limbPts = [
    { x: shoulderX, y: shoulderY },
    { x: elbowX, y: elbowY },
    { x: wristX, y: wristY },
  ];
  drawTaperedRibbon(ctx, limbPts, 13 * scale, 7.5 * scale, '#0d1b22', 0.96);
  drawTaperedRibbon(ctx, limbPts, 7.5 * scale, 4.2 * scale, '#38b2ac', 0.68);

  // Wrist cuff & 4 fierce curved claws gripping forward-downward
  ctx.strokeStyle = '#071015';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const clawSpecs = [
    { dx: 12, dy: -2, cpx: 17, cpy: -5, w: 3.0 },
    { dx: 15, dy: 5, cpx: 20, cpy: 3, w: 3.3 },
    { dx: 11, dy: 11, cpx: 15, cpy: 12, w: 3.0 },
    { dx: -7, dy: 8, cpx: -10, cpy: 11, w: 2.5 }, // rear dewclaw
  ];
  for (const c of clawSpecs) {
    ctx.lineWidth = c.w * scale;
    ctx.beginPath();
    ctx.moveTo(wristX, wristY);
    ctx.quadraticCurveTo(
      wristX + fwdX * c.cpx * scale * 0.72,
      wristY + c.cpy * scale * 0.72,
      wristX + fwdX * c.dx * scale,
      wristY + c.dy * scale
    );
    ctx.stroke();

    // Pale ice glint on claw tip
    ctx.strokeStyle = '#bae6fd';
    ctx.lineWidth = Math.max(1, c.w * 0.36 * scale);
    ctx.beginPath();
    ctx.moveTo(wristX + fwdX * c.dx * scale * 0.65, wristY + c.dy * scale * 0.65);
    ctx.lineTo(wristX + fwdX * c.dx * scale, wristY + c.dy * scale);
    ctx.stroke();
    ctx.strokeStyle = '#071015';
  }

  ctx.restore();
}

/**
 * Draws the sculpted Eastern Thanh Long dragon head (approved v4):
 * wavy upper snout lip, arched flame brow, hinged roaring lower jaw with fangs,
 * glowing ice-cyan eyes, branching obsidian deer antlers, twin flowing whiskers & mane.
 * Local space: +X = forward snout direction, -Y = dorsal crest/top of head.
 */
export function drawThanhLongHeadCloseup(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  angle: number,
  scale = 1,
  alpha = 1,
  time = 0,
  flipY = false,
  jawOpen = 0.65
): void {
  if (alpha <= 0.01) return;
  const s = scale;
  const jawAngle = 0.22 + jawOpen * 0.38;

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  if (flipY) ctx.scale(1, -1);
  ctx.globalAlpha *= alpha;

  // 1. Soft jade-mist halo behind head (restrained ink wash, never a flat circle)
  const haloGrad = ctx.createRadialGradient(4 * s, -4 * s, 4 * s, 0, 0, 62 * s);
  haloGrad.addColorStop(0, 'rgba(103, 232, 249, 0.28)');
  haloGrad.addColorStop(0.55, 'rgba(45, 212, 191, 0.10)');
  haloGrad.addColorStop(1, 'rgba(13, 27, 34, 0)');
  ctx.fillStyle = haloGrad;
  ctx.beginPath();
  ctx.arc(0, 0, 62 * s, 0, Math.PI * 2);
  ctx.fill();

  // 2. Branching obsidian deer antlers sweeping gracefully backward
  ctx.strokeStyle = '#071015';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const antlerSet = [
    { baseX: -12, baseY: -15, midX: -36, midY: -36, tipX: -62, tipY: -46, b1X: -48, b1Y: -54, b2X: -30, b2Y: -48, w: 4.4 },
    { baseX: -8, baseY: -18, midX: -26, midY: -44, tipX: -46, tipY: -58, b1X: -36, b1Y: -66, b2X: -18, b2Y: -54, w: 3.4 },
  ];
  for (const a of antlerSet) {
    ctx.lineWidth = a.w * s;
    ctx.beginPath();
    ctx.moveTo(a.baseX * s, a.baseY * s);
    ctx.quadraticCurveTo(a.midX * s, a.midY * s, a.tipX * s, a.tipY * s);
    ctx.stroke();

    ctx.lineWidth = a.w * 0.65 * s;
    ctx.beginPath();
    ctx.moveTo(a.midX * s, a.midY * s);
    ctx.quadraticCurveTo((a.midX + a.b1X) * 0.5 * s, a.b1Y * s, a.b1X * s, a.b1Y * s);
    ctx.moveTo((a.baseX + a.midX) * 0.52 * s, (a.baseY + a.midY) * 0.52 * s);
    ctx.lineTo(a.b2X * s, a.b2Y * s);
    ctx.stroke();
  }

  // 3. Flowing jade-cyan ink mane behind skull & cheek
  const wave = Math.sin(time * 9) * 3.5;
  const maneStrands = [
    [
      { x: -12 * s, y: -14 * s },
      { x: -30 * s, y: (-24 + wave * 0.4) * s },
      { x: -50 * s, y: (-20 - wave * 0.6) * s },
      { x: -64 * s, y: (-26 + wave * 0.5) * s },
    ],
    [
      { x: -14 * s, y: -4 * s },
      { x: -34 * s, y: (-8 - wave * 0.4) * s },
      { x: -54 * s, y: (2 + wave * 0.5) * s },
      { x: -68 * s, y: (-4 - wave * 0.4) * s },
    ],
    [
      { x: -10 * s, y: 12 * s },
      { x: -28 * s, y: (20 + wave * 0.5) * s },
      { x: -46 * s, y: (26 - wave * 0.4) * s },
      { x: -58 * s, y: (20 + wave * 0.6) * s },
    ],
  ];
  for (let i = 0; i < maneStrands.length; i++) {
    drawTaperedRibbon(ctx, maneStrands[i], (10 - i * 1.6) * s, 1.5 * s, i === 0 ? '#5eead4' : '#2c7a7b', 0.82);
  }

  // 4. Hinged lower jaw (roaring open, showing inner dark maw & lower fangs)
  ctx.save();
  ctx.translate(-8 * s, 8 * s);
  ctx.rotate(jawAngle);
  // Dark obsidian jaw base
  ctx.fillStyle = '#0c1a22';
  ctx.beginPath();
  ctx.moveTo(-4 * s, -3 * s);
  ctx.quadraticCurveTo(18 * s, 12 * s, 44 * s, 4 * s);
  ctx.quadraticCurveTo(49 * s, 0, 42 * s, -4 * s);
  ctx.quadraticCurveTo(22 * s, 1 * s, 2 * s, -6 * s);
  ctx.closePath();
  ctx.fill();

  // Pale jade lower chin highlight
  ctx.fillStyle = '#38b2ac';
  ctx.beginPath();
  ctx.moveTo(4 * s, 2 * s);
  ctx.quadraticCurveTo(22 * s, 10 * s, 42 * s, 3 * s);
  ctx.quadraticCurveTo(24 * s, 5 * s, 6 * s, -1 * s);
  ctx.closePath();
  ctx.fill();

  // Chin beard wisp
  ctx.fillStyle = '#5eead4';
  ctx.beginPath();
  ctx.moveTo(22 * s, 7 * s);
  ctx.quadraticCurveTo(14 * s, 18 * s, -4 * s, 20 * s);
  ctx.quadraticCurveTo(10 * s, 12 * s, 15 * s, 6 * s);
  ctx.closePath();
  ctx.fill();

  // Lower fangs
  ctx.fillStyle = '#f0fdfa';
  const lowerFangs = [
    { fx: 36, fw: 3.2, fh: 8.5 },
    { fx: 25, fw: 2.5, fh: 5.5 },
    { fx: 16, fw: 2.2, fh: 4.5 },
  ];
  for (const f of lowerFangs) {
    ctx.beginPath();
    ctx.moveTo((f.fx - f.fw) * s, -2 * s);
    ctx.lineTo((f.fx + 0.5) * s, (-2 - f.fh) * s);
    ctx.lineTo((f.fx + f.fw) * s, -2 * s);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // 5. Inner mouth glow (subtle cyan-jade qi breath inside roaring maw)
  ctx.fillStyle = 'rgba(103, 232, 249, 0.32)';
  ctx.beginPath();
  ctx.moveTo(-4 * s, 3 * s);
  ctx.quadraticCurveTo(18 * s, 6 * s, 32 * s, 14 * s);
  ctx.quadraticCurveTo(14 * s, 14 * s, -6 * s, 9 * s);
  ctx.closePath();
  ctx.fill();

  // 6. Sculpted upper cranium & wavy Eastern dragon snout
  ctx.fillStyle = '#0c1b22';
  ctx.beginPath();
  ctx.moveTo(-22 * s, -4 * s);
  // Cranium dome & swept brow ridge
  ctx.bezierCurveTo(-18 * s, -22 * s, 2 * s, -28 * s, 18 * s, -18 * s);
  // Bridge of nose dipping then flaring up into classic upturned dragon nose tip
  ctx.bezierCurveTo(30 * s, -15 * s, 44 * s, -17 * s, 54 * s, -11 * s);
  ctx.quadraticCurveTo(58 * s, -5 * s, 51 * s, 1 * s);
  // Wavy sculpted upper lip
  ctx.bezierCurveTo(40 * s, 6 * s, 28 * s, -1 * s, 16 * s, 5 * s);
  ctx.quadraticCurveTo(2 * s, 9 * s, -14 * s, 8 * s);
  ctx.closePath();
  ctx.fill();

  // Layered jade-teal ink wash across upper cheek & snout bridge
  const jadeGrad = ctx.createLinearGradient(-16 * s, -24 * s, 52 * s, 2 * s);
  jadeGrad.addColorStop(0, '#134e4a');
  jadeGrad.addColorStop(0.55, '#2dd4bf');
  jadeGrad.addColorStop(1, '#99f6e4');
  ctx.fillStyle = jadeGrad;
  ctx.globalAlpha *= 0.85;
  ctx.beginPath();
  ctx.moveTo(-14 * s, -6 * s);
  ctx.bezierCurveTo(-8 * s, -20 * s, 8 * s, -23 * s, 22 * s, -15 * s);
  ctx.bezierCurveTo(34 * s, -12 * s, 45 * s, -13 * s, 51 * s, -8 * s);
  ctx.quadraticCurveTo(40 * s, -1 * s, 24 * s, -2 * s);
  ctx.quadraticCurveTo(6 * s, 3 * s, -14 * s, -6 * s);
  ctx.closePath();
  ctx.fill();

  // Upper fangs along wavy lip
  ctx.globalAlpha = alpha;
  ctx.fillStyle = '#f8fafc';
  const upperFangs = [
    { fx: 44, fy: 1, fw: 3.4, fh: 10.5 },
    { fx: 32, fy: 1.5, fw: 2.6, fh: 6.5 },
    { fx: 21, fy: 3.2, fw: 2.4, fh: 6.0 },
  ];
  for (const f of upperFangs) {
    ctx.beginPath();
    ctx.moveTo((f.fx - f.fw) * s, f.fy * s);
    ctx.lineTo((f.fx - 0.5) * s, (f.fy + f.fh) * s);
    ctx.lineTo((f.fx + f.fw) * s, f.fy * s);
    ctx.closePath();
    ctx.fill();
  }

  // 7. Arched flame brow ridge (fierce expression)
  ctx.fillStyle = '#071015';
  ctx.beginPath();
  ctx.moveTo(22 * s, -13 * s);
  ctx.quadraticCurveTo(8 * s, -24 * s, -12 * s, -20 * s);
  ctx.quadraticCurveTo(4 * s, -16 * s, 14 * s, -10 * s);
  ctx.closePath();
  ctx.fill();

  // 8. Glowing ice-cyan dragon eye with fierce vertical slit
  ctx.save();
  ctx.fillStyle = '#e0f2fe';
  ctx.shadowColor = '#38bdf8';
  ctx.shadowBlur = 10 * s;
  ctx.beginPath();
  ctx.moveTo(4 * s, -11 * s);
  ctx.quadraticCurveTo(12 * s, -17 * s, 20 * s, -10 * s);
  ctx.quadraticCurveTo(12 * s, -7 * s, 4 * s, -11 * s);
  ctx.closePath();
  ctx.fill();
  ctx.shadowBlur = 0;

  // Vertical pupil slit
  ctx.fillStyle = '#04121a';
  ctx.beginPath();
  ctx.ellipse(13 * s, -11.5 * s, 1.5 * s, 3.4 * s, 0.12, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Nostril curl
  ctx.fillStyle = '#041016';
  ctx.beginPath();
  ctx.ellipse(46 * s, -8.5 * s, 3.4 * s, 1.8 * s, -0.35, 0, Math.PI * 2);
  ctx.fill();

  // 9. Twin long flowing Eastern dragon whiskers streaming back from snout
  const whiskWave = Math.sin(time * 11) * 5;
  ctx.strokeStyle = '#67e8f9';
  ctx.lineWidth = 2.0 * s;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(42 * s, -3 * s);
  ctx.bezierCurveTo(
    24 * s,
    (-26 + whiskWave) * s,
    -12 * s,
    (-32 - whiskWave) * s,
    -52 * s,
    (-16 + whiskWave * 0.7) * s
  );
  ctx.stroke();

  ctx.strokeStyle = '#99f6e4';
  ctx.lineWidth = 1.6 * s;
  ctx.beginPath();
  ctx.moveTo(38 * s, 1 * s);
  ctx.bezierCurveTo(
    22 * s,
    (24 - whiskWave) * s,
    -14 * s,
    (34 + whiskWave) * s,
    -48 * s,
    (22 - whiskWave * 0.6) * s
  );
  ctx.stroke();

  // 10. Golden constellation filigree across snout & brow (signature motif from reference)
  ctx.strokeStyle = 'rgba(251, 191, 36, 0.85)';
  ctx.lineWidth = 1.3 * s;
  const starNodes = [
    { x: -16 * s, y: -15 * s },
    { x: 6 * s, y: -21 * s },
    { x: 26 * s, y: -13 * s },
    { x: 46 * s, y: -10 * s },
  ];
  ctx.beginPath();
  for (let i = 0; i < starNodes.length; i++) {
    if (i === 0) ctx.moveTo(starNodes[i].x, starNodes[i].y);
    else ctx.lineTo(starNodes[i].x, starNodes[i].y);
  }
  ctx.stroke();
  ctx.fillStyle = '#fde68a';
  for (const st of starNodes) {
    ctx.beginPath();
    ctx.arc(st.x, st.y, 2.2 * s, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

/**
 * Draws the full procedural Thanh Long (Azure Dragon) along a trajectory of control points
 * (index 0 = head, last = tail tip).
 */
export function drawThanhLongDragon(
  ctx: CanvasRenderingContext2D,
  rawPoints: ReadonlyArray<{ x: number; y: number }>,
  opts: ThanhLongDrawOptions = {}
): void {
  if (rawPoints.length < 2) return;
  const alpha = opts.alpha ?? 1;
  if (alpha <= 0.01) return;

  const baseRadius = opts.baseRadius ?? 24;
  const headScale = opts.headScale ?? 1.05;
  const time = opts.time ?? 0;
  const showLimbs = opts.showLimbs ?? true;
  const showConstellations = opts.showConstellations ?? true;
  const showQiWisps = opts.showQiWisps ?? true;
  const jawOpen = opts.jawOpen ?? 0.65;

  const spine = sampleDragonSpine(rawPoints, 46);
  if (spine.length < 4) return;

  // Radius profile: slender neck -> muscular chest/torso -> graceful taper to tail tip
  const radiusAt = (t: number): number => {
    if (t < 0.14) return baseRadius * (0.72 + (t / 0.14) * 0.28);
    if (t < 0.48) return baseRadius * (1.0 - (t - 0.14) * 0.16);
    const tailU = (t - 0.48) / 0.52;
    return Math.max(2.2, baseRadius * 0.94 * Math.pow(1 - tailU, 1.15));
  };

  // Build dorsal/ventral body contour polygons
  const leftEdge: Array<{ x: number; y: number }> = [];
  const rightEdge: Array<{ x: number; y: number }> = [];
  const bellyEdge: Array<{ x: number; y: number }> = [];
  for (let i = 0; i < spine.length; i++) {
    const sp = spine[i];
    const r = radiusAt(sp.t);
    leftEdge.push({ x: sp.x + sp.nx * r, y: sp.y + sp.ny * r });
    rightEdge.push({ x: sp.x - sp.nx * r, y: sp.y - sp.ny * r });
    bellyEdge.push({ x: sp.x - sp.nx * r * 0.42, y: sp.y - sp.ny * r * 0.42 });
  }

  ctx.save();
  ctx.globalAlpha *= alpha;

  // 1. Rear limbs (behind torso for depth)
  if (showLimbs && spine.length >= 34) {
    const frontSp = spine[Math.floor(spine.length * 0.23)];
    const rearSp = spine[Math.floor(spine.length * 0.62)];
    const limbScale = baseRadius / 24;
    drawAnatomicalDragonLimb(
      ctx,
      frontSp.x - frontSp.nx * radiusAt(frontSp.t) * 0.45,
      frontSp.y + Math.abs(radiusAt(frontSp.t) * 0.35),
      frontSp.tx,
      frontSp.ty,
      limbScale * 0.88,
      0.78,
      true
    );
    drawAnatomicalDragonLimb(
      ctx,
      rearSp.x - rearSp.nx * radiusAt(rearSp.t) * 0.45,
      rearSp.y + Math.abs(radiusAt(rearSp.t) * 0.32),
      rearSp.tx,
      rearSp.ty,
      limbScale * 0.82,
      0.75,
      false
    );
  }

  // 2. Razor-swept dorsal ink crest spines along back
  ctx.fillStyle = '#0c1f27';
  for (let i = 2; i < spine.length - 3; i += 2) {
    const sp = spine[i];
    const prev = spine[i + 1];
    const r = radiusAt(sp.t);
    const finH = r * (0.62 + 0.25 * Math.sin(sp.t * Math.PI));
    const bx = sp.x + sp.nx * r * 0.82;
    const by = sp.y + sp.ny * r * 0.82;
    const tipX = bx + sp.nx * finH - sp.tx * finH * 0.85;
    const tipY = by + sp.ny * finH - sp.ty * finH * 0.85;
    const backX = prev.x + prev.nx * r * 0.76;
    const backY = prev.y + prev.ny * r * 0.76;
    ctx.beginPath();
    ctx.moveTo(bx, by);
    ctx.quadraticCurveTo(bx + sp.nx * finH * 0.65, by + sp.ny * finH * 0.65, tipX, tipY);
    ctx.lineTo(backX, backY);
    ctx.closePath();
    ctx.fill();
  }

  // 3. Main continuous jade-to-obsidian ink-wash body silhouette
  const headPt = spine[0];
  const tailPt = spine[spine.length - 1];
  const bodyGrad = ctx.createLinearGradient(headPt.x, headPt.y, tailPt.x, tailPt.y);
  bodyGrad.addColorStop(0, '#5eead4');
  bodyGrad.addColorStop(0.28, '#2c7a7b');
  bodyGrad.addColorStop(0.62, '#13313d');
  bodyGrad.addColorStop(1, '#081218');

  ctx.fillStyle = bodyGrad;
  ctx.beginPath();
  ctx.moveTo(leftEdge[0].x, leftEdge[0].y);
  for (let i = 1; i < leftEdge.length; i++) ctx.lineTo(leftEdge[i].x, leftEdge[i].y);
  for (let i = rightEdge.length - 1; i >= 0; i--) ctx.lineTo(rightEdge[i].x, rightEdge[i].y);
  ctx.closePath();
  ctx.fill();

  // Dark obsidian dorsal ink stroke along top contour
  ctx.strokeStyle = 'rgba(7, 16, 22, 0.85)';
  ctx.lineWidth = Math.max(1.8, baseRadius * 0.14);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(leftEdge[0].x, leftEdge[0].y);
  for (let i = 1; i < leftEdge.length; i++) ctx.lineTo(leftEdge[i].x, leftEdge[i].y);
  ctx.stroke();

  // 4. Pale-jade ventral belly band + subtle scale ribbing
  ctx.fillStyle = 'rgba(153, 246, 228, 0.45)';
  ctx.beginPath();
  ctx.moveTo(bellyEdge[0].x, bellyEdge[0].y);
  for (let i = 1; i < bellyEdge.length; i++) ctx.lineTo(bellyEdge[i].x, bellyEdge[i].y);
  for (let i = rightEdge.length - 1; i >= 0; i--) ctx.lineTo(rightEdge[i].x, rightEdge[i].y);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = 'rgba(10, 28, 36, 0.42)';
  ctx.lineWidth = Math.max(1.0, baseRadius * 0.065);
  for (let i = 2; i < spine.length - 2; i += 2) {
    const sp = spine[i];
    const r = radiusAt(sp.t);
    ctx.beginPath();
    ctx.moveTo(sp.x - sp.nx * r * 0.92, sp.y - sp.ny * r * 0.92);
    ctx.quadraticCurveTo(
      sp.x - sp.nx * r * 0.25 + sp.tx * r * 0.22,
      sp.y - sp.ny * r * 0.25 + sp.ty * r * 0.22,
      sp.x + sp.nx * r * 0.42,
      sp.y + sp.ny * r * 0.42
    );
    ctx.stroke();
  }

  // 5. Tail ink plume fan at tail tip
  const tailBase = spine[spine.length - 4];
  const tailDirX = -tailPt.tx;
  const tailDirY = -tailPt.ty;
  const plumeLen = baseRadius * 2.1;
  ctx.fillStyle = '#0f2933';
  ctx.beginPath();
  ctx.moveTo(tailBase.x, tailBase.y);
  ctx.quadraticCurveTo(
    tailPt.x + tailDirX * plumeLen * 0.6 + tailPt.nx * baseRadius * 0.9,
    tailPt.y + tailDirY * plumeLen * 0.6 + tailPt.ny * baseRadius * 0.9,
    tailPt.x + tailDirX * plumeLen,
    tailPt.y + tailDirY * plumeLen
  );
  ctx.quadraticCurveTo(
    tailPt.x + tailDirX * plumeLen * 0.5 - tailPt.nx * baseRadius * 0.75,
    tailPt.y + tailDirY * plumeLen * 0.5 - tailPt.ny * baseRadius * 0.75,
    tailBase.x,
    tailBase.y
  );
  ctx.closePath();
  ctx.fill();

  // 6. Foreground limbs (front & rear gripping down-forward)
  if (showLimbs && spine.length >= 34) {
    const frontSp = spine[Math.floor(spine.length * 0.26)];
    const rearSp = spine[Math.floor(spine.length * 0.66)];
    const limbScale = baseRadius / 24;
    drawAnatomicalDragonLimb(
      ctx,
      frontSp.x + frontSp.tx * 4,
      frontSp.y + Math.abs(radiusAt(frontSp.t) * 0.35),
      frontSp.tx,
      frontSp.ty,
      limbScale * 1.0,
      0.96,
      true
    );
    drawAnatomicalDragonLimb(
      ctx,
      rearSp.x + rearSp.tx * 3,
      rearSp.y + Math.abs(radiusAt(rearSp.t) * 0.3),
      rearSp.tx,
      rearSp.ty,
      limbScale * 0.92,
      0.94,
      false
    );
  }

  // 7. Golden constellation overlay along spine
  if (showConstellations) {
    const starIndices = [4, 11, 19, 27, 35, 42].filter((idx) => idx < spine.length);
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.72)';
    ctx.lineWidth = Math.max(1.1, baseRadius * 0.055);
    ctx.beginPath();
    for (let i = 0; i < starIndices.length; i++) {
      const sp = spine[starIndices[i]];
      if (i === 0) ctx.moveTo(sp.x, sp.y);
      else ctx.lineTo(sp.x, sp.y);
    }
    ctx.stroke();

    ctx.fillStyle = '#fde68a';
    for (const idx of starIndices) {
      const sp = spine[idx];
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, Math.max(2.0, baseRadius * 0.1), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // 8. Calligraphic amber-orange qi wisps orbiting the dragon
  if (showQiWisps) {
    const wispIndices = [7, 17, 29, 39].filter((idx) => idx < spine.length);
    for (let k = 0; k < wispIndices.length; k++) {
      const sp = spine[wispIndices[k]];
      const side = k % 2 === 0 ? 1 : -1;
      const dist = radiusAt(sp.t) * 1.35 + Math.sin(time * 7 + k * 1.7) * 5;
      drawCalligraphicQiWisp(
        ctx,
        sp.x + sp.nx * side * dist,
        sp.y + sp.ny * side * dist,
        sp.angle + side * 0.25,
        baseRadius * 1.55,
        baseRadius * 0.24,
        0.88
      );
    }
  }

  // 9. Sculpted Thanh Long Head at spine[0]
  const autoFlipY = opts.flipY ?? headPt.tx < 0;
  drawThanhLongHeadCloseup(
    ctx,
    headPt.x,
    headPt.y,
    headPt.angle,
    headScale * (baseRadius / 24),
    1,
    time,
    autoFlipY,
    jawOpen
  );

  ctx.restore();
}
