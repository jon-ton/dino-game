// v03 Hybrid: client handles instant jump feel & 60fps interpolation;
// server owns authoritative state, spawns, score, and collisions via SSE.
const CACTI_CONFIG = [
  { width: 48 / 1.5, height: 100 / 1.5, src: "/images/cactus_1.png" },
  { width: 98 / 1.5, height: 100 / 1.5, src: "/images/cactus_2.png" },
  { width: 68 / 1.5, height: 70 / 1.5, src: "/images/cactus_3.png" },
];

const PLAYER_STANDING_Y = 200 - 94 / 1.5 - 1.5;
const MIN_JUMP_Y = 50;
const JUMP_SPEED = 0.6;
const GRAVITY = 0.4;

const state = {
  status: "waiting",
  speed: 1,
  dinoY: PLAYER_STANDING_Y,
  jumpPressed: false,
  jumpInProgress: false,
  falling: false,
  walkTimer: 200,
  walkFrame: 0,
  groundX: 0,
  cacti: [],
  lastFrame: performance.now(),
};

const cactiLayer = document.getElementById("cacti-layer");
const dinoEl = document.getElementById("dino");
const stageEl = document.getElementById("stage");
const groundEl = document.getElementById("ground-track");

function updateScale() {
  const scale = Math.min(window.innerWidth * 0.96, 800) / 800;
  stageEl.style.transform = `scale(${scale})`;
}
updateScale();
window.addEventListener("resize", updateScale);

window.hybrid = {
  // Called declaratively from Datastar when server patches signals
  syncFromServer(server) {
    if (!server) return;
    state.status = server.status || "waiting";
    state.speed = server.speed || 1;
    // Gently reconcile dinoY if not actively jumping locally
    if (!state.jumpInProgress && typeof server.dinoY === "number") {
      state.dinoY = server.dinoY;
    }
    if (Array.isArray(server.cacti)) {
      const existing = new Map(state.cacti.map((c) => [c.id, c]));
      state.cacti = server.cacti.map((sc) => {
        const local = existing.get(sc.id);
        if (!local || Math.abs(local.x - sc.x) > 45) {
          return { ...sc };
        }
        // Blend smoothly toward authoritative server x to avoid snapping
        return { ...sc, x: local.x + (sc.x - local.x) * 0.2 };
      });
    }
    if (state.status === "waiting") {
      state.groundX = 0;
    }
  },

  localJumpDown() {
    if (state.status === "playing") {
      state.jumpPressed = true;
      state.jumpInProgress = true;
    }
  },

  localJumpUp() {
    state.jumpPressed = false;
  },
};

function renderCacti() {
  const activeIds = new Set();
  for (const c of state.cacti) {
    const id = `hc-${c.id}`;
    activeIds.add(id);
    let el = document.getElementById(id);
    const cfg = CACTI_CONFIG[c.kind] || CACTI_CONFIG[0];
    if (!el) {
      el = document.createElement("img");
      el.id = id;
      el.className = "cactus";
      el.src = cfg.src;
      el.alt = "";
      el.style.width = `${cfg.width}px`;
      el.style.height = `${cfg.height}px`;
      cactiLayer.appendChild(el);
    }
    el.style.transform = `translate3d(${c.x}px, 0, 0)`;
  }
  for (const child of Array.from(cactiLayer.children)) {
    if (!activeIds.has(child.id)) child.remove();
  }
}

function loop(now) {
  const dt = Math.min(50, Math.max(0, now - state.lastFrame));
  state.lastFrame = now;

  if (state.status === "playing") {
    // Instant local jump interpolation
    if (state.jumpInProgress && !state.falling) {
      if (state.dinoY > MIN_JUMP_Y || (state.dinoY > 0 && state.jumpPressed)) {
        state.dinoY -= JUMP_SPEED * dt;
      } else {
        state.falling = true;
      }
    } else if (state.dinoY < PLAYER_STANDING_Y) {
      state.dinoY += GRAVITY * dt;
      if (state.dinoY >= PLAYER_STANDING_Y) {
        state.dinoY = PLAYER_STANDING_Y;
        state.falling = false;
        state.jumpInProgress = false;
      }
    }

    // Smooth ground scroll in rAF (no CSS animation-duration reset jerk)
    state.groundX -= state.speed * dt * 0.5;
    if (state.groundX < -2400) state.groundX = 0;

    // Smoothly interpolate cacti between 10Hz server checkpoints
    const move = 0.5 * state.speed * dt;
    for (const c of state.cacti) {
      c.x -= move;
    }

    // Walk animation swap
    state.walkTimer -= dt * state.speed;
    if (state.walkTimer <= 0) {
      state.walkFrame = 1 - state.walkFrame;
      state.walkTimer = 200;
    }
  } else {
    state.jumpInProgress = false;
    state.falling = false;
  }

  groundEl.style.transform = `translate3d(${state.groundX}px, 0, 0)`;
  dinoEl.style.transform = `translate3d(10px, ${state.dinoY}px, 0)`;
  dinoEl.src =
    state.status !== "playing" || state.jumpInProgress
      ? "/images/standing_still.png"
      : state.walkFrame === 0
      ? "/images/dino_run1.png"
      : "/images/dino_run2.png";

  renderCacti();
  requestAnimationFrame(loop);
}

requestAnimationFrame(loop);
