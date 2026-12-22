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

  const input = {
    keys: new Set(),
    pointer: { down: false, x: 0, y: 0 }
  };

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
    updateInterface();
    return true;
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
    context.roundRect(x, y, width, height, radius);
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

    context.save();
    context.strokeStyle = 'rgba(230, 189, 114, 0.34)';
    context.lineWidth = 1;
    drawRoundedRect(8, 8, viewport.width - 16, viewport.height - 16, 14);
    context.stroke();
    context.restore();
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

    context.beginPath();
    context.arc(centerX, centerY, 58, 0, Math.PI * 2);
    context.fillStyle = '#201c37';
    context.fill();
    context.strokeStyle = '#dcb36d';
    context.lineWidth = 5;
    context.stroke();

    context.beginPath();
    context.arc(centerX, centerY, 8, 0, Math.PI * 2);
    context.fillStyle = '#ffe7ad';
    context.shadowColor = '#ffe7ad';
    context.shadowBlur = 18;
    context.fill();
    context.shadowBlur = 0;

    context.restore();
  }

  function render(timestamp) {
    context.setTransform(viewport.dpr, 0, 0, viewport.dpr, 0, 0);
    context.clearRect(0, 0, viewport.width, viewport.height);
    renderBackground();
    renderGameArea();

    if (state === GameState.PAUSED) {
      context.fillStyle = 'rgba(7, 7, 20, 0.38)';
      context.fillRect(0, 0, viewport.width, viewport.height);
    }
  }

  function update(deltaTime) {
    elapsedTime += deltaTime;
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
            <button class="level-option" data-state-action="TUTORIAL"><span><b>THE QUIET BLOOM</b><small>Guided experiment</small></span><span class="level-number">01</span></button>
            <button class="level-option" data-state-action="TUTORIAL"><span><b>THE WATCHFUL GLASS</b><small>Advanced experiment</small></span><span class="level-number">02</span></button>
          </div>
          <div class="panel-actions"><button class="secondary-button" data-state-action="MENU">BACK</button></div>
        </section>`,
      [GameState.TUTORIAL]: `
        <section class="screen-panel">
          <div class="panel-sigil">✣</div>
          <div class="panel-kicker">FIELD GUIDE</div>
          <h2>How to Play</h2>
          <p>Engine controls are prepared for future centrifuge mechanics.</p>
          <div class="instruction-grid">
            <div class="instruction"><kbd>A</kbd>/<kbd>D</kbd> Rotate input</div>
            <div class="instruction"><kbd>W</kbd>/<kbd>S</kbd> Speed input</div>
            <div class="instruction"><kbd>SPACE</kbd> Release input</div>
            <div class="instruction"><kbd>ESC</kbd> Pause</div>
          </div>
          <div class="panel-actions">
            <button class="primary-button" data-state-action="PLAYING">START ENGINE</button>
            <button class="secondary-button" data-state-action="LEVEL_SELECT">BACK</button>
          </div>
        </section>`,
      [GameState.PLAYING]: '',
      [GameState.PAUSED]: `
        <section class="screen-panel">
          <div class="panel-sigil">Ⅱ</div>
          <div class="panel-kicker">EXPERIMENT ON HOLD</div>
          <h2>Paused</h2>
          <div class="panel-actions">
            <button class="primary-button" data-state-action="PLAYING">RESUME</button>
            <button class="secondary-button" data-state-action="LEVEL_SELECT">LEVEL SELECT</button>
          </div>
        </section>`,
      [GameState.LEVEL_COMPLETE]: `
        <section class="screen-panel"><div class="panel-kicker">EXPERIMENT COMPLETE</div><h2>Level Complete</h2><div class="panel-actions"><button class="primary-button" data-state-action="VICTORY">CONTINUE</button></div></section>`,
      [GameState.GAME_OVER]: `
        <section class="screen-panel"><div class="panel-kicker">EXPERIMENT INTERRUPTED</div><h2>Game Over</h2><div class="panel-actions"><button class="primary-button" data-state-action="PLAYING">RETRY</button><button class="secondary-button" data-state-action="MENU">MENU</button></div></section>`,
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

  function handleStateAction(action) {
    if (!Object.values(GameState).includes(action)) return;
    setState(action);
  }

  const onStateAction = (event) => {
    const target = event.target.closest('[data-state-action]');
    if (!target) return;
    handleStateAction(target.dataset.stateAction);
  };

  const onKeyDown = (event) => {
    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
    input.keys.add(key);

    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', ' ', 'Escape'].includes(event.key)) {
      event.preventDefault();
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
    const rect = canvas.getBoundingClientRect();
    input.pointer.down = true;
    input.pointer.x = event.clientX - rect.left;
    input.pointer.y = event.clientY - rect.top;
  };

  const onPointerMove = (event) => {
    if (!input.pointer.down) return;
    const rect = canvas.getBoundingClientRect();
    input.pointer.x = event.clientX - rect.left;
    input.pointer.y = event.clientY - rect.top;
  };

  const onPointerUp = () => {
    input.pointer.down = false;
  };

  const onResize = () => resizeCanvas();

  document.addEventListener('click', onStateAction);
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('resize', onResize);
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
    destroy() {
      cancelAnimationFrame(animationFrameId);
      document.removeEventListener('click', onStateAction);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('resize', onResize);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerUp);
    }
  });
})();
