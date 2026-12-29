(function () {
  "use strict";

  var canvas = document.getElementById("gameCanvas");
  var ctx = canvas.getContext("2d");

  var WIDTH = 960;
  var HEIGHT = 540;

  // Manuscript play area inside the gilded border
  var PAGE = { x: 64, y: 76, w: WIDTH - 128, h: HEIGHT - 134 };

  // Explicit game states: "menu", "playing", "paused", "win", "lose"
  var GAME_STATE = {
    MENU: "menu",
    PLAYING: "playing",
    PAUSED: "paused",
    WIN: "win",
    LOSE: "lose"
  };

  var state = GAME_STATE.MENU;
  var time = 0;
  var lastTimestamp = 0;

  // Level transition banner (stays inside "playing" while briefly celebrating Level 1 clear)
  var levelTransitionTimer = 0;

  var levels = [
    {
      folio: "Folio I",
      name: "The Marginalia Folio",
      subtitle: "Calm tutorial · 2 belts · Every 3rd shutter reverses the nearby belt",
      targetCaptures: 6,
      maxMisses: 4,
      timeLimit: null, // untimed tutorial
      spawnInterval: 2.35,
      lightDuration: 11.0,
      belts: [
        { y: 205, h: 46, speed: 62, dir: 1, scroll: 0, flash: 0 },
        { y: 345, h: 46, speed: 56, dir: -1, scroll: 0, flash: 0 }
      ],
      inks: []
    },
    {
      folio: "Folio II",
      name: "The Inkwell Scriptorium",
      subtitle: "3 belts · Moving ink dims lights · Beat the hourglass",
      targetCaptures: 9,
      maxMisses: 4,
      timeLimit: 55, // countdown timer in seconds
      spawnInterval: 1.75,
      lightDuration: 8.6,
      belts: [
        { y: 170, h: 42, speed: 78, dir: 1, scroll: 0, flash: 0 },
        { y: 278, h: 42, speed: 92, dir: -1, scroll: 0, flash: 0 },
        { y: 386, h: 42, speed: 82, dir: 1, scroll: 0, flash: 0 }
      ],
      inks: [
        { x: 260, y: 190, r: 34, vx: 68, vy: 52, phase: 0 },
        { x: 700, y: 360, r: 40, vx: -62, vy: -58, phase: 2.1 }
      ]
    }
  ];

  var currentLevelIndex = 0;
  var activeLevel = null;

  var shutter = {
    x: WIDTH * 0.5,
    y: HEIGHT * 0.5,
    beltIndex: 0,
    radius: 56,
    minRadius: 28,
    maxRadius: 96,
    snapTimer: 0,
    snapDuration: 0.24,
    shotCount: 0, // 0, 1, 2 -> on 3rd shot reverses adjacent belts
    pulseTimer: 0,
    smudgeTimer: 0
  };

  var stats = {
    score: 0,
    captured: 0,
    misses: 0,
    timeLeft: 0,
    loseReason: ""
  };

  var silhouettes = [];
  var particles = [];
  var spawnTimer = 0.6;
  var nextSilId = 1;

  var keys = {};
  var mouse = { x: WIDTH * 0.5, y: HEIGHT * 0.5, inside: false };

  function cloneLevel(index) {
    var src = levels[index];
    return {
      folio: src.folio,
      name: src.name,
      subtitle: src.subtitle,
      targetCaptures: src.targetCaptures,
      maxMisses: src.maxMisses,
      timeLimit: src.timeLimit,
      spawnInterval: src.spawnInterval,
      lightDuration: src.lightDuration,
      belts: src.belts.map(function (b) {
        return { y: b.y, h: b.h, speed: b.speed, dir: b.dir, scroll: 0, flash: 0 };
      }),
      inks: src.inks.map(function (k) {
        return { x: k.x, y: k.y, r: k.r, vx: k.vx, vy: k.vy, phase: k.phase };
      })
    };
  }

  function startLevel(index, keepScore) {
    currentLevelIndex = index;
    activeLevel = cloneLevel(index);
    silhouettes = [];
    particles = [];
    spawnTimer = 0.45;
    levelTransitionTimer = 0;

    if (!keepScore) {
      stats.score = 0;
    }
    stats.captured = 0;
    stats.misses = 0;
    stats.timeLeft = activeLevel.timeLimit !== null ? activeLevel.timeLimit : 0;
    stats.loseReason = "";

    shutter.beltIndex = 0;
    shutter.x = WIDTH * 0.5;
    shutter.y = activeLevel.belts[0].y + activeLevel.belts[0].h * 0.5;
    shutter.radius = 56;
    shutter.shotCount = 0;
    shutter.snapTimer = 0;
    shutter.pulseTimer = 0;
    shutter.smudgeTimer = 0;

    spawnSilhouette(0);
    if (activeLevel.belts.length > 1) {
      spawnSilhouette(1);
    }
  }

  function startGame() {
    state = GAME_STATE.PLAYING;
    startLevel(0, false);
  }

  function restartCurrentLevel() {
    state = GAME_STATE.PLAYING;
    startLevel(currentLevelIndex, currentLevelIndex > 0);
  }

  function togglePause() {
    if (state === GAME_STATE.PLAYING) {
      state = GAME_STATE.PAUSED;
    } else if (state === GAME_STATE.PAUSED) {
      state = GAME_STATE.PLAYING;
      lastTimestamp = 0;
    }
  }

  function spawnSilhouette(forcedBeltIndex) {
    var belts = activeLevel.belts;
    var bi = typeof forcedBeltIndex === "number"
      ? forcedBeltIndex
      : Math.floor(Math.random() * belts.length);
    var belt = belts[bi];
    var fromLeft = belt.dir > 0;
    silhouettes.push({
      id: nextSilId++,
      beltIndex: bi,
      x: fromLeft ? PAGE.x + 18 : PAGE.x + PAGE.w - 18,
      y: belt.y + belt.h * 0.5,
      light: 1.0,
      fadeRate: 1 / activeLevel.lightDuration,
      captured: false,
      style: Math.floor(Math.random() * 3), // 0: scholar, 1: bird, 2: lantern-bearer
      bobPhase: Math.random() * Math.PI * 2
    });
  }

  function addParticles(x, y, color, count, speed) {
    for (var i = 0; i < count; i++) {
      var a = Math.random() * Math.PI * 2;
      var s = (0.3 + Math.random() * 0.7) * speed;
      particles.push({
        x: x,
        y: y,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s,
        life: 0.35 + Math.random() * 0.4,
        maxLife: 0.75,
        r: 1.8 + Math.random() * 2.8,
        color: color
      });
    }
  }

  function triggerShutter() {
    if (state !== GAME_STATE.PLAYING || levelTransitionTimer > 0) return;

    shutter.snapTimer = shutter.snapDuration;
    shutter.shotCount += 1;

    // Check ink smudge
    for (var k = 0; k < activeLevel.inks.length; k++) {
      var ink = activeLevel.inks[k];
      var ikdx = shutter.x - ink.x;
      var ikdy = shutter.y - ink.y;
      if (ikdx * ikdx + ikdy * ikdy <= (shutter.radius + ink.r * 0.5) * (shutter.radius + ink.r * 0.5)) {
        shutter.smudgeTimer = 0.85;
      }
    }

    // Capture silhouettes inside the iris ring
    var capturedAny = false;
    for (var i = silhouettes.length - 1; i >= 0; i--) {
      var s = silhouettes[i];
      var dx = s.x - shutter.x;
      var dy = s.y - shutter.y;
      if (dx * dx + dy * dy <= (shutter.radius + 10) * (shutter.radius + 10)) {
        var bonus = Math.round(100 + s.light * 150);
        stats.score += bonus;
        stats.captured += 1;
        capturedAny = true;
        addParticles(s.x, s.y, "#f4cf6f", 16, 130);
        silhouettes.splice(i, 1);
      }
    }

    if (!capturedAny) {
      addParticles(shutter.x, shutter.y, "rgba(196, 162, 92, 0.75)", 7, 65);
    }

    // Every 3rd shutter use reverses the belt(s) adjacent to the shutter
    if (shutter.shotCount >= 3) {
      shutter.shotCount = 0;
      shutter.pulseTimer = 0.65;
      reverseAdjacentBelts();
    }

    // Check level clear / win
    if (stats.captured >= activeLevel.targetCaptures) {
      if (currentLevelIndex + 1 < levels.length) {
        levelTransitionTimer = 1.6;
        addParticles(WIDTH * 0.5, HEIGHT * 0.5, "#f5d47a", 28, 170);
      } else {
        state = GAME_STATE.WIN;
        addParticles(WIDTH * 0.5, HEIGHT * 0.45, "#f5d47a", 36, 190);
      }
    }
  }

  function reverseAdjacentBelts() {
    var belts = activeLevel.belts;
    var threshold = 110;
    var reversedCount = 0;
    var closestIdx = 0;
    var closestDist = Infinity;

    for (var i = 0; i < belts.length; i++) {
      var centerY = belts[i].y + belts[i].h * 0.5;
      var dist = Math.abs(shutter.y - centerY);
      if (dist < closestDist) {
        closestDist = dist;
        closestIdx = i;
      }
      if (dist <= threshold) {
        belts[i].dir *= -1;
        belts[i].flash = 0.65;
        reversedCount++;
      }
    }

    // Guarantee at least the nearest belt reverses
    if (reversedCount === 0 && belts[closestIdx]) {
      belts[closestIdx].dir *= -1;
      belts[closestIdx].flash = 0.65;
    }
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
    mouse.x = Math.max(PAGE.x, Math.min(PAGE.x + PAGE.w, pt.x));
    mouse.y = Math.max(PAGE.y, Math.min(PAGE.y + PAGE.h, pt.y));
    mouse.inside = true;
  });

  canvas.addEventListener("mouseleave", function () {
    mouse.inside = false;
  });

  canvas.addEventListener("mousedown", function (evt) {
    if (evt.button !== 0) return;
    var pt = canvasCoords(evt);
    mouse.x = Math.max(PAGE.x, Math.min(PAGE.x + PAGE.w, pt.x));
    mouse.y = Math.max(PAGE.y, Math.min(PAGE.y + PAGE.h, pt.y));
    shutter.x = mouse.x;
    shutter.y = mouse.y;

    if (state === GAME_STATE.MENU || state === GAME_STATE.WIN || state === GAME_STATE.LOSE) {
      startGame();
      return;
    }
    if (state === GAME_STATE.PAUSED) {
      togglePause();
      return;
    }
    triggerShutter();
  });

  function clearHeldKeys() {
    keys = {};
  }

  window.addEventListener("blur", clearHeldKeys);

  window.addEventListener("keydown", function (evt) {
    var code = evt.code;
    if (code === "Space" || code === "ArrowUp" || code === "ArrowDown" || code === "ArrowLeft" || code === "ArrowRight") {
      evt.preventDefault();
    }

    var isRepeat = evt.repeat;
    keys[code] = true;

    if (code === "KeyP" || code === "Escape") {
      if (!isRepeat && (state === GAME_STATE.PLAYING || state === GAME_STATE.PAUSED)) {
        togglePause();
      }
      return;
    }

    if (code === "KeyR" && !isRepeat) {
      if (state === GAME_STATE.PLAYING || state === GAME_STATE.PAUSED || state === GAME_STATE.LOSE) {
        restartCurrentLevel();
      } else if (state === GAME_STATE.WIN) {
        startGame();
      }
      return;
    }

    if (code === "Enter" && !isRepeat) {
      if (state === GAME_STATE.MENU || state === GAME_STATE.WIN || state === GAME_STATE.LOSE) {
        startGame();
      }
      return;
    }

    if (state === GAME_STATE.PLAYING && !isRepeat) {
      if (code === "Space") {
        triggerShutter();
      } else if (code === "KeyW" || code === "ArrowUp") {
        shutter.beltIndex = Math.max(0, shutter.beltIndex - 1);
      } else if (code === "KeyS" || code === "ArrowDown") {
        shutter.beltIndex = Math.min(activeLevel.belts.length - 1, shutter.beltIndex + 1);
      }
    }
  });

  window.addEventListener("keyup", function (evt) {
    keys[evt.code] = false;
  });

  function updateParticles(dt) {
    for (var i = particles.length - 1; i >= 0; i--) {
      var p = particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= Math.max(0, 1 - dt * 2.2);
      p.vy *= Math.max(0, 1 - dt * 2.2);
      p.life -= dt;
      if (p.life <= 0) {
        particles.splice(i, 1);
      }
    }
  }

  function update(dt) {
    time += dt;
    updateParticles(dt);

    if (state === GAME_STATE.MENU) {
      shutter.x = WIDTH * 0.5 + Math.cos(time * 0.7) * 180;
      shutter.y = HEIGHT * 0.52 + Math.sin(time * 1.1) * 65;
      return;
    }

    if (state === GAME_STATE.PAUSED || state === GAME_STATE.WIN || state === GAME_STATE.LOSE) {
      return;
    }

    // Playing state
    if (levelTransitionTimer > 0) {
      levelTransitionTimer -= dt;
      if (levelTransitionTimer <= 0) {
        startLevel(currentLevelIndex + 1, true);
      }
      return;
    }

    // Slide aperture horizontally with A/D or Left/Right
    var moveX = 0;
    if (keys["ArrowLeft"] || keys["KeyA"]) moveX -= 1;
    if (keys["ArrowRight"] || keys["KeyD"]) moveX += 1;

    if (moveX !== 0) {
      var kSpeed = 420;
      shutter.x += moveX * kSpeed * dt;
    }

    // Smoothly align vertically to the selected belt (W/S or Up/Down)
    var targetBelt = activeLevel.belts[shutter.beltIndex];
    var targetY = targetBelt.y + targetBelt.h * 0.5;
    shutter.y += (targetY - shutter.y) * Math.min(1, dt * 16);

    // Close (Q) or open (E) the iris aperture
    var irisSpeed = 110;
    if (keys["KeyQ"]) {
      shutter.radius = Math.max(shutter.minRadius, shutter.radius - irisSpeed * dt);
    }
    if (keys["KeyE"]) {
      shutter.radius = Math.min(shutter.maxRadius, shutter.radius + irisSpeed * dt);
    }

    shutter.x = Math.max(PAGE.x, Math.min(PAGE.x + PAGE.w, shutter.x));
    shutter.y = Math.max(PAGE.y, Math.min(PAGE.y + PAGE.h, shutter.y));

    if (shutter.snapTimer > 0) shutter.snapTimer = Math.max(0, shutter.snapTimer - dt);
    if (shutter.pulseTimer > 0) shutter.pulseTimer = Math.max(0, shutter.pulseTimer - dt);
    if (shutter.smudgeTimer > 0) shutter.smudgeTimer = Math.max(0, shutter.smudgeTimer - dt);

    // Timer for timed levels (Level 2)
    if (activeLevel.timeLimit !== null) {
      stats.timeLeft = Math.max(0, stats.timeLeft - dt);
      if (stats.timeLeft <= 0) {
        stats.loseReason = "The hourglass ran dry.";
        state = GAME_STATE.LOSE;
        return;
      }
    }

    // Update conveyor belts
    for (var b = 0; b < activeLevel.belts.length; b++) {
      var belt = activeLevel.belts[b];
      belt.scroll += belt.speed * belt.dir * dt;
      if (belt.flash > 0) belt.flash = Math.max(0, belt.flash - dt);
    }

    // Update moving ink (Level 2)
    for (var k = 0; k < activeLevel.inks.length; k++) {
      var ink = activeLevel.inks[k];
      ink.x += ink.vx * dt;
      ink.y += ink.vy * dt;
      ink.phase += dt * 2.2;
      if (ink.x - ink.r < PAGE.x + 12 || ink.x + ink.r > PAGE.x + PAGE.w - 12) {
        ink.vx *= -1;
        ink.x = Math.max(PAGE.x + 12 + ink.r, Math.min(PAGE.x + PAGE.w - 12 - ink.r, ink.x));
      }
      if (ink.y - ink.r < PAGE.y + 12 || ink.y + ink.r > PAGE.y + PAGE.h - 12) {
        ink.vy *= -1;
        ink.y = Math.max(PAGE.y + 12 + ink.r, Math.min(PAGE.y + PAGE.h - 12 - ink.r, ink.y));
      }
    }

    // Spawn new silhouettes
    spawnTimer -= dt;
    if (spawnTimer <= 0) {
      spawnTimer = activeLevel.spawnInterval;
      if (silhouettes.length < 7) {
        spawnSilhouette();
      }
    }

    // Update silhouettes
    for (var i = silhouettes.length - 1; i >= 0; i--) {
      var s = silhouettes[i];
      var sBelt = activeLevel.belts[s.beltIndex];
      s.x += sBelt.speed * sBelt.dir * dt;
      s.bobPhase += dt * 4;

      var drain = s.fadeRate;
      // Moving ink accelerates light drain
      for (var m = 0; m < activeLevel.inks.length; m++) {
        var blob = activeLevel.inks[m];
        var dx = s.x - blob.x;
        var dy = s.y - blob.y;
        if (dx * dx + dy * dy <= (blob.r + 14) * (blob.r + 14)) {
          drain *= 2.4;
        }
      }
      s.light -= drain * dt;

      // Off the edge of the page or light completely faded
      var outOfBounds = s.x < PAGE.x - 10 || s.x > PAGE.x + PAGE.w + 10;
      if (s.light <= 0 || outOfBounds) {
        addParticles(Math.max(PAGE.x, Math.min(PAGE.x + PAGE.w, s.x)), s.y, "#4d382b", 10, 75);
        silhouettes.splice(i, 1);
        stats.misses += 1;
        if (stats.misses >= activeLevel.maxMisses) {
          stats.loseReason = "Too many silhouettes faded into shadow.";
          state = GAME_STATE.LOSE;
          return;
        }
      }
    }
  }

  function drawParchmentBackground() {
    var grad = ctx.createRadialGradient(WIDTH * 0.5, HEIGHT * 0.5, 60, WIDTH * 0.5, HEIGHT * 0.5, 620);
    grad.addColorStop(0, "#f4e6c4");
    grad.addColorStop(0.68, "#e6cfa0");
    grad.addColorStop(1, "#c8a770");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    // Subtle ruled folio lines
    ctx.strokeStyle = "rgba(122, 86, 44, 0.09)";
    ctx.lineWidth = 1;
    for (var y = PAGE.y + 18; y < PAGE.y + PAGE.h; y += 28) {
      ctx.beginPath();
      ctx.moveTo(PAGE.x, y);
      ctx.lineTo(PAGE.x + PAGE.w, y);
      ctx.stroke();
    }

    // Illuminated double border
    ctx.strokeStyle = "#7a5328";
    ctx.lineWidth = 3;
    ctx.strokeRect(22, 22, WIDTH - 44, HEIGHT - 44);
    ctx.strokeStyle = "#c9973e";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(30, 30, WIDTH - 60, HEIGHT - 60);

    // Inner manuscript frame
    ctx.strokeStyle = "rgba(92, 60, 28, 0.45)";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(PAGE.x, PAGE.y, PAGE.w, PAGE.h);

    // Corner gilded ornaments
    var corners = [
      [30, 30], [WIDTH - 30, 30],
      [30, HEIGHT - 30], [WIDTH - 30, HEIGHT - 30]
    ];
    for (var c = 0; c < corners.length; c++) {
      ctx.fillStyle = "#c9973e";
      ctx.beginPath();
      ctx.arc(corners[c][0], corners[c][1], 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#5a3a18";
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }

  function drawBelts() {
    if (!activeLevel) return;
    for (var i = 0; i < activeLevel.belts.length; i++) {
      var b = activeLevel.belts[i];

      // Belt track
      ctx.fillStyle = b.flash > 0 ? "#8a5a26" : "#3f2e1f";
      ctx.fillRect(PAGE.x, b.y, PAGE.w, b.h);

      // Gold-leaf top/bottom trim
      ctx.fillStyle = b.flash > 0 ? "#f8db84" : "#b88a44";
      ctx.fillRect(PAGE.x, b.y, PAGE.w, 3);
      ctx.fillRect(PAGE.x, b.y + b.h - 3, PAGE.w, 3);

      // Scrolling directional chevrons
      ctx.save();
      ctx.beginPath();
      ctx.rect(PAGE.x, b.y, PAGE.w, b.h);
      ctx.clip();

      var spacing = 52;
      var offset = ((b.scroll % spacing) + spacing) % spacing;
      ctx.strokeStyle = b.flash > 0 ? "rgba(255, 232, 160, 0.9)" : "rgba(232, 194, 118, 0.42)";
      ctx.lineWidth = 2;
      for (var x = PAGE.x - spacing + offset; x < PAGE.x + PAGE.w + spacing; x += spacing) {
        var cy = b.y + b.h * 0.5;
        var tip = 7 * b.dir;
        ctx.beginPath();
        ctx.moveTo(x - tip, cy - 9);
        ctx.lineTo(x + tip, cy);
        ctx.lineTo(x - tip, cy + 9);
        ctx.stroke();
      }
      ctx.restore();

      // Inked rollers on each end
      var rollerEnds = [PAGE.x, PAGE.x + PAGE.w];
      for (var r = 0; r < rollerEnds.length; r++) {
        ctx.fillStyle = "#5c3d1e";
        ctx.beginPath();
        ctx.arc(rollerEnds[r], b.y + b.h * 0.5, b.h * 0.54, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "#d9b061";
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }
  }

  function drawSilhouettes() {
    for (var i = 0; i < silhouettes.length; i++) {
      var s = silhouettes[i];
      var bob = Math.sin(s.bobPhase) * 2.5;
      var x = s.x;
      var y = s.y + bob;
      var l = Math.max(0, Math.min(1, s.light));

      // Fading candlelight halo
      var glowR = 16 + l * 30;
      var glow = ctx.createRadialGradient(x, y, 2, x, y, glowR);
      glow.addColorStop(0, "rgba(255, 230, 145, " + (0.25 + l * 0.6) + ")");
      glow.addColorStop(0.55, "rgba(220, 162, 62, " + (l * 0.25) + ")");
      glow.addColorStop(1, "rgba(220, 162, 62, 0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(x, y, glowR, 0, Math.PI * 2);
      ctx.fill();

      // Crisp ink silhouette figure
      ctx.save();
      ctx.translate(x, y);
      ctx.fillStyle = l < 0.25 ? "#5a3228" : "#1f1510";
      // Head
      ctx.beginPath();
      ctx.arc(0, -10, 6.5, 0, Math.PI * 2);
      ctx.fill();
      // Robed body
      ctx.beginPath();
      ctx.moveTo(-9, 13);
      ctx.quadraticCurveTo(-8, -2, 0, -4);
      ctx.quadraticCurveTo(8, -2, 9, 13);
      ctx.closePath();
      ctx.fill();

      // Tiny light ring around figure
      ctx.strokeStyle = l < 0.3 ? "rgba(210, 72, 48, 0.9)" : "rgba(255, 224, 130, 0.9)";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, 19, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * l);
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawInkHazards() {
    if (!activeLevel) return;
    for (var i = 0; i < activeLevel.inks.length; i++) {
      var ink = activeLevel.inks[i];
      ctx.save();
      ctx.translate(ink.x, ink.y);
      ctx.fillStyle = "rgba(32, 22, 18, 0.78)";
      ctx.beginPath();
      for (var a = 0; a < 10; a++) {
        var ang = (a / 10) * Math.PI * 2;
        var wobble = 1 + Math.sin(ink.phase + a * 1.9) * 0.14;
        var px = Math.cos(ang) * ink.r * wobble;
        var py = Math.sin(ang) * ink.r * wobble;
        if (a === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "rgba(180, 130, 62, 0.35)";
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawShutter() {
    ctx.save();
    ctx.translate(shutter.x, shutter.y);

    // 3rd-shot reversal pulse ring
    if (shutter.pulseTimer > 0) {
      var pr = shutter.radius + (1 - shutter.pulseTimer / 0.65) * 95;
      ctx.strokeStyle = "rgba(244, 198, 92, " + (shutter.pulseTimer / 0.65) + ")";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, 0, pr, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Iris closing animation on snap
    var snapProgress = shutter.snapTimer > 0
      ? Math.sin((shutter.snapTimer / shutter.snapDuration) * Math.PI)
      : 0;

    if (snapProgress > 0) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(0, 0, shutter.radius, 0, Math.PI * 2);
      ctx.clip();
      ctx.fillStyle = "rgba(38, 26, 16, " + (snapProgress * 0.85) + ")";
      ctx.beginPath();
      ctx.arc(0, 0, shutter.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "rgba(255, 236, 178, " + (snapProgress * 0.65) + ")";
      ctx.beginPath();
      ctx.arc(0, 0, shutter.radius * (1 - snapProgress * 0.72), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Ink smudge tint if shutter touched ink
    if (shutter.smudgeTimer > 0) {
      ctx.fillStyle = "rgba(32, 22, 18, " + (shutter.smudgeTimer * 0.32) + ")";
      ctx.beginPath();
      ctx.arc(0, 0, shutter.radius, 0, Math.PI * 2);
      ctx.fill();
    }

    // Brass aperture bezel
    ctx.strokeStyle = shutter.shotCount === 2 ? "#ffd466" : "#8f6224";
    ctx.lineWidth = shutter.shotCount === 2 ? 4 : 3;
    ctx.beginPath();
    ctx.arc(0, 0, shutter.radius, 0, Math.PI * 2);
    ctx.stroke();

    // Inner reticle ticks
    for (var i = 0; i < 8; i++) {
      var ang = (i / 8) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(ang) * (shutter.radius - 7), Math.sin(ang) * (shutter.radius - 7));
      ctx.lineTo(Math.cos(ang) * (shutter.radius + 5), Math.sin(ang) * (shutter.radius + 5));
      ctx.strokeStyle = "rgba(92, 58, 24, 0.78)";
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    ctx.restore();
  }

  function drawParticles() {
    for (var i = 0; i < particles.length; i++) {
      var p = particles[i];
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawHUD() {
    if (!activeLevel) return;
    ctx.save();
    ctx.fillStyle = "#3a2514";
    ctx.font = "700 18px Georgia, serif";
    ctx.textAlign = "left";
    ctx.fillText(activeLevel.folio + " — " + activeLevel.name, PAGE.x, 56);

    ctx.textAlign = "right";
    ctx.font = "600 14px system-ui, -apple-system, sans-serif";
    ctx.fillStyle = "#4d3219";
    var rightText = "Captured: " + stats.captured + "/" + activeLevel.targetCaptures +
      "   ·   Misses: " + stats.misses + "/" + activeLevel.maxMisses;
    if (activeLevel.timeLimit !== null) {
      rightText += "   ·   Time: " + Math.ceil(stats.timeLeft) + "s";
    }
    ctx.fillText(rightText, PAGE.x + PAGE.w, 55);

    // Bottom margin: Shutter reversal pips (every 3rd reverses adjacent belts)
    ctx.textAlign = "left";
    ctx.font = "600 13px system-ui, -apple-system, sans-serif";
    ctx.fillStyle = "#5c3b1e";
    ctx.fillText("Reversal Shutter:", PAGE.x, HEIGHT - 36);
    for (var p = 0; p < 3; p++) {
      var px = PAGE.x + 128 + p * 22;
      var py = HEIGHT - 41;
      ctx.beginPath();
      ctx.arc(px, py, 6.5, 0, Math.PI * 2);
      ctx.fillStyle = p < shutter.shotCount ? "#d4942e" : "rgba(92, 59, 30, 0.18)";
      ctx.fill();
      ctx.strokeStyle = "#5c3b1e";
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    ctx.textAlign = "right";
    ctx.fillStyle = "#4d3219";
    ctx.font = "600 14px Georgia, serif";
    ctx.fillText("Score: " + stats.score, PAGE.x + PAGE.w, HEIGHT - 36);
    ctx.restore();
  }

  function drawOverlay(title, subtitle, actionText) {
    ctx.save();
    ctx.fillStyle = "rgba(38, 25, 14, 0.62)";
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    ctx.textAlign = "center";
    ctx.fillStyle = "#f9e8be";
    ctx.font = "700 50px Georgia, serif";
    ctx.fillText(title, WIDTH * 0.5, 224);

    ctx.strokeStyle = "rgba(232, 188, 96, 0.7)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(WIDTH * 0.5 - 150, 248);
    ctx.lineTo(WIDTH * 0.5 + 150, 248);
    ctx.stroke();

    ctx.fillStyle = "#f0d9a8";
    ctx.font = "16px Georgia, serif";
    ctx.fillText(subtitle, WIDTH * 0.5, 286);

    var pulse = 0.7 + Math.sin(time * 3.5) * 0.3;
    ctx.fillStyle = "rgba(255, 228, 148, " + pulse + ")";
    ctx.font = "600 15px system-ui, -apple-system, sans-serif";
    ctx.fillText(actionText, WIDTH * 0.5, 344);
    ctx.restore();
  }

  function render() {
    drawParchmentBackground();

    if (state !== GAME_STATE.MENU) {
      drawBelts();
      drawSilhouettes();
      drawInkHazards();
      drawShutter();
      drawParticles();
      drawHUD();

      if (levelTransitionTimer > 0) {
        drawOverlay("Folio I Complete", "Entering Folio II — The Inkwell Scriptorium", "Get ready...");
      }
    } else {
      drawShutter();
      drawOverlay(
        "CHRONICLE APERTURE",
        "Capture fading silhouettes on the manuscript before their lights go out",
        "CLICK OR PRESS SPACE TO BEGIN"
      );
    }

    if (state === GAME_STATE.PAUSED) {
      drawOverlay("PAUSED", "Folio held in suspension", "PRESS P, ESC, OR CLICK TO RESUME");
    } else if (state === GAME_STATE.WIN) {
      drawOverlay("MANUSCRIPT PRESERVED", "Final Score: " + stats.score, "CLICK OR PRESS SPACE TO PLAY AGAIN");
    } else if (state === GAME_STATE.LOSE) {
      drawOverlay("INK SPILLED", stats.loseReason + "  Score: " + stats.score, "CLICK, R, OR SPACE TO TRY AGAIN");
    }
  }

  function loop(timestamp) {
    if (!lastTimestamp) lastTimestamp = timestamp;
    var dt = Math.min(0.05, (timestamp - lastTimestamp) / 1000);
    lastTimestamp = timestamp;

    update(dt);
    render();
    requestAnimationFrame(loop);
  }

  requestAnimationFrame(loop);
})();
