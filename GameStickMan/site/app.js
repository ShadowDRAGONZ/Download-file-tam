(() => {
  "use strict";

  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* 1. Sticky header scroll state + Mobile Nav Drawer */
  const header = document.getElementById("site-header");
  const syncHeader = () => {
    if (!header) return;
    header.classList.toggle("is-scrolled", window.scrollY > 18);
  };
  window.addEventListener("scroll", syncHeader, { passive: true });
  syncHeader();

  const menuToggle = document.getElementById("menu-toggle");
  const mobileNav = document.getElementById("mobile-nav");
  if (menuToggle && mobileNav) {
    const closeMenu = () => {
      mobileNav.hidden = true;
      menuToggle.setAttribute("aria-expanded", "false");
    };
    menuToggle.addEventListener("click", () => {
      const opening = mobileNav.hidden;
      mobileNav.hidden = !opening;
      menuToggle.setAttribute("aria-expanded", String(opening));
    });
    mobileNav.querySelectorAll("a").forEach((link) => {
      link.addEventListener("click", closeMenu);
    });
    window.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !mobileNav.hidden) closeMenu();
    });
  }

  /* 2. Live Version & APK Release Sync (strict textContent only — zero innerHTML) */
  const formatMb = (bytes) => {
    if (typeof bytes !== "number" || !Number.isFinite(bytes) || bytes <= 0) return "";
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  };

  const formatViDate = (iso) => {
    if (!iso || typeof iso !== "string") return "";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    return d.toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric" });
  };

  const setText = (id, value) => {
    const el = document.getElementById(id);
    if (el && typeof value === "string" && value.trim()) el.textContent = value;
  };

  const syncLiveReleaseInfo = async () => {
    let liveVer = "2.6.0";

    try {
      const res = await fetch("https://crimson-edge.pages.dev/ota-manifest.json", {
        cache: "no-store",
        mode: "cors",
      });
      if (res.ok) {
        const data = await res.json();
        if (data && typeof data.version === "string" && /^[\d.]+$/.test(data.version)) {
          liveVer = data.version;
          const vLabel = `v${liveVer}`;
          const otaSize = formatMb(data.sizeBytes);
          const buildDate = formatViDate(data.buildTime);

          setText("live-version-badge", `BẢN CẬP NHẬT ${vLabel}`);
          setText("metric-live-version", vLabel);
          setText("web-version-pill", `Web · ${vLabel}`);
          setText("ota-version-tag", `Bản phát hành mới nhất · ${vLabel}`);
          if (otaSize || buildDate) {
            setText(
              "ota-build-meta",
              [otaSize ? `Gói OTA ${otaSize}` : "", buildDate ? `Cập nhật ${buildDate}` : ""]
                .filter(Boolean)
                .join(" · ")
            );
          }
          if (typeof data.notes === "string" && data.notes.trim()) {
            setText("ota-release-notes", data.notes.trim());
          }
        }
      }
    } catch {
      // Fallback defaults already rendered in HTML
    }

    try {
      const res = await fetch(
        "https://api.github.com/repos/ShadowDRAGONZ/Download-file-tam/releases/tags/android-latest",
        { headers: { Accept: "application/vnd.github+json" } }
      );
      if (res.ok) {
        const rel = await res.json();
        const titleVerMatch =
          typeof rel.name === "string" ? rel.name.match(/v(\d+\.\d+\.\d+)/i) : null;
        const apkVer = titleVerMatch ? `v${titleVerMatch[1]}` : `v${liveVer}`;
        const assets = Array.isArray(rel.assets) ? rel.assets : [];
        const apk = assets.find((a) => typeof a.name === "string" && a.name.endsWith(".apk")) || assets[0];
        const apkSize = apk ? formatMb(apk.size) : "";
        const apkDate = apk ? formatViDate(apk.updated_at) : "";

        setText("nav-apk-label", `APK ${apkVer}`);
        setText("mobile-apk-label", `Tải Android ${apkVer}`);
        setText("hero-apk-label", `Tải Android ${apkVer}`);
        if (apkSize) setText("hero-apk-size", apkSize);
        setText(
          "apk-version-pill",
          [`APK · ${apkVer}`, apkSize].filter(Boolean).join(" · ")
        );
        setText(
          "download-apk-label",
          apkSize ? `Tải APK ${apkVer} (${apkSize})` : `Tải APK ${apkVer}`
        );
        if (apkDate) {
          setText("apk-updated-meta", `Build APK mới nhất ngày ${apkDate} · Hỗ trợ OTA tự cập nhật`);
        }
      }
    } catch {
      // Fallback defaults already rendered in HTML
    }
  };

  syncLiveReleaseInfo();

  /* 3. Subtle Hero Ember Overlay (pauses on hidden tab or reduced motion) */
  const heroCanvas = document.getElementById("hero-canvas");
  if (heroCanvas && !reducedMotion) {
    const ctx = heroCanvas.getContext("2d");
    let w = 0;
    let h = 0;
    let rafId = 0;

    const embers = Array.from({ length: 28 }, (_, i) => ({
      x: Math.random(),
      y: Math.random(),
      r: 0.9 + Math.random() * 1.9,
      vx: -0.00014 - Math.random() * 0.00024,
      vy: -0.00022 - Math.random() * 0.00038,
      alpha: 0.2 + Math.random() * 0.5,
      phase: i * 0.8,
      warm: i % 3 === 0,
    }));

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = heroCanvas.clientWidth;
      h = heroCanvas.clientHeight;
      heroCanvas.width = Math.max(1, Math.floor(w * dpr));
      heroCanvas.height = Math.max(1, Math.floor(h * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const draw = (now) => {
      ctx.clearRect(0, 0, w, h);
      for (const e of embers) {
        e.x += e.vx + Math.sin(now * 0.001 + e.phase) * 0.00008;
        e.y += e.vy;
        if (e.y < -0.04) {
          e.y = 1.04;
          e.x = Math.random();
        }
        if (e.x < -0.04) e.x = 1.04;
        const flicker = 0.72 + 0.28 * Math.sin(now * 0.003 + e.phase);
        ctx.fillStyle = e.warm
          ? `rgba(245, 158, 11, ${(e.alpha * flicker).toFixed(3)})`
          : `rgba(239, 68, 68, ${(e.alpha * flicker).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(e.x * w, e.y * h, e.r, 0, Math.PI * 2);
        ctx.fill();
      }
      rafId = requestAnimationFrame(draw);
    };

    resize();
    window.addEventListener("resize", resize, { passive: true });
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) {
        cancelAnimationFrame(rafId);
      } else {
        rafId = requestAnimationFrame(draw);
      }
    });
    rafId = requestAnimationFrame(draw);
  }

  /* 4. Real In-Game Combat & Ult Cinema Switcher */
  const showcaseData = {
    wallpin: {
      src: "./assets/hero-wallpin.webp",
      alt: "Cảnh Crimson Wall-Pin Execution trong CRIMSON EDGE",
      badge: "WALL-PIN EXECUTION · 15.0s",
      detail: "200 DMG · Hồi chiêu 10s · Lửa 4 lớp & 8 Foley",
    },
    bloodmoon: {
      src: "./assets/ult-bloodmoon.webp",
      alt: "Cắt cảnh Painterly Blood Moon trong CRIMSON EDGE",
      badge: "BLOOD MOON AWAKENING",
      detail: "Thức tỉnh Huyết Nguyệt · Mở khóa bộ chiêu Ult nâng cấp",
    },
    quartet: {
      src: "./assets/ult-quartet.webp",
      alt: "Tuyệt kỹ Phantom Quartet 4 phân thân trong CRIMSON EDGE",
      badge: "PHANTOM QUARTET · 4 PHÂN THÂN",
      detail: "Không kích đồng loạt · Phá thế giữ thủ & ép góc",
    },
  };

  const showcaseCards = document.querySelectorAll(".combat-card[data-showcase]");
  const showcaseImg = document.getElementById("showcase-img");
  showcaseCards.forEach((card) => {
    card.addEventListener("click", () => {
      const key = card.getAttribute("data-showcase");
      const item = showcaseData[key];
      if (!item || !showcaseImg) return;
      showcaseImg.src = item.src;
      showcaseImg.alt = item.alt;
      setText("showcase-badge", item.badge);
      setText("showcase-detail", item.detail);
      showcaseCards.forEach((btn) => {
        const active = btn === card;
        btn.classList.toggle("is-active", active);
        btn.setAttribute("aria-selected", String(active));
      });
    });
  });

  /* 5. 9 Fighters Roster Switcher (Synced with v2.6.0 Crimson Rework) */
  const fighters = [
    {
      name: "Crimson Swordsman",
      role: "Cân bằng · Thức tỉnh",
      weapon: "Katana",
      desc: "Kiếm khách chủ lực vừa được làm lại toàn diện: bổ sung Heavenly Impale trên không, cắt cảnh Blood Moon vẽ tay, 4 phân thân Phantom Quartet và Wall-Pin Execution 15s.",
      ultName: "Blood Moon · Wall-Pin Execution (15s)",
      ultDesc: "Phóng kiếm ghim mục tiêu vào tường, giật kiếm làm chậm thời gian rồi chém vòng cung lửa 220° gây 200 sát thương.",
      stats: [
        ["Tốc độ", 88],
        ["Sát thương", 90],
        ["Tầm đánh", 84],
        ["Phòng thủ", 78],
      ],
      emblem: '<svg width="72" height="72" viewBox="0 0 64 64" fill="none"><path d="M12 52L52 12" stroke="#EF4444" stroke-width="3.2" stroke-linecap="round"/><path d="M22 42L14 34" stroke="#F4F4F5" stroke-width="2.4" stroke-linecap="round"/><circle cx="48" cy="16" r="10" stroke="#F59E0B" stroke-opacity="0.55" stroke-width="1.6"/></svg>',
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
      desc: "Càng đánh càng nóng máy, tạo vòng cung lửa hữu cơ quét rộng giúp ép sân và trừng phạt đối thủ đứng góc.",
      ultName: "Inferno Arc",
      ultDesc: "Chém vòng cung lửa bùng nổ, thiêu đốt mặt đất bằng cột dung nham đẩy nhiệt và hất văng mục tiêu.",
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
      desc: "Lối đánh điềm tĩnh nhưng đầy đột biến, giỏi chặn đòn rồi xoay côn tung sét phân nhánh 30Hz phản công.",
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
    setText("fighter-role", f.role);
    setText("fighter-weapon", f.weapon);
    setText("fighter-name", f.name);
    setText("fighter-desc", f.desc);
    setText("fighter-ult-name", f.ultName);
    setText("fighter-ult-desc", f.ultDesc);

    const emblemEl = document.getElementById("fighter-emblem");
    if (emblemEl) emblemEl.innerHTML = f.emblem;

    const statsEl = document.getElementById("fighter-stats");
    if (statsEl) {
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
    }

    if (fighterTabs) {
      fighterTabs.querySelectorAll(".fighter-pill").forEach((pill, i) => {
        const active = i === index;
        pill.classList.toggle("is-active", active);
        pill.setAttribute("aria-selected", String(active));
      });
    }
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
      headerLeft: "ARCADE TOWER",
      headerPill: "STAGE 4 / 5",
      rows: [
        ["Tầng 5 · Trùm cuối (Lava Chasm)", "LOCKED", false],
        ["Tầng 4 · Shadow Shinobi (Pagoda)", "ĐANG ĐẤU", true],
        ["Tầng 3 · Blaze Ronin (Dojo)", "HOÀN THÀNH", false],
      ],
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
      headerLeft: "ENDLESS SURVIVAL",
      headerPill: "WAVE 11",
      rows: [
        ["Xếp hạng trận đấu", "S", true, true],
        ["Chuỗi combo cao nhất", "14 HITS", false],
        ["Perfect Parry", "9 LẦN", false],
      ],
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
      headerLeft: "1V1 · BEST OF 3",
      headerPill: "HIỆP 3",
      rows: [
        ["CRIMSON SWORDSMAN", "● ○", true],
        ["IRON TITAN", "● ○", false],
        ["Hiệp quyết định", "99s", false],
      ],
    },
    pvp: {
      eyebrow: "SO TÀI TRỰC TUYẾN",
      title: "Online PvP",
      desc: "Tạo phòng bằng mã 4 ký tự rồi gửi ngay cho bạn bè. Vào là chiến trực tiếp, không cần thủ tục rườm rà.",
      points: [
        "Tạo phòng hoặc nhập mã tham gia trong vài giây",
        "Chơi mượt giữa máy tính và điện thoại qua WebSocket",
        "Đấu công bằng, giữ trọn cảm giác đòn và nhịp phản công",
      ],
      headerLeft: "ONLINE ROOM",
      headerPill: "SẴN SÀNG",
      rows: [
        ["Mã phòng", "CR-84", true],
        ["Người chơi 1 · Chủ phòng", "ĐÃ CHỌN", false],
        ["Người chơi 2 · Khách", "ĐÃ VÀO", false],
      ],
    },
    training: {
      eyebrow: "PHÒNG TẬP CHUYÊN SÂU",
      title: "Training",
      desc: "Tự do tập combo, thử toàn bộ kỹ năng, nạp đầy thanh Ult tức thì và luyện canh chuẩn cửa sổ Perfect Parry.",
      points: [
        "Tự hồi máu & hồi chiêu nhanh để luyện chuỗi liên tục",
        "Chuyển đổi ngay chế độ đứng yên, chặn đòn hoặc phản công",
        "Thử nghiệm chiêu cuối 15s và mọi cơ chế VFX / Foley mới",
      ],
      headerLeft: "TRAINING DOJO",
      headerPill: "FREE LAB",
      rows: [
        ["Thanh tuyệt kỹ", "AUTO 100%", true],
        ["Hành vi mục tiêu", "CHẶN / PHẢN ĐÒN", false],
        ["Hồi chiêu kỹ năng", "TỨC THÌ", false],
      ],
    },
  };

  const modeTabs = document.querySelectorAll(".mode-tab[data-mode]");
  const renderMode = (key) => {
    const m = modesData[key];
    if (!m) return;
    setText("mode-eyebrow", m.eyebrow);
    setText("mode-title", m.title);
    setText("mode-desc", m.desc);

    const pointsEl = document.getElementById("mode-points");
    if (pointsEl) {
      pointsEl.textContent = "";
      m.points.forEach((pt) => {
        const li = document.createElement("li");
        li.textContent = pt;
        pointsEl.appendChild(li);
      });
    }

    const previewEl = document.getElementById("mode-preview");
    if (previewEl) {
      previewEl.textContent = "";
      const head = document.createElement("div");
      head.className = "preview-header";
      const left = document.createElement("span");
      left.textContent = m.headerLeft;
      const pill = document.createElement("span");
      pill.className = "preview-pill";
      pill.textContent = m.headerPill;
      head.append(left, pill);

      const rowsWrap = document.createElement("div");
      rowsWrap.className = "preview-rows";
      m.rows.forEach(([label, val, highlight, isRank]) => {
        const row = document.createElement("div");
        row.className = highlight ? "preview-row is-highlight" : "preview-row";
        const l = document.createElement("span");
        l.textContent = label;
        const v = document.createElement("span");
        v.className = isRank ? "preview-rank" : "preview-mono";
        v.textContent = val;
        row.append(l, v);
        rowsWrap.appendChild(row);
      });

      previewEl.append(head, rowsWrap);
    }

    modeTabs.forEach((tab) => {
      const active = tab.getAttribute("data-mode") === key;
      tab.classList.toggle("is-active", active);
      tab.setAttribute("aria-selected", String(active));
    });
  };

  modeTabs.forEach((tab) => {
    tab.addEventListener("click", () => renderMode(tab.getAttribute("data-mode")));
  });
  renderMode("arcade");
})();
