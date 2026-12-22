(() => {
  'use strict';

  const GameState = Object.freeze({
    MENU: 'MENU',
    LEVEL_SELECT: 'LEVEL_SELECT',
    TUTORIAL: 'TUTORIAL',
    PLAYING: 'PLAYING',
    PAUSED: 'PAUSED',
    LEVEL_COMPLETE: 'LEVEL_COMPLETE',
    GAME_OVER: 'GAME_OVER',
    VICTORY: 'VICTORY'
  });

  const TRANSITIONS = Object.freeze({
    [GameState.MENU]: [GameState.LEVEL_SELECT, GameState.TUTORIAL],
    [GameState.LEVEL_SELECT]: [GameState.MENU, GameState.TUTORIAL, GameState.PLAYING],
    [GameState.TUTORIAL]: [GameState.LEVEL_SELECT, GameState.PLAYING],
    [GameState.PLAYING]: [GameState.PAUSED, GameState.LEVEL_COMPLETE, GameState.GAME_OVER, GameState.VICTORY],
    [GameState.PAUSED]: [GameState.PLAYING, GameState.MENU, GameState.LEVEL_SELECT],
    [GameState.LEVEL_COMPLETE]: [GameState.LEVEL_SELECT, GameState.VICTORY, GameState.PLAYING],
    [GameState.GAME_OVER]: [GameState.PLAYING, GameState.LEVEL_SELECT, GameState.MENU],
    [GameState.VICTORY]: [GameState.MENU, GameState.LEVEL_SELECT]
  });

  const canvas = document.querySelector('#game-canvas') || document.querySelector('#gameCanvas');
  const screenLayer = document.querySelector('#screen-layer');
  const hud = document.querySelector('#hud');
  const context = canvas?.getContext('2d');

  if (!canvas || !context) {
    console.error('Kaleido Centrifuge: canvas or 2D context unavailable.');
    return;
  }

  const ASPECT_RATIO = 16 / 10;
  let state = GameState.MENU;
  let previousState = null;
  let animationFrameId = 0;
  let lastTimestamp = 0;
  let elapsedTime = 0;
  let viewport = { width: 0, height: 0, dpr: 1, scale: 1, offsetX: 0, offsetY: 0 };
  const centrifugePhysics = {
    angle: 0,
    angularVelocity: 0,
    controlledSpeed: 1.4,
    minimumControlledSpeed: 0.35,
    maximumControlledSpeed: 3.8,
    maximumAngularVelocity: 3.8,
    angularAcceleration: 3.6,
    angularFriction: 1.18,
    speedChangeRate: 0.68
  };
  const symmetrySystem = {
    axes: [
      { angle: 0, targetAngle: 0 },
      { angle: Math.PI / 2, targetAngle: Math.PI / 2 },
      { angle: Math.PI, targetAngle: Math.PI }
    ],
    selectedIndex: 0,
    dragging: false
  };
  const oreTypes = Object.freeze({
    ruby: { name: 'Ruby', color: '#ff4f61', glow: '#ff8a96', mass: 1.05 },
    sapphire: { name: 'Sapphire', color: '#55a9ff', glow: '#86d7ff', mass: 0.9 },
    emerald: { name: 'Emerald', color: '#42d68b', glow: '#89f2bc', mass: 1 },
    amethyst: { name: 'Amethyst', color: '#bd72ff', glow: '#d8afff', mass: 1.12 }
  });
  const orePhysics = {
    particles: [],
    nextId: 1,
    maximumActive: 24,
    releaseIndex: 0
  };
  const collectorSystem = {
    innerRadius: 168,
    outerRadius: 196,
    sectors: [
      { oreType: 'ruby', angle: 0, label: 'R' },
      { oreType: 'sapphire', angle: Math.PI / 2, label: 'S' },
      { oreType: 'emerald', angle: Math.PI, label: 'E' },
      { oreType: 'amethyst', angle: Math.PI * 1.5, label: 'A' }
    ],
    collected: { ruby: 0, sapphire: 0, emerald: 0, amethyst: 0 },
    flashes: [],
    warnings: [],
    sparks: [],
    feedback: null
  };
  const levelOne = {
    title: 'Level 1 – First Spin',
    target: 8,
    timeLimit: 180,
    elapsed: 0,
    remainingTime: 180,
    active: false,
    completed: false,
    spawnedTypes: ['ruby', 'sapphire', 'emerald', 'amethyst'],
    startingCollected: 0
  };
  let activeLevel = 1;
  const levelTwo = {
    title: 'Level 2 – Dual Chaos',
    target: 12,
    timeLimit: 75,
    elapsed: 0,
    active: false,
    completed: false,
    lanes: { one: 0, two: 0 }
  };
  const outcomeState = {
    completionTriggered: false,
    gameOverTriggered: false,
    failureMessage: '',
    lastElapsed: 0
  };
  const sentrySystem = {
    sentries: [
      {
        id: 'azur-guard',
        name: 'Azur Guard',
        baseY: 208,
        position: 355,
        patrolStart: 330,
        patrolEnd: 630,
        direction: 1,
        speed: 38,
        color: '#72ddff',
        state: 'Patrolling',
        patrolOrigin: { x: 355, y: 208 },
        investigationTarget: null,
        returnTimer: 0,
        detectionRadius: 82,
        phase: 0
      },
      {
        id: 'violet-warden',
        name: 'Violet Warden',
        baseY: 392,
        position: 605,
        patrolStart: 330,
        patrolEnd: 630,
        direction: -1,
        speed: 29,
        color: '#c69aff',
        state: 'Patrolling',
        patrolOrigin: { x: 605, y: 392 },
        investigationTarget: null,
        returnTimer: 0,
        detectionRadius: 72,
        phase: 1.7
      }
    ],
    particles: []
  };
  const noiseSystem = {
    level: 0,
    displayLevel: 0,
    decayRate: 0.105,
    sources: [],
    rings: [],
    criticalTime: 0,
    actionCooldown: 0
  };
  let levelOneTutorialIndex = 0;
  const levelOneTutorialSteps = [
    {
      title: 'Welcome to Kaleido Centrifuge!',
      text: 'Separate colorful ores into their matching collector rings. Begin by learning the centrifuge, controls, and four collectors.',
      highlight: 'CENTRIFUGE',
      detail: 'Rotate · control speed · align axes · release ores'
    },
    {
      title: 'Turn the Centrifuge',
      text: 'Use A or Left Arrow to turn counterclockwise. Use D or Right Arrow to turn clockwise. You can also drag with the mouse.',
      highlight: 'ROTATION',
      detail: 'A / ←  ·  D / →  ·  Mouse drag'
    },
    {
      title: 'Control its Speed',
      text: 'Use W or Up Arrow to increase speed gradually. Use S or Down Arrow to decrease speed and stabilize the machine.',
      highlight: 'SPEED',
      detail: 'W / ↑ increase  ·  S / ↓ decrease'
    },
    {
      title: 'Adjust the Symmetry Axes',
      text: 'Press E to select another axis. Click near the centrifuge to select an axis, then drag to adjust its angle.',
      highlight: 'SYMMETRY AXIS',
      detail: 'E select  ·  Click select  ·  Drag adjust'
    },
    {
      title: 'Release Ores',
      text: 'Press Space or use the Release button to launch one ore from the central centrifuge.',
      highlight: 'RELEASE',
      detail: 'SPACE  ·  RELEASE BUTTON'
    },
    {
      title: 'Read the Four Collectors',
      text: 'Ruby is red, Sapphire is blue, Emerald is green, and Amethyst is purple. Find each matching outer ring.',
      highlight: 'COLLECTORS',
      detail: 'Ruby · Sapphire · Emerald · Amethyst'
    },
    {
      title: 'Make the Match',
      text: 'Rotate and align each ore toward its matching collector. Correct collection is counted; wrong collectors reject ores.',
      highlight: 'OBJECTIVE',
      detail: 'Match · Collect · Complete 8 ores'
    }
  ];
  const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  let reduceMotion = reducedMotionQuery.matches;

  const backgroundParticles = Array.from({ length: 42 }, (_, index) => {
    const seed = (index * 16807) % 2147483647;
    const random = (offset) => {
      const value = (seed * (offset + 17)) % 1000;
      return value / 1000;
    };
    return {
      x: random(1),
      y: random(2),
      radius: 0.55 + random(3) * 1.35,
      speed: 0.004 + random(4) * 0.012,
      drift: (random(5) - 0.5) * 0.006,
      phase: random(6) * Math.PI * 2,
      blue: random(7) > 0.72
    };
  });

  const input = {
    keys: new Set(),
    pointer: { down: false, x: 0, y: 0 }
  };

  const onMotionPreferenceChange = (event) => {
    reduceMotion = event.matches;
  };
  reducedMotionQuery.addEventListener?.('change', onMotionPreferenceChange);

  function canTransition(nextState) {
    return TRANSITIONS[state]?.includes(nextState) ?? false;
  }

  function setState(nextState) {
    if (!Object.values(GameState).includes(nextState)) {
      console.warn(`Unknown game state: ${nextState}`);
      return false;
    }
    if (nextState === state) return true;
    if (!canTransition(nextState)) {
      console.warn(`Blocked transition ${state} -> ${nextState}`);
      return false;
    }

    previousState = state;
    state = nextState;
    if (nextState === GameState.PLAYING) {
      outcomeState.completionTriggered = false;
      outcomeState.gameOverTriggered = false;
      outcomeState.failureMessage = '';
    }
    if (nextState === GameState.MENU) {
      levelOne.active = false;
      levelTwo.active = false;
      orePhysics.particles = [];
      input.keys.clear();
    }
    if (nextState === GameState.PLAYING && previousState !== GameState.PAUSED) {
      if (activeLevel === 2) startLevelTwo();
      else startLevelOne();
    }
    if (nextState === GameState.PAUSED) {
      levelOne.active = false;
      levelTwo.active = false;
    }
    if (nextState === GameState.PLAYING && previousState === GameState.PAUSED) {
      if (activeLevel === 2) levelTwo.active = !levelTwo.completed;
      else levelOne.active = !levelOne.completed;
    }
    updateInterface();
    return true;
  }

  function resetCentrifugeState() {
    centrifugePhysics.angle = 0;
    centrifugePhysics.angularVelocity = 0;
    centrifugePhysics.controlledSpeed = activeLevel === 2 ? 2 : 1.4;
    symmetrySystem.axes.forEach((axis, index) => {
      const baseAngles = [0, Math.PI / 2, Math.PI];
      axis.angle = baseAngles[index] || 0;
      axis.targetAngle = axis.angle;
    });
    symmetrySystem.selectedIndex = 0;
  }

  function restartCurrentLevel() {
    input.keys.clear();
    resetCentrifugeState();
    if (activeLevel === 2) {
      startLevelTwo();
    } else {
      startLevelOne();
    }
    if (state !== GameState.PLAYING) setState(GameState.PLAYING);
  }

  function resetLevelOne() {
    levelOne.elapsed = 0;
    levelOne.remainingTime = levelOne.timeLimit;
    levelOne.completed = false;
    levelOne.startingCollected = 0;
    orePhysics.particles = [];
    orePhysics.nextId = 1;
    orePhysics.releaseIndex = 0;
    collectorSystem.collected = { ruby: 0, sapphire: 0, emerald: 0, amethyst: 0 };
    collectorSystem.flashes = [];
    collectorSystem.warnings = [];
    collectorSystem.sparks = [];
    collectorSystem.feedback = null;
  }

  function startLevelOne() {
    resetLevelOne();
    levelOne.active = true;
    centrifugePhysics.controlledSpeed = 1.4;
    centrifugePhysics.maximumAngularVelocity = centrifugePhysics.maximumControlledSpeed;
  }

  function getLevelOneCollectedCount() {
    return levelOne.spawnedTypes.reduce(
      (total, type) => total + (collectorSystem.collected[type] || 0),
      0
    );
  }

  function formatElapsed(elapsed) {
    const minutes = Math.floor(elapsed / 60);
    const seconds = Math.floor(elapsed % 60);
    return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  }

  function updateLevelOne(deltaTime) {
    if (!levelOne.active || state !== GameState.PLAYING) return;
    levelOne.elapsed += deltaTime;
    levelOne.remainingTime = Math.max(0, levelOne.timeLimit - levelOne.elapsed);
    const collected = getLevelOneCollectedCount();
    updateLevelOneHudVisibility();
    updateLevelOneHud(collected);
    if (collected >= levelOne.target && !levelOne.completed && !outcomeState.completionTriggered) {
      outcomeState.completionTriggered = true;
      levelOne.completed = true;
      levelOne.active = false;
      outcomeState.lastElapsed = levelOne.elapsed;
      orePhysics.particles = [];
      setState(GameState.LEVEL_COMPLETE);
    } else if (levelOne.remainingTime <= 0 && !levelOne.completed && !outcomeState.gameOverTriggered) {
      outcomeState.gameOverTriggered = true;
      levelOne.active = false;
      outcomeState.lastElapsed = levelOne.elapsed;
      outcomeState.failureMessage = 'Time expired before the target was reached.';
      setState(GameState.GAME_OVER);
    }
  }

  function updateLevelOneHud(collected = getLevelOneCollectedCount()) {
    const levelName = document.querySelector('#level-name');
    const levelSubtitle = document.querySelector('#level-subtitle');
    const progressValue = document.querySelector('#progress-value');
    const progressFill = document.querySelector('#progress-fill');
    const timerValue = document.querySelector('#timer-value');
    const targetCaption = document.querySelector('#target-caption');
    const scoreValue = document.querySelector('#score-value');
    const remainingValue = document.querySelector('#remaining-value');
    if (levelName) levelName.textContent = 'LEVEL 01';
    if (levelSubtitle) levelSubtitle.textContent = levelOne.title;
    if (progressValue) progressValue.textContent = `${collected} / ${levelOne.target}`;
    if (progressFill) progressFill.style.width = `${Math.min(100, collected / levelOne.target * 100)}%`;
    if (timerValue) timerValue.textContent = formatElapsed(levelOne.remainingTime);
    if (targetCaption) targetCaption.textContent = `Collect ${levelOne.target - collected} matching ores`;
    if (scoreValue) scoreValue.textContent = collected;
    if (remainingValue) remainingValue.textContent = Math.max(0, levelOne.target - collected);
    updateOreCountHud();
  }

  function resetLevelTwo() {
    levelTwo.elapsed = 0;
    levelTwo.completed = false;
    levelTwo.lanes = { one: 0, two: 0 };
    orePhysics.particles = [];
    orePhysics.nextId = 1;
    orePhysics.releaseIndex = 0;
    collectorSystem.collected = { ruby: 0, sapphire: 0, emerald: 0, amethyst: 0 };
    collectorSystem.flashes = [];
    collectorSystem.warnings = [];
    collectorSystem.sparks = [];
    collectorSystem.feedback = null;
    resetSentries();
    noiseSystem.level = 0;
    noiseSystem.displayLevel = 0;
  }

  function resetSentries() {
    sentrySystem.sentries.forEach((sentry) => {
      sentry.position = sentry.patrolOrigin.x;
      sentry.direction = sentry.patrolOrigin.x <= sentry.patrolStart + 1 ? 1 : -1;
      sentry.state = 'Patrolling';
      sentry.investigationTarget = null;
      sentry.returnTimer = 0;
    });
    sentrySystem.particles = [];
    noiseSystem.level = 0;
    noiseSystem.displayLevel = 0;
    noiseSystem.sources = [];
    noiseSystem.rings = [];
    noiseSystem.criticalTime = 0;
  }

  function notifySentryNoise(worldX, worldY, intensity = 1) {
    if (activeLevel !== 2) return;
    sentrySystem.sentries.forEach((sentry) => {
      const sentryPosition = sentryPositionWorld(sentry);
      const distance = Math.hypot(worldX - sentryPosition.x, worldY - sentryPosition.y);
      const effectiveRadius = sentry.detectionRadius * (0.55 + intensity * 0.45);
      if (distance <= effectiveRadius) {
        const distanceFactor = 1 - distance / Math.max(1, effectiveRadius);
        const detectionStrength = intensity * (0.38 + distanceFactor * 0.62);
        sentry.investigationTarget = { x: worldX, y: worldY };
        if (detectionStrength >= 0.58 || sentry.state === 'Investigating') {
          sentry.state = 'Investigating';
        } else if (sentry.state === 'Patrolling') {
          sentry.state = 'Alert';
        }
        sentry.returnTimer = 2.4;
      }
    });
  }

  function generateNoise(worldX, worldY, amount, sourceName = 'activity') {
    if (activeLevel !== 2 || state !== GameState.PLAYING) return;
    noiseSystem.level = Math.max(0, Math.min(1, noiseSystem.level + amount));
    noiseSystem.sources.push({ x: worldX, y: worldY, name: sourceName, life: 0.8 });
    noiseSystem.rings.push({ x: worldX, y: worldY, radius: 8, life: 1, maxLife: 1 });
    notifySentryNoise(worldX, worldY, amount);
  }

  function updateNoise(deltaTime) {
    if (activeLevel !== 2) return;
    noiseSystem.actionCooldown = Math.max(0, noiseSystem.actionCooldown - deltaTime);
    noiseSystem.level = Math.max(0, noiseSystem.level - noiseSystem.decayRate * deltaTime);
    noiseSystem.displayLevel += (noiseSystem.level - noiseSystem.displayLevel) * Math.min(1, deltaTime * 7);
    noiseSystem.sources.forEach((source) => {
      source.life -= deltaTime;
    });
    noiseSystem.sources = noiseSystem.sources.filter((source) => source.life > 0);
    noiseSystem.rings.forEach((ring) => {
      ring.life -= deltaTime;
      ring.radius += 70 * deltaTime;
    });
    noiseSystem.rings = noiseSystem.rings.filter((ring) => ring.life > 0);
    if (noiseSystem.level >= 0.88) {
      noiseSystem.criticalTime += deltaTime;
    } else {
      noiseSystem.criticalTime = Math.max(0, noiseSystem.criticalTime - deltaTime * 2);
    }
  }

  function renderNoiseRings() {
    if (activeLevel !== 2) return;
    noiseSystem.rings.forEach((ring) => {
      context.save();
      context.beginPath();
      context.arc(ring.x, ring.y, ring.radius, 0, Math.PI * 2);
      context.strokeStyle = `rgba(114,221,255,${Math.max(0, ring.life / ring.maxLife) * 0.5})`;
      context.lineWidth = 2;
      context.shadowColor = '#72ddff';
      context.shadowBlur = 8;
      context.stroke();
      context.restore();
    });
  }

  function addActionNoise(amount, sourceName) {
    if (activeLevel !== 2 || state !== GameState.PLAYING) return;
    generateNoise(480, 300, amount, sourceName);
  }

  function updateNoiseHud() {
    if (activeLevel !== 2) return;
    const normalized = noiseSystem.displayLevel;
    const fill = document.querySelector('#noise-fill');
    const label = document.querySelector('#noise-label');
    const card = document.querySelector('#noise-card');
    const status = document.querySelector('#sentry-status');
    if (fill) {
      fill.style.width = `${normalized * 100}%`;
      fill.style.background = normalized >= 0.88
        ? '#ff5757'
        : normalized >= 0.68
          ? '#ff9c50'
          : normalized >= 0.38
            ? '#78dfa4'
            : '#72ddff';
    }
    if (label) {
      label.textContent = normalized >= 0.88 ? 'CRITICAL' : normalized >= 0.68 ? 'HIGH' : normalized >= 0.38 ? 'MEDIUM' : 'LOW';
    }
    if (card) card.classList.toggle('warning', normalized >= 0.68);
    if (card) card.classList.toggle('danger', normalized >= 0.88);
    if (status) {
      const alertCount = sentrySystem.sentries.filter((sentry) => sentry.state !== 'Patrolling').length;
      status.textContent = alertCount ? `${alertCount} sentry${alertCount > 1 ? 'ies' : ''} reacting` : 'Sentries patrol quietly';
    }
  }

  function sentryPositionWorld(sentry) {
    return { x: sentry.position, y: sentry.baseY };
  }

  function updateSentries(deltaTime) {
    if (activeLevel !== 2 || state !== GameState.PLAYING) return;
    sentrySystem.sentries.forEach((sentry) => {
      sentry.phase += deltaTime * (sentry.state === 'Patrolling' ? 2.2 : 4.8);

      if (sentry.state === 'Patrolling') {
        sentry.position += sentry.direction * sentry.speed * deltaTime;
        if (sentry.position >= sentry.patrolEnd) {
          sentry.position = sentry.patrolEnd;
          sentry.direction = -1;
        } else if (sentry.position <= sentry.patrolStart) {
          sentry.position = sentry.patrolStart;
          sentry.direction = 1;
        }
      } else if (sentry.state === 'Alert') {
        sentry.state = 'Investigating';
        sentry.returnTimer = 2.4;
      } else if (sentry.state === 'Investigating' && sentry.investigationTarget) {
        const target = sentry.investigationTarget;
        sentry.position += Math.sign(target.x - sentry.position) * sentry.speed * 0.72 * deltaTime;
        sentry.position = Math.max(sentry.patrolStart, Math.min(sentry.patrolEnd, sentry.position));
        sentry.returnTimer -= deltaTime;
        if (sentry.returnTimer <= 0) sentry.state = 'Returning';
      } else if (sentry.state === 'Returning') {
        const originDistance = sentry.patrolOrigin.x - sentry.position;
        if (Math.abs(originDistance) < 3) {
          sentry.position = sentry.patrolOrigin.x;
          sentry.investigationTarget = null;
          sentry.direction = originDistance <= 0 ? -1 : 1;
          sentry.state = 'Patrolling';
        } else {
          sentry.position += Math.sign(originDistance) * sentry.speed * deltaTime;
        }
      }
    });
  }

  function renderSentry(sentry) {
    const pulse = reduceMotion ? 1 : 1 + Math.sin(sentry.phase) * 0.08;
    const alert = sentry.state !== 'Patrolling';
    context.save();
    context.translate(sentry.position, sentry.baseY);
    context.scale(pulse, pulse);

    context.beginPath();
    context.arc(0, 0, sentry.detectionRadius, 0, Math.PI * 2);
    context.strokeStyle = alert ? 'rgba(255,112,112,.22)' : 'rgba(114,221,255,.08)';
    context.setLineDash(alert ? [4, 7] : [2, 10]);
    context.lineWidth = 1;
    context.stroke();
    context.setLineDash([]);

    context.beginPath();
    context.moveTo(-13, 10);
    context.quadraticCurveTo(-18, -2, -10, -15);
    context.lineTo(10, -15);
    context.quadraticCurveTo(18, -2, 13, 10);
    context.closePath();
    context.fillStyle = sentry.state === 'Investigating' ? '#49324b' : '#2b3048';
    context.fill();
    context.strokeStyle = sentry.color;
    context.lineWidth = 2;
    context.shadowColor = sentry.color;
    context.shadowBlur = alert ? 14 : 7;
    context.stroke();

    context.beginPath();
    context.arc(-5, -6, 2.2, 0, Math.PI * 2);
    context.arc(5, -6, 2.2, 0, Math.PI * 2);
    context.fillStyle = alert ? '#ff6262' : sentry.color;
    context.fill();
    context.shadowBlur = alert ? 18 : 9;
    context.fill();

    context.shadowBlur = 0;
    context.fillStyle = '#e8d9ae';
    context.font = '7px monospace';
    context.textAlign = 'center';
    context.fillText(sentry.state.toUpperCase(), 0, 23);
    context.restore();
  }

  function renderSentries() {
    if (activeLevel !== 2) return;
    sentrySystem.sentries.forEach(renderSentry);
  }

  function startLevelTwo() {
    resetLevelTwo();
    levelTwo.active = true;
    centrifugePhysics.controlledSpeed = 2;
  }

  function getLevelTwoCollectedCount() {
    return levelOne.spawnedTypes.reduce(
      (total, type) => total + (collectorSystem.collected[type] || 0),
      0
    );
  }

  function updateLevelTwo(deltaTime) {
    if (!levelTwo.active || state !== GameState.PLAYING) return;
    levelTwo.elapsed += deltaTime;
    const collected = getLevelTwoCollectedCount();
    updateLevelTwoHud(collected);
    if (collected >= levelTwo.target && !levelTwo.completed && !outcomeState.completionTriggered) {
      outcomeState.completionTriggered = true;
      levelTwo.completed = true;
      levelTwo.active = false;
      outcomeState.lastElapsed = levelTwo.elapsed;
      orePhysics.particles = [];
      setState(GameState.LEVEL_COMPLETE);
    } else if (levelTwo.elapsed >= levelTwo.timeLimit && !levelTwo.completed && !outcomeState.gameOverTriggered) {
      outcomeState.gameOverTriggered = true;
      levelTwo.active = false;
      outcomeState.lastElapsed = levelTwo.elapsed;
      outcomeState.failureMessage = 'The dual-lane window closed before the target was reached.';
      setState(GameState.GAME_OVER);
    }
  }

  function updateLevelTwoHud(collected = getLevelTwoCollectedCount()) {
    const remaining = Math.max(0, levelTwo.timeLimit - levelTwo.elapsed);
    const levelName = document.querySelector('#level-name');
    const levelSubtitle = document.querySelector('#level-subtitle');
    const progressValue = document.querySelector('#progress-value');
    const progressFill = document.querySelector('#progress-fill');
    const timerValue = document.querySelector('#timer-value');
    const targetCaption = document.querySelector('#target-caption');
    const laneProgress = document.querySelector('#lane-progress');
    const laneOneCount = document.querySelector('#lane-one-count');
    const laneTwoCount = document.querySelector('#lane-two-count');
    const scoreValue = document.querySelector('#score-value');
    const remainingValue = document.querySelector('#remaining-value');
    if (levelName) levelName.textContent = 'LEVEL 02';
    if (levelSubtitle) levelSubtitle.textContent = levelTwo.title;
    if (progressValue) progressValue.textContent = `${collected} / ${levelTwo.target}`;
    if (progressFill) progressFill.style.width = `${Math.min(100, collected / levelTwo.target * 100)}%`;
    if (timerValue) timerValue.textContent = formatElapsed(remaining);
    if (targetCaption) targetCaption.textContent = `Lane I ${levelTwo.lanes.one} · Lane II ${levelTwo.lanes.two} · ${levelTwo.target - collected} remain`;
    if (laneProgress) laneProgress.hidden = false;
    if (laneOneCount) laneOneCount.textContent = levelTwo.lanes.one;
    if (laneTwoCount) laneTwoCount.textContent = levelTwo.lanes.two;
    if (scoreValue) scoreValue.textContent = collected;
    if (remainingValue) remainingValue.textContent = Math.max(0, levelTwo.target - collected);
    updateOreCountHud();
  }

  function updateLevelOneHudVisibility() {
    const laneProgress = document.querySelector('#lane-progress');
    if (laneProgress) laneProgress.hidden = activeLevel !== 2;
  }

  function updateOreCountHud() {
    const ids = ['ruby', 'sapphire', 'emerald', 'amethyst'];
    ids.forEach((oreType) => {
      const element = document.querySelector(`#${oreType}-count`);
      if (element) element.textContent = collectorSystem.collected[oreType] || 0;
    });
  }

  function resizeCanvas() {
    const rect = canvas.getBoundingClientRect();
    const cssWidth = Math.max(1, rect.width);
    const cssHeight = Math.max(1, rect.height);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    canvas.width = Math.round(cssWidth * dpr);
    canvas.height = Math.round(cssHeight * dpr);

    const displayWidth = cssWidth;
    const displayHeight = cssHeight;
    const worldWidth = ASPECT_RATIO * 600;
    const worldHeight = 600;
    const fittedScale = Math.min(displayWidth / worldWidth, displayHeight / worldHeight);
    const offsetX = (displayWidth - worldWidth * fittedScale) / 2;
    const offsetY = (displayHeight - worldHeight * fittedScale) / 2;

    viewport = { width: displayWidth, height: displayHeight, dpr, scale: fittedScale, offsetX, offsetY };
  }

  function drawRoundedRect(x, y, width, height, radius) {
    context.beginPath();
    if (typeof context.roundRect === 'function') {
      context.roundRect(x, y, width, height, radius);
      return;
    }
    context.rect(x, y, width, height);
  }

  function renderSoftLighting() {
    const width = viewport.width;
    const height = viewport.height;

    const goldLight = context.createRadialGradient(
      width * 0.5,
      height * 0.47,
      0,
      width * 0.5,
      height * 0.47,
      Math.min(width, height) * 0.46
    );
    goldLight.addColorStop(0, 'rgba(230, 189, 114, 0.075)');
    goldLight.addColorStop(0.55, 'rgba(167, 140, 255, 0.025)');
    goldLight.addColorStop(1, 'rgba(9, 9, 26, 0)');
    context.fillStyle = goldLight;
    context.fillRect(0, 0, width, height);

    const upperLight = context.createRadialGradient(
      width * 0.16,
      height * 0.12,
      0,
      width * 0.16,
      height * 0.12,
      Math.min(width, height) * 0.32
    );
    upperLight.addColorStop(0, 'rgba(114, 221, 255, 0.045)');
    upperLight.addColorStop(1, 'rgba(114, 221, 255, 0)');
    context.fillStyle = upperLight;
    context.fillRect(0, 0, width, height);
  }

  function renderStainedGlassPatterns() {
    const width = viewport.width;
    const height = viewport.height;
    const centerX = width * 0.5;
    const centerY = height * 0.5;
    const baseRadius = Math.min(width, height) * 0.29;
    const motionTime = reduceMotion ? 0 : elapsedTime;

    context.save();
    context.translate(centerX, centerY);
    context.rotate(motionTime * 0.0025);
    context.setLineDash([2, 8]);
    context.lineWidth = 1;

    for (let ring = 0; ring < 3; ring += 1) {
      context.beginPath();
      context.arc(0, 0, baseRadius * (0.72 + ring * 0.16), 0, Math.PI * 2);
      context.strokeStyle = ring === 1
        ? 'rgba(114, 221, 255, 0.055)'
        : 'rgba(230, 189, 114, 0.045)';
      context.stroke();
    }

    context.setLineDash([]);
    for (let index = 0; index < 12; index += 1) {
      const angle = (Math.PI * 2 * index) / 12;
      context.beginPath();
      context.moveTo(Math.cos(angle) * baseRadius * 0.52, Math.sin(angle) * baseRadius * 0.52);
      context.lineTo(Math.cos(angle) * baseRadius * 1.18, Math.sin(angle) * baseRadius * 1.18);
      context.strokeStyle = index % 3 === 0
        ? 'rgba(167, 140, 255, 0.07)'
        : 'rgba(230, 189, 114, 0.035)';
      context.stroke();
    }

    context.restore();
  }

  function renderEnergyWaves() {
    const width = viewport.width;
    const height = viewport.height;
    const time = reduceMotion ? 0 : elapsedTime;

    context.save();
    context.globalCompositeOperation = 'screen';
    for (let index = 0; index < 3; index += 1) {
      const progress = ((time * (0.08 + index * 0.012) + index * 0.31) % 1);
      const radius = Math.min(width, height) * (0.12 + progress * 0.33);
      context.beginPath();
      context.arc(width * 0.5, height * 0.5, radius, 0, Math.PI * 2);
      context.strokeStyle = `rgba(${index === 1 ? '114, 221, 255' : '167, 140, 255'}, ${0.045 * (1 - progress)})`;
      context.lineWidth = 1.2;
      context.stroke();
    }
    context.restore();
  }

  function renderBackgroundParticles() {
    context.save();
    context.globalCompositeOperation = 'lighter';
    for (const particle of backgroundParticles) {
      const x = particle.x * viewport.width;
      const baseY = particle.y * viewport.height;
      const motionOffset = reduceMotion ? 0 : Math.sin(elapsedTime * 0.55 + particle.phase) * 4.5;
      const y = baseY + motionOffset;
      const twinkle = reduceMotion ? 0.48 : 0.28 + (Math.sin(elapsedTime * 1.15 + particle.phase) + 1) * 0.22;

      context.beginPath();
      context.arc(x, y, particle.radius * (particle.blue ? 1.15 : 1), 0, Math.PI * 2);
      context.fillStyle = particle.blue
        ? `rgba(114, 221, 255, ${twinkle * 0.72})`
        : `rgba(211, 190, 255, ${twinkle * 0.52})`;
      context.shadowColor = particle.blue ? '#72ddff' : '#b7a1ff';
      context.shadowBlur = particle.blue ? 7 : 5;
      context.fill();

      if (twinkle > 0.62) {
        context.beginPath();
        context.moveTo(x - particle.radius * 3, y);
        context.lineTo(x + particle.radius * 3, y);
        context.moveTo(x, y - particle.radius * 3);
        context.lineTo(x, y + particle.radius * 3);
        context.strokeStyle = particle.blue ? 'rgba(114,221,255,.16)' : 'rgba(230,189,114,.13)';
        context.lineWidth = 0.55;
        context.stroke();
      }
    }
    context.restore();
  }

  function renderBackground() {
    const gradient = context.createRadialGradient(
      viewport.width * 0.5,
      viewport.height * 0.48,
      10,
      viewport.width * 0.5,
      viewport.height * 0.48,
      Math.max(viewport.width, viewport.height) * 0.72
    );
    gradient.addColorStop(0, '#30284f');
    gradient.addColorStop(0.54, '#17172f');
    gradient.addColorStop(1, '#09091a');
    context.fillStyle = gradient;
    context.fillRect(0, 0, viewport.width, viewport.height);
    renderSoftLighting();
    renderStainedGlassPatterns();
    renderEnergyWaves();
    renderBackgroundParticles();

    context.save();
    context.strokeStyle = 'rgba(230, 189, 114, 0.34)';
    context.lineWidth = 1;
    drawRoundedRect(8, 8, viewport.width - 16, viewport.height - 16, 14);
    context.stroke();
    context.restore();
  }

  function renderRoseWindow(centerX, centerY) {
    const outerRadius = 188;
    const glassColors = [
      'rgba(118, 38, 74, 0.72)',
      'rgba(43, 91, 171, 0.68)',
      'rgba(40, 128, 91, 0.68)',
      'rgba(111, 68, 163, 0.72)',
      'rgba(205, 158, 68, 0.62)',
      'rgba(48, 158, 181, 0.64)'
    ];
    const motionTime = reduceMotion ? 0 : elapsedTime;
    const gentleRotation = motionTime * 0.018;
    const illumination = reduceMotion ? 0.5 : 0.48 + Math.sin(motionTime * 0.72) * 0.08;

    context.save();
    context.translate(centerX, centerY);

    context.beginPath();
    context.arc(0, 0, outerRadius + 7, 0, Math.PI * 2);
    context.strokeStyle = 'rgba(247, 207, 124, 0.82)';
    context.lineWidth = 7;
    context.shadowColor = 'rgba(230, 189, 114, 0.48)';
    context.shadowBlur = 16;
    context.stroke();
    context.shadowBlur = 0;

    context.beginPath();
    context.arc(0, 0, outerRadius + 15, 0, Math.PI * 2);
    context.strokeStyle = 'rgba(167, 140, 255, 0.34)';
    context.lineWidth = 2;
    context.stroke();

    context.beginPath();
    context.arc(0, 0, outerRadius - 3, 0, Math.PI * 2);
    context.fillStyle = '#17152e';
    context.fill();

    context.save();
    context.rotate(gentleRotation);
    const sectionCount = 16;
    const sectorAngle = (Math.PI * 2) / sectionCount;
    for (let index = 0; index < sectionCount; index += 1) {
      const start = index * sectorAngle;
      const end = start + sectorAngle;

      context.beginPath();
      context.moveTo(0, 0);
      context.arc(0, 0, outerRadius - 8, start, end);
      context.closePath();
      context.fillStyle = glassColors[index % glassColors.length];
      context.globalAlpha = illumination;
      context.shadowColor = glassColors[index % glassColors.length];
      context.shadowBlur = index % 4 === 0 ? 9 : 3;
      context.fill();
      context.globalAlpha = 1;
      context.shadowBlur = 0;
      context.strokeStyle = 'rgba(245, 215, 153, 0.64)';
      context.lineWidth = 1.3;
      context.stroke();

      context.save();
      context.rotate(start + sectorAngle * 0.5);
      context.beginPath();
      context.moveTo(58, 0);
      context.lineTo(outerRadius - 9, -sectorAngle * 18);
      context.lineTo(outerRadius - 9, sectorAngle * 18);
      context.closePath();
      context.fillStyle = glassColors[(index + 2) % glassColors.length];
      context.globalAlpha = 0.62;
      context.fill();
      context.globalAlpha = 1;
      context.strokeStyle = 'rgba(255, 226, 165, 0.48)';
      context.lineWidth = 1;
      context.stroke();

      context.beginPath();
      context.moveTo(58, 0);
      context.quadraticCurveTo(105, -28, outerRadius - 18, 0);
      context.quadraticCurveTo(105, 28, 58, 0);
      context.closePath();
      context.strokeStyle = 'rgba(114, 221, 255, 0.22)';
      context.stroke();
      context.restore();
    }

    context.restore();

    context.save();
    context.rotate(-gentleRotation * 0.52);
    for (let index = 0; index < 8; index += 1) {
      const angle = (Math.PI * 2 * index) / 8;
      context.beginPath();
      context.moveTo(Math.cos(angle) * 30, Math.sin(angle) * 30);
      context.quadraticCurveTo(
        Math.cos(angle + 0.22) * 74,
        Math.sin(angle + 0.22) * 74,
        Math.cos(angle) * 112,
        Math.sin(angle) * 112
      );
      context.quadraticCurveTo(
        Math.cos(angle - 0.22) * 74,
        Math.sin(angle - 0.22) * 74,
        Math.cos(angle) * 30,
        Math.sin(angle) * 30
      );
      context.closePath();
      context.fillStyle = glassColors[(index + 4) % glassColors.length];
      context.globalAlpha = 0.38;
      context.fill();
      context.globalAlpha = 1;
      context.strokeStyle = 'rgba(255, 226, 165, 0.42)';
      context.lineWidth = 1;
      context.stroke();
    }
    context.restore();

    for (let ring = 0; ring < 3; ring += 1) {
      context.beginPath();
      context.arc(0, 0, 48 + ring * 24, 0, Math.PI * 2);
      context.strokeStyle = ring === 1
        ? 'rgba(114, 221, 255, 0.38)'
        : 'rgba(230, 189, 114, 0.32)';
      context.lineWidth = ring === 0 ? 3 : 1;
      context.stroke();
    }

    context.beginPath();
    context.arc(0, 0, 24, 0, Math.PI * 2);
    context.fillStyle = '#2a243d';
    context.fill();
    context.strokeStyle = '#e9c879';
    context.lineWidth = 4;
    context.shadowColor = '#72ddff';
    context.shadowBlur = 14;
    context.stroke();
    context.shadowBlur = 0;

    context.beginPath();
    context.arc(0, 0, 8, 0, Math.PI * 2);
    context.fillStyle = '#ffe7ad';
    context.shadowColor = '#ffe7ad';
    context.shadowBlur = 18;
    context.fill();

    context.restore();
  }

  function drawCentrifugeRing(radius, lineWidth, color, glow = 0) {
    context.beginPath();
    context.arc(0, 0, radius, 0, Math.PI * 2);
    context.strokeStyle = color;
    context.lineWidth = lineWidth;
    context.shadowColor = color;
    context.shadowBlur = glow;
    context.stroke();
    context.shadowBlur = 0;
  }

  function drawCentrifugeBolts(radius, count, boltRadius) {
    for (let index = 0; index < count; index += 1) {
      const angle = (Math.PI * 2 * index) / count;
      context.beginPath();
      context.arc(Math.cos(angle) * radius, Math.sin(angle) * radius, boltRadius, 0, Math.PI * 2);
      context.fillStyle = '#807b82';
      context.fill();
      context.strokeStyle = '#d4a95e';
      context.lineWidth = 1;
      context.stroke();

      context.beginPath();
      context.moveTo(
        Math.cos(angle) * (radius - boltRadius * 0.65),
        Math.sin(angle) * (radius - boltRadius * 0.65)
      );
      context.lineTo(
        Math.cos(angle) * (radius + boltRadius * 0.65),
        Math.sin(angle) * (radius + boltRadius * 0.65)
      );
      context.strokeStyle = 'rgba(20, 20, 31, 0.9)';
      context.lineWidth = 1;
      context.stroke();
    }
  }

  function drawCentrifugeArms(radius, armCount) {
    for (let index = 0; index < armCount; index += 1) {
      const angle = (Math.PI * 2 * index) / armCount;
      context.save();
      context.rotate(angle);

      context.beginPath();
      context.moveTo(20, -8);
      context.lineTo(radius - 12, -5);
      context.lineTo(radius - 12, 5);
      context.lineTo(20, 8);
      context.closePath();
      const armGradient = context.createLinearGradient(20, 0, radius, 0);
      armGradient.addColorStop(0, '#4f5060');
      armGradient.addColorStop(0.48, '#d7b96f');
      armGradient.addColorStop(0.72, '#77778a');
      armGradient.addColorStop(1, '#3f4052');
      context.fillStyle = armGradient;
      context.fill();
      context.strokeStyle = '#e5c178';
      context.lineWidth = 1.4;
      context.stroke();

      context.beginPath();
      context.arc(radius - 8, 0, 8, 0, Math.PI * 2);
      context.fillStyle = '#36384b';
      context.fill();
      context.strokeStyle = '#72ddff';
      context.lineWidth = 2;
      context.shadowColor = '#72ddff';
      context.shadowBlur = 8;
      context.stroke();
      context.shadowBlur = 0;

      context.restore();
    }
  }

  function drawCentrifugeSymmetryConnectors(radius, armCount) {
    for (let index = 0; index < armCount; index += 1) {
      const angle = (Math.PI * 2 * index) / armCount;
      const nextAngle = angle + (Math.PI * 2) / armCount;
      const connectorStart = radius * 0.48;
      const connectorEnd = radius * 0.82;

      context.beginPath();
      context.moveTo(Math.cos(angle) * connectorStart, Math.sin(angle) * connectorStart);
      context.lineTo(Math.cos(nextAngle) * connectorEnd, Math.sin(nextAngle) * connectorEnd);
      context.strokeStyle = 'rgba(167, 140, 255, 0.52)';
      context.lineWidth = 2.5;
      context.shadowColor = '#a78cff';
      context.shadowBlur = 5;
      context.stroke();
      context.shadowBlur = 0;
    }
  }

  function normalizeAxisAngle(angle) {
    if (!Number.isFinite(angle)) return 0;
    let normalized = angle % (Math.PI * 2);
    if (normalized > Math.PI) normalized -= Math.PI * 2;
    if (normalized < -Math.PI) normalized += Math.PI * 2;
    return normalized;
  }

  function shortestAngleDistance(from, to) {
    return Math.atan2(Math.sin(to - from), Math.cos(to - from));
  }

  function renderSymmetryAxes() {
    const time = reduceMotion ? 0 : elapsedTime;
    const pulse = reduceMotion ? 1 : 0.82 + Math.sin(time * 2.8) * 0.18;

    for (let axisIndex = 0; axisIndex < symmetrySystem.axes.length; axisIndex += 1) {
      const axis = symmetrySystem.axes[axisIndex];
      const worldAngle = normalizeAxisAngle(centrifugePhysics.angle + axis.angle);
      const selected = axisIndex === symmetrySystem.selectedIndex;
      const rayLength = 68;

      context.save();
      context.rotate(worldAngle);
      context.beginPath();
      context.moveTo(-rayLength, 0);
      context.lineTo(rayLength, 0);
      context.strokeStyle = selected ? `rgba(114, 221, 255, ${0.92 * pulse})` : 'rgba(114, 221, 255, 0.42)';
      context.lineWidth = selected ? 3 : 1.5;
      context.shadowColor = selected ? '#72ddff' : '#9d87ff';
      context.shadowBlur = selected ? 16 : 7;
      context.stroke();
      context.shadowBlur = 0;

      for (const side of [-1, 1]) {
        context.beginPath();
        context.moveTo(side * (rayLength - 7), -5);
        context.lineTo(side * rayLength, 0);
        context.lineTo(side * (rayLength - 7), 5);
        context.closePath();
        context.fillStyle = selected ? '#ffe7ad' : '#a99063';
        context.fill();
        context.strokeStyle = selected ? '#72ddff' : '#d7b96f';
        context.lineWidth = 1;
        context.stroke();
      }
      context.restore();
    }

    context.beginPath();
    context.arc(0, 0, 7, 0, Math.PI * 2);
    context.fillStyle = '#ffe7ad';
    context.shadowColor = '#72ddff';
    context.shadowBlur = 12;
    context.fill();
  }

  function renderCentrifuge(centerX, centerY) {
    const time = reduceMotion ? 0 : elapsedTime;
    const pulse = reduceMotion ? 0.86 : 0.82 + Math.sin(time * 2.4) * 0.12;
    const decorativeRotation = centrifugePhysics.angle;
    const armCount = 8;

    context.save();
    context.translate(centerX, centerY);

    drawCentrifugeRing(64, 8, '#b9914f', 12);
    drawCentrifugeRing(55, 3, '#696b7d', 4);
    drawCentrifugeRing(43, 5, '#d7b76d', 8);

    context.save();
    context.rotate(decorativeRotation);
    drawCentrifugeRing(72, 2, 'rgba(114, 221, 255, 0.78)', 10);
    drawCentrifugeSymmetryConnectors(72, armCount);
    drawCentrifugeArms(66, armCount);
    drawCentrifugeBolts(72, 8, 3.1);
    context.restore();

    context.save();
    context.rotate(-decorativeRotation * 0.65);
    drawCentrifugeRing(36, 2.5, 'rgba(167, 140, 255, 0.9)', 9);
    for (let index = 0; index < 4; index += 1) {
      context.rotate(Math.PI / 2);
      context.beginPath();
      context.moveTo(22, 0);
      context.lineTo(34, -5);
      context.lineTo(34, 5);
      context.closePath();
      context.fillStyle = '#6f7190';
      context.fill();
      context.strokeStyle = '#d6b66c';
      context.lineWidth = 1;
      context.stroke();
    }
    context.restore();

    renderSymmetryAxes();

    context.beginPath();
    context.arc(0, 0, 21, 0, Math.PI * 2);
    const hubGradient = context.createRadialGradient(-5, -7, 2, 0, 0, 21);
    hubGradient.addColorStop(0, '#fff1bd');
    hubGradient.addColorStop(0.22, '#d7b45f');
    hubGradient.addColorStop(0.58, '#77798a');
    hubGradient.addColorStop(1, '#363745');
    context.fillStyle = hubGradient;
    context.fill();
    context.strokeStyle = '#f1d58c';
    context.lineWidth = 3;
    context.shadowColor = '#e9c879';
    context.shadowBlur = 12;
    context.stroke();
    context.shadowBlur = 0;

    context.beginPath();
    context.arc(0, 0, 11 * pulse, 0, Math.PI * 2);
    const coreGradient = context.createRadialGradient(-3, -4, 1, 0, 0, 11);
    coreGradient.addColorStop(0, '#ffffff');
    coreGradient.addColorStop(0.24, '#bceeff');
    coreGradient.addColorStop(0.68, '#45bfff');
    coreGradient.addColorStop(1, 'rgba(93, 79, 213, 0.45)');
    context.fillStyle = coreGradient;
    context.shadowColor = '#72ddff';
    context.shadowBlur = 22 * pulse;
    context.fill();
    context.shadowBlur = 0;

    drawCentrifugeBolts(18, 6, 2.2);
    context.restore();
  }

  function renderCollectorRings(centerX, centerY) {
    const sectorSize = (Math.PI * 2) / collectorSystem.sectors.length;
    const flashDuration = 0.5;

    context.save();
    context.translate(centerX, centerY);
    context.save();
    context.beginPath();
    context.arc(0, 0, collectorSystem.outerRadius + 13, -Math.PI * 0.5, Math.PI * 0.5);
    context.strokeStyle = 'rgba(114,221,255,.55)';
    context.lineWidth = 3;
    context.setLineDash([5, 5]);
    context.stroke();
    context.beginPath();
    context.arc(0, 0, collectorSystem.outerRadius + 13, Math.PI * 0.5, Math.PI * 1.5);
    context.strokeStyle = 'rgba(189,114,255,.55)';
    context.lineWidth = 3;
    context.stroke();
    context.setLineDash([]);
    context.restore();
    collectorSystem.sectors.forEach((sector, index) => {
      const startAngle = sector.angle - sectorSize * 0.42;
      const endAngle = sector.angle + sectorSize * 0.42;
      const type = oreTypes[sector.oreType];
      const flash = collectorSystem.flashes.find((item) => item.sectorIndex === index && item.life > 0);
      const flashStrength = flash ? flash.life / flashDuration : 0;

      context.beginPath();
      context.arc(0, 0, collectorSystem.outerRadius, startAngle, endAngle);
      context.strokeStyle = '#d9b66d';
      context.lineWidth = 8;
      context.shadowColor = '#d9b66d';
      context.shadowBlur = 8 + flashStrength * 18;
      context.stroke();

      context.beginPath();
      context.arc(0, 0, collectorSystem.innerRadius, startAngle, endAngle);
      context.strokeStyle = type.color;
      context.lineWidth = 11 + flashStrength * 5;
      context.globalAlpha = 0.72 + flashStrength * 0.28;
      context.shadowColor = type.glow;
      context.shadowBlur = 12 + flashStrength * 24;
      context.stroke();
      context.globalAlpha = 1;
      context.shadowBlur = 0;

      const labelAngle = sector.angle;
      const labelRadius = (collectorSystem.innerRadius + collectorSystem.outerRadius) * 0.5;
      context.beginPath();
      context.arc(
        Math.cos(labelAngle) * labelRadius,
        Math.sin(labelAngle) * labelRadius,
        8,
        0,
        Math.PI * 2
      );
      context.fillStyle = '#17152d';
      context.fill();
      context.strokeStyle = type.glow;
      context.lineWidth = 2;
      context.stroke();
      context.fillStyle = type.glow;
      context.font = 'bold 8px monospace';
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.fillText(sector.label, Math.cos(labelAngle) * labelRadius, Math.sin(labelAngle) * labelRadius + 0.5);
    });

    collectorSystem.sparks.forEach((spark) => {
      context.beginPath();
      context.arc(spark.x - centerX, spark.y - centerY, spark.radius, 0, Math.PI * 2);
      context.fillStyle = spark.color;
      context.globalAlpha = Math.max(0, spark.life);
      context.shadowColor = spark.color;
      context.shadowBlur = 8;
      context.fill();
    });
    context.globalAlpha = 1;
    context.shadowBlur = 0;
    context.restore();
  }

  function updateCollectorEffects(deltaTime) {
    collectorSystem.flashes.forEach((flash) => {
      flash.life -= deltaTime;
    });
    collectorSystem.flashes = collectorSystem.flashes.filter((flash) => flash.life > 0);

    collectorSystem.warnings.forEach((warning) => {
      warning.life -= deltaTime;
    });
    collectorSystem.warnings = collectorSystem.warnings.filter((warning) => warning.life > 0);
    if (collectorSystem.feedback && collectorSystem.feedback.life !== undefined) {
      collectorSystem.feedback.life -= deltaTime;
      if (collectorSystem.feedback.life <= 0) collectorSystem.feedback = null;
    }

    collectorSystem.sparks.forEach((spark) => {
      spark.life -= deltaTime * 1.5;
      spark.x += spark.vx * deltaTime;
      spark.y += spark.vy * deltaTime;
      spark.vx *= 1 - deltaTime * 1.8;
      spark.vy *= 1 - deltaTime * 1.8;
    });
    collectorSystem.sparks = collectorSystem.sparks.filter((spark) => spark.life > 0);
  }

  function createCollectorSparkles(particle, sectorIndex) {
    const type = oreTypes[particle.oreType];
    for (let index = 0; index < 12; index += 1) {
      const angle = (Math.PI * 2 * index) / 12 + Math.random() * 0.25;
      const speed = 18 + Math.random() * 32;
      collectorSystem.sparks.push({
        x: particle.x,
        y: particle.y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        radius: 1 + Math.random() * 2,
        life: 0.45 + Math.random() * 0.35,
        color: type.glow,
        sectorIndex
      });
    }
  }

  function renderGameArea() {
    context.save();
    context.translate(viewport.offsetX, viewport.offsetY);
    context.scale(viewport.scale, viewport.scale);

    const centerX = 480;
    const centerY = 300;
    context.beginPath();
    context.arc(centerX, centerY, 196, 0, Math.PI * 2);
    context.fillStyle = 'rgba(15, 14, 35, 0.82)';
    context.fill();
    context.strokeStyle = 'rgba(230, 189, 114, 0.58)';
    context.lineWidth = 3;
    context.stroke();

    renderRoseWindow(centerX, centerY);
    renderCollectorRings(centerX, centerY);
    renderCentrifuge(centerX, centerY);
    renderOreParticles();
    renderSentries();
    renderNoiseRings();

    context.setLineDash([8, 10]);
    context.beginPath();
    context.arc(centerX, centerY, 154, 0, Math.PI * 2);
    context.strokeStyle = 'rgba(167, 140, 255, 0.42)';
    context.lineWidth = 2;
    context.stroke();
    context.setLineDash([]);

    for (let index = 0; index < 12; index += 1) {
      const angle = (Math.PI * 2 * index) / 12;
      const innerRadius = 70;
      const outerRadius = 196;
      context.beginPath();
      context.moveTo(centerX + Math.cos(angle) * innerRadius, centerY + Math.sin(angle) * innerRadius);
      context.lineTo(centerX + Math.cos(angle) * outerRadius, centerY + Math.sin(angle) * outerRadius);
      context.strokeStyle = index % 2 === 0 ? 'rgba(114, 221, 255, 0.16)' : 'rgba(167, 140, 255, 0.16)';
      context.lineWidth = 1;
      context.stroke();
    }

    context.restore();
  }

  function getSelectedWorldAxisAngle() {
    const axis = symmetrySystem.axes[symmetrySystem.selectedIndex];
    return normalizeAxisAngle(centrifugePhysics.angle + axis.angle);
  }

  function releaseOreParticle() {
    if (state !== GameState.PLAYING || orePhysics.particles.length >= orePhysics.maximumActive) return false;
    const types = Object.keys(oreTypes);
    const typeName = activeLevel === 2
      ? types[(Math.floor(orePhysics.releaseIndex / 2) * 3 + orePhysics.releaseIndex) % types.length]
      : types[orePhysics.releaseIndex % types.length];
    orePhysics.releaseIndex += 1;
    const type = oreTypes[typeName];
    const lane = activeLevel === 2 ? (orePhysics.releaseIndex % 2 === 0 ? 2 : 1) : 1;
    const axisAngle = getSelectedWorldAxisAngle();
    const offset = ((orePhysics.releaseIndex % 3) - 1) * 0.12;
    const angle = activeLevel === 2
      ? (lane === 1 ? Math.PI * 0.25 + offset : Math.PI * 0.75 + offset)
      : axisAngle + offset;
    const laneStartX = lane === 1 ? 18 : -18;
    orePhysics.particles.push({
      id: orePhysics.nextId++,
      x: 480 + laneStartX,
      y: 300 + Math.sin(angle) * 18,
      vx: (lane === 1 ? 1 : -1) * Math.abs(Math.cos(angle) * (18 + centrifugePhysics.controlledSpeed * 8)),
      vy: Math.sin(angle) * (18 + centrifugePhysics.controlledSpeed * 8),
      radius: 5.2,
      oreType: typeName,
      mass: type.mass,
      active: true,
      lane,
      trail: []
    });
    if (activeLevel === 2) generateNoise(480, 300, 0.16, 'ore release');
    updateParticleCount();
    return true;
  }

  function updateParticleCount() {
    const count = document.querySelector('#particle-count');
    if (count) count.textContent = `${orePhysics.particles.filter((particle) => particle.active).length} / ${orePhysics.maximumActive}`;
  }

  function resolveParticleCollisions() {
    for (let firstIndex = 0; firstIndex < orePhysics.particles.length; firstIndex += 1) {
      const first = orePhysics.particles[firstIndex];
      if (!first.active) continue;
      for (let secondIndex = firstIndex + 1; secondIndex < orePhysics.particles.length; secondIndex += 1) {
        const second = orePhysics.particles[secondIndex];
        if (!second.active) continue;
        const dx = second.x - first.x;
        const dy = second.y - first.y;
        const distanceSquared = dx * dx + dy * dy;
        const minimumDistance = first.radius + second.radius;
        if (distanceSquared <= 0 || distanceSquared >= minimumDistance * minimumDistance) continue;

        const distance = Math.sqrt(distanceSquared);
        const normalX = dx / distance;
        const normalY = dy / distance;
        const overlap = minimumDistance - distance;
        const totalMass = first.mass + second.mass;
        first.x -= normalX * overlap * (second.mass / totalMass);
        first.y -= normalY * overlap * (second.mass / totalMass);
        second.x += normalX * overlap * (first.mass / totalMass);
        second.y += normalY * overlap * (first.mass / totalMass);

        const relativeVelocityX = second.vx - first.vx;
        const relativeVelocityY = second.vy - first.vy;
        const velocityAlongNormal = relativeVelocityX * normalX + relativeVelocityY * normalY;
        if (velocityAlongNormal >= 0) continue;
        const impulse = -(1.72 * velocityAlongNormal) / (1 / first.mass + 1 / second.mass);
        const impulseX = impulse * normalX;
        const impulseY = impulse * normalY;
        first.vx -= impulseX / first.mass;
        first.vy -= impulseY / first.mass;
        second.vx += impulseX / second.mass;
        second.vy += impulseY / second.mass;
      }
    }
  }

  function updateOreParticles(deltaTime) {
    const centerX = 480;
    const centerY = 300;
    const centrifugeRadius = 196;

    for (const particle of orePhysics.particles) {
      if (!particle.active) continue;
      const relativeX = particle.x - centerX;
      const relativeY = particle.y - centerY;
      const distance = Math.max(12, Math.hypot(relativeX, relativeY));
      const normalX = relativeX / distance;
      const normalY = relativeY / distance;
      const speedInfluence = centrifugePhysics.controlledSpeed;
      const angularInfluence = centrifugePhysics.angularVelocity;

      particle.vx += normalX * (4 + speedInfluence * 2.2) * deltaTime;
      particle.vy += normalY * (4 + speedInfluence * 2.2) * deltaTime;
      particle.vx += -normalY * angularInfluence * (1.8 + speedInfluence * 0.22) * deltaTime;
      particle.vy += normalX * angularInfluence * (1.8 + speedInfluence * 0.22) * deltaTime;

      particle.vx *= 1 - Math.min(0.72, deltaTime * 0.08);
      particle.vy *= 1 - Math.min(0.72, deltaTime * 0.08);
      particle.x += particle.vx * deltaTime;
      particle.y += particle.vy * deltaTime;

      if (activeLevel === 2) {
        const laneBoundary = centerX;
        if (particle.lane === 1 && particle.x < laneBoundary + particle.radius) {
          particle.x = laneBoundary + particle.radius;
          particle.vx = Math.abs(particle.vx) * 0.82;
        } else if (particle.lane === 2 && particle.x > laneBoundary - particle.radius) {
          particle.x = laneBoundary - particle.radius;
          particle.vx = -Math.abs(particle.vx) * 0.82;
        }
      }

      if (!reduceMotion) {
        particle.trail.unshift({ x: particle.x, y: particle.y });
        if (particle.trail.length > 7) particle.trail.pop();
      }

      const particleDistance = Math.hypot(particle.x - centerX, particle.y - centerY);
      if (particleDistance > centrifugeRadius - particle.radius) {
        const boundaryX = (particle.x - centerX) / particleDistance;
        const boundaryY = (particle.y - centerY) / particleDistance;
        particle.x = centerX + boundaryX * (centrifugeRadius - particle.radius);
        particle.y = centerY + boundaryY * (centrifugeRadius - particle.radius);
        const outwardVelocity = particle.vx * boundaryX + particle.vy * boundaryY;
        if (outwardVelocity > 0) {
          particle.vx -= 1.58 * outwardVelocity * boundaryX;
          particle.vy -= 1.58 * outwardVelocity * boundaryY;
        }

        detectOreCollector(particle);
      }

      if (
        particle.x < particle.radius ||
        particle.x > 960 - particle.radius ||
        particle.y < particle.radius ||
        particle.y > 600 - particle.radius
      ) {
        particle.active = false;
      }
    }
    updateParticlePenalties(deltaTime);
    orePhysics.particles = orePhysics.particles.filter((particle) => particle.active);
    resolveParticleCollisions();
    updateParticleCount();
  }

  function detectOreCollector(particle) {
    const centerX = 480;
    const centerY = 300;
    const relativeX = particle.x - centerX;
    const relativeY = particle.y - centerY;
    const distance = Math.hypot(relativeX, relativeY);
    if (distance < collectorSystem.innerRadius || distance > collectorSystem.outerRadius + particle.radius) return;

    const particleAngle = normalizeAxisAngle(Math.atan2(relativeY, relativeX));
    let matchedSector = -1;
    let smallestAngleDistance = Infinity;
    collectorSystem.sectors.forEach((sector, index) => {
      const sectorDistance = Math.abs(shortestAngleDistance(sector.angle, particleAngle));
      if (sectorDistance < smallestAngleDistance) {
        smallestAngleDistance = sectorDistance;
        matchedSector = index;
      }
    });

    const sector = collectorSystem.sectors[matchedSector];
    if (!sector || smallestAngleDistance > Math.PI / 4) return;
    if (particle.collected) return;
    const laneForSector = ['ruby', 'sapphire'].includes(sector.oreType) ? 1 : 2;
    const laneMatches = activeLevel !== 2 || particle.lane === laneForSector;
    if (sector.oreType === particle.oreType && laneMatches) {
      particle.collected = true;
      collectorSystem.collected[particle.oreType] += 1;
      if (activeLevel === 2) {
        levelTwo.lanes[particle.lane === 1 ? 'one' : 'two'] += 1;
      }
      createCollectorSparkles(particle, matchedSector);
      collectorSystem.flashes.push({ sectorIndex: matchedSector, life: 0.5 });
      collectorSystem.feedback = {
        type: 'success',
        text: `${oreTypes[particle.oreType].name} collected`,
        life: 1.35
      };
      particle.active = false;
    } else if (!laneMatches || sector.oreType !== particle.oreType) {
      if (!particle.wrongCollectorCooldown || particle.wrongCollectorCooldown <= 0) {
        particle.wrongCollectorCooldown = 1.2;
        collectorSystem.warnings.push({ sectorIndex: matchedSector, life: 0.8 });
        collectorSystem.feedback = {
          type: 'warning',
          text: `${oreTypes[particle.oreType].name} rejected`,
          life: 1.35
        };

        const centerX = 480;
        const centerY = 300;
        const dx = particle.x - centerX;
        const dy = particle.y - centerY;
        const distanceToCenter = Math.max(1, Math.hypot(dx, dy));
        particle.vx -= (dx / distanceToCenter) * 24;
        particle.vy -= (dy / distanceToCenter) * 24;
        particle.vx *= -0.72;
        particle.vy *= -0.72;
      }
    }
  }

  function updateParticlePenalties(deltaTime) {
    for (const particle of orePhysics.particles) {
      if (particle.wrongCollectorCooldown > 0) {
        particle.wrongCollectorCooldown -= deltaTime;
      }
    }
  }

  function renderCollectorFeedback() {
    if (!collectorSystem.feedback) return;
    const feedback = collectorSystem.feedback;
    const success = feedback.type === 'success';
    context.save();
    context.translate(viewport.offsetX + viewport.width * 0.5, viewport.offsetY + viewport.height * 0.18);
    context.font = '700 11px monospace';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillStyle = success ? '#89f2bc' : '#ff8a96';
    context.shadowColor = success ? '#42d68b' : '#ff4f61';
    context.shadowBlur = 12;
    context.fillText(feedback.text.toUpperCase(), 0, 0);
    context.restore();
  }

  function renderOreParticles() {
    context.save();
    for (const particle of orePhysics.particles) {
      if (!particle.active) continue;
      const type = oreTypes[particle.oreType];
      if (particle.trail.length > 1) {
        context.beginPath();
        for (let index = 0; index < particle.trail.length; index += 1) {
          const point = particle.trail[index];
          if (index === 0) context.moveTo(point.x, point.y);
          else context.lineTo(point.x, point.y);
        }
        context.strokeStyle = type.glow;
        context.globalAlpha = 0.16;
        context.lineWidth = particle.radius * 0.55;
        context.stroke();
        context.globalAlpha = 1;
      }

      context.beginPath();
      context.arc(particle.x, particle.y, particle.radius * 2.2, 0, Math.PI * 2);
      context.fillStyle = type.glow;
      context.globalAlpha = 0.12;
      context.fill();
      context.globalAlpha = 1;

      context.beginPath();
      context.arc(particle.x, particle.y, particle.radius, 0, Math.PI * 2);
      context.fillStyle = type.color;
      context.shadowColor = type.glow;
      context.shadowBlur = 11;
      context.fill();
      context.shadowBlur = 0;

      context.beginPath();
      context.arc(
        particle.x - particle.radius * 0.28,
        particle.y - particle.radius * 0.32,
        particle.radius * 0.24,
        0,
        Math.PI * 2
      );
      context.fillStyle = 'rgba(255,255,255,.72)';
      context.fill();
    }
    context.restore();
  }

  function render(timestamp) {
    context.setTransform(viewport.dpr, 0, 0, viewport.dpr, 0, 0);
    context.clearRect(0, 0, viewport.width, viewport.height);
    renderBackground();
    renderGameArea();
    renderCollectorFeedback();

    if (state === GameState.PAUSED) {
      context.fillStyle = 'rgba(7, 7, 20, 0.38)';
      context.fillRect(0, 0, viewport.width, viewport.height);
    }
  }

  function updateSpeedHud() {
    const speedValue = document.querySelector('#speed-value');
    const speedFill = document.querySelector('#speed-fill');
    const speedOrb = document.querySelector('.speed-orb');
    const speedRpm = document.querySelector('#speed-rpm');
    const directionValue = document.querySelector('#direction-value');
    if (!speedValue || !speedFill) return;

    const actualSpeed = Math.abs(centrifugePhysics.angularVelocity);
    const normalizedSpeed = Math.max(
      0,
      Math.min(1, actualSpeed / centrifugePhysics.maximumControlledSpeed)
    );
    const ratio = centrifugePhysics.controlledSpeed / centrifugePhysics.maximumControlledSpeed;
    let indicatorColor = '#72ddff';
    if (ratio >= 0.88) indicatorColor = '#ff6767';
    else if (ratio >= 0.68) indicatorColor = '#ff9c50';
    else if (ratio >= 0.38) indicatorColor = '#78dfa4';

    speedValue.textContent = actualSpeed.toFixed(1);
    speedFill.style.width = `${normalizedSpeed * 100}%`;
    speedFill.style.background = indicatorColor;
    if (speedOrb) {
      speedOrb.style.background = indicatorColor;
      speedOrb.style.boxShadow = `0 0 10px ${indicatorColor}`;
    }
    if (speedRpm) {
      const rpm = actualSpeed * 60 / (Math.PI * 2);
      speedRpm.textContent = `${rpm.toFixed(0)} RPM`;
    }
    if (directionValue) {
      directionValue.textContent = centrifugePhysics.angularVelocity > 0.001
        ? 'CLOCKWISE'
        : centrifugePhysics.angularVelocity < -0.001
          ? 'COUNTERCLOCKWISE'
          : 'STOPPED';
    }
    const axisValue = document.querySelector('#axis-value');
    if (axisValue) {
      const axis = symmetrySystem.axes[symmetrySystem.selectedIndex];
      axisValue.textContent = `${String(Math.round(normalizeAxisAngle(axis.angle) * 180 / Math.PI)).padStart(2, '0')}°`;
    }
  }

  function update(deltaTime) {
    if (state === GameState.PAUSED) return;
    elapsedTime += deltaTime;
    const increaseSpeed = input.keys.has('w') || input.keys.has('ArrowUp');
    const decreaseSpeed = input.keys.has('s') || input.keys.has('ArrowDown');
    if (increaseSpeed !== decreaseSpeed) {
      centrifugePhysics.controlledSpeed +=
        (increaseSpeed ? centrifugePhysics.speedChangeRate : -centrifugePhysics.speedChangeRate) * deltaTime;
      centrifugePhysics.controlledSpeed = Math.max(
        centrifugePhysics.minimumControlledSpeed,
        Math.min(centrifugePhysics.maximumControlledSpeed, centrifugePhysics.controlledSpeed)
      );
      centrifugePhysics.maximumAngularVelocity = centrifugePhysics.maximumControlledSpeed;
    }

    const clockwise = input.keys.has('d') || input.keys.has('ArrowRight');
    const counterclockwise = input.keys.has('a') || input.keys.has('ArrowLeft');
    const inputDirection = (clockwise ? 1 : 0) - (counterclockwise ? 1 : 0);

    if (inputDirection !== 0) {
      const targetVelocity = inputDirection * centrifugePhysics.controlledSpeed;
      const velocityDifference = targetVelocity - centrifugePhysics.angularVelocity;
      const accelerationStep = centrifugePhysics.angularAcceleration * deltaTime;
      centrifugePhysics.angularVelocity += Math.max(
        -accelerationStep,
        Math.min(accelerationStep, velocityDifference)
      );
    } else {
      const frictionStep = centrifugePhysics.angularFriction * deltaTime;
      if (Math.abs(centrifugePhysics.angularVelocity) <= frictionStep) {
        centrifugePhysics.angularVelocity = 0;
      } else {
        centrifugePhysics.angularVelocity -= Math.sign(centrifugePhysics.angularVelocity) * frictionStep;
      }
    }

    centrifugePhysics.angularVelocity = Math.max(
      -centrifugePhysics.maximumAngularVelocity,
      Math.min(centrifugePhysics.maximumAngularVelocity, centrifugePhysics.angularVelocity)
    );
    centrifugePhysics.angle = (centrifugePhysics.angle + centrifugePhysics.angularVelocity * deltaTime) % (Math.PI * 2);
    updateSpeedHud();
    if (activeLevel === 2) {
      updateNoise(deltaTime);
      updateNoiseHud();
      if (noiseSystem.actionCooldown <= 0 && Math.abs(centrifugePhysics.angularVelocity) >= centrifugePhysics.controlledSpeed * 0.72) {
        generateNoise(480, 300, 0.018 + centrifugePhysics.controlledSpeed * 0.012, 'high-speed rotation');
        noiseSystem.actionCooldown = 0.45;
      }
    }
    updateOreParticles(deltaTime);
    updateCollectorEffects(deltaTime);
    updateSentries(deltaTime);
    if (activeLevel === 2) updateLevelTwo(deltaTime);
    else updateLevelOne(deltaTime);
    for (const axis of symmetrySystem.axes) {
      const difference = shortestAngleDistance(axis.angle, axis.targetAngle);
      if (Math.abs(difference) < 0.001) {
        axis.angle = normalizeAxisAngle(axis.targetAngle);
      } else {
        axis.angle = normalizeAxisAngle(axis.angle + difference * Math.min(1, deltaTime * 10));
        axis.targetAngle = normalizeAxisAngle(axis.targetAngle);
      }
    }

    if (!reduceMotion) {
      for (const particle of backgroundParticles) {
        particle.y -= particle.speed * deltaTime;
        particle.x += particle.drift * deltaTime;
        if (particle.y < -0.025) particle.y = 1.025;
        if (particle.x < -0.025) particle.x = 1.025;
        if (particle.x > 1.025) particle.x = -0.025;
      }
    }
  }

  function animationLoop(timestamp) {
    if (!lastTimestamp) lastTimestamp = timestamp;
    const deltaTime = Math.min((timestamp - lastTimestamp) / 1000, 0.05);
    lastTimestamp = timestamp;
    update(deltaTime);
    render(timestamp);
    animationFrameId = requestAnimationFrame(animationLoop);
  }

  function showPanel(markup) {
    if (!screenLayer) return;
    screenLayer.innerHTML = markup;
  }

  function updateInterface() {
    if (hud) hud.hidden = state !== GameState.PLAYING && state !== GameState.PAUSED;

    const panels = {
      [GameState.MENU]: `
        <section class="screen-panel">
          <div class="panel-sigil">✦</div>
          <div class="panel-kicker">G1276 · KALEIDO CENTRIFUGE</div>
          <h1>KALEIDO <span>CENTRIFUGE</span></h1>
          <p>Enter the Glassworks and prepare the symmetry engine.</p>
          <div class="panel-actions">
            <button class="primary-button" data-state-action="LEVEL_SELECT">START GAME</button>
            <button class="secondary-button" data-state-action="LEVEL_SELECT">LEVEL SELECT</button>
            <button class="secondary-button" data-state-action="TUTORIAL">HOW TO PLAY</button>
          </div>
        </section>`,
      [GameState.LEVEL_SELECT]: `
        <section class="screen-panel">
          <div class="panel-kicker">CHOOSE EXPERIMENT</div>
          <h2>Level Select</h2>
          <div class="level-list">
            <button class="level-option" data-level="1" data-state-action="TUTORIAL"><span><b>THE QUIET BLOOM</b><small>Level 1 – First Spin</small></span><span class="level-number">01</span></button>
            <button class="level-option" data-level="2" data-state-action="PLAYING"><span><b>THE WATCHFUL GLASS</b><small>Level 2 – Dual Chaos</small></span><span class="level-number">02</span></button>
          </div>
          <div class="panel-actions"><button class="secondary-button" data-state-action="MENU">BACK</button></div>
        </section>`,
      [GameState.TUTORIAL]: renderLevelOneTutorial(),
      [GameState.PLAYING]: '',
      [GameState.PAUSED]: `
        <section class="screen-panel">
          <div class="panel-sigil">Ⅱ</div>
          <div class="panel-kicker">EXPERIMENT ON HOLD</div>
          <h2>GAME PAUSED</h2>
          <div class="panel-actions">
            <button class="primary-button" data-pause-action="resume">RESUME</button>
            <button class="secondary-button" data-pause-action="restart">RESTART LEVEL</button>
            <button class="secondary-button" data-pause-action="menu">MAIN MENU</button>
          </div>
        </section>`,
      [GameState.LEVEL_COMPLETE]: renderLevelCompleteScreen(),
      [GameState.GAME_OVER]: renderGameOverScreen(),
      [GameState.VICTORY]: `
        <section class="screen-panel"><div class="panel-sigil">✧</div><div class="panel-kicker">ALL EXPERIMENTS COMPLETE</div><h2>Victory</h2><div class="panel-actions"><button class="primary-button" data-state-action="MENU">RETURN TO MENU</button></div></section>`
    };

    if (state === GameState.PLAYING) {
      showPanel('');
      if (screenLayer) screenLayer.style.display = 'none';
    } else {
      showPanel(panels[state]);
      if (screenLayer) screenLayer.style.display = '';
    }
  }

  function renderLevelOneTutorial() {
    const step = levelOneTutorialSteps[levelOneTutorialIndex];
    const colors = [
      '<span class="tutorial-ore ruby">Ruby</span>',
      '<span class="tutorial-ore sapphire">Sapphire</span>',
      '<span class="tutorial-ore emerald">Emerald</span>',
      '<span class="tutorial-ore amethyst">Amethyst</span>'
    ].join('');
    return `
      <section class="screen-panel tutorial-panel">
        <div class="tutorial-progress">STEP ${levelOneTutorialIndex + 1} / ${levelOneTutorialSteps.length}</div>
        <div class="panel-sigil">✣</div>
        <div class="panel-kicker">LEVEL 1 · FIRST SPIN</div>
        <h2>${step.title}</h2>
        <p>${step.text}</p>
        <div class="tutorial-highlight"><span>${step.highlight}</span><strong>${step.detail}</strong></div>
        ${levelOneTutorialIndex === 5 ? `<div class="tutorial-ores">${colors}</div>` : ''}
        <div class="tutorial-controls">
          <span><kbd>A</kbd>/<kbd>←</kbd> CCW</span>
          <span><kbd>D</kbd>/<kbd>→</kbd> CW</span>
          <span><kbd>W</kbd>/<kbd>↑</kbd> Faster</span>
          <span><kbd>S</kbd>/<kbd>↓</kbd> Slower</span>
          <span><kbd>Space</kbd> Release</span>
          <span><kbd>E</kbd> Axis</span>
          <span><kbd>R</kbd> Restart</span>
          <span><kbd>ESC</kbd> Pause</span>
        </div>
        <div class="panel-actions tutorial-actions">
          <button class="secondary-button" data-tutorial-action="previous" ${levelOneTutorialIndex === 0 ? 'disabled' : ''}>PREVIOUS</button>
          ${levelOneTutorialIndex === levelOneTutorialSteps.length - 1
            ? '<button class="primary-button" data-tutorial-action="start">START LEVEL</button>'
            : '<button class="primary-button" data-tutorial-action="next">NEXT</button>'}
          <button class="secondary-button" data-tutorial-action="skip">SKIP TUTORIAL</button>
        </div>
      </section>`;
  }

  function handleStateAction(action) {
    if (!Object.values(GameState).includes(action)) return;
    setState(action);
  }

  function renderOreStats() {
    return ['ruby', 'sapphire', 'emerald', 'amethyst'].map((oreType) =>
      `<span class="outcome-ore ${oreType}">${oreTypes[oreType].name}: ${collectorSystem.collected[oreType] || 0}</span>`
    ).join('');
  }

  function renderLevelCompleteScreen() {
    const level = activeLevel === 2 ? levelTwo : levelOne;
    const collected = activeLevel === 2 ? getLevelTwoCollectedCount() : getLevelOneCollectedCount();
    const limit = activeLevel === 2 ? levelTwo.timeLimit : levelOne.timeLimit;
    const score = collected * 100 + Math.max(0, Math.floor(limit - outcomeState.lastElapsed) * 2);
    const accuracy = level.target > 0 ? Math.min(100, collected / level.target * 100) : 100;
    return `
      <section class="screen-panel outcome-screen victory-screen">
        <div class="panel-sigil">✧</div>
        <div class="panel-kicker">${activeLevel === 2 ? 'DUAL CHAOS COMPLETE' : 'FIRST SPIN COMPLETE'}</div>
        <h2>LEVEL COMPLETE!</h2>
        <p>${activeLevel === 2 ? 'Level 2 – Dual Chaos' : 'Level 1 – First Spin'}</p>
        <div class="outcome-stats">
          ${renderOreStats()}
          <strong>Total: ${collected} / ${level.target}</strong>
          <strong>Score: ${score}</strong>
          <strong>Time: ${formatElapsed(outcomeState.lastElapsed)}</strong>
          <strong>Accuracy: ${accuracy.toFixed(0)}%</strong>
        </div>
        <div class="panel-actions">
          ${activeLevel === 1
            ? '<button class="primary-button" data-state-action="LEVEL_SELECT">CONTINUE</button>'
            : '<button class="primary-button" data-state-action="LEVEL_SELECT">FINISH</button>'}
          <button class="secondary-button" data-state-action="PLAYING">REPLAY LEVEL</button>
          <button class="secondary-button" data-state-action="MENU">MAIN MENU</button>
        </div>
      </section>`;
  }

  function renderGameOverScreen() {
    const target = activeLevel === 2 ? levelTwo.target : levelOne.target;
    const collected = activeLevel === 2 ? getLevelTwoCollectedCount() : getLevelOneCollectedCount();
    const score = collected * 100;
    return `
      <section class="screen-panel outcome-screen defeat-screen">
        <div class="panel-sigil">!</div>
        <div class="panel-kicker">EXPERIMENT INTERRUPTED</div>
        <h2>GAME OVER</h2>
        <p>${outcomeState.failureMessage || 'The target was not reached.'}</p>
        <div class="outcome-stats">
          ${renderOreStats()}
          <strong>Collected: ${collected}</strong>
          <strong>Remaining target: ${Math.max(0, target - collected)}</strong>
          <strong>Score: ${score}</strong>
          <strong>Time survived: ${formatElapsed(outcomeState.lastElapsed)}</strong>
        </div>
        <div class="panel-actions">
          <button class="primary-button" data-state-action="PLAYING">RETRY LEVEL</button>
          <button class="secondary-button" data-state-action="MENU">MAIN MENU</button>
        </div>
      </section>`;
  }

  const onStateAction = (event) => {
    const pauseTarget = event.target.closest('[data-pause-action]');
    if (pauseTarget) {
      if (pauseTarget.dataset.pauseAction === 'resume') setState(GameState.PLAYING);
      if (pauseTarget.dataset.pauseAction === 'restart') restartCurrentLevel();
      if (pauseTarget.dataset.pauseAction === 'menu') setState(GameState.MENU);
      return;
    }
    const levelTarget = event.target.closest('[data-level]');
    if (levelTarget) activeLevel = Number(levelTarget.dataset.level);
    const tutorialTarget = event.target.closest('[data-tutorial-action]');
    if (tutorialTarget) {
      const action = tutorialTarget.dataset.tutorialAction;
      if (action === 'previous' && levelOneTutorialIndex > 0) {
        levelOneTutorialIndex -= 1;
        updateInterface();
      } else if (action === 'next' && levelOneTutorialIndex < levelOneTutorialSteps.length - 1) {
        levelOneTutorialIndex += 1;
        updateInterface();
      } else if (action === 'skip' || action === 'start') {
        levelOneTutorialIndex = 0;
        setState(GameState.PLAYING);
      }
      return;
    }
    const actionTarget = event.target.closest('[data-action]');
    if (actionTarget) {
      if (actionTarget.dataset.action === 'faster') {
        centrifugePhysics.controlledSpeed = Math.min(
          centrifugePhysics.maximumControlledSpeed,
          centrifugePhysics.controlledSpeed + 0.35
        );
      }
      if (actionTarget.dataset.action === 'slower') {
        centrifugePhysics.controlledSpeed = Math.max(
          centrifugePhysics.minimumControlledSpeed,
          centrifugePhysics.controlledSpeed - 0.35
        );
      }
      if (actionTarget.dataset.action === 'release') releaseOreParticle();
      if (actionTarget.dataset.action === 'restart') {
        restartCurrentLevel();
      }
      if (actionTarget.dataset.action === 'pause') setState(GameState.PAUSED);
    }
    const target = event.target.closest('[data-state-action]');
    if (!target) return;
    handleStateAction(target.dataset.stateAction);
  };

  const onKeyDown = (event) => {
    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
    if (state === GameState.PAUSED) {
      if (event.key === 'Escape' && !event.repeat) setState(GameState.PLAYING);
      return;
    }
    input.keys.add(key);

    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', ' ', 'Escape'].includes(event.key)) {
      event.preventDefault();
    }
    if (!event.repeat && key === 'r') {
      restartCurrentLevel();
    }
    if (!event.repeat && key === ' ' && state === GameState.PLAYING) {
      releaseOreParticle();
    }
    if (!event.repeat && key === 'e') {
      symmetrySystem.selectedIndex = (symmetrySystem.selectedIndex + 1) % symmetrySystem.axes.length;
    }
    if (event.key === 'Escape' && !event.repeat) {
      if (state === GameState.PLAYING) setState(GameState.PAUSED);
      else if (state === GameState.PAUSED) setState(GameState.PLAYING);
    }
  };

  const onKeyUp = (event) => {
    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
    input.keys.delete(key);
  };

  const onPointerDown = (event) => {
    if (state !== GameState.PLAYING) return;
    const rect = canvas.getBoundingClientRect();
    input.pointer.down = true;
    input.pointer.x = event.clientX - rect.left;
    input.pointer.y = event.clientY - rect.top;
    const worldX = (input.pointer.x - viewport.offsetX) / viewport.scale;
    const worldY = (input.pointer.y - viewport.offsetY) / viewport.scale;
    const centerX = 480;
    const centerY = 300;
    const relativeX = worldX - centerX;
    const relativeY = worldY - centerY;

    if (Math.hypot(relativeX, relativeY) <= 78) {
      const pointerAngle = normalizeAxisAngle(Math.atan2(relativeY, relativeX));
      let nearestIndex = 0;
      let nearestDistance = Infinity;
      symmetrySystem.axes.forEach((axis, index) => {
        const worldAxisAngle = normalizeAxisAngle(centrifugePhysics.angle + axis.angle);
        const distance = Math.abs(shortestAngleDistance(worldAxisAngle, pointerAngle));
        const oppositeDistance = Math.abs(shortestAngleDistance(normalizeAxisAngle(worldAxisAngle + Math.PI), pointerAngle));
        if (Math.min(distance, oppositeDistance) < nearestDistance) {
          nearestDistance = Math.min(distance, oppositeDistance);
          nearestIndex = index;
        }
      });
      symmetrySystem.selectedIndex = nearestIndex;
      symmetrySystem.dragging = true;
    } else {
      symmetrySystem.dragging = false;
    }
  };

  const onPointerMove = (event) => {
    if (state !== GameState.PLAYING || !input.pointer.down || !symmetrySystem.dragging) return;
    const rect = canvas.getBoundingClientRect();
    input.pointer.x = event.clientX - rect.left;
    input.pointer.y = event.clientY - rect.top;
    const worldX = (input.pointer.x - viewport.offsetX) / viewport.scale;
    const worldY = (input.pointer.y - viewport.offsetY) / viewport.scale;
    const pointerAngle = normalizeAxisAngle(Math.atan2(worldY - 300, worldX - 480));
    if (Math.hypot(worldX - 480, worldY - 300) > 15) {
      const selectedAxis = symmetrySystem.axes[symmetrySystem.selectedIndex];
      selectedAxis.targetAngle = normalizeAxisAngle(pointerAngle - centrifugePhysics.angle);
    }
  };

  const onPointerUp = () => {
    input.pointer.down = false;
    symmetrySystem.dragging = false;
  };

  const onResize = () => resizeCanvas();

  document.addEventListener('click', onStateAction);
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('resize', onResize);
  const onVisibilityChange = () => {
    if (document.hidden && state === GameState.PLAYING) {
      setState(GameState.PAUSED);
    }
  };
  document.addEventListener('visibilitychange', onVisibilityChange);
  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerUp);

  function initialize() {
    resizeCanvas();
    updateInterface();
    cancelAnimationFrame(animationFrameId);
    animationFrameId = requestAnimationFrame(animationLoop);
  }

  initialize();

  window.KaleidoCentrifugeEngine = Object.freeze({
    GameState,
    setState,
    getState: () => state,
    getElapsedTime: () => elapsedTime,
    getCentrifugeRotation() {
      return {
        angle: centrifugePhysics.angle,
        angularVelocity: centrifugePhysics.angularVelocity,
        direction: centrifugePhysics.angularVelocity > 0.001
          ? 'clockwise'
          : centrifugePhysics.angularVelocity < -0.001
            ? 'counterclockwise'
            : 'stopped',
        speed: Math.abs(centrifugePhysics.angularVelocity),
        maximumSpeed: centrifugePhysics.maximumAngularVelocity
      };
    },
    getOreParticles() {
      return orePhysics.particles.map((particle) => ({
        id: particle.id,
        x: particle.x,
        y: particle.y,
        vx: particle.vx,
        vy: particle.vy,
        radius: particle.radius,
        oreType: particle.oreType,
        mass: particle.mass,
        active: particle.active
      }));
    },
    getCollectors() {
      return {
        collected: { ...collectorSystem.collected },
        sectors: collectorSystem.sectors.map((sector) => ({ ...sector })),
        feedback: collectorSystem.feedback ? { ...collectorSystem.feedback } : null
      };
    },
    getSentries() {
      return sentrySystem.sentries.map((sentry) => ({
        id: sentry.id,
        name: sentry.name,
        state: sentry.state,
        position: sentry.position,
        baseY: sentry.baseY,
        detectionRadius: sentry.detectionRadius
      }));
    },
    notifySentryNoise,
    releaseOre: releaseOreParticle,
    setCentrifugeMaximumSpeed(speed) {
      if (!Number.isFinite(speed)) return false;
      centrifugePhysics.maximumAngularVelocity = Math.max(0.8, Math.min(3.8, speed));
      centrifugePhysics.angularVelocity = Math.max(
        -centrifugePhysics.maximumAngularVelocity,
        Math.min(centrifugePhysics.maximumAngularVelocity, centrifugePhysics.angularVelocity)
      );
      return true;
    },
    getSymmetryAxes() {
      return {
        selectedIndex: symmetrySystem.selectedIndex,
        axes: symmetrySystem.axes.map((axis, index) => ({
          index,
          localAngle: axis.angle,
          targetAngle: axis.targetAngle,
          worldAngle: normalizeAxisAngle(centrifugePhysics.angle + axis.angle),
          selected: index === symmetrySystem.selectedIndex
        }))
      };
    },
    destroy() {
      cancelAnimationFrame(animationFrameId);
      document.removeEventListener('click', onStateAction);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      reducedMotionQuery.removeEventListener?.('change', onMotionPreferenceChange);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerUp);
    }
  });
})();
