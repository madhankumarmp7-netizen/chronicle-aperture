(function () {
  "use strict";

  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");

  const W = 960;
  const H = 540;
  const STORAGE_KEY = "chronicle_aperture_best_v1";

  const STATE_TITLE = "title";
  const STATE_PLAY = "play";
  const STATE_PAUSED = "paused";
  const STATE_GAMEOVER = "gameover";

  let state = STATE_TITLE;
  let lastTime = 0;
  let time = 0;

  let score = 0;
  let bestScore = Number(localStorage.getItem(STORAGE_KEY) || 0);
  let combo = 0;
  let comboTimer = 0;
  let integrity = 3;
  let maxIntegrity = 3;
  let timeLeft = 60;
  let focus = 1; // 0..1
  let wave = 1;
  let capturedCount = 0;

  let flashAlpha = 0;
  let shakeTime = 0;
  let shakeMag = 0;

  const aperture = {
    x: W / 2,
    y: H / 2,
    radius: 68,
    baseRadius: 68,
    speed: 440,
    shutterAnim: 0, // 1 -> 0
    cooldown: 0,
    cooldownMax: 0.28,
    slowMo: false
  };

  const keys = Object.create(null);
  let mouseActive = false;
  let pointerDownRight = false;

  const entities = [];
  const particles = [];
  const floatingTexts = [];
  const motes = [];
  const snapshots = [];

  let spawnTimer = 0;

  // Ambient background motes
  for (let i = 0; i < 42; i++) {
    motes.push({
      x: Math.random() * W,
      y: Math.random() * H,
      r: 1 + Math.random() * 2.2,
      vx: (Math.random() - 0.5) * 14,
      vy: (Math.random() - 0.5) * 10 - 4,
      alpha: 0.12 + Math.random() * 0.28
    });
  }

  function clamp(v, min, max) {
    return v < min ? min : v > max ? max : v;
  }

  function dist(ax, ay, bx, by) {
    const dx = ax - bx;
    const dy = ay - by;
    return Math.hypot(dx, dy);
  }

  function resetGame() {
    score = 0;
    combo = 0;
    comboTimer = 0;
    integrity = maxIntegrity;
    timeLeft = 60;
    focus = 1;
    wave = 1;
    capturedCount = 0;
    flashAlpha = 0;
    shakeTime = 0;
    shakeMag = 0;

    aperture.x = W / 2;
    aperture.y = H / 2;
    aperture.radius = aperture.baseRadius;
    aperture.shutterAnim = 0;
    aperture.cooldown = 0;
    aperture.slowMo = false;

    entities.length = 0;
    particles.length = 0;
    floatingTexts.length = 0;
    snapshots.length = 0;
    spawnTimer = 0.25;

    for (let i = 0; i < 5; i++) {
      spawnEntity("shard");
    }
    spawnEntity("echo");
    spawnEntity("glitch");

    state = STATE_PLAY;
  }

  function spawnEntity(forcedType) {
    const r = Math.random();
    let type = forcedType;
    if (!type) {
      const glitchChance = Math.min(0.32, 0.16 + (wave - 1) * 0.03);
      if (r < glitchChance) type = "glitch";
      else if (r < glitchChance + 0.2) type = "echo";
      else type = "shard";
    }

    const margin = 48;
    const edge = Math.floor(Math.random() * 4);
    let x = margin + Math.random() * (W - margin * 2);
    let y = margin + Math.random() * (H - margin * 2);

    if (entities.length > 3) {
      if (edge === 0) { x = -20; y = margin + Math.random() * (H - margin * 2); }
      else if (edge === 1) { x = W + 20; y = margin + Math.random() * (H - margin * 2); }
      else if (edge === 2) { x = margin + Math.random() * (W - margin * 2); y = -20; }
      else { x = margin + Math.random() * (W - margin * 2); y = H + 20; }
    }

    const tx = W * 0.15 + Math.random() * W * 0.7;
    const ty = H * 0.18 + Math.random() * H * 0.64;
    const angle = Math.atan2(ty - y, tx - x);

    const speedBase = type === "echo" ? 135 : type === "glitch" ? 105 : 85;
    const speed = (speedBase + Math.random() * 45) * (1 + (wave - 1) * 0.09);

    entities.push({
      type,
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      radius: type === "echo" ? 16 : type === "glitch" ? 18 : 14,
      life: type === "echo" ? 6.5 : 10 + Math.random() * 4,
      maxLife: type === "echo" ? 6.5 : 12,
      phase: Math.random() * Math.PI * 2,
      captured: false
    });
  }

  function addParticles(x, y, color, count, speed) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = (0.35 + Math.random() * 0.85) * speed;
      particles.push({
        x,
        y,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s,
        r: 2 + Math.random() * 3.5,
        color,
        life: 0.45 + Math.random() * 0.35,
        maxLife: 0.8
      });
    }
  }

  function addFloatingText(x, y, text, color) {
    floatingTexts.push({
      x,
      y,
      text,
      color,
      life: 0.95,
      maxLife: 0.95
    });
  }

  function triggerShutter() {
    if (state !== STATE_PLAY) return;
    if (aperture.cooldown > 0) return;

    aperture.cooldown = aperture.cooldownMax;
    aperture.shutterAnim = 1;
    flashAlpha = 0.28;

    snapshots.push({
      x: aperture.x,
      y: aperture.y,
      r: aperture.radius,
      life: 0.55,
      maxLife: 0.55
    });

    let hitShards = 0;
    let hitEchoes = 0;
    let hitGlitches = 0;

    for (let i = entities.length - 1; i >= 0; i--) {
      const e = entities[i];
      if (dist(aperture.x, aperture.y, e.x, e.y) <= aperture.radius + e.radius * 0.35) {
        if (e.type === "shard") {
          hitShards++;
          addParticles(e.x, e.y, "#f4c469", 10, 140);
        } else if (e.type === "echo") {
          hitEchoes++;
          addParticles(e.x, e.y, "#5eead4", 14, 175);
        } else if (e.type === "glitch") {
          hitGlitches++;
          addParticles(e.x, e.y, "#f43f5e", 16, 190);
        }
        entities.splice(i, 1);
      }
    }

    if (hitGlitches > 0) {
      integrity = Math.max(0, integrity - hitGlitches);
      combo = 0;
      comboTimer = 0;
      shakeTime = 0.32;
      shakeMag = 9;
      addFloatingText(aperture.x, aperture.y - 26, "STATIC! -" + hitGlitches + " LENS", "#f43f5e");
      if (integrity <= 0) {
        endGame();
      }
      return;
    }

    const totalGood = hitShards + hitEchoes;
    if (totalGood > 0) {
      combo += totalGood;
      comboTimer = 3.2;
      capturedCount += totalGood;
      wave = 1 + Math.floor(capturedCount / 10);

      const multiBonus = totalGood >= 2 ? totalGood : 1;
      const basePts = hitShards * 100 + hitEchoes * 250;
      const gained = Math.round(basePts * multiBonus * (1 + Math.min(combo, 12) * 0.15));
      score += gained;
      if (score > bestScore) {
        bestScore = score;
        localStorage.setItem(STORAGE_KEY, String(bestScore));
      }

      if (hitEchoes > 0) {
        timeLeft = Math.min(99, timeLeft + hitEchoes * 2.5);
        focus = Math.min(1, focus + hitEchoes * 0.22);
      }

      shakeTime = 0.12;
      shakeMag = totalGood >= 2 ? 5 : 2.5;
      const label = totalGood >= 2 ? "+" + gained + " x" + totalGood + "!" : "+" + gained;
      addFloatingText(aperture.x, aperture.y - 26, label, hitEchoes > 0 ? "#5eead4" : "#f4c469");
    } else {
      combo = 0;
      comboTimer = 0;
      addFloatingText(aperture.x, aperture.y - 22, "MISS", "rgba(232,226,213,0.55)");
    }
  }

  function endGame() {
    state = STATE_GAMEOVER;
    if (score > bestScore) {
      bestScore = score;
      localStorage.setItem(STORAGE_KEY, String(bestScore));
    }
  }

  function update(dt) {
    time += dt;

    // Update ambient motes
    for (let i = 0; i < motes.length; i++) {
      const m = motes[i];
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      if (m.x < -10) m.x = W + 10;
      if (m.x > W + 10) m.x = -10;
      if (m.y < -10) m.y = H + 10;
      if (m.y > H + 10) m.y = -10;
    }

    if (flashAlpha > 0) flashAlpha = Math.max(0, flashAlpha - dt * 1.6);
    if (shakeTime > 0) shakeTime = Math.max(0, shakeTime - dt);

    if (state !== STATE_PLAY) return;

    // Keyboard movement
    let mx = 0;
    let my = 0;
    if (keys["ArrowLeft"] || keys["KeyA"]) mx -= 1;
    if (keys["ArrowRight"] || keys["KeyD"]) mx += 1;
    if (keys["ArrowUp"] || keys["KeyW"]) my -= 1;
    if (keys["ArrowDown"] || keys["KeyS"]) my += 1;
    if (mx !== 0 || my !== 0) {
      mouseActive = false;
      const len = Math.hypot(mx, my);
      aperture.x += (mx / len) * aperture.speed * dt;
      aperture.y += (my / len) * aperture.speed * dt;
    }

    aperture.x = clamp(aperture.x, 36, W - 36);
    aperture.y = clamp(aperture.y, 58, H - 36);

    // Slow-mo focus
    const wantsSlow = !!(keys["ShiftLeft"] || keys["ShiftRight"] || keys["KeyE"] || pointerDownRight);
    if (wantsSlow && focus > 0.04) {
      aperture.slowMo = true;
      focus = Math.max(0, focus - dt * 0.45);
    } else {
      aperture.slowMo = false;
      focus = Math.min(1, focus + dt * 0.18);
    }

    const worldScale = aperture.slowMo ? 0.35 : 1;
    const wdt = dt * worldScale;

    if (aperture.cooldown > 0) aperture.cooldown = Math.max(0, aperture.cooldown - dt);
    if (aperture.shutterAnim > 0) aperture.shutterAnim = Math.max(0, aperture.shutterAnim - dt * 5.2);

    // Wave growth subtly widens aperture slightly? Keep responsive.
    aperture.radius = aperture.baseRadius + (aperture.slowMo ? 12 : 0);

    // Timer & combo decay
    timeLeft -= wdt;
    if (timeLeft <= 0) {
      timeLeft = 0;
      endGame();
      return;
    }

    if (comboTimer > 0) {
      comboTimer -= dt;
      if (comboTimer <= 0) combo = 0;
    }

    // Spawning
    spawnTimer -= wdt;
    const maxEntities = Math.min(18, 9 + wave);
    if (spawnTimer <= 0 && entities.length < maxEntities) {
      spawnEntity();
      spawnTimer = Math.max(0.45, 1.15 - (wave - 1) * 0.07);
    }

    // Update entities
    for (let i = entities.length - 1; i >= 0; i--) {
      const e = entities[i];
      e.x += e.vx * wdt;
      e.y += e.vy * wdt;
      e.phase += dt * 3.2;
      e.life -= wdt;

      // Soft bounce inside arena margins once entered
      if (e.x < 24 && e.vx < 0) e.vx *= -1;
      if (e.x > W - 24 && e.vx > 0) e.vx *= -1;
      if (e.y < 60 && e.vy < 0) e.vy *= -1;
      if (e.y > H - 24 && e.vy > 0) e.vy *= -1;

      if (e.life <= 0) {
        entities.splice(i, 1);
      }
    }

    // Particles
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.94;
      p.vy *= 0.94;
      p.life -= dt;
      if (p.life <= 0) particles.splice(i, 1);
    }

    // Floating texts
    for (let i = floatingTexts.length - 1; i >= 0; i--) {
      const ft = floatingTexts[i];
      ft.y -= 36 * dt;
      ft.life -= dt;
      if (ft.life <= 0) floatingTexts.splice(i, 1);
    }

    // Snapshot rings
    for (let i = snapshots.length - 1; i >= 0; i--) {
      snapshots[i].life -= dt;
      if (snapshots[i].life <= 0) snapshots.splice(i, 1);
    }
  }

  function drawBackground() {
    const grad = ctx.createRadialGradient(W * 0.5, H * 0.45, 40, W * 0.5, H * 0.5, W * 0.65);
    grad.addColorStop(0, aperture.slowMo ? "#162433" : "#182032");
    grad.addColorStop(0.6, "#0e131e");
    grad.addColorStop(1, "#07090f");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // Subtle archival grid
    ctx.strokeStyle = "rgba(244, 196, 105, 0.045)";
    ctx.lineWidth = 1;
    const step = 48;
    ctx.beginPath();
    for (let x = step; x < W; x += step) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, H);
    }
    for (let y = step; y < H; y += step) {
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
    }
    ctx.stroke();

    // Ambient motes
    for (let i = 0; i < motes.length; i++) {
      const m = motes[i];
      ctx.fillStyle = "rgba(244, 196, 105, " + m.alpha.toFixed(3) + ")";
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Subtle film vignette / corner frame marks
    ctx.strokeStyle = "rgba(244, 196, 105, 0.22)";
    ctx.lineWidth = 2;
    const c = 26;
    const pad = 16;
    ctx.beginPath();
    // TL
    ctx.moveTo(pad, pad + c); ctx.lineTo(pad, pad); ctx.lineTo(pad + c, pad);
    // TR
    ctx.moveTo(W - pad - c, pad); ctx.lineTo(W - pad, pad); ctx.lineTo(W - pad, pad + c);
    // BL
    ctx.moveTo(pad, H - pad - c); ctx.lineTo(pad, H - pad); ctx.lineTo(pad + c, H - pad);
    // BR
    ctx.moveTo(W - pad - c, H - pad); ctx.lineTo(W - pad, H - pad); ctx.lineTo(W - pad, H - pad - c);
    ctx.stroke();
  }

  function drawEntity(e) {
    const pulse = 1 + Math.sin(e.phase) * 0.1;
    const fade = e.life < 1.2 ? Math.max(0.2, e.life / 1.2) : 1;
    ctx.save();
    ctx.translate(e.x, e.y);
    ctx.globalAlpha = fade;

    if (e.type === "shard") {
      // Gold chronicle shard
      const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, e.radius * 1.9);
      glow.addColorStop(0, "rgba(244, 196, 105, 0.65)");
      glow.addColorStop(1, "rgba(244, 196, 105, 0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, 0, e.radius * 1.9, 0, Math.PI * 2);
      ctx.fill();

      ctx.rotate(e.phase * 0.35);
      ctx.fillStyle = "#f4c469";
      ctx.strokeStyle = "#fff3d6";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      const s = e.radius * pulse;
      ctx.moveTo(0, -s);
      ctx.lineTo(s * 0.8, 0);
      ctx.lineTo(0, s);
      ctx.lineTo(-s * 0.8, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (e.type === "echo") {
      // Cyan echo ring
      const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, e.radius * 2.1);
      glow.addColorStop(0, "rgba(94, 234, 212, 0.6)");
      glow.addColorStop(1, "rgba(94, 234, 212, 0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, 0, e.radius * 2.1, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = "#5eead4";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, e.radius * pulse, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = "#ccfbf1";
      ctx.beginPath();
      ctx.arc(0, 0, 5.5, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Crimson static anomaly
      const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, e.radius * 1.9);
      glow.addColorStop(0, "rgba(244, 63, 94, 0.55)");
      glow.addColorStop(1, "rgba(244, 63, 94, 0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, 0, e.radius * 1.9, 0, Math.PI * 2);
      ctx.fill();

      ctx.rotate(-e.phase * 0.6);
      const s = e.radius * 0.9 * pulse;
      ctx.fillStyle = "#f43f5e";
      ctx.strokeStyle = "#fecdd3";
      ctx.lineWidth = 1.5;
      ctx.fillRect(-s, -s, s * 2, s * 2);
      ctx.strokeRect(-s, -s, s * 2, s * 2);

      // Inner X
      ctx.strokeStyle = "#2b0912";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(-s * 0.55, -s * 0.55);
      ctx.lineTo(s * 0.55, s * 0.55);
      ctx.moveTo(s * 0.55, -s * 0.55);
      ctx.lineTo(-s * 0.55, s * 0.55);
      ctx.stroke();
    }

    ctx.restore();
  }

  function drawAperture(x, y, radius, shutterAnim, isTitle) {
    ctx.save();
    ctx.translate(x, y);

    const bladeCount = 8;
    const outerR = radius;
    const color = aperture.slowMo && !isTitle ? "#5eead4" : "#f4c469";

    // Outer brass ring
    ctx.strokeStyle = color;
    ctx.lineWidth = isTitle ? 3 : 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, outerR, 0, Math.PI * 2);
    ctx.stroke();

    // Ticks around the lens ring
    ctx.strokeStyle = isTitle ? "rgba(244, 196, 105, 0.45)" : "rgba(232, 226, 213, 0.45)";
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2 + (isTitle ? time * 0.12 : 0);
      const r1 = outerR + 4;
      const r2 = i % 4 === 0 ? outerR + 12 : outerR + 8;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * r1, Math.sin(a) * r1);
      ctx.lineTo(Math.cos(a) * r2, Math.sin(a) * r2);
      ctx.stroke();
    }

    // Iris blades when snapping or on title screen
    if (shutterAnim > 0.01 || isTitle) {
      const close = isTitle ? 0.22 + Math.sin(time * 1.1) * 0.06 : shutterAnim * 0.78;
      ctx.save();
      ctx.beginPath();
      ctx.arc(0, 0, outerR - 2, 0, Math.PI * 2);
      ctx.clip();

      ctx.strokeStyle = isTitle ? "rgba(244, 196, 105, 0.18)" : "rgba(255, 244, 214, 0.6)";
      ctx.fillStyle = isTitle ? "rgba(244, 196, 105, 0.05)" : "rgba(18, 22, 32, 0.5)";
      ctx.lineWidth = 1.5;

      for (let i = 0; i < bladeCount; i++) {
        const a = (i / bladeCount) * Math.PI * 2 + (isTitle ? time * 0.15 : 0);
        const inner = outerR * (1 - close);
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * outerR * 1.2, Math.sin(a) * outerR * 1.2);
        ctx.lineTo(Math.cos(a + 0.55) * outerR * 1.2, Math.sin(a + 0.55) * outerR * 1.2);
        ctx.lineTo(Math.cos(a + 0.25) * inner, Math.sin(a + 0.25) * inner);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }

    // Center crosshair (only during play)
    if (!isTitle) {
      ctx.strokeStyle = "rgba(255, 245, 225, 0.7)";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(-10, 0); ctx.lineTo(-4, 0);
      ctx.moveTo(4, 0); ctx.lineTo(10, 0);
      ctx.moveTo(0, -10); ctx.lineTo(0, -4);
      ctx.moveTo(0, 4); ctx.lineTo(0, 10);
      ctx.stroke();
    }

    ctx.restore();
  }

  function drawHUD() {
    // Top translucent bar
    ctx.fillStyle = "rgba(8, 11, 18, 0.68)";
    ctx.fillRect(0, 0, W, 46);
    ctx.strokeStyle = "rgba(244, 196, 105, 0.2)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, 46);
    ctx.lineTo(W, 46);
    ctx.stroke();

    ctx.textBaseline = "middle";
    ctx.font = "600 15px 'Segoe UI', Tahoma, sans-serif";

    // Score & Best
    ctx.textAlign = "left";
    ctx.fillStyle = "#f4c469";
    ctx.fillText("SCORE " + score, 22, 23);

    ctx.fillStyle = "rgba(232, 226, 213, 0.65)";
    ctx.fillText("BEST " + bestScore, 148, 23);

    // Wave / Combo
    ctx.fillStyle = combo >= 2 ? "#5eead4" : "rgba(232, 226, 213, 0.6)";
    ctx.fillText(combo >= 2 ? "COMBO x" + combo : "WAVE " + wave, 275, 23);

    // Timer center
    ctx.textAlign = "center";
    ctx.font = "700 20px 'Segoe UI', Tahoma, sans-serif";
    ctx.fillStyle = timeLeft <= 10 ? "#f43f5e" : "#fff3d6";
    ctx.fillText(timeLeft.toFixed(1) + "s", W / 2, 23);

    // Focus meter
    const barW = 110;
    const barH = 10;
    const barX = W - 260;
    const barY = 18;
    ctx.textAlign = "right";
    ctx.font = "600 12px 'Segoe UI', Tahoma, sans-serif";
    ctx.fillStyle = "#5eead4";
    ctx.fillText("FOCUS", barX - 8, 23);

    ctx.fillStyle = "rgba(255, 255, 255, 0.12)";
    ctx.fillRect(barX, barY, barW, barH);
    ctx.fillStyle = aperture.slowMo ? "#99f6e4" : "#5eead4";
    ctx.fillRect(barX, barY, barW * focus, barH);

    // Shutter integrity pips
    const startX = W - 115;
    for (let i = 0; i < maxIntegrity; i++) {
      ctx.fillStyle = i < integrity ? "#f4c469" : "rgba(255, 255, 255, 0.16)";
      ctx.beginPath();
      ctx.arc(startX + i * 24, 23, 7, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawTitleOverlay() {
    // Large decorative aperture centered behind title
    drawAperture(W / 2, H / 2, 168, 0, true);

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    // Eyebrow
    ctx.font = "600 13px 'Segoe UI', Tahoma, sans-serif";
    ctx.fillStyle = "rgba(94, 234, 212, 0.85)";
    ctx.fillText("AN ARCHIVAL TIMING GAME", W / 2, H / 2 - 78);

    // Main title on the 960x540 canvas
    ctx.font = "800 60px 'Segoe UI', Tahoma, sans-serif";
    ctx.fillStyle = "rgba(0, 0, 0, 0.45)";
    ctx.fillText("CHRONICLE APERTURE", W / 2 + 2, H / 2 - 20 + 3);

    ctx.fillStyle = "#fff4dc";
    ctx.fillText("CHRONICLE APERTURE", W / 2, H / 2 - 20);

    // Subtitle
    ctx.font = "400 17px 'Segoe UI', Tahoma, sans-serif";
    ctx.fillStyle = "rgba(232, 226, 213, 0.78)";
    ctx.fillText("Frame gold shards & cyan echoes. Avoid crimson static.", W / 2, H / 2 + 32);

    // Play button
    const btnW = 210;
    const btnH = 48;
    const btnX = W / 2 - btnW / 2;
    const btnY = H / 2 + 78;
    const pulse = 0.85 + Math.sin(time * 4) * 0.15;

    ctx.fillStyle = "rgba(244, 196, 105, " + (0.16 * pulse).toFixed(3) + ")";
    ctx.strokeStyle = "#f4c469";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(btnX, btnY, btnW, btnH, 24);
    ctx.fill();
    ctx.stroke();

    ctx.font = "700 17px 'Segoe UI', Tahoma, sans-serif";
    ctx.fillStyle = "#fff4dc";
    ctx.fillText("PLAY", W / 2, btnY + btnH / 2 + 1);

    ctx.font = "500 13px 'Segoe UI', Tahoma, sans-serif";
    ctx.fillStyle = "rgba(232, 226, 213, 0.55)";
    ctx.fillText("Click or press Enter / Space to begin", W / 2, btnY + btnH + 26);

    if (bestScore > 0) {
      ctx.font = "600 14px 'Segoe UI', Tahoma, sans-serif";
      ctx.fillStyle = "rgba(244, 196, 105, 0.8)";
      ctx.fillText("BEST SCORE: " + bestScore, W / 2, H - 36);
    }
  }

  function drawPauseOverlay() {
    ctx.fillStyle = "rgba(7, 9, 15, 0.6)";
    ctx.fillRect(0, 0, W, H);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "800 44px 'Segoe UI', Tahoma, sans-serif";
    ctx.fillStyle = "#fff4dc";
    ctx.fillText("PAUSED", W / 2, H / 2 - 14);
    ctx.font = "500 16px 'Segoe UI', Tahoma, sans-serif";
    ctx.fillStyle = "rgba(232, 226, 213, 0.75)";
    ctx.fillText("Press P or Esc to resume", W / 2, H / 2 + 28);
  }

  function drawGameOverOverlay() {
    ctx.fillStyle = "rgba(7, 9, 15, 0.72)";
    ctx.fillRect(0, 0, W, H);

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    ctx.font = "600 14px 'Segoe UI', Tahoma, sans-serif";
    ctx.fillStyle = integrity <= 0 ? "#f43f5e" : "#5eead4";
    ctx.fillText(integrity <= 0 ? "LENS SHATTERED" : "CHRONICLE COMPLETE", W / 2, H / 2 - 90);

    ctx.font = "800 50px 'Segoe UI', Tahoma, sans-serif";
    ctx.fillStyle = "#fff4dc";
    ctx.fillText("SCORE " + score, W / 2, H / 2 - 42);

    ctx.font = "600 18px 'Segoe UI', Tahoma, sans-serif";
    ctx.fillStyle = "#f4c469";
    ctx.fillText("BEST: " + bestScore + "   •   WAVE " + wave + "   •   CAPTURED " + capturedCount, W / 2, H / 2 + 8);

    const btnW = 220;
    const btnH = 48;
    const btnX = W / 2 - btnW / 2;
    const btnY = H / 2 + 52;
    ctx.fillStyle = "rgba(244, 196, 105, 0.18)";
    ctx.strokeStyle = "#f4c469";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(btnX, btnY, btnW, btnH, 24);
    ctx.fill();
    ctx.stroke();

    ctx.font = "700 16px 'Segoe UI', Tahoma, sans-serif";
    ctx.fillStyle = "#fff4dc";
    ctx.fillText("PLAY AGAIN", W / 2, btnY + btnH / 2 + 1);

    ctx.font = "500 13px 'Segoe UI', Tahoma, sans-serif";
    ctx.fillStyle = "rgba(232, 226, 213, 0.55)";
    ctx.fillText("Click or press Enter to restart", W / 2, btnY + btnH + 26);
  }

  function render() {
    ctx.save();
    if (shakeTime > 0) {
      const dx = (Math.random() - 0.5) * 2 * shakeMag;
      const dy = (Math.random() - 0.5) * 2 * shakeMag;
      ctx.translate(dx, dy);
    }

    drawBackground();

    if (state === STATE_TITLE) {
      drawTitleOverlay();
    } else {
      // Snapshot echo rings
      for (let i = 0; i < snapshots.length; i++) {
        const s = snapshots[i];
        const a = s.life / s.maxLife;
        ctx.strokeStyle = "rgba(255, 244, 214, " + (a * 0.55).toFixed(3) + ")";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r + (1 - a) * 18, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Entities
      for (let i = 0; i < entities.length; i++) {
        drawEntity(entities[i]);
      }

      // Particles
      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // Aperture
      drawAperture(aperture.x, aperture.y, aperture.radius, aperture.shutterAnim, false);

      // Floating texts
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = "700 17px 'Segoe UI', Tahoma, sans-serif";
      for (let i = 0; i < floatingTexts.length; i++) {
        const ft = floatingTexts[i];
        ctx.globalAlpha = Math.max(0, ft.life / ft.maxLife);
        ctx.fillStyle = ft.color;
        ctx.fillText(ft.text, ft.x, ft.y);
      }
      ctx.globalAlpha = 1;

      drawHUD();

      if (state === STATE_PAUSED) drawPauseOverlay();
      if (state === STATE_GAMEOVER) drawGameOverOverlay();
    }

    if (flashAlpha > 0) {
      ctx.fillStyle = "rgba(255, 248, 232, " + flashAlpha.toFixed(3) + ")";
      ctx.fillRect(0, 0, W, H);
    }

    ctx.restore();
  }

  function loop(ts) {
    if (!lastTime) lastTime = ts;
    const dt = Math.min(0.05, (ts - lastTime) / 1000);
    lastTime = ts;

    update(dt);
    render();
    requestAnimationFrame(loop);
  }

  // Input listeners
  function getCanvasPos(ev) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((ev.clientX - rect.left) / rect.width) * W,
      y: ((ev.clientY - rect.top) / rect.height) * H
    };
  }

  canvas.addEventListener("mousemove", function (ev) {
    const pos = getCanvasPos(ev);
    mouseActive = true;
    aperture.x = clamp(pos.x, 36, W - 36);
    aperture.y = clamp(pos.y, 58, H - 36);
  });

  canvas.addEventListener("mousedown", function (ev) {
    if (ev.button === 2) {
      pointerDownRight = true;
      return;
    }
    if (state === STATE_TITLE || state === STATE_GAMEOVER) {
      resetGame();
    } else if (state === STATE_PLAY) {
      const pos = getCanvasPos(ev);
      aperture.x = clamp(pos.x, 36, W - 36);
      aperture.y = clamp(pos.y, 58, H - 36);
      triggerShutter();
    }
  });

  window.addEventListener("mouseup", function (ev) {
    if (ev.button === 2) pointerDownRight = false;
  });

  canvas.addEventListener("contextmenu", function (ev) {
    ev.preventDefault();
  });

  window.addEventListener("keydown", function (ev) {
    keys[ev.code] = true;

    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(ev.code)) {
      ev.preventDefault();
    }

    if (ev.code === "KeyP" || ev.code === "Escape") {
      if (state === STATE_PLAY) state = STATE_PAUSED;
      else if (state === STATE_PAUSED) state = STATE_PLAY;
      return;
    }

    if (state === STATE_TITLE && (ev.code === "Enter" || ev.code === "Space")) {
      resetGame();
      return;
    }

    if (state === STATE_GAMEOVER && (ev.code === "Enter" || ev.code === "Space")) {
      resetGame();
      return;
    }

    if (state === STATE_PLAY && ev.code === "Space" && !ev.repeat) {
      triggerShutter();
    }
  });

  window.addEventListener("keyup", function (ev) {
    keys[ev.code] = false;
  });

  requestAnimationFrame(loop);
})();
