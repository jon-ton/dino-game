import { rocket } from "https://cdn.jsdelivr.net/gh/starfederation/datastar@v1.0.5/bundles/datastar-rocket.js";

const CACTI = [
  { width: 48 / 1.5, height: 100 / 1.5, src: "/images/cactus_1.png" },
  { width: 98 / 1.5, height: 100 / 1.5, src: "/images/cactus_2.png" },
  { width: 68 / 1.5, height: 70 / 1.5, src: "/images/cactus_3.png" },
];

const STANDING_Y = 200 - 94 / 1.5 - 1.5;

rocket("dino-hybrid", {
  mode: "light",

  props: ({ string }) => ({
    endpoint: string.trim.default("/v02"),
  }),

  onFirstRender: ({ $$, props, host: el, cleanup }) => {
    $$.status = "waiting";
    $$.speed = 1;
    $$.score = 0;
    $$.hi = 0;
    $$.dinoY = STANDING_Y;
    $$.groundX = 0;
    $$.walkFrame = 0;
    $$.scale = 1;

    let cacti = [];
    let walkTimer = 200;
    let jumpPressed = false;
    let jumpInProgress = false;
    let falling = false;
    let lastFrame = performance.now();

    const updateScale = () => {
      const wrap = el.querySelector(".dg-stage-wrap");
      if (wrap) $$.scale = wrap.clientWidth / 800;
    };

    const onKeyDown = (e) => {
      if ((e.code !== "Space" && e.code !== "Enter") || e.repeat) return;
      e.preventDefault();
      if ($$.status === "playing") {
        jumpPressed = true;
        if (!jumpInProgress && !falling && $$.dinoY >= STANDING_Y - 1) {
          jumpInProgress = true;
        }
      }
      fetch(`${props.endpoint}/input?act=down`, { method: "POST" });
    };
    const onKeyUp = (e) => {
      if (e.code !== "Space" && e.code !== "Enter") return;
      jumpPressed = false;
      fetch(`${props.endpoint}/input?act=up`, { method: "POST" });
    };
    const onPointerDown = () => {
      el.focus();
      if ($$.status === "playing") {
        jumpPressed = true;
        if (!jumpInProgress && !falling && $$.dinoY >= STANDING_Y - 1) {
          jumpInProgress = true;
        }
      }
      fetch(`${props.endpoint}/input?act=down`, { method: "POST" });
    };
    const onPointerUp = () => {
      jumpPressed = false;
      fetch(`${props.endpoint}/input?act=up`, { method: "POST" });
    };

    el.setAttribute("tabindex", "0");
    el.addEventListener("keydown", onKeyDown);
    el.addEventListener("keyup", onKeyUp);
    el.addEventListener("pointerdown", onPointerDown);
    el.addEventListener("pointerup", onPointerUp);
    window.addEventListener("resize", updateScale);

    const es = new EventSource(`${props.endpoint}/stream`);
    es.addEventListener("datastar-patch-signals", (evt) => {
      const line = evt.data.split("\n").find((l) => l.startsWith("signals "));
      if (!line) return;
      try {
        const srv = JSON.parse(line.slice(8)).server;
        if (!srv) return;
        $$.status = srv.status;
        $$.speed = srv.speed;
        $$.score = srv.score;
        $$.hi = srv.hi;
        if (!jumpInProgress) $$.dinoY = srv.dinoY;
        const existing = new Map(cacti.map((c) => [c.id, c]));
        cacti = (srv.cacti || []).map((sc) => {
          const local = existing.get(sc.id);
          if (!local || Math.abs(local.x - sc.x) > 45) return { ...sc };
          return { ...sc, x: local.x + (sc.x - local.x) * 0.2 };
        });
      } catch {}
    });

    const loop = (now) => {
      const dt = Math.min(50, Math.max(0, now - lastFrame));
      lastFrame = now;

      if ($$.status === "playing") {
        $$.groundX -= $$.speed * dt * 0.5;
        if ($$.groundX < -2400) $$.groundX = 0;

        if (jumpInProgress && !falling) {
          if ($$.dinoY > 50 || ($$.dinoY > 0 && jumpPressed)) $$.dinoY -= 0.6 * dt;
          else falling = true;
        } else if ($$.dinoY < STANDING_Y) {
          $$.dinoY += 0.4 * dt;
          if ($$.dinoY >= STANDING_Y) {
            $$.dinoY = STANDING_Y;
            falling = false;
            jumpInProgress = false;
          }
        }

        for (const c of cacti) c.x -= 0.5 * $$.speed * dt;
        walkTimer -= dt * $$.speed;
        if (walkTimer <= 0) {
          $$.walkFrame = 1 - $$.walkFrame;
          walkTimer = 200;
        }
      } else {
        jumpInProgress = false;
        falling = false;
      }

      const layer = el.querySelector(".dg-cacti");
      if (layer) {
        const active = new Set();
        for (const c of cacti) {
          const id = `bh-${c.id}`;
          active.add(id);
          let img = layer.querySelector(`#${id}`);
          const cfg = CACTI[c.kind] || CACTI[0];
          if (!img) {
            img = document.createElement("img");
            img.id = id;
            img.className = "dg-cactus";
            img.src = cfg.src;
            img.alt = "";
            img.style.width = `${cfg.width}px`;
            img.style.height = `${cfg.height}px`;
            layer.appendChild(img);
          }
          img.style.transform = `translate3d(${c.x}px, 0, 0)`;
        }
        for (const child of Array.from(layer.children)) {
          if (!active.has(child.id)) child.remove();
        }
      }

      rafId = requestAnimationFrame(loop);
    };

    let rafId = requestAnimationFrame(loop);
    queueMicrotask(updateScale);

    cleanup(() => {
      cancelAnimationFrame(rafId);
      es.close();
      el.removeEventListener("keydown", onKeyDown);
      el.removeEventListener("keyup", onKeyUp);
      el.removeEventListener("pointerdown", onPointerDown);
      el.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("resize", updateScale);
    });
  },

  render: ({ html }) => html`
    <div class="dg-card">
      <div class="dg-stage-wrap">
        <div class="dg-stage" data-style:transform="'scale(' + $$scale + ')'">
          <img class="dg-ground" src="/images/ground.png" alt="" data-style:transform="'translate3d(' + $$groundX + 'px, 0, 0)'" />
          <img class="dg-ground" src="/images/ground.png" alt="" data-style:transform="'translate3d(' + ($$groundX + 2400) + 'px, 0, 0)'" />
          <div class="dg-cacti"></div>
          <img
            class="dg-dino"
            alt="Dino"
            data-attr:src="$$status !== 'playing' ? '/images/standing_still.png' : ($$walkFrame === 0 ? '/images/dino_run1.png' : '/images/dino_run2.png')"
            data-style:transform="'translate3d(10px, ' + $$dinoY + 'px, 0)'"
          />
          <div class="dg-hud">
            <span class="hi" data-text="'HI ' + String($$hi).padStart(6, '0')">HI 000000</span>
            <span data-text="String($$score).padStart(6, '0')">000000</span>
          </div>
          <div class="dg-overlay" data-show="$$status === 'waiting'">Click / Space to Start</div>
          <div class="dg-overlay dg-gameover" data-show="$$status === 'gameover'">GAME OVER</div>
        </div>
      </div>
    </div>
  `,
});
