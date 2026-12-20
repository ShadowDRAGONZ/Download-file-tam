import { ARENA, type FighterState } from './types';
import type { PhysicistSceneState } from './physicist';

export function drawPhysicistAwakenedAura(
  ctx: CanvasRenderingContext2D,
  f: FighterState,
  worldTime: number
): void {
  const cx = f.x;
  const cy = f.y - 54;
  ctx.save();

  // 1. Curved spacetime grid indented beneath footsteps
  const floorY = ARENA.FLOOR_Y;
  ctx.strokeStyle = 'rgba(226, 232, 240, 0.32)';
  ctx.lineWidth = 1.25;
  for (let i = -3; i <= 3; i++) {
    const gx = cx + i * 26;
    ctx.beginPath();
    ctx.moveTo(gx, floorY - 4);
    ctx.quadraticCurveTo(cx + i * 15, floorY + 13, gx, floorY + 26);
    ctx.stroke();
  }
  for (let r = 1; r <= 3; r++) {
    ctx.beginPath();
    ctx.ellipse(cx, floorY + 6, 30 * r, 6.5 * r, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  // 2. Subtle rotating silver-white orbital rings behind torso
  ctx.translate(cx, cy);
  for (let k = 0; k < 2; k++) {
    ctx.save();
    ctx.rotate(worldTime * (k === 0 ? 1.25 : -0.95) + k * 1.15);
    ctx.strokeStyle = k === 0 ? 'rgba(248, 250, 252, 0.55)' : 'rgba(203, 213, 225, 0.36)';
    ctx.lineWidth = k === 0 ? 1.8 : 1.2;
    ctx.beginPath();
    ctx.ellipse(0, 0, 44 + k * 9, 15 + k * 4, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // 3. Drifting faint grey-white mathematical notation motes
  const glyphs = ['ℏ', '∇', 'Δ', 'π', 'γ'];
  ctx.font = '600 11px monospace';
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(241, 245, 249, 0.65)';
  for (let i = 0; i < glyphs.length; i++) {
    const a = worldTime * 1.1 + i * 1.256;
    const mx = Math.cos(a) * (36 + (i % 2) * 14);
    const my = Math.sin(a * 1.2) * 28 - 8;
    ctx.fillText(glyphs[i], mx, my);
  }
  ctx.restore();
}

export function drawPhysicistSceneVfx(
  ctx: CanvasRenderingContext2D,
  scene: PhysicistSceneState,
  worldTime: number,
  isImpactFrame: boolean
): void {
  ctx.save();

  // 0. Wide Gravity Pull Converging Field Lines (Base S1 & Ult S2)
  if (scene.gravityPull.active) {
    const gp = scene.gravityPull;
    const dx = gp.originX - gp.targetX;
    const dy = gp.originY - gp.targetY;
    const dist = Math.hypot(dx, dy);
    ctx.save();
    // Converging monochrome gravity rings around origin
    for (let r = 0; r < 3; r++) {
      const phase = ((worldTime * 2.2 + r * 0.33) % 1);
      const rad = Math.max(14, (1 - phase) * Math.min(240, dist * 0.65 + 70));
      ctx.strokeStyle = `rgba(241, 245, 249, ${0.42 * phase})`;
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.arc(gp.originX, gp.originY, rad, 0, Math.PI * 2);
      ctx.stroke();
    }
    // Curved air-streak tethers pulling from target toward origin
    for (let i = -2; i <= 2; i++) {
      const curve = i * 26;
      const midX = (gp.originX + gp.targetX) * 0.5;
      const midY = (gp.originY + gp.targetY) * 0.5 + curve;
      ctx.strokeStyle = i === 0 ? 'rgba(255, 255, 255, 0.68)' : 'rgba(203, 213, 225, 0.42)';
      ctx.lineWidth = i === 0 ? 2.4 : 1.5;
      ctx.setLineDash([16, 12]);
      ctx.lineDashOffset = worldTime * 190;
      ctx.beginPath();
      ctx.moveTo(gp.targetX, gp.targetY + i * 10);
      ctx.quadraticCurveTo(midX, midY, gp.originX, gp.originY);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.restore();
  }

  // 0.5 Ult S1 Vector Lance Probe Beam
  if (scene.lanceBeam.active && scene.lanceBeam.alpha > 0.02) {
    const lb = scene.lanceBeam;
    ctx.save();
    ctx.globalAlpha = lb.alpha;
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.38)';
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.moveTo(lb.x1, lb.y1);
    ctx.lineTo(lb.x2, lb.y2);
    ctx.stroke();

    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 3.6;
    ctx.beginPath();
    ctx.moveTo(lb.x1, lb.y1);
    ctx.lineTo(lb.x2, lb.y2);
    ctx.stroke();

    // Sharp vector arrowhead
    const dir = lb.x2 >= lb.x1 ? 1 : -1;
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.moveTo(lb.x2 + dir * 16, lb.y2);
    ctx.lineTo(lb.x2 - dir * 10, lb.y2 - 11);
    ctx.lineTo(lb.x2 - dir * 10, lb.y2 + 11);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // 1. Base S2 Vector Rail Telegraph (strictly <= 88px off floor, anchored to handR!)
  if (scene.vectorRail.active && scene.vectorRail.alpha > 0.02) {
    const { x1, x2, y, facing, alpha } = scene.vectorRail;
    ctx.save();
    ctx.globalAlpha = alpha;
    // Outer translucent silver rail band
    ctx.fillStyle = 'rgba(226, 232, 240, 0.14)';
    const minX = Math.min(x1, x2);
    const w = Math.abs(x2 - x1);
    ctx.fillRect(minX, y - 16, w, 32);

    // Sharp chalk-white center vector line
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 3.2;
    ctx.shadowColor = '#CBD5E1';
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.moveTo(x1, y);
    ctx.lineTo(x2, y);
    ctx.stroke();

    // Vector arrowhead at tip
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.moveTo(x2 + facing * 14, y);
    ctx.lineTo(x2 - facing * 10, y - 10);
    ctx.lineTo(x2 - facing * 10, y + 10);
    ctx.closePath();
    ctx.fill();

    // Ruler tick marks along the rail
    ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgba(248, 250, 252, 0.55)';
    ctx.lineWidth = 1.3;
    const step = 44;
    for (let tx = minX + 20; tx < minX + w - 16; tx += step) {
      ctx.beginPath();
      ctx.moveTo(tx, y - 7);
      ctx.lineTo(tx, y + 7);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 2. Awakening Falling Silver-White Apple & Floor Gravity Well
  if (scene.apple.active) {
    const { x, y, impacted, warpStrength } = scene.apple;
    ctx.save();
    if (impacted && warpStrength > 0.02) {
      ctx.strokeStyle = `rgba(248, 250, 252, ${Math.min(0.85, warpStrength * 0.72)})`;
      ctx.lineWidth = 2;
      for (let ring = 1; ring <= 4; ring++) {
        ctx.beginPath();
        ctx.ellipse(x, ARENA.FLOOR_Y + 4, 48 * ring * warpStrength, 10 * ring * warpStrength, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.strokeStyle = `rgba(203, 213, 225, ${Math.min(0.5, warpStrength * 0.45)})`;
      ctx.lineWidth = 1.4;
      for (let i = -5; i <= 5; i++) {
        const bx = x + i * 52;
        ctx.beginPath();
        ctx.moveTo(bx, ARENA.FLOOR_Y - 190);
        ctx.quadraticCurveTo(x + i * 24, ARENA.FLOOR_Y - 26, bx, ARENA.FLOOR_Y + 26);
        ctx.stroke();
      }
    }

    if (!impacted) {
      ctx.translate(x, y);
      ctx.shadowColor = '#FFFFFF';
      ctx.shadowBlur = 18;
      ctx.fillStyle = '#F8FAFC';
      ctx.beginPath();
      ctx.arc(-5, 0, 10, 0, Math.PI * 2);
      ctx.arc(5, 0, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#94A3B8';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, -8);
      ctx.quadraticCurveTo(4, -17, 7, -18);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(248, 250, 252, 0.5)';
      ctx.lineWidth = 1.5;
      for (let s = -1; s <= 1; s++) {
        ctx.beginPath();
        ctx.moveTo(s * 9, -16);
        ctx.lineTo(s * 12, -52);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  // 3. Mini & True Black Hole (Ult S1 & Ult 1+2)
  if (scene.blackHole.active && scene.blackHole.radius > 1) {
    const bh = scene.blackHole;
    ctx.save();
    ctx.translate(bh.x, bh.y);

    // Gravitational lensing halo
    const lensR = bh.radius * (bh.trueMode ? 2.5 : 1.9);
    const grad = ctx.createRadialGradient(0, 0, bh.radius * 0.72, 0, 0, lensR);
    grad.addColorStop(0, 'rgba(2, 6, 23, 0.98)');
    grad.addColorStop(0.45, bh.trueMode ? 'rgba(248, 250, 252, 0.65)' : 'rgba(226, 232, 240, 0.42)');
    grad.addColorStop(0.75, 'rgba(148, 163, 184, 0.16)');
    grad.addColorStop(1, 'rgba(15, 23, 42, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, lensR, 0, Math.PI * 2);
    ctx.fill();

    // Tilted relativistic accretion disk (behind + in front of horizon)
    ctx.save();
    ctx.rotate(-0.24 + Math.sin(worldTime * 2) * 0.05);
    ctx.strokeStyle = bh.trueMode ? 'rgba(255, 255, 255, 0.92)' : 'rgba(226, 232, 240, 0.72)';
    ctx.lineWidth = bh.trueMode ? 5.2 : 2.8;
    ctx.shadowColor = '#FFFFFF';
    ctx.shadowBlur = bh.trueMode ? 22 : 10;
    ctx.beginPath();
    ctx.ellipse(0, 0, bh.radius * 2.35, bh.radius * 0.44, 0, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(203, 213, 225, 0.48)';
    ctx.lineWidth = bh.trueMode ? 2.4 : 1.5;
    ctx.beginPath();
    ctx.ellipse(0, 0, bh.radius * 2.85, bh.radius * 0.56, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Pure void event horizon core
    ctx.fillStyle = '#020617';
    ctx.beginPath();
    ctx.arc(0, 0, bh.radius, 0, Math.PI * 2);
    ctx.fill();

    // Razor-sharp silver-white photon ring
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = bh.trueMode ? 3.2 : 2.0;
    ctx.beginPath();
    ctx.arc(0, 0, bh.radius + 1.5, 0, Math.PI * 2);
    ctx.stroke();

    // Unidirectional suction streaks in True Black Hole mode
    if (bh.trueMode && !bh.collapsing) {
      ctx.strokeStyle = 'rgba(241, 245, 249, 0.55)';
      ctx.lineWidth = 1.6;
      for (let i = 0; i < 16; i++) {
        const ang = (i / 16) * Math.PI * 2 + worldTime * 1.9;
        const inner = bh.radius * 1.2;
        const outer = bh.radius * (2.6 + (i % 3) * 0.7);
        ctx.beginPath();
        ctx.moveTo(Math.cos(ang) * outer, Math.sin(ang) * outer);
        ctx.lineTo(Math.cos(ang + 0.16) * inner, Math.sin(ang + 0.16) * inner);
        ctx.stroke();
      }
    }

    // Final pinpoint flash pop
    if (bh.vanishPop > 0.02) {
      ctx.fillStyle = `rgba(255, 255, 255, ${bh.vanishPop})`;
      ctx.beginPath();
      ctx.arc(0, 0, 26 + bh.vanishPop * 110, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // 4. Layered Planetary Boulder Sphere (NO PowerPoint flat circle!)
  if (scene.sphere.active && scene.sphere.radius > 2) {
    const sp = scene.sphere;
    ctx.save();
    ctx.translate(sp.x, sp.y);

    // Volumetric Thermal Reentry Plasma Bow Wave (White -> Yellow -> Fiery Orange -> Crimson)
    if (sp.burning) {
      const flameGrad = ctx.createRadialGradient(0, sp.radius * 0.4, sp.radius * 0.45, 0, sp.radius * 0.2, sp.radius * 2.15);
      flameGrad.addColorStop(0, 'rgba(255, 255, 255, 0.96)');
      flameGrad.addColorStop(0.28, 'rgba(254, 240, 138, 0.85)');
      flameGrad.addColorStop(0.55, 'rgba(249, 115, 22, 0.65)');
      flameGrad.addColorStop(0.82, 'rgba(220, 38, 38, 0.36)');
      flameGrad.addColorStop(1, 'rgba(127, 29, 29, 0)');
      ctx.fillStyle = flameGrad;
      ctx.beginPath();
      ctx.arc(0, 0, sp.radius * 2.15, 0, Math.PI * 2);
      ctx.fill();

      // Upward trailing reentry plasma tongues
      for (let t = -3; t <= 3; t++) {
        const ox = t * sp.radius * 0.26;
        const len = sp.radius * (1.45 + Math.sin(worldTime * 18 + t * 1.9) * 0.32);
        const tg = ctx.createLinearGradient(ox, 0, ox, -len);
        tg.addColorStop(0, 'rgba(254, 240, 138, 0.85)');
        tg.addColorStop(0.45, 'rgba(249, 115, 22, 0.62)');
        tg.addColorStop(1, 'rgba(220, 38, 38, 0)');
        ctx.strokeStyle = tg;
        ctx.lineWidth = Math.max(4, sp.radius * 0.16);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(ox, sp.radius * 0.2);
        ctx.lineTo(ox + Math.sin(worldTime * 12 + t) * 14, -len);
        ctx.stroke();
      }
    }

    // Jagged multi-vertex rocky boulder silhouette (rotates slowly)
    ctx.save();
    ctx.rotate(worldTime * 0.35);
    const verts = 14;
    ctx.beginPath();
    for (let i = 0; i <= verts; i++) {
      const a = (i / verts) * Math.PI * 2;
      const jag = 0.89 + Math.sin(i * 3.7) * 0.08 + Math.cos(i * 5.3) * 0.05;
      const vx = Math.cos(a) * sp.radius * jag;
      const vy = Math.sin(a) * sp.radius * jag;
      if (i === 0) ctx.moveTo(vx, vy);
      else ctx.lineTo(vx, vy);
    }
    ctx.closePath();

    const rockGrad = ctx.createRadialGradient(-sp.radius * 0.28, -sp.radius * 0.28, sp.radius * 0.12, 0, 0, sp.radius * 1.05);
    rockGrad.addColorStop(0, '#64748B');
    rockGrad.addColorStop(0.52, '#334155');
    rockGrad.addColorStop(1, '#0F172A');
    ctx.fillStyle = rockGrad;
    ctx.fill();
    ctx.strokeStyle = sp.burning ? '#FDBA74' : '#CBD5E1';
    ctx.lineWidth = 2.4;
    ctx.stroke();

    // Sculpted surface rock plates & dark crater shadows
    for (let c = 0; c < 6; c++) {
      const ca = c * 1.047 + 0.4;
      const cr = sp.radius * (0.28 + (c % 2) * 0.24);
      const cx = Math.cos(ca) * cr;
      const cy = Math.sin(ca) * cr;
      ctx.fillStyle = 'rgba(2, 6, 23, 0.42)';
      ctx.beginPath();
      ctx.ellipse(cx, cy, sp.radius * 0.18, sp.radius * 0.12, ca, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(203, 213, 225, 0.22)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
    ctx.restore();

    // Orbiting rock belt chunks around the sphere
    for (let b = 0; b < 6; b++) {
      const ba = worldTime * 2.2 + b * (Math.PI / 3);
      const bx = Math.cos(ba) * sp.radius * 1.28;
      const by = Math.sin(ba) * sp.radius * 0.42;
      ctx.fillStyle = '#475569';
      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 1;
      ctx.fillRect(bx - 5, by - 4, 10, 8);
      ctx.strokeRect(bx - 5, by - 4, 10, 8);
    }

    // Ult 1+2 Glowing Thermal Crust Cracks + Fissure Light Rays during 2.0s countdown!
    if (sp.fractured && sp.crackProgress > 0.01) {
      const cp = sp.crackProgress;
      ctx.save();
      // Pulsing core light rays escaping fissures
      for (let i = 0; i < 8; i++) {
        const ang = (i / 8) * Math.PI * 2 + 0.25;
        const rayLen = sp.radius * (1.1 + cp * 1.25);
        const rg = ctx.createLinearGradient(0, 0, Math.cos(ang) * rayLen, Math.sin(ang) * rayLen);
        rg.addColorStop(0, `rgba(255, 255, 255, ${0.85 * cp})`);
        rg.addColorStop(0.5, `rgba(249, 115, 22, ${0.6 * cp})`);
        rg.addColorStop(1, 'rgba(220, 38, 38, 0)');
        ctx.strokeStyle = rg;
        ctx.lineWidth = 3 + cp * 5;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(ang) * rayLen, Math.sin(ang) * rayLen);
        ctx.stroke();
      }
      // Jagged branching white-hot/orange fractures across crust
      ctx.shadowColor = '#F97316';
      ctx.shadowBlur = 16;
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2 + 0.15;
        const len = sp.radius * Math.min(1.02, cp * 1.12);
        const mx = Math.cos(a + 0.22) * len * 0.52;
        const my = Math.sin(a + 0.22) * len * 0.52;
        const ex = Math.cos(a) * len;
        const ey = Math.sin(a) * len;
        ctx.strokeStyle = '#F97316';
        ctx.lineWidth = 4.6;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(mx, my);
        ctx.lineTo(ex, ey);
        ctx.stroke();
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 2.0;
        ctx.stroke();
      }
      ctx.restore();
    }

    // Stark monochrome spatial countdown ("2" -> "1") above fractured sphere
    if (scene.countdownNumber > 0) {
      ctx.save();
      ctx.font = '900 46px "Orbitron", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.shadowColor = '#FFFFFF';
      ctx.shadowBlur = 18;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(String(scene.countdownNumber), 0, -sp.radius - 38);
      ctx.restore();
    }
    ctx.restore();
  }

  // 5. Ult S2 Glass-Fracture Space Pocket (Multi-shard specular web!)
  if (scene.shatterPocket.active && scene.shatterPocket.crackProgress > 0.01) {
    const sh = scene.shatterPocket;
    const r = 64 + sh.crackProgress * 150;
    ctx.save();
    ctx.translate(sh.x, sh.y);

    // Inverted dark-void pocket backdrop
    ctx.fillStyle = `rgba(2, 6, 23, ${0.42 * sh.crackProgress})`;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.9, 0, Math.PI * 2);
    ctx.fill();

    // Faceted translucent glass shards
    for (let i = 0; i < 10; i++) {
      const a1 = (i / 10) * Math.PI * 2;
      const a2 = ((i + 0.85) / 10) * Math.PI * 2;
      const r1 = r * (0.65 + (i % 3) * 0.16);
      const r2 = r * (0.58 + ((i + 1) % 3) * 0.18);
      ctx.fillStyle = i % 2 === 0 ? 'rgba(248, 250, 252, 0.16)' : 'rgba(148, 163, 184, 0.12)';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a1) * r1, Math.sin(a1) * r1);
      ctx.lineTo(Math.cos(a2) * r2, Math.sin(a2) * r2);
      ctx.closePath();
      ctx.fill();
    }

    // Razor-sharp glowing chalk-white fracture lines
    ctx.strokeStyle = isImpactFrame ? '#020617' : '#FFFFFF';
    ctx.lineWidth = 2.4;
    ctx.shadowColor = '#CBD5E1';
    ctx.shadowBlur = 12;
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const midR = r * 0.48;
      const endR = r * (0.85 + (i % 3) * 0.12);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a + 0.12) * midR, Math.sin(a + 0.12) * midR);
      ctx.lineTo(Math.cos(a) * endR, Math.sin(a) * endR);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.78)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.56, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // 6. Crisp Finger-Snap Star Spark (`✦`) + Acoustic Ring at Hand!
  if (scene.snapSpark.active && scene.snapSpark.life > 0) {
    const sp = scene.snapSpark;
    const p = 1 - sp.life / Math.max(0.01, sp.maxLife);
    const alpha = Math.max(0, 1 - p);
    const starR = 14 + Math.sin(p * Math.PI) * 26;
    ctx.save();
    ctx.translate(sp.x, sp.y);
    ctx.globalAlpha = alpha;
    // Expanding acoustic snap ring
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 2.6 * (1 - p * 0.6);
    ctx.beginPath();
    ctx.arc(0, 0, 10 + p * 54, 0, Math.PI * 2);
    ctx.stroke();
    // 4-point crisp anime snap star
    ctx.fillStyle = '#FFFFFF';
    ctx.shadowColor = '#E2E8F0';
    ctx.shadowBlur = 14;
    ctx.beginPath();
    ctx.moveTo(0, -starR);
    ctx.lineTo(4, -4);
    ctx.lineTo(starR, 0);
    ctx.lineTo(4, 4);
    ctx.lineTo(0, starR);
    ctx.lineTo(-4, 4);
    ctx.lineTo(-starR, 0);
    ctx.lineTo(-4, -4);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // 7. Pooled Arena Debris Chunks (capped <= 32)
  for (const d of scene.debris) {
    ctx.save();
    ctx.translate(d.x, d.y);
    ctx.rotate(d.rot);
    ctx.fillStyle = '#334155';
    ctx.strokeStyle = '#CBD5E1';
    ctx.lineWidth = 1.1;
    ctx.fillRect(-d.size * 0.5, -d.size * 0.4, d.size, d.size * 0.8);
    ctx.strokeRect(-d.size * 0.5, -d.size * 0.4, d.size, d.size * 0.8);
    ctx.restore();
  }

  // 8. Chalk-White Glowing Physics Formulas (capped <= 18)
  for (const fm of scene.formulas) {
    ctx.save();
    ctx.translate(fm.x, fm.y);
    const stretchX = 1 + fm.warp * 0.55;
    const stretchY = Math.max(0.42, 1 - fm.warp * 0.25);
    ctx.scale(fm.scale * stretchX, fm.scale * stretchY);
    if (fm.warp > 0.05) {
      ctx.rotate(Math.sin(worldTime * 5 + fm.x * 0.02) * fm.warp * 0.28);
    }
    ctx.globalAlpha = Math.max(0, Math.min(1, fm.alpha));
    ctx.font = '700 18px "JetBrains Mono", "Fira Code", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = '#94A3B8';
    ctx.shadowBlur = 12;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(fm.text, 0, 0);
    ctx.restore();
  }

  ctx.restore();
}
