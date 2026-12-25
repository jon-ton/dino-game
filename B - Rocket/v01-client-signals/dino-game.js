import { rocket } from "https://cdn.jsdelivr.net/gh/starfederation/datastar@v1.0.5/bundles/datastar-rocket.js";

const GAME_HEIGHT = 200;
const PLAYER_X = 10;
const PLAYER_WIDTH = 88 / 1.5;
const PLAYER_HEIGHT = 94 / 1.5;
const PLAYER_STANDING_Y = GAME_HEIGHT - PLAYER_HEIGHT - 1.5;
const MIN_JUMP_Y = 50;
const JUMP_SPEED = 0.6;
const GRAVITY = 0.4;
const GROUND_WIDTH = 2400;
const SPEED_MULT = 0.5;
const HITBOX_ADJUST = 1.4;

const CACTI = [
  { width: 48 / 1.5, height: 100 / 1.5, src: "/images/cactus_1.png" },
  { width: 98 / 1.5, height: 100 / 1.5, src: "/images/cactus_2.png" },
  { width: 68 / 1.5, height: 70 / 1.5, src: "/images/cactus_3.png" },
];

rocket("dino-game", {
  mode: "light",

  props: ({ string, number }) => ({
    label: string.trim.default("Dino"),
    initialSpeed: number.default(1),
    theme: string.default("light"),
    jumpKey: string.default("both"),
  }),

  onFirstRender: ({ $$, props, host, cleanup }) => {
    $$.status = "waiting";
    $$.score = 0;
    $$.hi = 0;
    $$.speed = props.initialSpeed;
    $$.dinoY = PLAYER_STANDING_Y;
    $$.groundX = 0;
    $$.walkFrame = 0;
    $$.c1x = -200;
    $$.c1t = 0;
    $$.c2x = -200;
    $$.c2t = 1;
    $$.scale = 1;

    let jumpPressed = false;
    let jumpInProgress = false;
    let falling = false;
    let walkTimer = 200;
    let nextCactus = 800;
    let canRestart = true;
    let restartTimer = 0;
    let lastTime = performance.now();

    const updateScale = () => {
      const wrap = host.querySelector(".dg-stage-wrap");
      if (wrap) $$.scale = wrap.clientWidth / 800;
    };

    const reset = () => {
      $$.status = "playing";
      $$.speed = props.initialSpeed;
      $$.dinoY = PLAYER_STANDING_Y;
      $$.groundX = 0;
      $$.score = 0;
      $$.c1x = -200;
      $$.c2x = -200;
      jumpPressed = false;
      jumpInProgress = false;
      falling = false;
      nextCactus = 800;
      lastTime = performance.now();
    };

    const matchesKey = (code) => {
      if (props.jumpKey === "Space") return code === "Space";
      if (props.jumpKey === "Enter") return code === "Enter";
      if (props.jumpKey === "ShiftRight") return code === "ShiftRight";
      if (props.jumpKey === "Backspace") return code === "Backspace";
      return code === "Space" || code === "Enter";
    };

    const onKeyDown = (e) => {
      if (!matchesKey(e.code) || e.repeat) return;
      e.preventDefault();
      if ($$.status === "waiting" || ($$.status === "gameover" && canRestart)) {
        reset();
      } else if ($$.status === "playing") {
        jumpPressed = true;
      }
    };
    const onKeyUp = (e) => {
      if (matchesKey(e.code)) jumpPressed = false;
    };
    const onPointerDown = () => {
      host.focus();
      if ($$.status === "waiting" || ($$.status === "gameover" && canRestart)) {
        reset();
      } else if ($$.status === "playing") {
        jumpPressed = true;
      }
    };
    const onPointerUp = () => {
      jumpPressed = false;
    };

    host.setAttribute("tabindex", "0");
    host.addEventListener("keydown", onKeyDown);
    host.addEventListener("keyup", onKeyUp);
    host.addEventListener("pointerdown", onPointerDown);
    host.addEventListener("pointerup", onPointerUp);
    window.addEventListener("resize", updateScale);

    const tick = (now) => {
      const dt = Math.min(50, Math.max(0, now - lastTime));
      lastTime = now;

      if ($$.status === "gameover" && !canRestart) {
        restartTimer -= dt;
        if (restartTimer <= 0) canRestart = true;
      }

      if ($$.status === "playing") {
        $$.speed += dt * 0.00001;
        $$.score += dt * 0.01;
        $$.groundX -= $$.speed * dt * SPEED_MULT;
        if ($$.groundX < -GROUND_WIDTH) $$.groundX = 0;

        walkTimer -= dt * $$.speed;
        if (walkTimer <= 0) {
          $$.walkFrame = 1 - $$.walkFrame;
          walkTimer = 200;
        }

        if (jumpPressed) jumpInProgress = true;
        if (jumpInProgress && !falling) {
          if ($$.dinoY > MIN_JUMP_Y || ($$.dinoY > 0 && jumpPressed)) {
            $$.dinoY -= JUMP_SPEED * dt;
          } else {
            falling = true;
          }
        } else if ($$.dinoY < PLAYER_STANDING_Y) {
          $$.dinoY += GRAVITY * dt;
          if ($$.dinoY >= PLAYER_STANDING_Y) {
            $$.dinoY = PLAYER_STANDING_Y;
            falling = false;
            jumpInProgress = false;
          }
        }

        nextCactus -= dt;
        if (nextCactus <= 0) {
          const kind = Math.floor(Math.random() * CACTI.length);
          if ($$.c1x < -100) {
            $$.c1x = 850;
            $$.c1t = kind;
          } else if ($$.c2x < -100) {
            $$.c2x = 850;
            $$.c2t = kind;
          }
          nextCactus = 500 + Math.random() * 1500;
        }

        const move = SPEED_MULT * $$.speed * dt;
        if ($$.c1x >= -100) $$.c1x -= move;
        if ($$.c2x >= -100) $$.c2x -= move;

        for (const [cx, ct] of [
          [$$.c1x, $$.c1t],
          [$$.c2x, $$.c2t],
        ]) {
          if (cx < -100) continue;
          const cfg = CACTI[ct];
          const cy = GAME_HEIGHT - cfg.height;
          if (
            PLAYER_X < cx + cfg.width / HITBOX_ADJUST &&
            PLAYER_X + PLAYER_WIDTH / HITBOX_ADJUST > cx &&
            $$.dinoY < cy + cfg.height / HITBOX_ADJUST &&
            PLAYER_HEIGHT + $$.dinoY / HITBOX_ADJUST > cy
          ) {
            $$.status = "gameover";
            canRestart = false;
            restartTimer = 1000;
            const finalScore = Math.floor($$.score);
            if (finalScore > $$.hi) $$.hi = finalScore;
            host.dispatchEvent(
              new CustomEvent("dino-gameover", {
                bubbles: true,
                detail: { label: props.label, score: finalScore, highScore: $$.hi },
              })
            );
            break;
          }
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    let rafId = requestAnimationFrame(tick);
    updateScale();

    cleanup(() => {
      cancelAnimationFrame(rafId);
      host.removeEventListener("keydown", onKeyDown);
      host.removeEventListener("keyup", onKeyUp);
      host.removeEventListener("pointerdown", onPointerDown);
      host.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("resize", updateScale);
    });
  },

  render: ({ html, props }) => {
    const isDark = props.theme === "dark";
    return html`
      <div class="dg-card ${isDark ? "dg-dark" : ""}">
        <div class="dg-stage-wrap">
          <div class="dg-stage" data-style:transform="'scale(' + $$scale + ')'">
            <img class="dg-ground" src="/images/ground.png" alt="" data-style:transform="'translate3d(' + $$groundX + 'px, 0, 0)'" />
            <img class="dg-ground" src="/images/ground.png" alt="" data-style:transform="'translate3d(' + ($$groundX + 2400) + 'px, 0, 0)'" />
            <img
              class="dg-cactus"
              alt=""
              data-show="$$c1x >= -100"
              data-attr:src="$$c1t === 0 ? '/images/cactus_1.png' : ($$c1t === 1 ? '/images/cactus_2.png' : '/images/cactus_3.png')"
              data-style:width="$$c1t === 0 ? '32px' : ($$c1t === 1 ? '65.33px' : '45.33px')"
              data-style:height="$$c1t === 2 ? '46.67px' : '66.67px'"
              data-style:transform="'translate3d(' + $$c1x + 'px, 0, 0)'"
            />
            <img
              class="dg-cactus"
              alt=""
              data-show="$$c2x >= -100"
              data-attr:src="$$c2t === 0 ? '/images/cactus_1.png' : ($$c2t === 1 ? '/images/cactus_2.png' : '/images/cactus_3.png')"
              data-style:width="$$c2t === 0 ? '32px' : ($$c2t === 1 ? '65.33px' : '45.33px')"
              data-style:height="$$c2t === 2 ? '46.67px' : '66.67px'"
              data-style:transform="'translate3d(' + $$c2x + 'px, 0, 0)'"
            />
            <img
              class="dg-dino"
              alt="Dino"
              data-attr:src="$$status !== 'playing' ? '/images/standing_still.png' : ($$walkFrame === 0 ? '/images/dino_run1.png' : '/images/dino_run2.png')"
              data-style:transform="'translate3d(10px, ' + $$dinoY + 'px, 0)'"
            />
            <div class="dg-hud">
              <span class="hi" data-text="'HI ' + String($$hi).padStart(6, '0')">HI 000000</span>
              <span data-text="String(Math.floor($$score)).padStart(6, '0')">000000</span>
            </div>
            <div class="dg-overlay" data-show="$$status === 'waiting'">Click / Space to Start</div>
            <div class="dg-overlay dg-gameover" data-show="$$status === 'gameover'">GAME OVER</div>
          </div>
        </div>
      </div>
    `;
  },
});
