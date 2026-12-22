# Datastar Dino Game (`v01` → `v04`)

A purposefully simple learning project that adapts the classic offline dinosaur game clone to **Datastar** (`v1.0.5`). 

> **Credit:** Based on the original HTML5 Canvas Dino Game by [CodingWith-Adam/dino-game](https://github.com/CodingWith-Adam/dino-game) ([YouTube Tutorial](https://youtu.be/ooru4pyEv1I)). Sprites are reused from that repo.

---

## Ramble / Why
I started front end development ~25 years ago back when my friend convinced me to ditch python in favor of php because the web was the future. I took a 10 year hiatus before getting sucked back into data visualization due to [d3.js](https://d3js.org/). Embarrassed to say that at one point I even tried convincing my developer friends / co-workers to just do everything in javscript to simplify their codebases. 

During Covid I finally had the time and excuse to start using Go to replace a bunch of python data processing pipelines. I was blown away by how much I could get out of my computer using Go instead of python. This lead to chasing up the stack to embedded devices, and ditching Go for Rust. Once I realized Rust could cure cancer and had great wasm support, I figured I was finally done. I had accomplished creating some of the most performant and difficult to share code bases imaginable. 

I'd occasionally meander back to frontend development for a side project here and there, but kept getting confused by the size/complexity of "modern" software stacks. I first heard Delaney speak about Datastar back in 2024 on YouTube. I loved his ambition / desire for simplicity while simultaneously being very skeptical of the actual performance of sending everything from the backend. 

So naturally when I first started using Datastar I used it a lot like other javascript libraries, didn't see the advantage, confirmed my personal bias, patted myself on the shoulder and moved on. I stayed subscribed to Delaney though as I still enjoyed hearing the talks and perspective. Then one day in 2025 I heard Anders talk about fat morphs from the backend using Brotli and I got mad again. I thought there's no way doing that much work on the server can make sense in practice. So like any good engineer, I decided to make an example to measure, and got even more excited once I found out I was wrong. 

I started this repository because my daughter always loved the dino jump game you get at Google.com when offline, and thought it would be a fun way to show the different ways you CAN use Datastar with a simple codebase that you can play. Watching the discord I've seen a lot of people also struggle to comprehend the Datastar way since it's so flexible. 

## How
In this project we're going to:
1. Rebuild the dino jump game only on the client side using html/css/javascript. 
2. Move parts of the data processing to the backend using go + html/css/javascript.
3. Get lazy and wonder, what happens if we just move all of the code to the backend, go + html/css.
4. Show how Rocket can answer concerns about re-usability for anyone thinking ahead. 


---

### v01 - Datastar on client only

We'll use [CodingWith-Adam/dino-game](https://github.com/CodingWith-Adam/dino-game) as starting point. It doesn't implement the whole game, but comes with a:
├── CactiController.js
├── Cactus.js
├── Ground.js
├── images/
├── index.html
├── index.js
├── Player.js
├── README.md
└── Score.js

---

## The Progression (`v01` → `v04`)

### 1. `v01` — Pure Client Signals & Data Binds (`/v01/`)
Start with **no backend**. All game state lives in Datastar `$signals`, and every sprite position, image swap, score readout, and overlay is driven declaratively by `data-style:*`, `data-attr:src`, `data-show`, and `data-text`.
- **Takeaway:** Shows how far client signals go on their own—and why fixed DOM pools (3 cactus slots) and client-side game loops eventually push HTML generation to the server.

### 2. `v02` — Server-Driven "Fat Morph" (`/v02/`)
Move **100% of state, physics, and HTML rendering to Go**. The browser is a thin hypermedia shell (`data-init="@get('/v02/stream')"` + `@post('/v02/input?act=down|up')`) receiving full `#stage` HTML morphs over SSE (`datastar-patch-elements`) at ~120 Hz.
- **Takeaway:** Eliminates client state sync bugs and unlocks dynamic obstacle lists effortlessly, while illustrating the bandwidth tradeoff of streaming full markup on every frame.

### 3. `v03` — Hybrid: Server Authority + Client Responsiveness (`/v03/`)
Split responsibilities cleanly: the **server** owns truth (spawns, speed, score, collisions, `#hud`, `#overlay`) and streams compact `datastar-patch-signals` + targeted element patches over SSE, while a small **client** `requestAnimationFrame` loop handles instant jump takeoff and smooth interpolation.
- **Takeaway:** The pragmatic Datastar sweet spot—hypermedia owns state and structure, minimal client JS owns latency-sensitive feel.

### 4. `v04` — Reusable `<dino-game>` Web Component (`/v04/`)
Encapsulate the game into a portable custom element (`<dino-game label="..." initial-speed="1" theme="light">`) that manages its own scoped state, focus-scoped keyboard input, responsive scaling, and custom `dino-gameover` events.
- **Takeaway:** Packages interactive widgets so they can be dropped into any Datastar page cleanly without global signal collisions.
