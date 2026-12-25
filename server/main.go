package main

import (
	"encoding/json"
	"fmt"
	"io"
	"log"
	"math"
	"math/rand"
	"net/http"
	"os"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"github.com/andybalholm/brotli"
)

type countingWriter struct {
	w     io.Writer
	count *int64
}

func (cw countingWriter) Write(p []byte) (int, error) {
	n, err := cw.w.Write(p)
	atomic.AddInt64(cw.count, int64(n))
	return n, err
}

const (
	gameWidth           = 800.0
	gameHeight          = 200.0
	playerX             = 10.0
	playerWidth         = 88.0 / 1.5
	playerHeight        = 94.0 / 1.5
	playerStandingY     = gameHeight - playerHeight - 1.5
	minJumpY            = gameHeight - 150.0
	jumpSpeed           = 0.6
	gravity             = 0.4
	groundWidth         = 2400.0
	groundAndCactusSpd  = 0.5
	gameSpeedStart      = 1.0
	gameSpeedIncrement  = 0.00001
	walkAnimationTimer  = 200.0
	cactusIntervalMinMs = 500.0
	cactusIntervalMaxMs = 2000.0
	hitboxAdjust        = 1.4
)

type cactusType struct {
	width  float64
	height float64
	src    string
}

var cactiConfig = []cactusType{
	{width: 48.0 / 1.5, height: 100.0 / 1.5, src: "/images/cactus_1.png"},
	{width: 98.0 / 1.5, height: 100.0 / 1.5, src: "/images/cactus_2.png"},
	{width: 68.0 / 1.5, height: 70.0 / 1.5, src: "/images/cactus_3.png"},
}

type cactus struct {
	id   int
	x    float64
	kind int
}

type gameState struct {
	mu             sync.Mutex
	status         string // "waiting" | "playing" | "gameover"
	speed          float64
	dinoY          float64
	jumpPressed    bool
	jumpInProgress bool
	falling        bool
	walkTimer      float64
	walkFrame      int
	groundX        float64
	score          float64
	hi             int
	canRestart     bool
	restartTimer   float64
	nextCactus     float64
	nextCactusID   int
	cacti          []cactus
	lastStep       time.Time
}

func newGameState() *gameState {
	return &gameState{
		status:     "waiting",
		speed:      gameSpeedStart,
		dinoY:      playerStandingY,
		walkTimer:  walkAnimationTimer,
		canRestart: true,
		nextCactus: 800,
	}
}

func (g *gameState) reset() {
	g.status = "playing"
	g.speed = gameSpeedStart
	g.dinoY = playerStandingY
	g.jumpPressed = false
	g.jumpInProgress = false
	g.falling = false
	g.walkTimer = walkAnimationTimer
	g.walkFrame = 0
	g.groundX = 0
	g.score = 0
	g.nextCactus = 800
	g.cacti = nil
	g.lastStep = time.Now()
}

func (g *gameState) handleInput(act string) {
	g.mu.Lock()
	defer g.mu.Unlock()

	switch act {
	case "down":
		if g.status == "waiting" || (g.status == "gameover" && g.canRestart) {
			g.reset()
		} else if g.status == "playing" {
			g.jumpPressed = true
		}
	case "up":
		g.jumpPressed = false
	}
}

func (g *gameState) step(_ float64) {
	g.mu.Lock()
	defer g.mu.Unlock()

	now := time.Now()
	if g.lastStep.IsZero() {
		g.lastStep = now
		return
	}
	dtMs := float64(now.Sub(g.lastStep).Microseconds()) / 1000.0
	if dtMs < 4 {
		// Another SSE client already advanced this session for this frame.
		return
	}
	g.lastStep = now
	if dtMs > 50 {
		dtMs = 50
	}

	if g.status == "gameover" {
		if !g.canRestart {
			g.restartTimer -= dtMs
			if g.restartTimer <= 0 {
				g.canRestart = true
			}
		}
		return
	}

	if g.status != "playing" {
		return
	}

	g.speed += dtMs * gameSpeedIncrement
	g.score += dtMs * 0.01

	g.groundX -= g.speed * dtMs * groundAndCactusSpd
	if g.groundX < -groundWidth {
		g.groundX = 0
	}

	g.walkTimer -= dtMs * g.speed
	if g.walkTimer <= 0 {
		g.walkFrame = 1 - g.walkFrame
		g.walkTimer = walkAnimationTimer
	}

	if g.jumpPressed {
		g.jumpInProgress = true
	}
	if g.jumpInProgress && !g.falling {
		if g.dinoY > minJumpY || (g.dinoY > 0 && g.jumpPressed) {
			g.dinoY -= jumpSpeed * dtMs
		} else {
			g.falling = true
		}
	} else {
		if g.dinoY < playerStandingY {
			g.dinoY += gravity * dtMs
			if g.dinoY > playerStandingY {
				g.dinoY = playerStandingY
			}
		} else {
			g.falling = false
			g.jumpInProgress = false
		}
	}

	// Dynamic cactus list (no fixed slot limit needed on the server!)
	g.nextCactus -= dtMs
	if g.nextCactus <= 0 {
		g.nextCactusID++
		g.cacti = append(g.cacti, cactus{
			id:   g.nextCactusID,
			x:    850,
			kind: rand.Intn(len(cactiConfig)),
		})
		g.nextCactus = cactusIntervalMinMs + rand.Float64()*(cactusIntervalMaxMs-cactusIntervalMinMs)
	}

	move := groundAndCactusSpd * g.speed * dtMs
	alive := g.cacti[:0]
	for _, c := range g.cacti {
		c.x -= move
		if c.x > -100 {
			alive = append(alive, c)
		}
	}
	g.cacti = alive

	// Collision detection
	for _, c := range g.cacti {
		cfg := cactiConfig[c.kind]
		cy := gameHeight - cfg.height
		if playerX < c.x+cfg.width/hitboxAdjust &&
			playerX+playerWidth/hitboxAdjust > c.x &&
			g.dinoY < cy+cfg.height/hitboxAdjust &&
			playerHeight+g.dinoY/hitboxAdjust > cy {
			g.status = "gameover"
			g.canRestart = false
			g.restartTimer = 1000
			if int(math.Floor(g.score)) > g.hi {
				g.hi = int(math.Floor(g.score))
			}
			break
		}
	}
}

func (g *gameState) renderStage() string {
	g.mu.Lock()
	defer g.mu.Unlock()

	var b strings.Builder
	b.WriteString(`<div id="stage" class="stage">`)

	// Dual seamless ground sprites
	fmt.Fprintf(&b, `<img id="ground-a" class="ground" src="/images/ground.png" alt="" style="transform: translate3d(%.2fpx, 0, 0)" />`, g.groundX)
	fmt.Fprintf(&b, `<img id="ground-b" class="ground" src="/images/ground.png" alt="" style="transform: translate3d(%.2fpx, 0, 0)" />`, g.groundX+groundWidth)

	// Dynamic cacti with stable IDs for Datastar morphing
	for _, c := range g.cacti {
		cfg := cactiConfig[c.kind]
		fmt.Fprintf(&b,
			`<img id="cactus-%d" class="cactus" src="%s" alt="" style="width: %.2fpx; height: %.2fpx; transform: translate3d(%.2fpx, 0, 0)" />`,
			c.id, cfg.src, cfg.width, cfg.height, c.x,
		)
	}

	// Dino sprite
	dinoSrc := "/images/standing_still.png"
	if g.status == "playing" && !g.jumpInProgress {
		if g.walkFrame == 0 {
			dinoSrc = "/images/dino_run1.png"
		} else {
			dinoSrc = "/images/dino_run2.png"
		}
	}
	fmt.Fprintf(&b, `<img id="dino" class="dino" src="%s" alt="Dino" style="transform: translate3d(10px, %.2fpx, 0)" />`, dinoSrc, g.dinoY)

	// HUD
	fmt.Fprintf(&b, `<div id="hud" class="hud"><span class="hi">HI %06d</span><span>%06d</span></div>`, g.hi, int(math.Floor(g.score)))

	// Overlays
	if g.status == "waiting" {
		b.WriteString(`<div id="overlay" class="overlay">Tap Screen or Press Space To Start</div>`)
	} else if g.status == "gameover" {
		b.WriteString(`<div id="overlay" class="overlay game-over">GAME OVER</div>`)
	}

	b.WriteString(`</div>`)
	return b.String()
}

func dirSize(dir string) int64 {
	var total int64
	_ = filepath.WalkDir(dir, func(_ string, d os.DirEntry, err error) error {
		if err != nil || d.IsDir() {
			return nil
		}
		if info, err := d.Info(); err == nil {
			total += info.Size()
		}
		return nil
	})
	return total
}

func readSelfCPUTime() float64 {
	data, err := os.ReadFile("/proc/self/stat")
	if err != nil {
		return 0
	}
	// Fields after the closing ')' of comm
	idx := strings.LastIndexByte(string(data), ')')
	if idx < 0 {
		return 0
	}
	fields := strings.Fields(string(data)[idx+1:])
	if len(fields) < 13 {
		return 0
	}
	utime, _ := strconv.ParseFloat(fields[11], 64)
	stime, _ := strconv.ParseFloat(fields[12], 64)
	// USER_HZ is 100 on Linux
	return (utime + stime) / 100.0
}

func main() {
	session := newGameState()
	mux := http.NewServeMux()

	var (
		v02Bytes int64
		v03Bytes int64
		v05Bytes int64
		v02Conns int64
		v03Conns int64
		v05Conns int64
		v02Ns    int64
		v03Ns    int64
		v05Ns    int64
	)

	var (
		metricsMu   sync.Mutex
		lastCPU     = readSelfCPUTime()
		lastMetricT = time.Now()
		lastV02B    int64
		lastV03B    int64
		lastV05B    int64
		lastV02Ns   int64
		lastV03Ns   int64
		lastV05Ns   int64
	)

	pageSizes := map[string]int64{
		"v01": dirSize("A - client vs server/v01-client-signals"),
		"v02": dirSize("A - client vs server/v02-hybrid"),
		"v03": dirSize("A - client vs server/v03-fat-morph"),
		"v04": dirSize("A - client vs server/v04-fat-morph-brotli"),
		"v05": dirSize("B - Rocket/v01-client-signals"),
	}

	mux.HandleFunc("GET /metrics", func(w http.ResponseWriter, r *http.Request) {
		metricsMu.Lock()
		now := time.Now()
		elapsed := now.Sub(lastMetricT).Seconds()
		if elapsed < 0.05 {
			elapsed = 0.05
		}
		cpuNow := readSelfCPUTime()
		cpuPct := ((cpuNow - lastCPU) / elapsed) * 100.0 / float64(runtime.NumCPU())
		lastCPU = cpuNow
		lastMetricT = now

		b2 := atomic.LoadInt64(&v02Bytes)
		b3 := atomic.LoadInt64(&v03Bytes)
		b5 := atomic.LoadInt64(&v05Bytes)
		v02KBs := float64(b2-lastV02B) / elapsed / 1024.0
		v03KBs := float64(b3-lastV03B) / elapsed / 1024.0
		v05KBs := float64(b5-lastV05B) / elapsed / 1024.0
		lastV02B = b2
		lastV03B = b3
		lastV05B = b5

		n2 := atomic.LoadInt64(&v02Ns)
		n3 := atomic.LoadInt64(&v03Ns)
		n5 := atomic.LoadInt64(&v05Ns)
		d2 := float64(n2 - lastV02Ns)
		d3 := float64(n3 - lastV03Ns)
		d5 := float64(n5 - lastV05Ns)
		lastV02Ns = n2
		lastV03Ns = n3
		lastV05Ns = n5
		metricsMu.Unlock()

		v02CPUPct := (d2 / (elapsed * 1e9)) * 100.0 / float64(runtime.NumCPU())
		v03CPUPct := (d3 / (elapsed * 1e9)) * 100.0 / float64(runtime.NumCPU())
		v05CPUPct := (d5 / (elapsed * 1e9)) * 100.0 / float64(runtime.NumCPU())

		var ms runtime.MemStats
		runtime.ReadMemStats(&ms)
		memMB := float64(ms.Alloc) / (1024.0 * 1024.0)

		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]any{
			"cpuPct":    cpuPct,
			"memMB":     memMB,
			"v02CPUPct": v02CPUPct,
			"v03CPUPct": v03CPUPct,
			"v05CPUPct": v05CPUPct,
			"v02KBs":    v02KBs,
			"v03KBs":    v03KBs,
			"v05KBs":    v05KBs,
			"v02Conns":  atomic.LoadInt64(&v02Conns),
			"v03Conns":  atomic.LoadInt64(&v03Conns),
			"v05Conns":  atomic.LoadInt64(&v05Conns),
			"pageSizes": pageSizes,
		})
	})

	// Shared assets
	mux.Handle("/images/", http.StripPrefix("/images/", http.FileServer(http.Dir("images"))))

	// Track A: Client vs Server
	mux.Handle("/v01/", http.StripPrefix("/v01/", http.FileServer(http.Dir("A - client vs server/v01-client-signals"))))
	mux.Handle("/v02/", http.StripPrefix("/v02/", http.FileServer(http.Dir("A - client vs server/v02-hybrid"))))
	mux.Handle("/v03/", http.StripPrefix("/v03/", http.FileServer(http.Dir("A - client vs server/v03-fat-morph"))))
	mux.Handle("/v04/", http.StripPrefix("/v04/", http.FileServer(http.Dir("A - client vs server/v04-fat-morph-brotli"))))

	// Track B: Rocket / Reusable Web Components
	mux.Handle("/v05/", http.StripPrefix("/v05/", http.FileServer(http.Dir("B - Rocket/v01-client-signals"))))
	mux.Handle("/rocket/", http.StripPrefix("/rocket/", http.FileServer(http.Dir("B - Rocket"))))

	v05Session := newGameState()

	mux.HandleFunc("POST /v04/input", func(w http.ResponseWriter, r *http.Request) {
		v05Session.handleInput(r.URL.Query().Get("act"))
		w.WriteHeader(http.StatusNoContent)
	})

	mux.HandleFunc("GET /v04/stream", func(w http.ResponseWriter, r *http.Request) {
		flusher, ok := w.(http.Flusher)
		if !ok {
			http.Error(w, "streaming unsupported", http.StatusInternalServerError)
			return
		}

		w.Header().Set("Content-Type", "text/event-stream")
		w.Header().Set("Cache-Control", "no-cache")
		w.Header().Set("Connection", "keep-alive")

		useBrotli := strings.Contains(r.Header.Get("Accept-Encoding"), "br")
		var out io.Writer = countingWriter{w: w, count: &v05Bytes}
		var bw *brotli.Writer
		if useBrotli {
			w.Header().Set("Content-Encoding", "br")
			bw = brotli.NewWriterLevel(out, 2)
			defer bw.Close()
			out = bw
		}

		atomic.AddInt64(&v05Conns, 1)
		defer atomic.AddInt64(&v05Conns, -1)

		last := time.Now()
		ticker := time.NewTicker(8333 * time.Microsecond)
		defer ticker.Stop()

		sendPatch := func() {
			html := v05Session.renderStage()
			fmt.Fprintf(out, "event: datastar-patch-elements\ndata: elements %s\n\n", html)
			if bw != nil {
				_ = bw.Flush()
			}
			flusher.Flush()
		}

		sendPatch()
		for {
			select {
			case <-r.Context().Done():
				return
			case now := <-ticker.C:
				t0 := time.Now()
				dt := float64(now.Sub(last).Microseconds()) / 1000.0
				last = now
				v05Session.step(dt)
				sendPatch()
				atomic.AddInt64(&v05Ns, time.Since(t0).Nanoseconds())
			}
		}
	})

	// Side-by-side comparison views
	mux.HandleFunc("GET /compare-a/{$}", func(w http.ResponseWriter, r *http.Request) {
		http.ServeFile(w, r, "A - client vs server/index.html")
	})
	mux.HandleFunc("GET /compare-b/{$}", func(w http.ResponseWriter, r *http.Request) {
		http.ServeFile(w, r, "B - Rocket/index.html")
	})
	mux.Handle("/compare-play/", http.StripPrefix("/compare-play/", http.FileServer(http.Dir("compare-play"))))
	mux.Handle("/compare/", http.RedirectHandler("/compare-a/", http.StatusFound))

	// v03 session (separate from v02 so both can run independently)
	v03Session := newGameState()

	// v02 input endpoint (hybrid)
	mux.HandleFunc("POST /v02/input", func(w http.ResponseWriter, r *http.Request) {
		act := r.URL.Query().Get("act")
		v03Session.handleInput(act)
		w.WriteHeader(http.StatusNoContent)
	})

	// v02 SSE hybrid stream
	mux.HandleFunc("GET /v02/stream", func(w http.ResponseWriter, r *http.Request) {
		flusher, ok := w.(http.Flusher)
		if !ok {
			http.Error(w, "streaming unsupported", http.StatusInternalServerError)
			return
		}

		w.Header().Set("Content-Type", "text/event-stream")
		w.Header().Set("Cache-Control", "no-cache")
		w.Header().Set("Connection", "keep-alive")

		atomic.AddInt64(&v02Conns, 1)
		defer atomic.AddInt64(&v02Conns, -1)

		last := time.Now()
		ticker := time.NewTicker(8333 * time.Microsecond)
		defer ticker.Stop()

		sendCheckpoint := func() {
			v03Session.mu.Lock()
			type dtoCactus struct {
				ID   int     `json:"id"`
				X    float64 `json:"x"`
				Kind int     `json:"kind"`
			}
			cacti := make([]dtoCactus, len(v03Session.cacti))
			for i, c := range v03Session.cacti {
				cacti[i] = dtoCactus{ID: c.id, X: c.x, Kind: c.kind}
			}
			payload := map[string]any{
				"server": map[string]any{
					"status": v03Session.status,
					"speed":  v03Session.speed,
					"score":  int(math.Floor(v03Session.score)),
					"hi":     v03Session.hi,
					"dinoY":  v03Session.dinoY,
					"cacti":  cacti,
				},
			}
			status := v03Session.status
			hi := v03Session.hi
			score := int(math.Floor(v03Session.score))
			v03Session.mu.Unlock()

			data, _ := json.Marshal(payload)
			n1, _ := fmt.Fprintf(w, "event: datastar-patch-signals\ndata: signals %s\n\n", string(data))

			hud := fmt.Sprintf(`<div id="hud" class="hud"><span class="hi">HI %06d</span><span>%06d</span></div>`, hi, score)
			overlay := `<div id="overlay" class="overlay" style="display:none"></div>`
			if status == "waiting" {
				overlay = `<div id="overlay" class="overlay">Tap Screen or Press Space To Start</div>`
			} else if status == "gameover" {
				overlay = `<div id="overlay" class="overlay game-over">GAME OVER</div>`
			}
			n2, _ := fmt.Fprintf(w, "event: datastar-patch-elements\ndata: elements %s\ndata: elements %s\n\n", hud, overlay)
			atomic.AddInt64(&v02Bytes, int64(n1+n2))
			flusher.Flush()
		}

		sendCheckpoint()
		for {
			select {
			case <-r.Context().Done():
				return
			case now := <-ticker.C:
				t0 := time.Now()
				dt := float64(now.Sub(last).Microseconds()) / 1000.0
				last = now
				v03Session.step(dt)
				sendCheckpoint()
				atomic.AddInt64(&v02Ns, time.Since(t0).Nanoseconds())
			}
		}
	})

	// v03 input endpoint (fat morph)
	mux.HandleFunc("POST /v03/input", func(w http.ResponseWriter, r *http.Request) {
		act := r.URL.Query().Get("act")
		session.handleInput(act)
		w.WriteHeader(http.StatusNoContent)
	})

	// v03 SSE fat-morph stream
	mux.HandleFunc("GET /v03/stream", func(w http.ResponseWriter, r *http.Request) {
		flusher, ok := w.(http.Flusher)
		if !ok {
			http.Error(w, "streaming unsupported", http.StatusInternalServerError)
			return
		}

		w.Header().Set("Content-Type", "text/event-stream")
		w.Header().Set("Cache-Control", "no-cache")
		w.Header().Set("Connection", "keep-alive")

		atomic.AddInt64(&v03Conns, 1)
		defer atomic.AddInt64(&v03Conns, -1)

		last := time.Now()
		ticker := time.NewTicker(8333 * time.Microsecond)
		defer ticker.Stop()

		sendPatch := func() {
			html := session.renderStage()
			n, _ := fmt.Fprintf(w, "event: datastar-patch-elements\ndata: elements %s\n\n", html)
			atomic.AddInt64(&v03Bytes, int64(n))
			flusher.Flush()
		}

		sendPatch()
		for {
			select {
			case <-r.Context().Done():
				return
			case now := <-ticker.C:
				t0 := time.Now()
				dt := float64(now.Sub(last).Microseconds()) / 1000.0
				last = now
				session.step(dt)
				sendPatch()
				atomic.AddInt64(&v03Ns, time.Since(t0).Nanoseconds())
			}
		}
	})

	// Landing page
	mux.HandleFunc("GET /{$}", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		fmt.Fprint(w, `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><title>Datastar Dino Game</title>
<style>body{font-family:system-ui,sans-serif;max-width:600px;margin:4rem auto;padding:0 1rem;color:#333}a{color:#0066cc}</style>
</head>
<body>
<h1>Datastar Dino Game</h1>
<p>
  <a href="/compare-a/"><strong>Compare A — Client vs Server →</strong></a>
  &nbsp;|&nbsp;
  <a href="/compare-b/"><strong>Compare B — Rocket Components →</strong></a>
  &nbsp;|&nbsp;
  <a href="/compare-play/"><strong>Play — 2-Player Split Screen →</strong></a>
</p>
<ul>
  <li><a href="/v01/">v01 — Pure Client Signals &amp; Binds</a></li>
  <li><a href="/v02/">v02 — Hybrid (Server Authority + Client Interpolation)</a></li>
  <li><a href="/v03/">v03 — Server-Driven Fat Morph (SSE)</a></li>
  <li><a href="/v04/">v04 — Pure Go Fat Morph + Brotli SSE</a></li>
  <li><a href="/rocket/v01-client-signals/">B/v01 — Rocket: Client Signals</a></li>
  <li><a href="/rocket/v02-hybrid/">B/v02 — Rocket: Hybrid</a></li>
  <li><a href="/rocket/v03-fat-morph/">B/v03 — Rocket: Fat Morph</a></li>
</ul>
</body>
</html>`)
	})

	addr := ":8080"
	log.Printf("Dino Game server listening on http://localhost%s", addr)
	log.Fatal(http.ListenAndServe(addr, mux))
}
