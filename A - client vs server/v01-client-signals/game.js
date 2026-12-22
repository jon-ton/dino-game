const GAME_WIDTH = 800;
const GAME_HEIGHT = 200;
const PLAYER_X = 10;
const PLAYER_WIDTH = 88 / 1.5;
const PLAYER_HEIGHT = 94 / 1.5;
const PLAYER_STANDING_Y = GAME_HEIGHT - PLAYER_HEIGHT - 1.5;
const MIN_JUMP_Y = GAME_HEIGHT - 150;
const JUMP_SPEED = 0.6;
const GRAVITY = 0.4;
const GROUND_WIDTH = 2400;
const GROUND_AND_CACTUS_SPEED = 0.5;
const GAME_SPEED_START = 1;
const GAME_SPEED_INCREMENT = 0.00001;
const WALK_ANIMATION_TIMER = 200;
const CACTUS_INTERVAL_MIN = 500;
const CACTUS_INTERVAL_MAX = 2000;
const HITBOX_ADJUST = 1.4;
const HIGH_SCORE_KEY = "highScore";

const CACTI_CONFIG = [
  { width: 48 / 1.5, height: 100 / 1.5, src: "../images/cactus_1.png" },
  { width: 98 / 1.5, height: 100 / 1.5, src: "../images/cactus_2.png" },
  { width: 68 / 1.5, height: 70 / 1.5, src: "../images/cactus_3.png" },
];

function getScale() {
  return Math.min(window.innerWidth * 0.96, GAME_WIDTH) / GAME_WIDTH;
}

function cactusSrc(type) {
  return CACTI_CONFIG[type].src;
}

function cactusWidth(type) {
  return `${CACTI_CONFIG[type].width}px`;
}

function cactusHeight(type) {
  return `${CACTI_CONFIG[type].height}px`;
}

function dinoSrc(status, jumpInProgress, walkFrame) {
  if (status !== "playing" || jumpInProgress) {
    return "../images/standing_still.png";
  }
  return walkFrame === 0 ? "../images/dino_run1.png" : "../images/dino_run2.png";
}

function tick(s) {
  const now = performance.now();
  const dt = Math.min(50, Math.max(0, now - s.lastTime));
  s.lastTime = now;

  if (s.status === "gameover") {
    if (!s.canRestart) {
      s.restartTimer -= dt;
      if (s.restartTimer <= 0) s.canRestart = true;
    }
    return s;
  }

  if (s.status !== "playing") return s;

  // Speed & score
  s.speed += dt * GAME_SPEED_INCREMENT;
  s.score += dt * 0.01;

  // Ground scrolling
  s.groundX -= s.speed * dt * GROUND_AND_CACTUS_SPEED;
  if (s.groundX < -GROUND_WIDTH) s.groundX = 0;

  // Walk animation timer
  s.walkTimer -= dt * s.speed;
  if (s.walkTimer <= 0) {
    s.walkFrame = s.walkFrame === 0 ? 1 : 0;
    s.walkTimer = WALK_ANIMATION_TIMER;
  }

  // Jump physics (matches Player.js)
  if (s.jumpPressed) s.jumpInProgress = true;
  if (s.jumpInProgress && !s.falling) {
    if (s.dinoY > MIN_JUMP_Y || (s.dinoY > 0 && s.jumpPressed)) {
      s.dinoY -= JUMP_SPEED * dt;
    } else {
      s.falling = true;
    }
  } else {
    if (s.dinoY < PLAYER_STANDING_Y) {
      s.dinoY += GRAVITY * dt;
      if (s.dinoY > PLAYER_STANDING_Y) s.dinoY = PLAYER_STANDING_Y;
    } else {
      s.falling = false;
      s.jumpInProgress = false;
    }
  }

  // Cactus spawning into 3-slot pool
  s.nextCactus -= dt;
  if (s.nextCactus <= 0) {
    const type = Math.floor(Math.random() * CACTI_CONFIG.length);
    if (s.c1x < -100) {
      s.c1x = 850;
      s.c1t = type;
    } else if (s.c2x < -100) {
      s.c2x = 850;
      s.c2t = type;
    } else if (s.c3x < -100) {
      s.c3x = 850;
      s.c3t = type;
    }
    s.nextCactus = Math.floor(
      Math.random() * (CACTUS_INTERVAL_MAX - CACTUS_INTERVAL_MIN + 1) +
        CACTUS_INTERVAL_MIN
    );
  }

  // Move cacti
  const move = GROUND_AND_CACTUS_SPEED * s.speed * dt;
  if (s.c1x >= -100) s.c1x -= move;
  if (s.c2x >= -100) s.c2x -= move;
  if (s.c3x >= -100) s.c3x -= move;

  // Collision detection
  const slots = [
    [s.c1x, s.c1t],
    [s.c2x, s.c2t],
    [s.c3x, s.c3t],
  ];
  for (const [cx, ct] of slots) {
    if (cx < -100) continue;
    const { width: cw, height: ch } = CACTI_CONFIG[ct];
    const cy = GAME_HEIGHT - ch;
    if (
      PLAYER_X < cx + cw / HITBOX_ADJUST &&
      PLAYER_X + PLAYER_WIDTH / HITBOX_ADJUST > cx &&
      s.dinoY < cy + ch / HITBOX_ADJUST &&
      PLAYER_HEIGHT + s.dinoY / HITBOX_ADJUST > cy
    ) {
      s.status = "gameover";
      s.canRestart = false;
      s.restartTimer = 1000;
      if (s.score > s.hi) {
        s.hi = Math.floor(s.score);
        localStorage.setItem(HIGH_SCORE_KEY, String(s.hi));
      }
      break;
    }
  }
  return s;
}

window.dinoGame = {
  getScale,
  cactusSrc,
  cactusWidth,
  cactusHeight,
  dinoSrc,
  tick,
};
