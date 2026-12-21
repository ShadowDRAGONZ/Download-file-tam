(() => {
  'use strict';

  // 1. Interactive Mode Switcher
  const MODES = {
    arcade: {
      kicker: 'GÓI 5 · LEO THÁP 5 TẦNG',
      title: 'Arcade Tower — Đấm thông 5 tầng, đổi map liên tục',
      desc: 'Đụng độ lần lượt 5 võ sĩ khác nhau với độ khó tăng dần từ tầng 3 trở đi. Qua mỗi tầng game tự xoay vòng 3 đấu trường Dojo → Pagoda → Lava và hồi lại 45% máu cho mày giữ nhịp đánh tới trùm cuối.',
      specs: [
        { label: 'Lộ trình', val: '5 Tầng leo cấp' },
        { label: 'Hồi phục', val: '+45% HP / tầng' },
        { label: 'Lưu kỷ lục', val: 'Tầng cao nhất & số lần phá đảo' },
      ],
    },
    survival: {
      kicker: 'GÓI 5 · SINH TỒN VÔ TẬN',
      title: 'Endless Survival — Một mạng trụ càng lâu càng gắt',
      desc: 'Đối thủ ra nối tiếp không nghỉ ngay sau mỗi pha K.O., máu và độ rát của bot tăng dần theo từng wave. Hạ xong mỗi wave mày được hồi 32% máu để cầm cự — trụ được tới đâu chấm hạng tới đó.',
      specs: [
        { label: 'Nhịp trận', val: 'Nối wave tự động' },
        { label: 'Hồi phục', val: '+32% HP / wave' },
        { label: 'Thử thách', val: 'Tăng HP & AI mỗi wave' },
      ],
    },
    bot: {
      kicker: 'ĐẤU MÁY TÙY CHỈNH',
      title: '1v1 Bot — Đánh nhanh BO1 hoặc phân thắng bại BO3',
      desc: 'Tự chọn đối thủ, tự chỉnh độ khó Normal hay Aggressive, và bật thể thức Best-of-3 có chấm điểm hiệp đấu gọn gàng trên góc màn hình. Rảnh tay 2 phút mở lên làm kèo giải trí rất vừa miệng.',
      specs: [
        { label: 'Thể thức', val: 'BO1 hoặc BO3' },
        { label: 'Độ khó AI', val: 'Normal / Aggressive' },
        { label: 'Chấm hạng', val: 'Rank S · A · B · C' },
      ],
    },
    pvp: {
      kicker: 'THỜI GIAN THỰC · WEBSOCKET',
      title: 'Online PvP — Tạo phòng 4 ký tự rủ bạn vào solo',
      desc: 'Chạy qua Cloudflare Worker riêng độ trễ thấp. Tạo phòng lấy mã gửi qua tin nhắn là chiến hữu vào so kèo ngay trên trình duyệt hoặc điện thoại, không cần tạo tài khoản rườm rà.',
      specs: [
        { label: 'Kết nối', val: 'Cloudflare Edge WS' },
        { label: 'Ghép trận', val: 'Mã phòng / Quick Match' },
        { label: 'Tài khoản', val: 'Không cần đăng ký' },
      ],
    },
    training: {
      kicker: 'PHÒNG TẬP COMBO',
      title: 'Training Lab — Mở bảng Admin test mọi đòn và hitbox',
      desc: 'Bật hiển thị hitbox, chỉnh tốc độ chậm 0.25x để soi frame ra đòn, tắt hồi chiêu hoặc cho hình nộm tự đỡ để tập căn nhịp Perfect Parry 140ms cho thật chắc tay.',
      specs: [
        { label: 'Tốc độ', val: '0.25x · 0.5x · 1x · 2x' },
        { label: 'Công cụ', val: 'Hitbox & No-Cooldown' },
        { label: 'Hình nộm', val: 'Đứng yên / Tự đỡ / Đánh lại' },
      ],
    },
  };

  const tabBtns = Array.from(document.querySelectorAll('.mode-tab'));
  const kickerEl = document.getElementById('mode-kicker');
  const titleEl = document.getElementById('mode-title');
  const descEl = document.getElementById('mode-desc');
  const specsEl = document.getElementById('mode-specs');

  function renderMode(key) {
    const data = MODES[key] || MODES.arcade;
    tabBtns.forEach((btn) => {
      const active = btn.getAttribute('data-mode') === key;
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
    });
    if (kickerEl) kickerEl.textContent = data.kicker;
    if (titleEl) titleEl.textContent = data.title;
    if (descEl) descEl.textContent = data.desc;
    if (specsEl) {
      specsEl.replaceChildren();
      data.specs.forEach((item) => {
        const box = document.createElement('div');
        const lbl = document.createElement('div');
        lbl.className = 'spec-label';
        lbl.textContent = item.label;
        const val = document.createElement('div');
        val.className = 'spec-val';
        val.textContent = item.val;
        box.appendChild(lbl);
        box.appendChild(val);
        specsEl.appendChild(box);
      });
    }
  }

  tabBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      renderMode(btn.getAttribute('data-mode') || 'arcade');
    });
  });
  renderMode('arcade');

  // 2. Hero Real-Time 60fps Canvas 2D Stickman Duel Vignette
  const canvas = document.getElementById('hero-duel-canvas');
  const pauseBtn = document.getElementById('pause-motion-btn');
  const telemetryEl = document.getElementById('arena-telemetry');

  if (canvas && canvas.getContext) {
    const ctx = canvas.getContext('2d');
    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let paused = prefersReduced;
    let t = 0.65;
    let lastTs = 0;

    function updatePauseLabel() {
      if (!pauseBtn) return;
      pauseBtn.setAttribute('aria-pressed', paused ? 'true' : 'false');
      pauseBtn.textContent = paused ? 'Chạy tiếp' : 'Tạm dừng';
    }
    updatePauseLabel();

    if (pauseBtn) {
      pauseBtn.addEventListener('click', () => {
        paused = !paused;
        updatePauseLabel();
      });
    }

    function drawStickman(x, y, facing, accent, swing) {
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(facing, 1);

      // Shadow
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      ctx.beginPath();
      ctx.ellipse(0, 62, 26, 6, 0, 0, Math.PI * 2);
      ctx.fill();

      // Scarf trail
      ctx.strokeStyle = accent;
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-4, -18);
      ctx.quadraticCurveTo(-24, -14 + Math.sin(t * 7) * 5, -42, -6 + Math.cos(t * 6) * 6);
      ctx.stroke();

      // Body & Limbs
      ctx.strokeStyle = '#f8fafc';
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      // Head
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(2, -34, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Headband
      ctx.strokeStyle = accent;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-8, -36);
      ctx.lineTo(12, -36);
      ctx.stroke();

      // Torso
      ctx.strokeStyle = '#f8fafc';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(0, -22);
      ctx.lineTo(-4, 16);
      ctx.stroke();

      // Legs
      ctx.beginPath();
      ctx.moveTo(-4, 16);
      ctx.lineTo(18, 40);
      ctx.lineTo(24, 60);
      ctx.moveTo(-4, 16);
      ctx.lineTo(-22, 38);
      ctx.lineTo(-28, 60);
      ctx.stroke();

      // Sword Arm
      const armAngle = -0.35 + swing * 1.15;
      const handX = 4 + Math.cos(armAngle) * 30;
      const handY = -12 + Math.sin(armAngle) * 30;
      ctx.beginPath();
      ctx.moveTo(0, -14);
      ctx.lineTo(handX, handY);
      ctx.stroke();

      // Curved Katana
      const bladeAngle = armAngle - 0.18;
      const tipX = handX + Math.cos(bladeAngle) * 76;
      const tipY = handY + Math.sin(bladeAngle) * 76;
      const midX = (handX + tipX) * 0.5 - Math.sin(bladeAngle) * 7;
      const midY = (handY + tipY) * 0.5 + Math.cos(bladeAngle) * 7;

      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(handX, handY);
      ctx.quadraticCurveTo(midX, midY, tipX, tipY);
      ctx.stroke();

      // Crimson edge glow
      ctx.strokeStyle = accent;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(handX, handY);
      ctx.quadraticCurveTo(midX, midY, tipX, tipY);
      ctx.stroke();

      ctx.restore();
    }

    function drawFrame() {
      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      // Subtle dojo architecture backdrop
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, '#0a0c12');
      grad.addColorStop(0.72, '#111420');
      grad.addColorStop(1, '#07080d');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      // Arena moon / horizon pillar accents
      ctx.fillStyle = 'rgba(225, 29, 72, 0.14)';
      ctx.beginPath();
      ctx.arc(w * 0.5, h * 0.36, 78, 0, Math.PI * 2);
      ctx.fill();

      // Floor line
      const floorY = h * 0.78;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(32, floorY);
      ctx.lineTo(w - 32, floorY);
      ctx.stroke();

      // Clash cycle (3.2s smooth loop)
      const cycle = (t % 3.2) / 3.2;
      const dash = Math.sin(cycle * Math.PI);
      const clashIntensity = Math.max(0, 1 - Math.abs(cycle - 0.5) * 9);

      const leftX = w * 0.31 + dash * 56;
      const rightX = w * 0.69 - dash * 56;
      const swing = Math.sin(cycle * Math.PI * 2) * 0.55;

      // Crimson slash ribbon
      if (cycle > 0.32 && cycle < 0.72) {
        ctx.save();
        ctx.strokeStyle = `rgba(255, 42, 75, ${0.22 + clashIntensity * 0.6})`;
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.arc(w * 0.5, floorY - 68, 72, -Math.PI * 0.75, Math.PI * 0.15);
        ctx.stroke();
        ctx.restore();
      }

      drawStickman(leftX, floorY - 60, 1, '#ff2a4b', swing);
      drawStickman(rightX, floorY - 60, -1, '#38bdf8', -swing * 0.85);

      // Perfect Parry golden ring at clash peak
      if (clashIntensity > 0.05) {
        const radius = 14 + (1 - clashIntensity) * 92;
        ctx.save();
        ctx.strokeStyle = `rgba(251, 191, 36, ${clashIntensity * 0.9})`;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(w * 0.5, floorY - 68, radius, 0, Math.PI * 2);
        ctx.stroke();

        // Sparks
        for (let i = 0; i < 8; i += 1) {
          const a = (i / 8) * Math.PI * 2 + t * 2;
          const r1 = 10 + (1 - clashIntensity) * 35;
          const r2 = r1 + 16;
          ctx.strokeStyle = i % 2 === 0 ? '#fef08a' : '#ff2a4b';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(w * 0.5 + Math.cos(a) * r1, floorY - 68 + Math.sin(a) * r1);
          ctx.lineTo(w * 0.5 + Math.cos(a) * r2, floorY - 68 + Math.sin(a) * r2);
          ctx.stroke();
        }
        ctx.restore();
      }

      if (telemetryEl) {
        telemetryEl.textContent =
          clashIntensity > 0.25
            ? 'PERFECT PARRY · 140ms · HIT-STOP ACTIVE'
            : '60Hz FIXED STEP · CRIMSON vs AZURE';
      }
    }

    function loop(ts) {
      if (!lastTs) lastTs = ts;
      const dt = Math.min(0.05, (ts - lastTs) / 1000);
      lastTs = ts;
      if (!paused) {
        t += dt;
      }
      drawFrame();
      window.requestAnimationFrame(loop);
    }

    drawFrame();
    window.requestAnimationFrame(loop);
  }
})();
