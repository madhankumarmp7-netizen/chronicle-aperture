(function () {
  "use strict";

  var canvas = document.getElementById("gameCanvas");
  var ctx = canvas.getContext("2d");

  var WIDTH = 960;
  var HEIGHT = 540;

  // Manuscript play area: full page width, top 60px reserved for the HUD
  var HUD_HEIGHT = 60;
  var PAGE = { x: 0, y: HUD_HEIGHT, w: WIDTH, h: HEIGHT - HUD_HEIGHT - 54 };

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
      lightDuration: 12.0,
      belts: [
        { y: 200, h: 46, speed: 60, dir: 1, scroll: 0, flash: 0 },
        { y: 380, h: 46, speed: 60, dir: -1, scroll: 0, flash: 0 }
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
    radius: 36,
    minRadius: 15,
    maxRadius: 60,
    snapTimer: 0,
    snapDuration: 0.24,
    cooldownTimer: 0,
    cooldownDuration: 0.3,
    flashTimer: 0,
    shotCount: 0, // 0, 1, 2 -> on 3rd shot reverses adjacent belts
    pulseTimer: 0,
    smudgeTimer: 0
  };

  var stats = {
    score: 0,
    captured: 0,
    misses: 0,
    ink: 1,
    timeLeft: 0,
    loseReason: ""
  };

  var SILHOUETTE_SIZES = [
    { name: "small", radius: 24 },
    { name: "medium", radius: 36 },
    { name: "large", radius: 48 }
  ];

  var silhouettes = [];
  var capturedGallery = []; // captured silhouettes that fly to gold frames on the border
  var beltRespawnTimers = []; // 1s delay before a new silhouette appears on a belt
  var particles = [];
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
    capturedGallery = [];
    beltRespawnTimers = [];
    particles = [];
    levelTransitionTimer = 0;

    if (!keepScore) {
      stats.score = 0;
    }
    stats.captured = 0;
    stats.misses = 0;
    stats.ink = 1;
    stats.timeLeft = activeLevel.timeLimit !== null ? activeLevel.timeLimit : 0;
    stats.loseReason = "";

    shutter.beltIndex = 0;
    shutter.x = WIDTH * 0.5;
    shutter.y = activeLevel.belts[0].y + activeLevel.belts[0].h * 0.5;
    shutter.radius = 36;
    shutter.shotCount = 0;
    shutter.snapTimer = 0;
    shutter.cooldownTimer = 0;
    shutter.flashTimer = 0;
    shutter.pulseTimer = 0;
    shutter.smudgeTimer = 0;

    for (var bi = 0; bi < activeLevel.belts.length; bi++) {
      beltRespawnTimers.push(0);
      spawnSilhouette(bi);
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

  function hasSilhouetteOnBelt(beltIndex) {
    for (var i = 0; i < silhouettes.length; i++) {
      if (silhouettes[i].beltIndex === beltIndex) return true;
    }
    return false;
  }

  function spawnSilhouette(forcedBeltIndex) {
    var belts = activeLevel.belts;
    var bi = -1;
    if (typeof forcedBeltIndex === "number") {
      if (!hasSilhouetteOnBelt(forcedBeltIndex)) bi = forcedBeltIndex;
    } else {
      for (var i = 0; i < belts.length; i++) {
        if (!hasSilhouetteOnBelt(i)) {
          bi = i;
          break;
        }
      }
    }
    if (bi < 0) return;

    var belt = belts[bi];
    var fromLeft = belt.dir > 0;
    var size = SILHOUETTE_SIZES[Math.floor(Math.random() * SILHOUETTE_SIZES.length)];
    silhouettes.push({
      id: nextSilId++,
      beltIndex: bi,
      x: fromLeft ? PAGE.x + size.radius : PAGE.x + PAGE.w - size.radius,
      y: belt.y + belt.h * 0.5,
      sizeName: size.name,
      radius: size.radius,
      light: 1.0,
      fadeRate: 1 / activeLevel.lightDuration,
      captured: false,
      style: Math.floor(Math.random() * 5), // 0: dragon, 1: knight, 2: owl, 3: ship, 4: crown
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
    if (shutter.cooldownTimer > 0) return;

    shutter.snapTimer = shutter.snapDuration;
    shutter.cooldownTimer = shutter.cooldownDuration;
    shutter.flashTimer = 0.14;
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

    // Capture condition:
    // - normal capture: centers within 24px and iris radius within 8px of silhouette radius
    // - sharp capture:  centers within 12px and iris radius within 4px of silhouette radius
    var capturedAny = false;
    for (var i = silhouettes.length - 1; i >= 0; i--) {
      var s = silhouettes[i];
      var dx = s.x - shutter.x;
      var dy = s.y - shutter.y;
      var centerDist = Math.sqrt(dx * dx + dy * dy);
      var radiusDiff = Math.abs(shutter.radius - s.radius);

      if (centerDist <= 24 && radiusDiff <= 8) {
        var isSharp = (centerDist <= 12 && radiusDiff <= 4);
        var bonus = Math.round((isSharp ? 250 : 120) + s.light * 150);
        stats.score += bonus;
        stats.captured += 1;
        stats.ink = Math.max(1, stats.ink - 5);
        capturedAny = true;

        // Fly silhouette to a gold frame slot on the page border
        var slotIdx = capturedGallery.length;
        var slotX = 260 + slotIdx * 44;
        var slotY = HEIGHT - 30;
        capturedGallery.push({
          style: s.style,
          x: s.x,
          y: s.y,
          startX: s.x,
          startY: s.y,
          targetX: slotX,
          targetY: slotY,
          progress: 0,
          isSharp: isSharp
        });

        // New silhouette appears on that belt after 1 second
        beltRespawnTimers[s.beltIndex] = 1.0;

        addParticles(s.x, s.y, isSharp ? "#fff2b3" : "#f4cf6f", isSharp ? 22 : 16, isSharp ? 155 : 130);
        silhouettes.splice(i, 1);
      }
    }

    if (!capturedAny) {
      // Miss shows a blurry smear, adds 8 ink, and silhouettes stay on the belt
      shutter.smudgeTimer = 0.45;
      stats.ink = Math.min(100, stats.ink + 8);
      addParticles(shutter.x, shutter.y, "rgba(124, 29, 38, 0.55)", 8, 65);
      if (stats.ink >= 100) {
        stats.loseReason = "Ink flooded the manuscript margins.";
        state = GAME_STATE.LOSE;
        return;
      }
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

  function playCreakSound() {
    try {
      var AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      var ac = new AudioCtx();
      var osc = ac.createOscillator();
      var gain = ac.createGain();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(110, ac.currentTime);
      osc.frequency.linearRampToValueAtTime(68, ac.currentTime + 0.14);
      osc.frequency.linearRampToValueAtTime(92, ac.currentTime + 0.24);
      gain.gain.setValueAtTime(0.08, ac.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + 0.26);
      osc.connect(gain);
      gain.connect(ac.destination);
      osc.start();
      osc.stop(ac.currentTime + 0.27);
    } catch (e) {
      // Audio optional
    }
  }

  function reverseAdjacentBelts() {
    var belts = activeLevel.belts;
    var used = shutter.beltIndex;
    var targets = [used - 1, used + 1];
    var reversedCount = 0;

    for (var i = 0; i < targets.length; i++) {
      var idx = targets[i];
      if (idx >= 0 && idx < belts.length) {
        belts[idx].dir *= -1;
        belts[idx].flash = 0.75;
        reversedCount++;
      }
    }

    if (reversedCount > 0) {
      playCreakSound();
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
    // Ink spreading over the page margins as the ink meter rises (1..100)
    if (stats.ink > 1) {
      var inkRatio = Math.min(1, (stats.ink - 1) / 99);
      var spread = inkRatio * 96;
      var alpha = 0.22 + inkRatio * 0.62;
      var leftG = ctx.createLinearGradient(0, 0, spread, 0);
      leftG.addColorStop(0, "rgba(18, 22, 36, " + alpha + ")");
      leftG.addColorStop(1, "rgba(18, 22, 36, 0)");
      ctx.fillStyle = leftG;
      ctx.fillRect(0, 0, spread, HEIGHT);

      var rightG = ctx.createLinearGradient(WIDTH, 0, WIDTH - spread, 0);
      rightG.addColorStop(0, "rgba(18, 22, 36, " + alpha + ")");
      rightG.addColorStop(1, "rgba(18, 22, 36, 0)");
      ctx.fillStyle = rightG;
      ctx.fillRect(WIDTH - spread, 0, spread, HEIGHT);

      var topG = ctx.createLinearGradient(0, 0, 0, spread * 0.72);
      topG.addColorStop(0, "rgba(18, 22, 36, " + alpha + ")");
      topG.addColorStop(1, "rgba(18, 22, 36, 0)");
      ctx.fillStyle = topG;
      ctx.fillRect(0, 0, WIDTH, spread * 0.72);

      var botG = ctx.createLinearGradient(0, HEIGHT, 0, HEIGHT - spread * 0.72);
      botG.addColorStop(0, "rgba(18, 22, 36, " + alpha + ")");
      botG.addColorStop(1, "rgba(18, 22, 36, 0)");
      ctx.fillStyle = botG;
      ctx.fillRect(0, HEIGHT - spread * 0.72, WIDTH, spread * 0.72);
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

    // Close (Q) or open (E) the iris aperture at 50 px/sec
    var irisSpeed = 50;
    if (keys["KeyQ"]) {
      shutter.radius = Math.max(shutter.minRadius, shutter.radius - irisSpeed * dt);
    }
    if (keys["KeyE"]) {
      shutter.radius = Math.min(shutter.maxRadius, shutter.radius + irisSpeed * dt);
    }

    shutter.x = Math.max(PAGE.x, Math.min(PAGE.x + PAGE.w, shutter.x));
    shutter.y = Math.max(PAGE.y, Math.min(PAGE.y + PAGE.h, shutter.y));

    if (shutter.snapTimer > 0) shutter.snapTimer = Math.max(0, shutter.snapTimer - dt);
    if (shutter.cooldownTimer > 0) shutter.cooldownTimer = Math.max(0, shutter.cooldownTimer - dt);
    if (shutter.flashTimer > 0) shutter.flashTimer = Math.max(0, shutter.flashTimer - dt);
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

    // Respawn a new silhouette on a belt 1 second after its previous one was captured
    for (var rb = 0; rb < beltRespawnTimers.length; rb++) {
      if (beltRespawnTimers[rb] > 0) {
        beltRespawnTimers[rb] -= dt;
        if (beltRespawnTimers[rb] <= 0) {
          beltRespawnTimers[rb] = 0;
          spawnSilhouette(rb);
        }
      }
    }

    // Animate captured silhouettes flying to their gold frames on the border
    for (var cg = 0; cg < capturedGallery.length; cg++) {
      var item = capturedGallery[cg];
      if (item.progress < 1) {
        item.progress = Math.min(1, item.progress + dt * 1.9);
        var ease = 1 - Math.pow(1 - item.progress, 3);
        item.x = item.startX + (item.targetX - item.startX) * ease;
        item.y = item.startY + (item.targetY - item.startY) * ease;
      }
    }

    // Update silhouettes
    for (var i = silhouettes.length - 1; i >= 0; i--) {
      var s = silhouettes[i];
      var sBelt = activeLevel.belts[s.beltIndex];
      s.x += sBelt.speed * sBelt.dir * dt;
      s.bobPhase += dt * 4;

      // Wrap around when leaving one side of the page
      if (s.x - s.radius > PAGE.x + PAGE.w) {
        s.x = PAGE.x - s.radius;
      } else if (s.x + s.radius < PAGE.x) {
        s.x = PAGE.x + PAGE.w + s.radius;
      }

      var drain = s.fadeRate;
      // Moving ink accelerates light drain
      for (var m = 0; m < activeLevel.inks.length; m++) {
        var blob = activeLevel.inks[m];
        var dx = s.x - blob.x;
        var dy = s.y - blob.y;
        if (dx * dx + dy * dy <= (blob.r + s.radius * 0.6) * (blob.r + s.radius * 0.6)) {
          drain *= 2.4;
        }
      }
      s.light -= drain * dt;

      // Miss only when light fades completely
      if (s.light <= 0) {
        addParticles(Math.max(PAGE.x, Math.min(PAGE.x + PAGE.w, s.x)), s.y, "#4d382b", 10, 75);
        beltRespawnTimers[s.beltIndex] = 1.0;
        silhouettes.splice(i, 1);
        stats.misses += 1;
        stats.ink = Math.min(100, stats.ink + 15);
        if (stats.ink >= 100) {
          stats.loseReason = "Ink flooded the manuscript margins.";
          state = GAME_STATE.LOSE;
          return;
        }
      }
    }
  }

  function drawParchmentBackground() {
    // Aged parchment base
    var grad = ctx.createRadialGradient(WIDTH * 0.5, HEIGHT * 0.5, 50, WIDTH * 0.5, HEIGHT * 0.5, 640);
    grad.addColorStop(0, "#f5e7c3");
    grad.addColorStop(0.62, "#e5cc99");
    grad.addColorStop(1, "#c29c60");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    // Subtle ruled folio lines
    ctx.strokeStyle = "rgba(122, 82, 38, 0.1)";
    ctx.lineWidth = 1;
    for (var y = PAGE.y + 18; y < PAGE.y + PAGE.h; y += 28) {
      ctx.beginPath();
      ctx.moveTo(PAGE.x, y);
      ctx.lineTo(PAGE.x + PAGE.w, y);
      ctx.stroke();
    }

    // Decorated royal-blue & deep-red illuminated outer margin
    ctx.strokeStyle = "#1d3a6e"; // royal blue
    ctx.lineWidth = 10;
    ctx.strokeRect(14, 14, WIDTH - 28, HEIGHT - 28);

    ctx.strokeStyle = "#7c1d26"; // deep red
    ctx.lineWidth = 3;
    ctx.strokeRect(24, 24, WIDTH - 48, HEIGHT - 48);

    ctx.strokeStyle = "#d4a644"; // gold leaf
    ctx.lineWidth = 2;
    ctx.strokeRect(30, 30, WIDTH - 60, HEIGHT - 60);

    // Inner manuscript frame
    ctx.strokeStyle = "#5a3a18";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(PAGE.x, PAGE.y, PAGE.w, PAGE.h);
    ctx.strokeStyle = "rgba(212, 166, 68, 0.65)";
    ctx.lineWidth = 1;
    ctx.strokeRect(PAGE.x - 4, PAGE.y - 4, PAGE.w + 8, PAGE.h + 8);

    // Gold-leaf diamond flourishes along top and bottom borders
    for (var dx = 110; dx < WIDTH - 100; dx += 90) {
      var borderYs = [14, HEIGHT - 14];
      for (var by = 0; by < borderYs.length; by++) {
        ctx.save();
        ctx.translate(dx, borderYs[by]);
        ctx.fillStyle = "#e2b955";
        ctx.beginPath();
        ctx.moveTo(0, -5);
        ctx.lineTo(6, 0);
        ctx.lineTo(0, 5);
        ctx.lineTo(-6, 0);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }

    // Decorated corner illuminated panels (deep red + royal blue + gold leaf)
    var corners = [
      [14, 14], [WIDTH - 46, 14],
      [14, HEIGHT - 46], [WIDTH - 46, HEIGHT - 46]
    ];
    for (var c = 0; c < corners.length; c++) {
      var cx = corners[c][0];
      var cy = corners[c][1];
      ctx.fillStyle = "#7c1d26";
      ctx.fillRect(cx, cy, 32, 32);
      ctx.strokeStyle = "#e2b955";
      ctx.lineWidth = 2;
      ctx.strokeRect(cx + 2, cy + 2, 28, 28);
      ctx.fillStyle = "#1d3a6e";
      ctx.beginPath();
      ctx.arc(cx + 16, cy + 16, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#f2cf72";
      ctx.beginPath();
      ctx.arc(cx + 16, cy + 16, 4, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawBelts() {
    if (!activeLevel) return;
    for (var i = 0; i < activeLevel.belts.length; i++) {
      var b = activeLevel.belts[i];
      var selected = (i === shutter.beltIndex && state === GAME_STATE.PLAYING);

      // Aged parchment ribbon belt
      var bg = ctx.createLinearGradient(0, b.y, 0, b.y + b.h);
      if (b.flash > 0) {
        bg.addColorStop(0, "#f5d788");
        bg.addColorStop(0.5, "#d8a446");
        bg.addColorStop(1, "#a67024");
      } else {
        bg.addColorStop(0, "#e6cf9e");
        bg.addColorStop(0.5, "#d3b57c");
        bg.addColorStop(1, "#b89358");
      }
      ctx.fillStyle = bg;
      ctx.fillRect(PAGE.x, b.y, PAGE.w, b.h);

      // Gold leaf & royal blue trim
      ctx.fillStyle = selected ? "#f4d274" : "#c79a3e";
      ctx.fillRect(PAGE.x, b.y, PAGE.w, 3);
      ctx.fillRect(PAGE.x, b.y + b.h - 3, PAGE.w, 3);

      // Deep red dashed stitching along the belt
      ctx.save();
      ctx.beginPath();
      ctx.rect(PAGE.x, b.y, PAGE.w, b.h);
      ctx.clip();

      var spacing = 48;
      var offset = ((b.scroll % spacing) + spacing) % spacing;
      ctx.strokeStyle = b.flash > 0 ? "#7c1d26" : "rgba(124, 29, 38, 0.55)";
      ctx.lineWidth = 1.5;
      ctx.setLineDash([7, 7]);
      ctx.beginPath();
      ctx.moveTo(PAGE.x - spacing + offset, b.y + 7);
      ctx.lineTo(PAGE.x + PAGE.w + spacing, b.y + 7);
      ctx.moveTo(PAGE.x - spacing + offset, b.y + b.h - 7);
      ctx.lineTo(PAGE.x + PAGE.w + spacing, b.y + b.h - 7);
      ctx.stroke();
      ctx.setLineDash([]);

      // Royal blue directional chevrons
      ctx.strokeStyle = selected ? "#1d3a6e" : "rgba(29, 58, 110, 0.52)";
      ctx.lineWidth = 2.2;
      for (var x = PAGE.x - spacing + offset; x < PAGE.x + PAGE.w + spacing; x += spacing) {
        var cy = b.y + b.h * 0.5;
        var tip = 7 * b.dir;
        ctx.beginPath();
        ctx.moveTo(x - tip, cy - 8);
        ctx.lineTo(x + tip, cy);
        ctx.lineTo(x - tip, cy + 8);
        ctx.stroke();
      }
      ctx.restore();

      // Wax-and-gold rollers at each end
      var rollerEnds = [PAGE.x, PAGE.x + PAGE.w];
      for (var r = 0; r < rollerEnds.length; r++) {
        ctx.fillStyle = selected ? "#8f222d" : "#1d3a6e";
        ctx.beginPath();
        ctx.arc(rollerEnds[r], b.y + b.h * 0.5, b.h * 0.52, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "#e2b955";
        ctx.lineWidth = 2.5;
        ctx.stroke();
      }
    }
  }

  function drawSilhouetteShape(style) {
    ctx.beginPath();
    if (style === 0) {
      // Dragon: winged coiled silhouette
      ctx.moveTo(-14, 6);
      ctx.lineTo(-10, -8);
      ctx.lineTo(-2, -13);
      ctx.lineTo(6, -15);
      ctx.lineTo(12, -10);
      ctx.lineTo(8, -6);
      ctx.lineTo(13, 2);
      ctx.lineTo(6, 10);
      ctx.lineTo(-6, 11);
      ctx.closePath();
      ctx.fill();
    } else if (style === 1) {
      // Knight: plumed helm & shield
      ctx.arc(0, -9, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-9, 12);
      ctx.lineTo(-8, -3);
      ctx.lineTo(8, -3);
      ctx.lineTo(11, 5);
      ctx.lineTo(4, 12);
      ctx.closePath();
      ctx.fill();
    } else if (style === 2) {
      // Owl: horned tufts & perched body
      ctx.moveTo(-6, -12);
      ctx.lineTo(-3, -7);
      ctx.lineTo(3, -7);
      ctx.lineTo(6, -12);
      ctx.lineTo(9, -2);
      ctx.lineTo(7, 11);
      ctx.lineTo(-7, 11);
      ctx.lineTo(-9, -2);
      ctx.closePath();
      ctx.fill();
    } else if (style === 3) {
      // Ship: hull & twin sails
      ctx.moveTo(-13, 5);
      ctx.lineTo(13, 5);
      ctx.lineTo(9, 12);
      ctx.lineTo(-9, 12);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-1, 3);
      ctx.lineTo(-1, -13);
      ctx.lineTo(9, -2);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-3, 3);
      ctx.lineTo(-3, -9);
      ctx.lineTo(-10, 1);
      ctx.closePath();
      ctx.fill();
    } else {
      // Crown: three-pointed royal silhouette
      ctx.moveTo(-11, 10);
      ctx.lineTo(-12, -6);
      ctx.lineTo(-5, 1);
      ctx.lineTo(0, -11);
      ctx.lineTo(5, 1);
      ctx.lineTo(12, -6);
      ctx.lineTo(11, 10);
      ctx.closePath();
      ctx.fill();
    }
  }

  function drawSilhouettes() {
    for (var i = 0; i < silhouettes.length; i++) {
      var s = silhouettes[i];
      var bob = Math.sin(s.bobPhase) * 2.5;
      var x = s.x;
      var y = s.y + bob;
      var l = Math.max(0, Math.min(1, s.light));

      // Gold-leaf fading halo scaled to silhouette radius
      var glowR = s.radius * (0.9 + l * 0.55);
      var glow = ctx.createRadialGradient(x, y, 2, x, y, glowR);
      glow.addColorStop(0, "rgba(255, 228, 138, " + (0.28 + l * 0.6) + ")");
      glow.addColorStop(0.55, "rgba(212, 162, 58, " + (l * 0.28) + ")");
      glow.addColorStop(1, "rgba(212, 162, 58, 0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(x, y, glowR, 0, Math.PI * 2);
      ctx.fill();

      ctx.save();
      ctx.translate(x, y);
      var scale = s.radius / 24;
      ctx.scale(scale, scale);
      ctx.fillStyle = l < 0.25 ? "#7c1d26" : "#162138";
      drawSilhouetteShape(s.style);
      ctx.restore();

      // Thin guide ring showing the silhouette's exact target size
      ctx.save();
      ctx.translate(x, y);
      ctx.strokeStyle = "rgba(29, 58, 110, 0.55)";
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.arc(0, 0, s.radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      // Glowing light ring that shrinks as the light fades
      var ringR = Math.max(4, (s.radius + 4) * l);
      ctx.strokeStyle = l < 0.3 ? "#a6242f" : "#ffe07d";
      ctx.lineWidth = 2.6;
      ctx.shadowColor = l < 0.3 ? "rgba(166, 36, 47, 0.7)" : "rgba(255, 224, 125, 0.85)";
      ctx.shadowBlur = 10 * l;
      ctx.beginPath();
      ctx.arc(0, 0, ringR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.restore();
    }
  }

  function drawInkHazards() {
    if (!activeLevel) return;
    for (var i = 0; i < activeLevel.inks.length; i++) {
      var ink = activeLevel.inks[i];
      ctx.save();
      ctx.translate(ink.x, ink.y);

      // Organic dark ink blot body
      ctx.fillStyle = "rgba(22, 24, 38, 0.84)";
      ctx.beginPath();
      for (var a = 0; a < 12; a++) {
        var ang = (a / 12) * Math.PI * 2;
        var wobble = 1 + Math.sin(ink.phase + a * 1.7) * 0.16;
        var px = Math.cos(ang) * ink.r * wobble;
        var py = Math.sin(ang) * ink.r * wobble;
        if (a === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();

      // Splatter droplets
      for (var sp = 0; sp < 4; sp++) {
        var sa = ink.phase * 0.35 + sp * (Math.PI * 0.5);
        var sr = ink.r + 7 + Math.sin(ink.phase + sp) * 3;
        ctx.beginPath();
        ctx.arc(Math.cos(sa) * sr, Math.sin(sa) * sr, 4 + (sp % 2) * 2, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.strokeStyle = "rgba(212, 166, 68, 0.38)";
      ctx.lineWidth = 1.2;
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

    // Snap closure factor (0 = open at current radius, 1 = fully closed)
    var snapProgress = shutter.snapTimer > 0
      ? Math.sin((shutter.snapTimer / shutter.snapDuration) * Math.PI)
      : 0;
    var outerR = shutter.radius + 9;
    // Smooth iris opening ratio: 0 = fully closed (minRadius), 1 = fully open (maxRadius)
    var openRatio = Math.max(0, Math.min(1, (shutter.radius - shutter.minRadius) / (shutter.maxRadius - shutter.minRadius)));
    var bladeClosedRatio = Math.max(0.18, Math.min(0.95, 1 - openRatio * 0.68 + snapProgress * 0.55));
    var bladeTwist = (1 - openRatio) * 0.55 + snapProgress * 0.45;

    // Deep red scalloped wax-seal outer ring
    ctx.fillStyle = shutter.shotCount === 2 ? "#a82430" : "#7c1d26";
    ctx.beginPath();
    var lobes = 16;
    for (var l = 0; l <= lobes * 2; l++) {
      var la = (l / (lobes * 2)) * Math.PI * 2;
      var lr = outerR + (l % 2 === 0 ? 4 : -1);
      var lx = Math.cos(la) * lr;
      var ly = Math.sin(la) * lr;
      if (l === 0) ctx.moveTo(lx, ly);
      else ctx.lineTo(lx, ly);
    }
    ctx.closePath();
    ctx.fill();

    // Cut-out inner aperture view
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, shutter.radius, 0, Math.PI * 2);
    ctx.clip();

    // 8 interlocking shutter blades rotating smoothly as the iris opens and closes
    var bladeCount = 8;
    for (var b = 0; b < bladeCount; b++) {
      var ba = (b / bladeCount) * Math.PI * 2 + bladeTwist;
      ctx.save();
      ctx.rotate(ba);
      ctx.fillStyle = b % 2 === 0 ? "rgba(29, 58, 110, 0.88)" : "rgba(20, 40, 78, 0.92)";
      ctx.strokeStyle = "#e2b955";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      var innerEdge = shutter.radius * (1 - bladeClosedRatio * 0.65);
      ctx.moveTo(-shutter.radius * 0.45, -shutter.radius * 1.1);
      ctx.lineTo(shutter.radius * 1.1, -shutter.radius * 0.35);
      ctx.lineTo(shutter.radius * 1.1, innerEdge);
      ctx.lineTo(-shutter.radius * 0.15, innerEdge);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Ink smudge tint if shutter touched ink
    if (shutter.smudgeTimer > 0) {
      ctx.fillStyle = "rgba(22, 24, 38, " + (shutter.smudgeTimer * 0.38) + ")";
      ctx.fillRect(-shutter.radius, -shutter.radius, shutter.radius * 2, shutter.radius * 2);
    }
    ctx.restore();

    // Quick white-gold shutter flash
    if (shutter.flashTimer > 0) {
      var fa = shutter.flashTimer / 0.14;
      ctx.fillStyle = "rgba(255, 246, 205, " + (fa * 0.72) + ")";
      ctx.beginPath();
      ctx.arc(0, 0, shutter.radius + 6, 0, Math.PI * 2);
      ctx.fill();
    }

    // Gold leaf inner bezel
    ctx.strokeStyle = shutter.shotCount === 2 ? "#ffe07d" : "#e2b955";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, shutter.radius, 0, Math.PI * 2);
    ctx.stroke();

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

  function drawCapturedFrames() {
    for (var i = 0; i < capturedGallery.length; i++) {
      var item = capturedGallery[i];
      // Gold frame on the bottom page border
      ctx.save();
      ctx.translate(item.targetX, item.targetY);
      ctx.fillStyle = "rgba(245, 231, 195, 0.9)";
      ctx.fillRect(-16, -16, 32, 32);
      ctx.strokeStyle = item.isSharp ? "#ffe07d" : "#c79a3e";
      ctx.lineWidth = item.isSharp ? 2.5 : 2;
      ctx.strokeRect(-16, -16, 32, 32);
      ctx.restore();

      // Flying or framed silhouette
      ctx.save();
      ctx.translate(item.x, item.y);
      ctx.scale(0.85, 0.85);
      ctx.fillStyle = "#162138";
      drawSilhouetteShape(item.style);
      ctx.restore();
    }
  }

  function drawHUD() {
    if (!activeLevel) return;
    ctx.save();
    ctx.fillStyle = "#3a2514";
    ctx.font = "700 18px Georgia, serif";
    ctx.textAlign = "left";
    ctx.fillText(activeLevel.folio + " — " + activeLevel.name, 36, 40);

    ctx.textAlign = "right";
    ctx.font = "600 14px system-ui, -apple-system, sans-serif";
    ctx.fillStyle = "#4d3219";
    var rightText = "Captured: " + stats.captured + "/" + activeLevel.targetCaptures +
      "   ·   Ink: " + Math.round(stats.ink) + "/100";
    if (activeLevel.timeLimit !== null) {
      rightText += "   ·   Time: " + Math.ceil(stats.timeLeft) + "s";
    }
    ctx.fillText(rightText, WIDTH - 36, 39);

    // Bottom margin: 3 small wax seals counting every snap (hit or miss)
    ctx.textAlign = "left";
    ctx.font = "600 13px system-ui, -apple-system, sans-serif";
    ctx.fillStyle = "#5c3b1e";
    ctx.fillText("Reversal Seals:", 36, HEIGHT - 28);
    for (var p = 0; p < 3; p++) {
      var px = 152 + p * 24;
      var py = HEIGHT - 33;
      var filled = p < shutter.shotCount;
      ctx.save();
      ctx.translate(px, py);
      ctx.fillStyle = filled ? "#7c1d26" : "rgba(124, 29, 38, 0.16)";
      ctx.beginPath();
      for (var l = 0; l <= 16; l++) {
        var la = (l / 16) * Math.PI * 2;
        var lr = l % 2 === 0 ? 8.5 : 6.5;
        var lx = Math.cos(la) * lr;
        var ly = Math.sin(la) * lr;
        if (l === 0) ctx.moveTo(lx, ly);
        else ctx.lineTo(lx, ly);
      }
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = filled ? "#f2cf72" : "#5c3b1e";
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.restore();
    }

    ctx.textAlign = "right";
    ctx.fillStyle = "#4d3219";
    ctx.font = "600 14px Georgia, serif";
    ctx.fillText("Score: " + stats.score, WIDTH - 36, HEIGHT - 28);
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
      drawCapturedFrames();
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

    // Ink spreading over the page margins as the ink meter rises (1..100)
    if (stats.ink > 1) {
      var inkRatio = Math.min(1, (stats.ink - 1) / 99);
      var spread = inkRatio * 96;
      var alpha = 0.22 + inkRatio * 0.62;
      var leftG = ctx.createLinearGradient(0, 0, spread, 0);
      leftG.addColorStop(0, "rgba(18, 22, 36, " + alpha + ")");
      leftG.addColorStop(1, "rgba(18, 22, 36, 0)");
      ctx.fillStyle = leftG;
      ctx.fillRect(0, 0, spread, HEIGHT);

      var rightG = ctx.createLinearGradient(WIDTH, 0, WIDTH - spread, 0);
      rightG.addColorStop(0, "rgba(18, 22, 36, " + alpha + ")");
      rightG.addColorStop(1, "rgba(18, 22, 36, 0)");
      ctx.fillStyle = rightG;
      ctx.fillRect(WIDTH - spread, 0, spread, HEIGHT);

      var topG = ctx.createLinearGradient(0, 0, 0, spread * 0.72);
      topG.addColorStop(0, "rgba(18, 22, 36, " + alpha + ")");
      topG.addColorStop(1, "rgba(18, 22, 36, 0)");
      ctx.fillStyle = topG;
      ctx.fillRect(0, 0, WIDTH, spread * 0.72);

      var botG = ctx.createLinearGradient(0, HEIGHT, 0, HEIGHT - spread * 0.72);
      botG.addColorStop(0, "rgba(18, 22, 36, " + alpha + ")");
      botG.addColorStop(1, "rgba(18, 22, 36, 0)");
      ctx.fillStyle = botG;
      ctx.fillRect(0, HEIGHT - spread * 0.72, WIDTH, spread * 0.72);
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
