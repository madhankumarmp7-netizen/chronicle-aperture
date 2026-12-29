(function () {
  "use strict";

  var canvas = document.getElementById("gameCanvas");
  var ctx = canvas.getContext("2d");

  var WIDTH = 960;
  var HEIGHT = 540;
  var GRAVITY = 1520;
  var PLAYER_SPEED = 245;
  var JUMP_FORCE = -540;
  var APERTURE_RADIUS = 104;

  // Game states: "title", "playing", "level_clear", "victory"
  var state = "title";
  var time = 0;
  var lastTime = 0;
  var shakeTime = 0;
  var shakeMag = 0;
  var levelClearTimer = 0;
  var totalShardsCollected = 0;

  var keys = {};
  var mouse = { x: WIDTH * 0.5, y: HEIGHT * 0.5, inside: false };
  var aperture = {
    x: WIDTH * 0.5,
    y: HEIGHT * 0.45,
    radius: APERTURE_RADIUS,
    pinned: false,
    pinX: WIDTH * 0.5,
    pinY: HEIGHT * 0.45,
    pulse: 0
  };

  var dust = [];
  for (var i = 0; i < 65; i++) {
    dust.push({
      x: Math.random() * WIDTH,
      y: Math.random() * HEIGHT,
      r: 0.8 + Math.random() * 2.1,
      vx: -10 + Math.random() * 20,
      vy: -8 - Math.random() * 14,
      alpha: 0.15 + Math.random() * 0.5,
      phase: Math.random() * Math.PI * 2
    });
  }

  var particles = [];

  // Levels:
  // solid: always present stone platforms
  // past: platforms that ONLY exist when intersecting the aperture circle
  // hazards: shadow embers that vanish when inside the aperture circle
  // shards: golden relics to collect
  // switch: optional Past-only sundial switch that opens a gate
  var LEVELS = [
    {
      name: "I. The Broken Atrium",
      subtitle: "Aim the aperture to restore fallen stone",
      spawn: { x: 84, y: 360 },
      goal: { x: 856, y: 210, w: 46, h: 74 },
      solid: [
        { x: 0, y: 430, w: 290, h: 110 },
        { x: 455, y: 380, w: 170, h: 160 },
        { x: 755, y: 284, w: 205, h: 256 }
      ],
      past: [
        { x: 290, y: 422, w: 165, h: 22 },
        { x: 615, y: 326, w: 150, h: 22 }
      ],
      hazards: [],
      shards: [
        { x: 372, y: 374, taken: false },
        { x: 540, y: 332, taken: false },
        { x: 690, y: 274, taken: false }
      ],
      switchObj: null,
      gate: null
    },
    {
      name: "II. Pendulum Vault",
      subtitle: "Click to pin the lens · Present embers fade inside the light",
      spawn: { x: 72, y: 390 },
      goal: { x: 866, y: 146, w: 46, h: 74 },
      solid: [
        { x: 0, y: 452, w: 220, h: 88 },
        { x: 360, y: 360, w: 150, h: 180 },
        { x: 635, y: 220, w: 325, h: 320 }
      ],
      past: [
        { x: 220, y: 408, w: 145, h: 20 },
        { x: 505, y: 294, w: 135, h: 20 }
      ],
      hazards: [
        { x: 435, y: 342, r: 16, baseX: 435, amp: 52, speed: 2.2 }
      ],
      shards: [
        { x: 292, y: 356, taken: false },
        { x: 435, y: 278, taken: false },
        { x: 572, y: 242, taken: false }
      ],
      switchObj: { x: 435, y: 346, activated: false, requiresPast: false },
      gate: { x: 775, y: 118, w: 20, h: 102, open: false }
    },
    {
      name: "III. Grand Orrery",
      subtitle: "Bridge the chasm and awaken the final archive",
      spawn: { x: 68, y: 390 },
      goal: { x: 866, y: 126, w: 46, h: 74 },
      solid: [
        { x: 0, y: 452, w: 165, h: 88 },
        { x: 300, y: 452, w: 100, h: 88 },
        { x: 520, y: 312, w: 110, h: 228 },
        { x: 780, y: 200, w: 180, h: 340 }
      ],
      past: [
        { x: 165, y: 422, w: 135, h: 20 },
        { x: 400, y: 382, w: 122, h: 20 },
        { x: 630, y: 256, w: 152, h: 20 }
      ],
      hazards: [
        { x: 350, y: 434, r: 15, baseX: 350, amp: 36, speed: 2.7 },
        { x: 575, y: 294, r: 15, baseX: 575, amp: 42, speed: 3.0 }
      ],
      shards: [
        { x: 232, y: 368, taken: false },
        { x: 460, y: 326, taken: false },
        { x: 706, y: 200, taken: false }
      ],
      switchObj: { x: 350, y: 438, activated: false, requiresPast: true },
      gate: { x: 812, y: 98, w: 20, h: 102, open: false }
    }
  ];

  var currentLevelIndex = 0;
  var level = cloneLevel(LEVELS[0]);

  var player = {
    x: level.spawn.x,
    y: level.spawn.y,
    w: 24,
    h: 34,
    vx: 0,
    vy: 0,
    grounded: false,
    coyote: 0,
    jumpBuffer: 0,
    facing: 1,
    squashX: 1,
    squashY: 1,
    runCycle: 0
  };

  function cloneLevel(src) {
    return {
      name: src.name,
      subtitle: src.subtitle,
      spawn: { x: src.spawn.x, y: src.spawn.y },
      goal: { x: src.goal.x, y: src.goal.y, w: src.goal.w, h: src.goal.h },
      solid: src.solid.map(function (p) { return { x: p.x, y: p.y, w: p.w, h: p.h }; }),
      past: src.past.map(function (p) { return { x: p.x, y: p.y, w: p.w, h: p.h }; }),
      hazards: src.hazards.map(function (h) {
        return { x: h.x, y: h.y, r: h.r, baseX: h.baseX, amp: h.amp, speed: h.speed };
      }),
      shards: src.shards.map(function (s) { return { x: s.x, y: s.y, taken: false }; }),
      switchObj: src.switchObj ? {
        x: src.switchObj.x,
        y: src.switchObj.y,
        activated: false,
        requiresPast: src.switchObj.requiresPast
      } : null,
      gate: src.gate ? { x: src.gate.x, y: src.gate.y, w: src.gate.w, h: src.gate.h, open: false } : null
    };
  }

  function loadLevel(index, keepShards) {
    currentLevelIndex = index;
    level = cloneLevel(LEVELS[index]);
    player.x = level.spawn.x;
    player.y = level.spawn.y;
    player.vx = 0;
    player.vy = 0;
    player.grounded = false;
    player.coyote = 0;
    player.jumpBuffer = 0;
    player.squashX = 1;
    player.squashY = 1;
    aperture.pinned = false;
    particles = [];
    if (!keepShards) {
      recountShards();
    }
  }

  function recountShards() {
    totalShardsCollected = 0;
  }

  function addBurst(x, y, color, count, speed) {
    for (var i = 0; i < count; i++) {
      var a = Math.random() * Math.PI * 2;
      var s = (0.35 + Math.random() * 0.65) * speed;
      particles.push({
        x: x,
        y: y,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s - 40,
        life: 0.4 + Math.random() * 0.45,
        maxLife: 0.85,
        r: 1.5 + Math.random() * 2.5,
        color: color
      });
    }
  }

  function shake(mag, duration) {
    shakeMag = Math.max(shakeMag, mag);
    shakeTime = Math.max(shakeTime, duration);
  }

  function rectIntersectsCircle(rect, cx, cy, cr) {
    var closestX = Math.max(rect.x, Math.min(cx, rect.x + rect.w));
    var closestY = Math.max(rect.y, Math.min(cy, rect.y + rect.h));
    var dx = cx - closestX;
    var dy = cy - closestY;
    return (dx * dx + dy * dy) <= cr * cr;
  }

  function pointInCircle(px, py, cx, cy, cr) {
    var dx = px - cx;
    var dy = py - cy;
    return (dx * dx + dy * dy) <= cr * cr;
  }

  function rectsOverlap(a, b) {
    return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  }

  function getActivePlatforms() {
    var list = level.solid.slice();
    if (level.gate && !level.gate.open) {
      list.push(level.gate);
    }
    for (var i = 0; i < level.past.length; i++) {
      var p = level.past[i];
      if (rectIntersectsCircle(p, aperture.x, aperture.y, aperture.radius)) {
        list.push(p);
      }
    }
    return list;
  }

  function canvasCoords(evt) {
    var rect = canvas.getBoundingClientRect();
    return {
      x: (evt.clientX - rect.left) * (WIDTH / rect.width),
      y: (evt.clientY - rect.top) * (HEIGHT / rect.height)
    };
  }

  canvas.addEventListener("mousemove", function (evt) {
    var pt = canvasCoords(evt);
    mouse.x = pt.x;
    mouse.y = pt.y;
    mouse.inside = true;
  });

  canvas.addEventListener("mouseleave", function () {
    mouse.inside = false;
  });

  canvas.addEventListener("mousedown", function (evt) {
    if (evt.button !== 0) return;
    var pt = canvasCoords(evt);
    mouse.x = pt.x;
    mouse.y = pt.y;

    if (state === "title") {
      startGame();
      return;
    }
    if (state === "victory") {
      startGame();
      return;
    }
    if (state === "playing") {
      aperture.pinned = !aperture.pinned;
      if (aperture.pinned) {
        aperture.pinX = pt.x;
        aperture.pinY = pt.y;
        aperture.x = pt.x;
        aperture.y = pt.y;
        aperture.pulse = 1;
        addBurst(aperture.x, aperture.y, "#f5d07f", 12, 95);
      } else {
        aperture.pulse = 0.6;
      }
    }
  });

  window.addEventListener("keydown", function (evt) {
    var code = evt.code;
    if (code === "ArrowUp" || code === "ArrowDown" || code === "ArrowLeft" || code === "ArrowRight" || code === "Space") {
      evt.preventDefault();
    }
    keys[code] = true;

    if ((code === "Space" || code === "Enter") && (state === "title" || state === "victory")) {
      startGame();
      return;
    }
    if (state === "playing") {
      if (code === "Space" || code === "KeyW" || code === "ArrowUp") {
        player.jumpBuffer = 0.14;
      }
      if (code === "KeyR") {
        loadLevel(currentLevelIndex, true);
      }
    }
  });

  window.addEventListener("keyup", function (evt) {
    keys[evt.code] = false;
  });

  function startGame() {
    state = "playing";
    totalShardsCollected = 0;
    loadLevel(0, false);
    shake(4, 0.16);
  }

  function update(dt) {
    time += dt;

    if (shakeTime > 0) {
      shakeTime = Math.max(0, shakeTime - dt);
      if (shakeTime === 0) shakeMag = 0;
    }

    // Ambient dust motes
    for (var i = 0; i < dust.length; i++) {
      var d = dust[i];
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      if (d.x < -10) d.x = WIDTH + 10;
      if (d.x > WIDTH + 10) d.x = -10;
      if (d.y < -10) d.y = HEIGHT + 10;
    }

    // Particles
    for (var j = particles.length - 1; j >= 0; j--) {
      var pt = particles[j];
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vy += 260 * dt;
      pt.life -= dt;
      if (pt.life <= 0) {
        particles.splice(j, 1);
      }
    }

    // Aperture movement
    if (state === "title") {
      aperture.x = WIDTH * 0.5 + Math.cos(time * 0.65) * 190;
      aperture.y = HEIGHT * 0.48 + Math.sin(time * 0.9) * 58;
      aperture.radius = 122 + Math.sin(time * 1.4) * 5;
      return;
    }

    if (state === "victory") {
      aperture.x = WIDTH * 0.5 + Math.cos(time * 0.5) * 140;
      aperture.y = HEIGHT * 0.46 + Math.sin(time * 0.8) * 35;
      return;
    }

    if (state === "level_clear") {
      levelClearTimer -= dt;
      if (levelClearTimer <= 0) {
        if (currentLevelIndex + 1 < LEVELS.length) {
          loadLevel(currentLevelIndex + 1, true);
          state = "playing";
        } else {
          state = "victory";
        }
      }
      return;
    }

    if (aperture.pinned) {
      aperture.x += (aperture.pinX - aperture.x) * Math.min(1, dt * 16);
      aperture.y += (aperture.pinY - aperture.y) * Math.min(1, dt * 16);
    } else if (mouse.inside) {
      aperture.x += (mouse.x - aperture.x) * Math.min(1, dt * 15);
      aperture.y += (mouse.y - aperture.y) * Math.min(1, dt * 15);
    } else {
      var tx = player.x + player.w * 0.5 + player.facing * 90;
      var ty = player.y + player.h * 0.35;
      aperture.x += (tx - aperture.x) * Math.min(1, dt * 5);
      aperture.y += (ty - aperture.y) * Math.min(1, dt * 5);
    }
    aperture.pulse = Math.max(0, aperture.pulse - dt * 2.4);
    aperture.radius = APERTURE_RADIUS + aperture.pulse * 12;

    // Player horizontal input
    var move = 0;
    if (keys["KeyA"] || keys["ArrowLeft"]) move -= 1;
    if (keys["KeyD"] || keys["ArrowRight"]) move += 1;

    player.vx = move * PLAYER_SPEED;
    if (move !== 0) {
      player.facing = move;
      if (player.grounded) {
        player.runCycle += dt * 12;
      }
    }

    if (player.grounded) {
      player.coyote = 0.11;
    } else {
      player.coyote = Math.max(0, player.coyote - dt);
    }
    player.jumpBuffer = Math.max(0, player.jumpBuffer - dt);

    if (player.jumpBuffer > 0 && player.coyote > 0) {
      player.vy = JUMP_FORCE;
      player.grounded = false;
      player.coyote = 0;
      player.jumpBuffer = 0;
      player.squashX = 0.78;
      player.squashY = 1.24;
      addBurst(player.x + player.w * 0.5, player.y + player.h, "#d4c3a1", 7, 70);
    }

    player.vy = Math.min(900, player.vy + GRAVITY * dt);

    var platforms = getActivePlatforms();

    // Horizontal move & collide
    player.x += player.vx * dt;
    if (player.x < 0) player.x = 0;
    if (player.x + player.w > WIDTH) player.x = WIDTH - player.w;

    for (var p = 0; p < platforms.length; p++) {
      var plat = platforms[p];
      if (rectsOverlap(player, plat)) {
        if (player.vx > 0) {
          player.x = plat.x - player.w;
        } else if (player.vx < 0) {
          player.x = plat.x + plat.w;
        }
      }
    }

    // Vertical move & collide
    var wasGrounded = player.grounded;
    player.grounded = false;
    player.y += player.vy * dt;

    for (var q = 0; q < platforms.length; q++) {
      var platY = platforms[q];
      if (rectsOverlap(player, platY)) {
        if (player.vy > 0) {
          player.y = platY.y - player.h;
          if (!wasGrounded && player.vy > 220) {
            player.squashX = 1.2;
            player.squashY = 0.82;
          }
          player.vy = 0;
          player.grounded = true;
        } else if (player.vy < 0) {
          player.y = platY.y + platY.h;
          player.vy = 0;
        }
      }
    }

    // Squash & stretch recovery
    player.squashX += (1 - player.squashX) * Math.min(1, dt * 12);
    player.squashY += (1 - player.squashY) * Math.min(1, dt * 12);

    // Pit reset
    if (player.y > HEIGHT + 60) {
      shake(6, 0.2);
      loadLevel(currentLevelIndex, true);
      return;
    }

    // Update hazards
    for (var h = 0; h < level.hazards.length; h++) {
      var haz = level.hazards[h];
      haz.x = haz.baseX + Math.sin(time * haz.speed) * haz.amp;
      var suppressed = pointInCircle(haz.x, haz.y, aperture.x, aperture.y, aperture.radius);
      if (!suppressed) {
        var pcx = player.x + player.w * 0.5;
        var pcy = player.y + player.h * 0.5;
        var dx = pcx - haz.x;
        var dy = pcy - haz.y;
        if (dx * dx + dy * dy < (haz.r + 11) * (haz.r + 11)) {
          shake(8, 0.26);
          addBurst(pcx, pcy, "#ff7b6b", 18, 170);
          loadLevel(currentLevelIndex, true);
          return;
        }
      }
    }

    // Switch check
    if (level.switchObj && !level.switchObj.activated) {
      var sw = level.switchObj;
      var swLit = !sw.requiresPast || pointInCircle(sw.x, sw.y, aperture.x, aperture.y, aperture.radius);
      if (swLit) {
        var sdx = (player.x + player.w * 0.5) - sw.x;
        var sdy = (player.y + player.h * 0.5) - sw.y;
        if (sdx * sdx + sdy * sdy < 30 * 30) {
          sw.activated = true;
          if (level.gate) level.gate.open = true;
          shake(5, 0.22);
          addBurst(sw.x, sw.y, "#f7d47c", 20, 140);
          if (level.gate) {
            addBurst(level.gate.x + level.gate.w * 0.5, level.gate.y + level.gate.h * 0.5, "#f7d47c", 16, 120);
          }
        }
      }
    }

    // Collect shards
    for (var s = 0; s < level.shards.length; s++) {
      var sh = level.shards[s];
      if (!sh.taken) {
        var shx = (player.x + player.w * 0.5) - sh.x;
        var shy = (player.y + player.h * 0.5) - sh.y;
        if (shx * shx + shy * shy < 24 * 24) {
          sh.taken = true;
          totalShardsCollected += 1;
          addBurst(sh.x, sh.y, "#ffe08a", 14, 125);
        }
      }
    }

    // Goal check
    if (rectsOverlap(player, level.goal)) {
      state = "level_clear";
      levelClearTimer = 1.05;
      addBurst(level.goal.x + level.goal.w * 0.5, level.goal.y + level.goal.h * 0.5, "#ffe59c", 28, 180);
      shake(5, 0.2);
    }
  }

  function drawBackground(isPast) {
    var grad = ctx.createLinearGradient(0, 0, 0, HEIGHT);
    if (isPast) {
      grad.addColorStop(0, "#3b2c1e");
      grad.addColorStop(0.55, "#6b4c2b");
      grad.addColorStop(1, "#2a1f16");
    } else {
      grad.addColorStop(0, "#12101c");
      grad.addColorStop(0.6, "#1a1728");
      grad.addColorStop(1, "#0d0b14");
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    // Subtle archive arches
    ctx.save();
    for (var i = 0; i < 6; i++) {
      var ax = 80 + i * 165;
      ctx.beginPath();
      ctx.arc(ax, 270, 56, Math.PI, 0, false);
      ctx.lineTo(ax + 56, HEIGHT);
      ctx.lineTo(ax - 56, HEIGHT);
      ctx.closePath();
      ctx.fillStyle = isPast ? "rgba(246, 208, 130, 0.08)" : "rgba(130, 125, 165, 0.045)";
      ctx.fill();
      ctx.strokeStyle = isPast ? "rgba(246, 208, 130, 0.16)" : "rgba(180, 175, 210, 0.06)";
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    // Large faint clockwork ring
    ctx.translate(WIDTH * 0.5, HEIGHT * 0.48);
    ctx.rotate(time * (isPast ? 0.08 : -0.04));
    ctx.strokeStyle = isPast ? "rgba(255, 218, 138, 0.18)" : "rgba(150, 145, 190, 0.07)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 190, 0, Math.PI * 2);
    ctx.stroke();
    for (var t = 0; t < 12; t++) {
      var ang = (t / 12) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(ang) * 176, Math.sin(ang) * 176);
      ctx.lineTo(Math.cos(ang) * 204, Math.sin(ang) * 204);
      ctx.stroke();
    }
    ctx.restore();

    // Dust motes
    for (var d = 0; d < dust.length; d++) {
      var mote = dust[d];
      var twinkle = 0.55 + Math.sin(time * 2 + mote.phase) * 0.45;
      ctx.fillStyle = isPast
        ? "rgba(255, 224, 148, " + (mote.alpha * twinkle) + ")"
        : "rgba(186, 182, 220, " + (mote.alpha * 0.65 * twinkle) + ")";
      ctx.beginPath();
      ctx.arc(mote.x, mote.y, mote.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawWorld(isPast) {
    // Solid stone platforms
    for (var i = 0; i < level.solid.length; i++) {
      var p = level.solid[i];
      if (isPast) {
        ctx.fillStyle = "#5c432b";
        ctx.fillRect(p.x, p.y, p.w, p.h);
        ctx.fillStyle = "#d9a959";
        ctx.fillRect(p.x, p.y, p.w, 6);
        ctx.strokeStyle = "rgba(255, 224, 148, 0.35)";
      } else {
        ctx.fillStyle = "#222030";
        ctx.fillRect(p.x, p.y, p.w, p.h);
        ctx.fillStyle = "#353147";
        ctx.fillRect(p.x, p.y, p.w, 5);
        ctx.strokeStyle = "rgba(165, 160, 195, 0.14)";
      }
      ctx.lineWidth = 1;
      ctx.strokeRect(p.x + 0.5, p.y + 0.5, p.w - 1, p.h - 1);
    }

    // Past-only bridges
    for (var j = 0; j < level.past.length; j++) {
      var pp = level.past[j];
      if (isPast) {
        ctx.fillStyle = "rgba(242, 195, 98, 0.9)";
        ctx.fillRect(pp.x, pp.y, pp.w, pp.h);
        ctx.fillStyle = "#fff1c7";
        ctx.fillRect(pp.x, pp.y, pp.w, 4);
        ctx.strokeStyle = "#8f5f24";
        ctx.lineWidth = 1.5;
        ctx.strokeRect(pp.x, pp.y, pp.w, pp.h);
      } else {
        ctx.save();
        ctx.setLineDash([6, 6]);
        ctx.strokeStyle = "rgba(235, 198, 120, 0.24)";
        ctx.lineWidth = 1.5;
        ctx.strokeRect(pp.x + 1, pp.y + 1, pp.w - 2, pp.h - 2);
        ctx.restore();
      }
    }

    // Gate
    if (level.gate && !level.gate.open) {
      var g = level.gate;
      ctx.fillStyle = isPast ? "#8e622c" : "#3a3048";
      ctx.fillRect(g.x, g.y, g.w, g.h);
      ctx.strokeStyle = isPast ? "#ffd984" : "#8075a6";
      ctx.lineWidth = 2;
      ctx.strokeRect(g.x, g.y, g.w, g.h);
    }

    // Switch
    if (level.switchObj) {
      var sw = level.switchObj;
      var visible = isPast || !sw.requiresPast || sw.activated;
      if (visible) {
        ctx.beginPath();
        ctx.arc(sw.x, sw.y, 12, 0, Math.PI * 2);
        ctx.fillStyle = sw.activated ? "#ffe296" : (isPast ? "#e8a94a" : "#786e96");
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = sw.activated ? "#fff5d6" : "#251c2e";
        ctx.stroke();
      }
    }

    // Goal Time Gate
    var goal = level.goal;
    var gx = goal.x + goal.w * 0.5;
    var gy = goal.y + goal.h * 0.5;
    var glow = ctx.createRadialGradient(gx, gy, 6, gx, gy, 54);
    glow.addColorStop(0, "rgba(255, 229, 156, 0.85)");
    glow.addColorStop(0.5, "rgba(229, 174, 78, 0.25)");
    glow.addColorStop(1, "rgba(229, 174, 78, 0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(gx, gy, 54, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#1f1824";
    ctx.beginPath();
    ctx.roundRect(goal.x, goal.y, goal.w, goal.h, [22, 22, 4, 4]);
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = "#f2c66d";
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(gx, gy + 4, 10 + Math.sin(time * 4) * 2, 0, Math.PI * 2);
    ctx.fillStyle = "#ffeab3";
    ctx.fill();

    // Shards
    for (var s = 0; s < level.shards.length; s++) {
      var sh = level.shards[s];
      if (sh.taken) continue;
      var bob = Math.sin(time * 3.5 + s) * 4;
      ctx.save();
      ctx.translate(sh.x, sh.y + bob);
      ctx.rotate(time * 1.1 + s);
      ctx.fillStyle = isPast ? "#fff2c2" : "#f0c15e";
      ctx.beginPath();
      ctx.moveTo(0, -11);
      ctx.lineTo(8, 0);
      ctx.lineTo(0, 11);
      ctx.lineTo(-8, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // Hazards (shadow embers active in Present, faded in Past)
    for (var h = 0; h < level.hazards.length; h++) {
      var haz = level.hazards[h];
      ctx.save();
      ctx.translate(haz.x, haz.y);
      if (isPast) {
        ctx.strokeStyle = "rgba(255, 225, 165, 0.45)";
        ctx.setLineDash([3, 3]);
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(0, 0, haz.r, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        var hg = ctx.createRadialGradient(0, 0, 2, 0, 0, haz.r * 1.9);
        hg.addColorStop(0, "rgba(255, 110, 92, 0.95)");
        hg.addColorStop(0.55, "rgba(180, 42, 62, 0.45)");
        hg.addColorStop(1, "rgba(180, 42, 62, 0)");
        ctx.fillStyle = hg;
        ctx.beginPath();
        ctx.arc(0, 0, haz.r * 1.9, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#ffcabd";
        ctx.beginPath();
        ctx.arc(0, 0, haz.r * 0.48, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  function drawPlayer() {
    var cx = player.x + player.w * 0.5;
    var bottomY = player.y + player.h;

    ctx.save();
    ctx.translate(cx, bottomY);
    ctx.scale(player.squashX * player.facing, player.squashY);

    // Cloak shadow/body
    ctx.fillStyle = "#e8dcc4";
    ctx.beginPath();
    ctx.roundRect(-player.w * 0.5, -player.h, player.w, player.h - 4, [10, 10, 4, 4]);
    ctx.fill();

    // Scarf
    ctx.fillStyle = "#d99d43";
    ctx.fillRect(-13, -24, 24, 5);

    // Camera lens eye
    ctx.fillStyle = "#1d1a26";
    ctx.beginPath();
    ctx.arc(4, -22, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ffe596";
    ctx.beginPath();
    ctx.arc(5, -22, 2.6, 0, Math.PI * 2);
    ctx.fill();

    // Tiny legs
    var stride = player.grounded && Math.abs(player.vx) > 10 ? Math.sin(player.runCycle) * 4 : 0;
    ctx.strokeStyle = "#3a2e38";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-5, -4);
    ctx.lineTo(-5 + stride, 0);
    ctx.moveTo(5, -4);
    ctx.lineTo(5 - stride, 0);
    ctx.stroke();

    ctx.restore();
  }

  function drawApertureRing() {
    ctx.save();
    ctx.translate(aperture.x, aperture.y);

    // Outer brass bezel
    ctx.beginPath();
    ctx.arc(0, 0, aperture.radius, 0, Math.PI * 2);
    ctx.lineWidth = aperture.pinned ? 4 : 2.5;
    ctx.strokeStyle = aperture.pinned ? "#ffe6a3" : "rgba(242, 198, 109, 0.88)";
    ctx.stroke();

    // Subtle iris ticks
    for (var i = 0; i < 8; i++) {
      var a = (i / 8) * Math.PI * 2 + (aperture.pinned ? 0 : time * 0.25);
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * (aperture.radius - 7), Math.sin(a) * (aperture.radius - 7));
      ctx.lineTo(Math.cos(a) * (aperture.radius + 7), Math.sin(a) * (aperture.radius + 7));
      ctx.strokeStyle = "rgba(255, 226, 152, 0.72)";
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // Center reticle
    ctx.strokeStyle = "rgba(255, 232, 168, 0.45)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-7, 0);
    ctx.lineTo(7, 0);
    ctx.moveTo(0, -7);
    ctx.lineTo(0, 7);
    ctx.stroke();

    ctx.restore();
  }

  function drawParticles() {
    for (var i = 0; i < particles.length; i++) {
      var pt = particles[i];
      var a = Math.max(0, pt.life / pt.maxLife);
      ctx.globalAlpha = a;
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawHUD() {
    var collectedHere = 0;
    for (var i = 0; i < level.shards.length; i++) {
      if (level.shards[i].taken) collectedHere++;
    }

    ctx.save();
    ctx.fillStyle = "rgba(244, 232, 206, 0.92)";
    ctx.font = "600 16px Georgia, serif";
    ctx.textAlign = "left";
    ctx.fillText(level.name, 22, 32);

    ctx.fillStyle = "rgba(220, 208, 185, 0.65)";
    ctx.font = "12px system-ui, -apple-system, sans-serif";
    ctx.fillText(level.subtitle, 22, 50);

    ctx.textAlign = "right";
    ctx.fillStyle = "#f2c66d";
    ctx.font = "600 14px system-ui, -apple-system, sans-serif";
    ctx.fillText("Shards  " + collectedHere + " / " + level.shards.length, WIDTH - 22, 32);

    ctx.fillStyle = aperture.pinned ? "#ffe6a3" : "rgba(220, 208, 185, 0.6)";
    ctx.font = "12px system-ui, -apple-system, sans-serif";
    ctx.fillText(aperture.pinned ? "LENS PINNED" : "LENS LIVE", WIDTH - 22, 50);
    ctx.restore();
  }

  function drawTitleOverlay() {
    ctx.save();
    ctx.fillStyle = "rgba(10, 8, 16, 0.42)";
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    ctx.textAlign = "center";

    // Eyebrow
    ctx.fillStyle = "rgba(242, 198, 109, 0.82)";
    ctx.font = "600 12px system-ui, -apple-system, sans-serif";
    ctx.fillText("A  T I M E - L E N S   P L A T F O R M E R", WIDTH * 0.5, 196);

    // Main title
    ctx.shadowColor = "rgba(242, 198, 109, 0.45)";
    ctx.shadowBlur = 24;
    ctx.fillStyle = "#f7e6bf";
    ctx.font = "700 58px Georgia, serif";
    ctx.fillText("CHRONICLE APERTURE", WIDTH * 0.5, 258);
    ctx.shadowBlur = 0;

    // Decorative rule
    ctx.strokeStyle = "rgba(242, 198, 109, 0.6)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(WIDTH * 0.5 - 150, 282);
    ctx.lineTo(WIDTH * 0.5 + 150, 282);
    ctx.stroke();

    // Prompt
    var pulse = 0.65 + Math.sin(time * 3.2) * 0.35;
    ctx.fillStyle = "rgba(255, 232, 168, " + pulse + ")";
    ctx.font = "600 16px system-ui, -apple-system, sans-serif";
    ctx.fillText("CLICK OR PRESS SPACE TO BEGIN", WIDTH * 0.5, 344);

    ctx.restore();
  }

  function drawLevelClearOverlay() {
    ctx.save();
    ctx.fillStyle = "rgba(12, 10, 18, 0.5)";
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    ctx.textAlign = "center";
    ctx.fillStyle = "#ffe59c";
    ctx.font = "700 40px Georgia, serif";
    ctx.fillText("Archive Restored", WIDTH * 0.5, HEIGHT * 0.5);
    ctx.restore();
  }

  function drawVictoryOverlay() {
    ctx.save();
    ctx.fillStyle = "rgba(10, 8, 16, 0.62)";
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    ctx.textAlign = "center";
    ctx.fillStyle = "#f7e6bf";
    ctx.font = "700 48px Georgia, serif";
    ctx.fillText("Chronicle Complete", WIDTH * 0.5, 236);
    ctx.fillStyle = "#f2c66d";
    ctx.font = "600 18px system-ui, -apple-system, sans-serif";
    ctx.fillText("Shards Recovered: " + totalShardsCollected, WIDTH * 0.5, 282);
    ctx.fillStyle = "rgba(255, 232, 168, 0.85)";
    ctx.font = "600 15px system-ui, -apple-system, sans-serif";
    ctx.fillText("Click or press Space to play again", WIDTH * 0.5, 340);
    ctx.restore();
  }

  function render() {
    ctx.save();
    if (shakeTime > 0) {
      var sx = (Math.random() - 0.5) * shakeMag * 2;
      var sy = (Math.random() - 0.5) * shakeMag * 2;
      ctx.translate(sx, sy);
    }

    // Present layer
    drawBackground(false);
    drawWorld(false);

    // Clipped Past layer inside the circular Aperture
    ctx.save();
    ctx.beginPath();
    ctx.arc(aperture.x, aperture.y, aperture.radius, 0, Math.PI * 2);
    ctx.clip();
    drawBackground(true);
    drawWorld(true);
    ctx.restore();

    drawApertureRing();
    if (state !== "title") {
      drawPlayer();
    }
    drawParticles();

    if (state === "title") {
      drawTitleOverlay();
    } else if (state === "playing") {
      drawHUD();
    } else if (state === "level_clear") {
      drawHUD();
      drawLevelClearOverlay();
    } else if (state === "victory") {
      drawVictoryOverlay();
    }

    ctx.restore();
  }

  function loop(timestamp) {
    if (!lastTime) lastTime = timestamp;
    var dt = Math.min(0.05, (timestamp - lastTime) / 1000);
    lastTime = timestamp;

    update(dt);
    render();
    requestAnimationFrame(loop);
  }

  requestAnimationFrame(loop);
})();
