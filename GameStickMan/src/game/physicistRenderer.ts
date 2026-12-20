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

  // 1. Gentle curved spacetime grid indented beneath footsteps
  const floorY = ARENA.FLOOR_Y;
  ctx.strokeStyle = 'rgba(226, 232, 240, 0.28)';
  ctx.lineWidth = 1.25;
  for (let i = -3; i <= 3; i++) {
    const gx = cx + i * 26;
    ctx.beginPath();
    ctx.moveTo(gx, floorY - 4);
    ctx.quadraticCurveTo(cx + i * 16, floorY + 12, gx, floorY + 20);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(cx - 95, floorY + 2);
  ctx.quadraticCurveTo(cx, floorY + 18, cx + 95, floorY + 2);
  ctx.stroke();

  // 2. Rotating thin silver-white orbital rings behind torso
  ctx.translate(cx, cy);
  for (let r = 0; r < 2; r++) {
    ctx.save();
    ctx.rotate(worldTime * (r === 0 ? 1.1 : -0.85) + r * 1.15);
    ctx.scale(1, 0.36);
    ctx.beginPath();
    ctx.arc(0, 0, 44 + r * 14, 0, Math.PI * 2);
    ctx.strokeStyle = r === 0 ? 'rgba(248, 250, 252, 0.55)' : 'rgba(203, 213, 225, 0.35)';
    ctx.lineWidth = r === 0 ? 1.8 : 1.2;
    ctx.stroke();
    ctx.restore();
  }

  // 3. Subtle drifting math notation motes
  const glyphs = ['ℏ', '∇', 'Δ', 'γ', 'π'];
  ctx.font = '600 12px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = 'center';
  for (let i = 0; i < glyphs.length; i++) {
    const ang = worldTime * 0.9 + i * ((Math.PI * 2) / glyphs.length);
    const mx = Math.cos(ang) * 52;
    const my = Math.sin(ang * 1.3) * 34 - 6;
    ctx.fillStyle = 'rgba(241, 245, 249, 0.45)';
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

  // 1. Base S2 Vector Rail (strictly <= 88px off floor for double-jump clarity)
  if (scene.vectorRail.active && scene.vectorRail.alpha > 0.01) {
    const { x1, x2, y, facing, alpha } = scene.vectorRail;
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
    // Soft monochrome corridor
    const grad = ctx.createLinearGradient(x1, y, x2, y);
    grad.addColorStop(0, 'rgba(248, 250, 252, 0.08)');
    grad.addColorStop(0.5, 'rgba(248, 250, 252, 0.32)');
    grad.addColorStop(1, 'rgba(226, 232, 240, 0.72)');
    ctx.fillStyle = grad;
    ctx.fillRect(Math.min(x1, x2), y - 20, Math.abs(x2 - x1), 40);

    // Crisp vector beam shaft
    ctx.strokeStyle = '#F8FAFC';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x1, y);
    ctx.lineTo(x2, y);
    ctx.stroke();

    // Arrowhead at tip
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.moveTo(x2, y);
    ctx.lineTo(x2 - facing * 22, y - 12);
    ctx.lineTo(x2 - facing * 22, y + 12);
    ctx.closePath();
    ctx.fill();

    // Tick marks along rail
    ctx.strokeStyle = 'rgba(203, 213, 225, 0.6)';
    ctx.lineWidth = 1.4;
    const step = 48;
    const minX = Math.min(x1, x2);
    const maxX = Math.max(x1, x2);
    for (let tx = minX + 24; tx < maxX - 24; tx += step) {
      ctx.beginPath();
      ctx.moveTo(tx, y - 9);
      ctx.lineTo(tx, y + 9);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 2. Awakening Falling Apple & Spacetime Floor Gravity Well
  if (scene.apple.active) {
    const { x, y, impacted, warpStrength } = scene.apple;
    ctx.save();
    if (warpStrength > 0.02) {
      // Curved spacetime warp grid bending inward at impact floor
      const fy = ARENA.FLOOR_Y;
      ctx.strokeStyle = `rgba(226, 232, 240, ${Math.min(0.85, warpStrength * 0.75)})`;
      ctx.lineWidth = 1.6;
      for (let ring = 1; ring <= 5; ring++) {
        const rx = ring * 62 * (0.7 + warpStrength * 0.45);
        const ry = ring * 18 * (0.6 + warpStrength * 0.45);
        ctx.beginPath();
        ctx.ellipse(x, fy + 4, rx, ry, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      // Deep gravity-well vertical bend lines
      for (let i = -5; i <= 5; i++) {
        const bx = x + i * 54;
        ctx.beginPath();
        ctx.moveTo(bx, fy - 180);
        ctx.quadraticCurveTo(x + i * 22, fy - 24 + warpStrength * 42, bx, fy + 40);
        ctx.stroke();
      }
    }

    if (!impacted) {
      // Subtle falling gravity streaks
      ctx.strokeStyle = 'rgba(248, 250, 252, 0.35)';
      ctx.lineWidth = 1.4;
      for (let i = -1; i <= 1; i++) {
        ctx.beginPath();
        ctx.moveTo(x + i * 10, y - 48);
        ctx.lineTo(x + i * 6, y - 14);
        ctx.stroke();
      }
      // Crisp luminous silver-white Apple silhouette
      ctx.fillStyle = '#F8FAFC';
      ctx.shadowColor = '#CBD5E1';
      ctx.shadowBlur = 14;
      ctx.beginPath();
      ctx.arc(x - 4, y, 10, 0, Math.PI * 2);
      ctx.arc(x + 4, y, 10, 0, Math.PI * 2);
      ctx.fill();
      // Stem + leaf
      ctx.shadowBlur = 0;
      ctx.strokeStyle = '#94A3B8';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x, y - 8);
      ctx.quadraticCurveTo(x + 2, y - 16, x + 5, y - 18);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 3. Mini / True Black Hole (Ult S1 & Ult 1+2)
  if (scene.blackHole.active && scene.blackHole.radius > 1) {
    const bh = scene.blackHole;
    ctx.save();
    ctx.translate(bh.x, bh.y);

    // Severe lens-bend distortion arcs around event horizon
    const arcCount = bh.trueMode ? 12 : 6;
    for (let i = 0; i < arcCount; i++) {
      const ang = worldTime * (bh.trueMode ? 3.2 : 2.1) + i * ((Math.PI * 2) / arcCount);
      ctx.save();
      ctx.rotate(ang);
      ctx.strokeStyle = bh.trueMode
        ? i % 3 === 0
          ? 'rgba(251, 146, 60, 0.7)'
          : 'rgba(248, 250, 252, 0.65)'
        : 'rgba(226, 232, 240, 0.5)';
      ctx.lineWidth = bh.trueMode ? 2.6 : 1.6;
      ctx.beginPath();
      ctx.arc(0, 0, bh.radius * (1.28 + (i % 3) * 0.24), -0.45, 0.55);
      ctx.stroke();
      ctx.restore();
    }

    // Accretion halo
    const halo = ctx.createRadialGradient(0, 0, bh.radius * 0.8, 0, 0, bh.radius * (bh.trueMode ? 2.4 : 1.8));
    halo.addColorStop(0, '#FFFFFF');
    halo.addColorStop(0.28, bh.trueMode ? 'rgba(251, 146, 60, 0.72)' : 'rgba(226, 232, 240, 0.6)');
    halo.addColorStop(0.65, 'rgba(148, 163, 184, 0.22)');
    halo.addColorStop(1, 'rgba(2, 6, 23, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(0, 0, bh.radius * (bh.trueMode ? 2.4 : 1.8), 0, Math.PI * 2);
    ctx.fill();

    // Pure Void Core + Sharp Photon Ring
    ctx.fillStyle = '#020617';
    ctx.beginPath();
    ctx.arc(0, 0, bh.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#F8FAFC';
    ctx.lineWidth = bh.trueMode ? 3.5 : 2.2;
    ctx.stroke();
    ctx.restore();
  }

  // 4. Planetary Boulder Sphere (Ult S1 & Ult 1+2) + Thermal Reentry Flames
  if (scene.sphere.active && scene.sphere.radius > 4 && !scene.sphere.shellShattered) {
    const sp = scene.sphere;
    ctx.save();
    ctx.translate(sp.x, sp.y);

    // Thermal Contrast Exception: Atmospheric reentry flames on bottom face (white-hot -> yellow -> orange -> crimson)
    if (sp.burning) {
      const fireGrad = ctx.createRadialGradient(0, sp.radius * 0.72, 6, 0, sp.radius * 0.65, sp.radius * 1.45);
      fireGrad.addColorStop(0, '#FFFFFF');
      fireGrad.addColorStop(0.22, '#FEF08A');
      fireGrad.addColorStop(0.5, '#FB923C');
      fireGrad.addColorStop(0.8, 'rgba(220, 38, 38, 0.65)');
      fireGrad.addColorStop(1, 'rgba(220, 38, 38, 0)');
      ctx.fillStyle = fireGrad;
      ctx.beginPath();
      ctx.arc(0, sp.radius * 0.45, sp.radius * 1.38, 0, Math.PI * 2);
      ctx.fill();

      // Buoyant flame tongues licking upward around sides
      for (let i = -3; i <= 3; i++) {
        const sway = Math.sin(worldTime * 18 + i * 1.7) * 10;
        const bx = i * (sp.radius * 0.28);
        ctx.fillStyle = i % 2 === 0 ? 'rgba(251, 146, 60, 0.78)' : 'rgba(254, 240, 138, 0.82)';
        ctx.beginPath();
        ctx.moveTo(bx - 12, sp.radius * 0.4);
        ctx.quadraticCurveTo(bx + sway, -sp.radius * 0.75, bx + 12, sp.radius * 0.4);
        ctx.closePath();
        ctx.fill();
      }
    }

    // Compacted monochrome slate rock sphere
    const rockGrad = ctx.createRadialGradient(-sp.radius * 0.28, -sp.radius * 0.28, sp.radius * 0.15, 0, 0, sp.radius);
    rockGrad.addColorStop(0, '#64748B');
    rockGrad.addColorStop(0.55, '#334155');
    rockGrad.addColorStop(1, '#0F172A');
    ctx.fillStyle = rockGrad;
    ctx.beginPath();
    ctx.arc(0, 0, sp.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 2.4;
    ctx.stroke();

    // Crust fractures during Ult 1+2 2.0s eerie countdown (blinding white-hot / thermal fissures)
    if (sp.fractured && sp.crackProgress > 0.02) {
      const cracks = 7;
      for (let c = 0; c < cracks; c++) {
        const ang = c * ((Math.PI * 2) / cracks) + 0.3;
        const len = sp.radius * (0.35 + sp.crackProgress * 0.65);
        ctx.strokeStyle = sp.crackProgress > 0.6 ? '#FFFFFF' : '#FB923C';
        ctx.lineWidth = 2 + sp.crackProgress * 3;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(ang + 0.15) * len * 0.55, Math.sin(ang + 0.15) * len * 0.55);
        ctx.lineTo(Math.cos(ang) * len, Math.sin(ang) * len);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  // 5. Ult S2 Relativistic Spatial Fracture Pocket (shattered glass web)
  if (scene.shatterPocket.active && !scene.shatterPocket.exploded) {
    const sh = scene.shatterPocket;
    const p = Math.max(0, Math.min(1, sh.crackProgress));
    ctx.save();
    ctx.translate(sh.x, sh.y);

    // Inverted dark-void pocket lens
    ctx.fillStyle = `rgba(2, 6, 23, ${0.25 + p * 0.45})`;
    ctx.beginPath();
    ctx.arc(0, 0, 48 + p * 82, 0, Math.PI * 2);
    ctx.fill();

    // Branching luminous white glass fracture spiderweb
    const rays = 10;
    ctx.strokeStyle = '#FFFFFF';
    ctx.shadowColor = '#E2E8F0';
    ctx.shadowBlur = 10;
    for (let i = 0; i < rays; i++) {
      const a = i * ((Math.PI * 2) / rays) + 0.18;
      const r1 = (24 + (i % 3) * 14) * p;
      const r2 = (82 + (i % 4) * 24) * p;
      ctx.lineWidth = i % 2 === 0 ? 2.4 : 1.5;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a + 0.12) * r1, Math.sin(a + 0.12) * r1);
      ctx.lineTo(Math.cos(a) * r2, Math.sin(a) * r2);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 6. Pooled Debris Chunks (<= 32)
  if (scene.debris.length > 0) {
    ctx.save();
    for (let i = 0; i < scene.debris.length; i++) {
      const d = scene.debris[i];
      ctx.save();
      ctx.translate(d.x, d.y);
      ctx.rotate(d.rot);
      ctx.fillStyle = isImpactFrame ? '#FFFFFF' : '#475569';
      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 1.2;
      ctx.fillRect(-d.size * 0.5, -d.size * 0.5, d.size, d.size * 0.78);
      ctx.strokeRect(-d.size * 0.5, -d.size * 0.5, d.size, d.size * 0.78);
      ctx.restore();
    }
    ctx.restore();
  }

  // 7. Crisp Glowing Chalk-White Physics Formulas (with optional spatial warp distortion)
  if (scene.formulas.length > 0) {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let i = 0; i < scene.formulas.length; i++) {
      const fm = scene.formulas[i];
      if (fm.alpha <= 0.02) continue;
      ctx.save();
      ctx.translate(fm.x, fm.y);
      if (fm.warp > 0.01) {
        // Physically warp, stretch, and twist formula glyphs inward
        ctx.rotate(Math.sin(worldTime * 9 + i) * fm.warp * 0.65);
        ctx.transform(1 + fm.warp * 0.45, fm.warp * 0.28, -fm.warp * 0.25, Math.max(0.35, 1 - fm.warp * 0.35), 0, 0);
      }
      ctx.scale(fm.scale, fm.scale);
      ctx.globalAlpha = Math.max(0, Math.min(1, fm.alpha));
      ctx.font = '700 18px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.shadowColor = '#94A3B8';
      ctx.shadowBlur = 10;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(fm.text, 0, 0);
      ctx.restore();
    }
    ctx.restore();
  }

  ctx.restore();
}
