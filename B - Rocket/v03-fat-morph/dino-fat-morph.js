import { rocket } from "https://cdn.jsdelivr.net/gh/starfederation/datastar@v1.0.5/bundles/datastar-rocket.js";

rocket("dino-fat-morph", {
  mode: "light",

  props: ({ string }) => ({
    endpoint: string.trim.default("/v04"),
  }),

  onFirstRender: ({ $$, props, host: el, cleanup }) => {
    $$.scale = 1;

    const updateScale = () => {
      const wrap = el.querySelector(".dg-stage-wrap");
      if (wrap) $$.scale = wrap.clientWidth / 800;
    };

    const onKeyDown = (e) => {
      if ((e.code !== "Space" && e.code !== "Enter") || e.repeat) return;
      e.preventDefault();
      fetch(`${props.endpoint}/input?act=down`, { method: "POST" });
    };
    const onKeyUp = (e) => {
      if (e.code === "Space" || e.code === "Enter") fetch(`${props.endpoint}/input?act=up`, { method: "POST" });
    };
    const onPointerDown = () => {
      el.focus();
      fetch(`${props.endpoint}/input?act=down`, { method: "POST" });
    };
    const onPointerUp = () => {
      fetch(`${props.endpoint}/input?act=up`, { method: "POST" });
    };

    el.setAttribute("tabindex", "0");
    el.addEventListener("keydown", onKeyDown);
    el.addEventListener("keyup", onKeyUp);
    el.addEventListener("pointerdown", onPointerDown);
    el.addEventListener("pointerup", onPointerUp);
    window.addEventListener("resize", updateScale);

    const es = new EventSource(`${props.endpoint}/stream`);
    es.addEventListener("datastar-patch-elements", (evt) => {
      const line = evt.data.split("\n").find((l) => l.startsWith("elements "));
      const host = el.querySelector(".fm-host");
      if (line && host) host.innerHTML = line.slice(9);
    });

    queueMicrotask(updateScale);

    cleanup(() => {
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
          <div class="fm-host"><div class="dg-overlay">Connecting...</div></div>
        </div>
      </div>
    </div>
  `,
});
