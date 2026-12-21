(() => {
  "use strict";

  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* 1. Sticky header scroll state */
  const header = document.getElementById("site-header");
  const syncHeader = () => {
    if (!header) return;
    header.classList.toggle("is-scrolled", window.scrollY > 18);
  };
  window.addEventListener("scroll", syncHeader, { passive: true });
  syncHeader();

  /* 2. Scroll reveal observer */
  const revealNodes = document.querySelectorAll(".reveal");
  if (!reducedMotion && "IntersectionObserver" in window) {
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-visible");
            observer.unobserve(entry.target);
          }
        }
      },
      { threshold: 0.14, rootMargin: "0px 0px -40px 0px" }
    );
    revealNodes.forEach((el) => observer.observe(el));
  } else {
    revealNodes.forEach((el) => el.classList.add("is-visible"));
  }

  /* 3. Hero Cinematic Obsidian & Crimson Blade-Light Canvas (No goofy stickmen) */
  const heroCanvas = document.getElementById("hero-canvas");
  if (heroCanvas) {
    const ctx = heroCanvas.getContext("2d");
    let w = 0;
    let h = 0;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    let pointerX = 0;
    let pointerY = 0;
    let targetX = 0;
    let targetY = 0;

    const embers = Array.from({ length: 42 }, (_, i) => ({
      x: Math.random(),
      y: Math.random(),
      r: 0.9 + Math.random() * 2.1,
      vx: -0.00018 - Math.random() * 0.00032,
      vy: -0.00025 - Math.random() * 0.00045,
      alpha: 0.25 + Math.random() * 0.65,
      phase: i * 0.7,
      warm: i % 3 === 0,
    }));

    const sparks = Array.from({ length: 18 }, (_, i) => ({
      angle: (Math.PI * 2 * i) / 18 + (Math.random() - 0.5) * 0.2,
      speed: 0.35 + Math.random() * 0.95,
      len: 10 + Math.random() * 26,
      offset: Math.random(),
    }));

    const resizeHero = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = heroCanvas.clientWidth;
      h = heroCanvas.clientHeight;
      heroCanvas.width = Math.max(1, Math.floor(w * dpr));
      heroCanvas.height = Math.max(1, Math.floor(h * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    window.addEventListener("resize", resizeHero, { passive: true });
    window.addEventListener(
      "pointermove",
      (e) => {
        targetX = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 28;
        targetY = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 18;
      },
      { passive: true }
    );
    resizeHero();

    const drawHero = (t) => {
      const time = t * 0.001;
      pointerX += (targetX - pointerX) * 0.06;
      pointerY += (targetY - pointerY) * 0.06;

      ctx.clearRect(0, 0, w, h);

      // Base obsidian fill
      ctx.fillStyle = "#070709";
      ctx.fillRect(0, 0, w, h);

      const cx = w * 0.74 + pointerX * 0.6;
      const cy = h * 0.47 + pointerY * 0.5;
      const scale = Math.min(w, h);

      // Deep volumetric crimson glow behind the clash focal point
      const aura = ctx.createRadialGradient(cx, cy, 8, cx, cy, scale * 0.62);
      aura.addColorStop(0, "rgba(239, 68, 68, 0.24)");
      aura.addColorStop(0.32, "rgba(185, 28, 28, 0.12)");
      aura.addColorStop(0.68, "rgba(127, 29, 29, 0.04)");
      aura.addColorStop(1, "rgba(7, 7, 9, 0)");
      ctx.fillStyle = aura;
      ctx.fillRect(0, 0, w, h);

      // Subtle architectural dojo grid lines in deep dark ink
      ctx.save();
      ctx.strokeStyle = "rgba(255, 255, 255, 0.028)";
      ctx.lineWidth = 1;
      const gridStep = Math.max(64, scale * 0.11);
      for (let x = (w * 0.48) % gridStep; x < w; x += gridStep) {
        ctx.beginPath();
        ctx.moveTo(x + pointerX * 0.15, 0);
        ctx.lineTo(x + pointerX * 0.15, h);
        ctx.stroke();
      }
      ctx.restore();

      // Primary Crimson Katana Crescent Arc
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(-0.42 + Math.sin(time * 0.55) * 0.025);

      const arcR = scale * 0.34;
      const gradArc = ctx.createLinearGradient(-arcR, -arcR, arcR, arcR);
      gradArc.addColorStop(0, "rgba(220, 38, 38, 0)");
      gradArc.addColorStop(0.32, "rgba(220, 38, 38, 0.72)");
      gradArc.addColorStop(0.55, "rgba(254, 202, 202, 0.96)");
      gradArc.addColorStop(0.82, "rgba(239, 68, 68, 0.58)");
      gradArc.addColorStop(1, "rgba(220, 38, 38, 0)");

      // Outer crimson glow stroke
      ctx.beginPath();
      ctx.arc(-arcR * 0.25, 0, arcR, -1.12, 1.12);
      ctx.strokeStyle = "rgba(220, 38, 38, 0.26)";
      ctx.lineWidth = 22;
      ctx.lineCap = "round";
      ctx.stroke();

      // Crisp luminous blade edge
      ctx.beginPath();
      ctx.arc(-arcR * 0.25, 0, arcR, -1.06, 1.06);
      ctx.strokeStyle = gradArc;
      ctx.lineWidth = 3.2;
      ctx.lineCap = "round";
      ctx.stroke();

      // Secondary counter-slash steel reflection
      ctx.rotate(1.18);
      const gradSteel = ctx.createLinearGradient(-arcR * 0.8, 0, arcR * 0.8, 0);
      gradSteel.addColorStop(0, "rgba(56, 189, 248, 0)");
      gradSteel.addColorStop(0.5, "rgba(226, 232, 240, 0.55)");
      gradSteel.addColorStop(1, "rgba(56, 189, 248, 0)");
      ctx.beginPath();
      ctx.moveTo(-arcR * 0.72, 0);
      ctx.lineTo(arcR * 0.72, 0);
      ctx.strokeStyle = gradSteel;
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.restore();

      // Golden Parry Impact Ring at clash focal point
      const pulse = 0.5 + 0.5 * Math.sin(time * 1.4);
      const ringR = scale * (0.11 + pulse * 0.025);
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, ringR, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(245, 158, 11, ${0.14 + pulse * 0.14})`;
      ctx.lineWidth = 1.4;
      ctx.stroke();

      // Focal spark core
      const core = ctx.createRadialGradient(cx, cy, 0, cx, cy, 38);
      core.addColorStop(0, "rgba(255, 251, 235, 0.92)");
      core.addColorStop(0.28, "rgba(245, 158, 11, 0.52)");
      core.addColorStop(0.65, "rgba(220, 38, 38, 0.18)");
      core.addColorStop(1, "rgba(220, 38, 38, 0)");
      ctx.fillStyle = core;
      ctx.beginPath();
      ctx.arc(cx, cy, 38, 0, Math.PI * 2);
      ctx.fill();

      // Fine radiating parry sparks
      for (const s of sparks) {
        const p = (time * 0.32 * s.speed + s.offset) % 1;
        const dist = 16 + p * scale * 0.24;
        const x1 = cx + Math.cos(s.angle) * dist;
        const y1 = cy + Math.sin(s.angle) * dist;
        const x2 = cx + Math.cos(s.angle) * (dist + s.len * (1 - p * 0.6));
        const y2 = cy + Math.sin(s.angle) * (dist + s.len * (1 - p * 0.6));
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.strokeStyle = `rgba(251, 191, 36, ${(1 - p) * 0.55})`;
        ctx.lineWidth = 1.25;
        ctx.stroke();
      }
      ctx.restore();

      // Drifting volumetric embers
      for (const e of embers) {
        if (!reducedMotion) {
          e.x += e.vx;
          e.y += e.vy;
          if (e.x < -0.05) e.x = 1.05;
          if (e.y < -0.05) e.y = 1.05;
        }
        const ex = e.x * w + Math.sin(time + e.phase) * 8;
        const ey = e.y * h;
        const flicker = 0.65 + 0.35 * Math.sin(time * 2.2 + e.phase);
        ctx.fillStyle = e.warm
          ? `rgba(251, 191, 36, ${e.alpha * flicker})`
          : `rgba(239, 68, 68, ${e.alpha * flicker})`;
        ctx.beginPath();
        ctx.arc(ex, ey, e.r, 0, Math.PI * 2);
        ctx.fill();
      }

      if (!reducedMotion) {
        requestAnimationFrame(drawHero);
      }
    };

    if (reducedMotion) {
      drawHero(1200);
    } else {
      requestAnimationFrame(drawHero);
    }
  }

  /* 4. Combat Feel Interactive Stage */
  const combatData = {
    parry: {
      p1Hp: "1500",
      p1Bar: "94%",
      p1Guard: "100%",
      p2Hp: "1240",
      p2Bar: "74%",
      timer: "84",
      status: "PERFECT PARRY",
      badge: "PARRY WINDOW · 0.14s",
      title: "Chặn chuẩn nhịp — Phá thế đối thủ",
      sub: "Khựng nhịp 120ms, tia lửa vàng bung ra và mở ngay cửa sổ phản công.",
    },
    impact: {
      p1Hp: "1420",
      p1Bar: "89%",
      p1Guard: "82%",
      p2Hp: "780",
      p2Bar: "48%",
      timer: "71",
      status: "HEAVY IMPACT · 6 HIT",
      badge: "HITSTOP · KINETIC ARC",
      title: "Đòn nặng khựng lực — Đẩy lùi dứt khoát",
      sub: "Độ rung màn hình và vệt chém bám sát quỹ đạo giúp từng pha va chạm đều rõ lực.",
    },
    balance: {
      p1Hp: "1180",
      p1Bar: "76%",
      p1Guard: "95%",
      p2Hp: "1140",
      p2Bar: "72%",
      timer: "58",
      status: "COOLDOWN SYNC",
      badge: "FAIR TIMING · ZERO INFINITE",
      title: "Hồi chiêu chuẩn chỉnh — Đấu bằng phản xạ",
      sub: "Mọi kỹ năng đều có nhịp nghỉ và khoảng hở rõ ràng để cả hai bên cùng đọc đòn.",
    },
  };

  let activeCombat = "parry";
  const combatCards = document.querySelectorAll(".combat-card");
  const updateCombatPanel = (key) => {
    const item = combatData[key];
    if (!item) return;
    activeCombat = key;
    document.getElementById("combat-p1-hp").textContent = item.p1Hp;
    document.getElementById("combat-p1-bar").style.width = item.p1Bar;
    document.getElementById("combat-p1-guard").style.width = item.p1Guard;
    document.getElementById("combat-p2-hp").textContent = item.p2Hp;
    document.getElementById("combat-p2-bar").style.width = item.p2Bar;
    document.getElementById("combat-timer").textContent = item.timer;
    document.getElementById("combat-status-tag").textContent = item.status;
    document.getElementById("callout-badge").textContent = item.badge;
    document.getElementById("callout-title").textContent = item.title;
    document.getElementById("callout-sub").textContent = item.sub;

    combatCards.forEach((btn) => {
      const selected = btn.dataset.combat === key;
      btn.classList.toggle("is-active", selected);
      btn.setAttribute("aria-selected", String(selected));
    });
  };

  combatCards.forEach((btn) => {
    btn.addEventListener("click", () => updateCombatPanel(btn.dataset.combat));
  });

  const combatCanvas = document.getElementById("combat-canvas");
  if (combatCanvas) {
    const cctx = combatCanvas.getContext("2d");
    let cw = 0;
    let ch = 0;

    const resizeCombat = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      cw = combatCanvas.clientWidth;
      ch = combatCanvas.clientHeight;
      combatCanvas.width = Math.max(1, Math.floor(cw * dpr));
      combatCanvas.height = Math.max(1, Math.floor(ch * dpr));
      cctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    window.addEventListener("resize", resizeCombat, { passive: true });
    resizeCombat();

    const drawCombat = (t) => {
      const time = t * 0.001;
      cctx.clearRect(0, 0, cw, ch);

      const cx = cw * 0.5;
      const cy = ch * 0.4;

      // Subtle tactical grid
      cctx.strokeStyle = "rgba(255, 255, 255, 0.04)";
      cctx.lineWidth = 1;
      for (let x = 32; x < cw; x += 48) {
        cctx.beginPath();
        cctx.moveTo(x, 0);
        cctx.lineTo(x, ch);
        cctx.stroke();
      }
      for (let y = 32; y < ch; y += 48) {
        cctx.beginPath();
        cctx.moveTo(0, y);
        cctx.lineTo(cw, y);
        cctx.stroke();
      }

      if (activeCombat === "parry") {
        const p = (time * 0.75) % 1;
        for (let i = 0; i < 3; i++) {
          const r = 24 + ((p + i * 0.33) % 1) * 110;
          const a = (1 - (r - 24) / 110) * 0.65;
          cctx.beginPath();
          cctx.arc(cx, cy, r, 0, Math.PI * 2);
          cctx.strokeStyle = `rgba(245, 158, 11, ${a})`;
          cctx.lineWidth = i === 0 ? 2.2 : 1.2;
          cctx.stroke();
        }
        // Crossed steel clash lines
        cctx.strokeStyle = "rgba(254, 243, 199, 0.85)";
        cctx.lineWidth = 2.4;
        cctx.beginPath();
        cctx.moveTo(cx - 56, cy + 36);
        cctx.lineTo(cx + 56, cy - 36);
        cctx.moveTo(cx - 42, cy - 42);
        cctx.lineTo(cx + 42, cy + 42);
        cctx.stroke();
      } else if (activeCombat === "impact") {
        const swing = (time * 0.9) % 1;
        cctx.save();
        cctx.translate(cx, cy);
        cctx.rotate(-0.35 + swing * 0.2);
        cctx.beginPath();
        cctx.arc(-20, 0, 92, -1.0, 1.0);
        cctx.strokeStyle = "rgba(220, 38, 38, 0.35)";
        cctx.lineWidth = 18;
        cctx.lineCap = "round";
        cctx.stroke();

        cctx.beginPath();
        cctx.arc(-20, 0, 92, -0.95, 0.95);
        cctx.strokeStyle = "#FCA5A5";
        cctx.lineWidth = 3;
        cctx.stroke();
        cctx.restore();
      } else {
        // Cooldown sync timeline arcs
        const nodes = [
          { label: "S1", x: cx - 105, fill: (time * 0.45) % 1 },
          { label: "S2", x: cx, fill: (time * 0.3 + 0.4) % 1 },
          { label: "ULT", x: cx + 105, fill: (time * 0.2 + 0.7) % 1 },
        ];
        for (const n of nodes) {
          cctx.beginPath();
          cctx.arc(n.x, cy, 34, 0, Math.PI * 2);
          cctx.strokeStyle = "rgba(255,255,255,0.1)";
          cctx.lineWidth = 4;
          cctx.stroke();

          cctx.beginPath();
          cctx.arc(n.x, cy, 34, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * n.fill);
          cctx.strokeStyle = n.label === "ULT" ? "#F59E0B" : "#EF4444";
          cctx.lineWidth = 4;
          cctx.lineCap = "round";
          cctx.stroke();

          cctx.fillStyle = "#F4F4F5";
          cctx.font = '600 12px "JetBrains Mono", monospace';
          cctx.textAlign = "center";
          cctx.textBaseline = "middle";
          cctx.fillText(n.label, n.x, cy);
        }
      }

      if (!reducedMotion) {
        requestAnimationFrame(drawCombat);
      }
    };

    if (reducedMotion) {
      drawCombat(1200);
    } else {
      requestAnimationFrame(drawCombat);
    }
  }

  /* 5. 9 Fighters Roster Switcher */
  const fighters = [
    {
      name: "Crimson Swordsman",
      role: "Cân bằng · Áp sát",
      weapon: "Katana",
      desc: "Kiếm khách chủ lực với nhịp chém dứt khoát, lướt áp sát nhanh và kiếm khí tầm trung chuẩn xác.",
      ultName: "Crimson Iaido",
      ultDesc: "Rút kiếm tức thì, phóng vệt kiếm khí đỏ rực xuyên qua đội hình đối thủ.",
      stats: [
        ["Tốc độ", 86],
        ["Sát thương", 84],
        ["Tầm đánh", 80],
        ["Phòng thủ", 76],
      ],
      emblem: '<svg width="72" height="72" viewBox="0 0 64 64" fill="none"><path d="M12 52L52 12" stroke="#EF4444" stroke-width="3.2" stroke-linecap="round"/><path d="M22 42L14 34" stroke="#F4F4F5" stroke-width="2.4" stroke-linecap="round"/><circle cx="48" cy="16" r="10" stroke="#F59E0B" stroke-opacity="0.45" stroke-width="1.5"/></svg>',
    },
    {
      name: "Azure Striker",
      role: "Tốc độ · Liên hoàn",
      weapon: "Nắm đấm khí",
      desc: "Ra đòn dồn dập ở cự ly gần, chuyên ép góc và nối chuỗi combo tốc độ cao không cho đối thủ kịp thở.",
      ultName: "Azure Overdrive",
      ultDesc: "Kích hoạt luồng khí xanh lam, tung loạt quyền cước siêu tốc kết liễu bằng cú đấm chấn động.",
      stats: [
        ["Tốc độ", 96],
        ["Sát thương", 78],
        ["Tầm đánh", 64],
        ["Phòng thủ", 72],
      ],
      emblem: '<svg width="72" height="72" viewBox="0 0 64 64" fill="none"><circle cx="32" cy="32" r="18" stroke="#38BDF8" stroke-width="2.5"/><path d="M20 34L30 24L38 32L46 22" stroke="#F4F4F5" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    },
    {
      name: "Shadow Shinobi",
      role: "Đột kích · Biến ảo",
      weapon: "Song đoản đao",
      desc: "Di chuyển lắt léo, thoắt ẩn thoắt hiện sau lưng đối thủ để cắt nhịp và trừng phạt mọi pha đánh hụt.",
      ultName: "Phantom Lotus",
      ultDesc: "Lao qua mục tiêu trong chớp mắt, để lại chuỗi vết chém bóng đêm nổ chậm.",
      stats: [
        ["Tốc độ", 98],
        ["Sát thương", 82],
        ["Tầm đánh", 68],
        ["Phòng thủ", 60],
      ],
      emblem: '<svg width="72" height="72" viewBox="0 0 64 64" fill="none"><path d="M16 48L44 20M20 16L48 44" stroke="#E4E4E7" stroke-width="2.6" stroke-linecap="round"/><circle cx="32" cy="32" r="5" fill="#EF4444"/></svg>',
    },
    {
      name: "Iron Titan",
      role: "Phá giáp · Chống chịu",
      weapon: "Trọng kiếm",
      desc: "Mỗi nhát vung kiếm mang sức nặng áp đảo, phá vỡ thế phòng thủ và đẩy lùi kẻ địch chỉ sau vài pha chạm trán.",
      ultName: "Earthshaker",
      ultDesc: "Nện trọng kiếm xuống sàn đấu, tạo sóng xung kích hất tung toàn bộ khu vực phía trước.",
      stats: [
        ["Tốc độ", 58],
        ["Sát thương", 96],
        ["Tầm đánh", 84],
        ["Phòng thủ", 95],
      ],
      emblem: '<svg width="72" height="72" viewBox="0 0 64 64" fill="none"><path d="M32 10L50 18V33C50 44 42 51 32 55C22 51 14 44 14 33V18L32 10Z" stroke="#F4F4F5" stroke-width="2.4"/><path d="M32 18V46" stroke="#EF4444" stroke-width="2.8" stroke-linecap="round"/></svg>',
    },
    {
      name: "Storm Lancer",
      role: "Kiểm soát · Tầm trung",
      weapon: "Trường thương",
      desc: "Giữ khoảng cách an toàn bằng những cú đâm tốc độ cao, chặn đứng mọi ý định lao vào áp sát.",
      ultName: "Tempest Pierce",
      ultDesc: "Xoay thương tụ lốc xoáy rồi đâm xuyên thẳng về phía trước với lực đẩy cực lớn.",
      stats: [
        ["Tốc độ", 84],
        ["Sát thương", 83],
        ["Tầm đánh", 96],
        ["Phòng thủ", 70],
      ],
      emblem: '<svg width="72" height="72" viewBox="0 0 64 64" fill="none"><path d="M12 52L46 18" stroke="#E4E4E7" stroke-width="2.5" stroke-linecap="round"/><polygon points="52,12 40,16 48,24" fill="#EF4444"/></svg>',
    },
    {
      name: "Blaze Ronin",
      role: "Bùng nổ · Diện rộng",
      weapon: "Hỏa đao",
      desc: "Càng đánh càng nóng máy, tạo vòng cung lửa quét rộng giúp ép sân và trừng phạt đối thủ đứng góc.",
      ultName: "Inferno Arc",
      ultDesc: "Chém vòng cung lửa bùng nổ, thiêu đốt mặt đất và hất văng mục tiêu lên không.",
      stats: [
        ["Tốc độ", 78],
        ["Sát thương", 94],
        ["Tầm đánh", 82],
        ["Phòng thủ", 74],
      ],
      emblem: '<svg width="72" height="72" viewBox="0 0 64 64" fill="none"><path d="M32 12C39 22 46 27 46 37C46 45 40 52 32 52C24 52 18 45 18 37C18 30 23 24 27 20C27 25 30 27 32 12Z" stroke="#F97316" stroke-width="2.5" stroke-linejoin="round"/></svg>',
    },
    {
      name: "Frost Archer",
      role: "Tầm xa · Giữ nhịp",
      weapon: "Băng cung",
      desc: "Kiểm soát toàn bộ chiều ngang sàn đấu bằng mũi tên băng, vừa cấu máu vừa làm chậm nhịp áp sát.",
      ultName: "Absolute Volley",
      ultDesc: "Bắn loạt tên băng xuyên không từ trên cao, khóa chặt hướng di chuyển của đối thủ.",
      stats: [
        ["Tốc độ", 80],
        ["Sát thương", 80],
        ["Tầm đánh", 98],
        ["Phòng thủ", 64],
      ],
      emblem: '<svg width="72" height="72" viewBox="0 0 64 64" fill="none"><path d="M22 14C36 22 36 42 22 50" stroke="#38BDF8" stroke-width="2.6" stroke-linecap="round"/><line x1="18" y1="32" x2="50" y2="32" stroke="#F4F4F5" stroke-width="2.4" stroke-linecap="round"/><path d="M44 26L50 32L44 38" stroke="#F4F4F5" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    },
    {
      name: "Thunder Monk",
      role: "Phản đòn · Khống chế",
      weapon: "Thiết côn",
      desc: "Lối đánh điềm tĩnh nhưng đầy đột biến, giỏi chặn đòn rồi xoay côn phản công khiến đối thủ mất thăng bằng.",
      ultName: "Skybreaker",
      ultDesc: "Bật cao tụ sét rồi giáng thẳng thiết côn xuống, tạo cột lôi điện chấn động sàn đấu.",
      stats: [
        ["Tốc độ", 82],
        ["Sát thương", 85],
        ["Tầm đánh", 86],
        ["Phòng thủ", 88],
      ],
      emblem: '<svg width="72" height="72" viewBox="0 0 64 64" fill="none"><path d="M35 12L21 34H32L29 52L43 30H32L35 12Z" stroke="#F59E0B" stroke-width="2.5" stroke-linejoin="round"/></svg>',
    },
    {
      name: "American Brawler",
      role: "Phá nhịp · Đẩy lùi",
      weapon: "Khiên & Gậy",
      desc: "Hổ báo và lì đòn, dùng khiên chắn áp lực rồi tung cú vung gậy tầm gần hất văng mọi đối thủ.",
      ultName: "Liberty Smash",
      ultDesc: "Lao khiên mở đường rồi giáng cú đập toàn lực làm rung chuyển cả đấu trường.",
      stats: [
        ["Tốc độ", 74],
        ["Sát thương", 90],
        ["Tầm đánh", 74],
        ["Phòng thủ", 92],
      ],
      emblem: '<svg width="72" height="72" viewBox="0 0 64 64" fill="none"><circle cx="32" cy="32" r="19" stroke="#EF4444" stroke-width="2.5"/><circle cx="32" cy="32" r="11" stroke="#F4F4F5" stroke-width="2"/><circle cx="32" cy="32" r="4" fill="#38BDF8"/></svg>',
    },
  ];

  const fighterTabs = document.getElementById("fighter-tabs");
  const renderFighter = (index) => {
    const f = fighters[index];
    if (!f) return;
    document.getElementById("fighter-role").textContent = f.role;
    document.getElementById("fighter-weapon").textContent = f.weapon;
    document.getElementById("fighter-name").textContent = f.name;
    document.getElementById("fighter-desc").textContent = f.desc;
    document.getElementById("fighter-ult-name").textContent = f.ultName;
    document.getElementById("fighter-ult-desc").textContent = f.ultDesc;
    document.getElementById("fighter-emblem").innerHTML = f.emblem;

    const statsEl = document.getElementById("fighter-stats");
    statsEl.textContent = "";
    f.stats.forEach(([label, val]) => {
      const row = document.createElement("div");
      row.className = "stat-row";
      const name = document.createElement("span");
      name.className = "stat-name";
      name.textContent = label;
      const track = document.createElement("div");
      track.className = "stat-track";
      const bar = document.createElement("div");
      bar.className = "stat-bar";
      bar.style.width = `${val}%`;
      track.appendChild(bar);
      const num = document.createElement("span");
      num.className = "stat-val";
      num.textContent = String(val);
      row.append(name, track, num);
      statsEl.appendChild(row);
    });

    fighterTabs.querySelectorAll(".fighter-pill").forEach((pill, i) => {
      const active = i === index;
      pill.classList.toggle("is-active", active);
      pill.setAttribute("aria-selected", String(active));
    });
  };

  if (fighterTabs) {
    fighters.forEach((f, idx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "fighter-pill";
      btn.setAttribute("role", "tab");
      btn.textContent = f.name;
      btn.addEventListener("click", () => renderFighter(idx));
      fighterTabs.appendChild(btn);
    });
    renderFighter(0);
  }

  /* 6. 5 Game Modes Switcher */
  const modesData = {
    arcade: {
      eyebrow: "5 TẦNG THỬ THÁCH",
      title: "Arcade Tower",
      desc: "Vượt qua 5 đối thủ mạnh dần theo từng tầng, đổi đấu trường liên tục từ Dojo, Cổ Tháp đến Hẻm Núi Dung Nham.",
      points: [
        "Hồi 45% máu sau mỗi tầng thắng để giữ nhịp leo tháp",
        "Trùm cuối sở hữu nhịp đánh rát và phản xạ cao hơn rõ rệt",
        "Lưu kỷ lục tầng cao nhất và bảng chấm hạng cuối trận",
      ],
      preview: `
        <div class="preview-header"><span>ARCADE TOWER</span><span class="preview-pill">STAGE 4 / 5</span></div>
        <div class="preview-rows">
          <div class="preview-row"><span>Tầng 5 · Trùm cuối (Lava Chasm)</span><span class="preview-mono">LOCKED</span></div>
          <div class="preview-row is-highlight"><span>Tầng 4 · Shadow Shinobi (Pagoda)</span><span class="preview-mono">ĐANG ĐẤU</span></div>
          <div class="preview-row"><span>Tầng 3 · Blaze Ronin (Dojo)</span><span class="preview-mono">HOÀN THÀNH</span></div>
        </div>`,
    },
    survival: {
      eyebrow: "SINH TỒN KHÔNG HỒI KẾT",
      title: "Endless Survival",
      desc: "Đối đầu từng đợt kẻ địch liên tiếp với lượng máu và độ khó tăng dần. Càng trụ sâu, áp lực càng căng.",
      points: [
        "Tự động hồi 32% máu giữa mỗi đợt để tối ưu chiến thuật",
        "Thống kê đầy đủ sát thương, chuỗi combo và số pha Perfect Parry",
        "Chấm hạng S / A / B / C và lưu kỷ lục cá nhân",
      ],
      preview: `
        <div class="preview-header"><span>ENDLESS SURVIVAL</span><span class="preview-pill">WAVE 11</span></div>
        <div class="preview-rows">
          <div class="preview-row is-highlight"><span>Xếp hạng trận đấu</span><span class="preview-rank">S</span></div>
          <div class="preview-row"><span>Chuỗi combo cao nhất</span><span class="preview-mono">14 HITS</span></div>
          <div class="preview-row"><span>Perfect Parry</span><span class="preview-mono">9 LẦN</span></div>
        </div>`,
    },
    bo3: {
      eyebrow: "ĐẤU HIỆP CHÍNH THỨC",
      title: "1v1 BO3",
      desc: "Chọn nhanh thể thức 1 hiệp hoặc chạm 2 thắng (Best of 3) với chấm hiệp gọn gàng ngay góc màn hình.",
      points: [
        "Chuyển hiệp mượt mà, không che khuất tầm nhìn trận đấu",
        "Đủ 4 mức độ khó để làm nóng tay hoặc thử sức căng não",
        "Tự do chọn cả 9 võ sĩ và 3 đấu trường",
      ],
      preview: `
        <div class="preview-header"><span>1V1 · BEST OF 3</span><span class="preview-pill">HIỆP 3</span></div>
        <div class="preview-rows">
          <div class="preview-row is-highlight"><span>CRIMSON SWORDSMAN</span><span class="preview-mono">● ○</span></div>
          <div class="preview-row"><span>IRON TITAN</span><span class="preview-mono">● ○</span></div>
          <div class="preview-row"><span>Hiệp quyết định</span><span class="preview-mono">99s</span></div>
        </div>`,
    },
    pvp: {
      eyebrow: "SO TÀI TRỰC TUYẾN",
      title: "Online PvP",
      desc: "Tạo phòng bằng mã 4 ký tự rồi gửi ngay cho bạn bè. Vào là chiến trực tiếp, không cần thủ tục rườm rà.",
      points: [
        "Tạo phòng hoặc nhập mã tham gia trong vài giây",
        "Chơi mượt giữa máy tính và điện thoại",
        "Đấu công bằng, giữ trọn cảm giác đòn và nhịp phản công",
      ],
      preview: `
        <div class="preview-header"><span>ONLINE ROOM</span><span class="preview-pill">SẴN SÀNG</span></div>
        <div class="preview-rows">
          <div class="preview-row is-highlight"><span>Mã phòng</span><span class="preview-mono">CR-84</span></div>
          <div class="preview-row"><span>Người chơi 1 · Chủ phòng</span><span class="preview-mono">ĐÃ CHỌN</span></div>
          <div class="preview-row"><span>Người chơi 2 · Khách</span><span class="preview-mono">ĐÃ VÀO</span></div>
        </div>`,
    },
    training: {
      eyebrow: "PHÒNG TẬP CHUYÊN SÂU",
      title: "Training",
      desc: "Thử nghiệm combo, đổi võ sĩ ngay trên sàn và luyện phản xạ Perfect Parry với bảng công cụ gọn gàng ở cạnh trên.",
      points: [
        "Đổi nhanh võ sĩ và hồi đầy máu, năng lượng tức thì",
        "Chuyển trạng thái mục tiêu đứng yên, phòng thủ hoặc phản công",
        "Phù hợp để làm quen nhịp kỹ năng trước khi vào trận thật",
      ],
      preview: `
        <div class="preview-header"><span>TRAINING LAB</span><span class="preview-pill">TỰ DO</span></div>
        <div class="preview-rows">
          <div class="preview-row is-highlight"><span>Hồi máu &amp; Năng lượng</span><span class="preview-mono">TỨC THÌ</span></div>
          <div class="preview-row"><span>Đổi võ sĩ trực tiếp</span><span class="preview-mono">9 VÕ SĨ</span></div>
          <div class="preview-row"><span>Chế độ mục tiêu</span><span class="preview-mono">ĐỨNG YÊN / ĐÁNH LẠI</span></div>
        </div>`,
    },
  };

  const modeTabs = document.querySelectorAll(".mode-tab");
  const renderMode = (key) => {
    const m = modesData[key];
    if (!m) return;
    document.getElementById("mode-eyebrow").textContent = m.eyebrow;
    document.getElementById("mode-title").textContent = m.title;
    document.getElementById("mode-desc").textContent = m.desc;
    document.getElementById("mode-points").innerHTML = m.points.map((p) => `<li>${p}</li>`).join("");
    document.getElementById("mode-preview").innerHTML = m.preview;

    modeTabs.forEach((tab) => {
      const active = tab.dataset.mode === key;
      tab.classList.toggle("is-active", active);
      tab.setAttribute("aria-selected", String(active));
    });
  };

  modeTabs.forEach((tab) => {
    tab.addEventListener("click", () => renderMode(tab.dataset.mode));
  });
  renderMode("arcade");
})();
