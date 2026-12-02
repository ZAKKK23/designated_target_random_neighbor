/* ===========================================================
   VTP — Designated target eating static cells  |  live simulation
   Built from the designated_target repo (same VTP engine).
   FIELD: no static targets. Instead the CELLS (agents) start STATIC,
   placed uniformly at random in the square field [-H, H]^2.
   DESIGNATED TARGET: one point target that moves at CONSTANT speed.
   It picks a free cell, goes straight to it, and every free cell it
   passes over (within eatRadius of its path) is EATEN: that cell
   activates and stays attached to the target for the rest of the run.
   Attached cells move by the VTP rules (repulsion from the nearest
   Delaunay neighbour, alignment with Delaunay neighbours, homing toward
   the designated target, Voronoi-cell speed governor), where the Delaunay
   triangulation / Voronoi diagram is that of the ATTACHED cells only.
   Free cells do not move and do not take part in the VTP interactions.
   HOW THE TARGET CHOOSES ITS NEXT CELL (set by MODE):
     "closest"         -> the closest free cell (Euclidean distance)
     "random-neighbor" -> one of its Voronoi neighbours, picked uniformly
                          at random. Its Voronoi neighbours are its Delaunay
                          neighbours in the triangulation of the target plus
                          the free cells (usually 5 or 6 of them).
   The target keeps its chosen cell until that cell is eaten, then chooses
   again.
   =========================================================== */

const MODE = "random-neighbor";

const PARAMS = {
  N_DEFAULT: 400,
  L: 1,                 // interaction length scale; also M0 for the speed governor
  NU_DEFAULT: 2.5,      // alignment strength
  FIELD_HALF: 50,       // cells are placed uniformly at random in [-FIELD_HALF, FIELD_HALF]^2
  TARGET_SPEED: 0.5,    // constant speed of the designated target, units per step (cells move at up to 1)
  EAT_RADIUS: 1,        // a free cell within this distance of the target's path is eaten
  TARGET_X0: 0,         // where the designated target starts
  TARGET_Y0: 0,
  TRAIL_LEN: 4000,      // how many past positions of the target are drawn
  SEED: 2,              // default seed (cell positions and the target's random choices)
};

function clamp(x, a, b) { return Math.max(a, Math.min(b, x)); }

// small seeded PRNG (mulberry32) so a Reset reproduces the same initial condition
function mulberry32(seed) {
  let a = (seed >>> 0) + 0x6D2B79F5;
  return function () {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* transition.m, 'expReciprocal': smooth step, 1 at x=0 and exactly 0 for x>=1 */
function expReciprocal(x) {
  if (x >= 1) return 0;
  const a = Math.exp(-1 / (1 - x));
  const b = Math.exp(-1 / x);        // x = 0 -> exp(-Infinity) = 0 -> result 1
  return a / (b + a);
}

/* ---------- Delaunay triangulation (Bowyer-Watson) ----------
   Returns nbr[i] = array of Delaunay neighbors of point i.
   X is a flat [x0,y0,x1,y1,...] array of N points. */
function delaunayNeighbors(X, N) {
  const nbr = new Array(N);
  for (let i = 0; i < N; i++) nbr[i] = [];
  if (N < 2) return nbr;

  let minx = Infinity, maxx = -Infinity, miny = Infinity, maxy = -Infinity;
  for (let i = 0; i < N; i++) {
    const x = X[2 * i], y = X[2 * i + 1];
    if (x < minx) minx = x; if (x > maxx) maxx = x;
    if (y < miny) miny = y; if (y > maxy) maxy = y;
  }
  const ox = (minx + maxx) / 2, oy = (miny + maxy) / 2;
  const ext = Math.max(maxx - minx, maxy - miny, 1);
  const D = 60 * ext;                       // super-triangle size

  const P = new Float64Array(2 * (N + 3));
  for (let i = 0; i < N; i++) { P[2 * i] = X[2 * i] - ox; P[2 * i + 1] = X[2 * i + 1] - oy; }
  P[2 * N] = 0;       P[2 * N + 1] = 3 * D;
  P[2 * N + 2] = -3 * D; P[2 * N + 3] = -3 * D;
  P[2 * N + 4] = 3 * D;  P[2 * N + 5] = -3 * D;

  const makeTri = (a, b, c) => {
    const ax = P[2 * a], ay = P[2 * a + 1], bx = P[2 * b], by = P[2 * b + 1], cx = P[2 * c], cy = P[2 * c + 1];
    const d = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by));
    if (Math.abs(d) < 1e-300) return { a, b, c, x: 0, y: 0, r2: 0 };   // degenerate: never "contains" anything
    const a2 = ax * ax + ay * ay, b2 = bx * bx + by * by, c2 = cx * cx + cy * cy;
    const ux = (a2 * (by - cy) + b2 * (cy - ay) + c2 * (ay - by)) / d;
    const uy = (a2 * (cx - bx) + b2 * (ax - cx) + c2 * (bx - ax)) / d;
    const dx = ax - ux, dy = ay - uy;
    return { a, b, c, x: ux, y: uy, r2: dx * dx + dy * dy };
  };

  let tris = [makeTri(N, N + 1, N + 2)];
  const M = N + 3;
  for (let p = 0; p < N; p++) {
    const px = P[2 * p], py = P[2 * p + 1];
    const keep = [];
    const edgeCount = new Map();
    const addEdge = (u, v) => {
      const k = u < v ? u * M + v : v * M + u;
      const e = edgeCount.get(k);
      if (e) e.n++; else edgeCount.set(k, { u, v, n: 1 });
    };
    for (let t = 0; t < tris.length; t++) {
      const T = tris[t];
      const dx = px - T.x, dy = py - T.y;
      if (dx * dx + dy * dy < T.r2) { addEdge(T.a, T.b); addEdge(T.b, T.c); addEdge(T.c, T.a); }
      else keep.push(T);
    }
    for (const e of edgeCount.values()) if (e.n === 1) keep.push(makeTri(e.u, e.v, p));
    tris = keep;
  }

  const link = (i, j) => { if (nbr[i].indexOf(j) < 0) nbr[i].push(j); if (nbr[j].indexOf(i) < 0) nbr[j].push(i); };
  for (const T of tris) {
    if (T.a >= N || T.b >= N || T.c >= N) continue;   // drop triangles touching the super-triangle
    link(T.a, T.b); link(T.b, T.c); link(T.c, T.a);
  }
  return nbr;
}


/* distance from point (px,py) to the segment (ax,ay)-(bx,by) */
function distToSegment(px, py, ax, ay, bx, by) {
  const vx = bx - ax, vy = by - ay, L2 = vx * vx + vy * vy;
  let u = L2 > 0 ? ((px - ax) * vx + (py - ay) * vy) / L2 : 0;
  u = clamp(u, 0, 1);
  return Math.hypot(px - (ax + u * vx), py - (ay + u * vy));
}

class VTPSim {
  constructor(canvas, N = PARAMS.N_DEFAULT) {
    this.canvas = canvas;
    this.ctx = canvas ? canvas.getContext("2d") : null;
    this.mode = MODE;

    // ---- live-editable parameters ----
    this.nu = PARAMS.NU_DEFAULT;
    this.L = PARAMS.L;
    this.fieldHalf = PARAMS.FIELD_HALF;      // used at the next reset
    this.targetSpeed = PARAMS.TARGET_SPEED;
    this.eatRadius = PARAMS.EAT_RADIUS;
    this.startX = PARAMS.TARGET_X0;
    this.startY = PARAMS.TARGET_Y0;
    this.skipDynamics = false;               // headless runs: the target's path does not depend on the attached cells
    this.viewMode = "world";                 // "world" (whole field) | "target" (follows the designated target)
    this.showHeadings = true;
    this.stepsPerFrame = 1;
    this.paused = false;
    this.cam = null;
    this.onSetupChange = null;

    this.setup(N, PARAMS.SEED);
  }

  /* new run. seed = number -> reproducible; null -> random */
  setup(N, seed = PARAMS.SEED) {
    if (seed === null || seed === undefined) seed = (Math.random() * 1e9) | 0;
    this.seed = seed;
    this.N = N = Math.max(3, Math.round(N));
    this.H = this.fieldHalf;
    const rngP = mulberry32(seed);
    this.rngC = mulberry32(seed + 7919);     // the target's random choices
    const H = this.H;
    this.X = new Float64Array(2 * N);
    for (let k = 0; k < 2 * N; k++) this.X[k] = -H + 2 * H * rngP();
    this.U = new Float64Array(2 * N);        // velocity from the previous step (alignment uses its direction)
    this.U1 = new Float64Array(2 * N);       // desired direction this step
    this.Unext = new Float64Array(2 * N);
    this.eaten = new Uint8Array(N);          // 1 = eaten / attached to the target
    this.eatenAt = new Int32Array(N).fill(-1);
    this.nEaten = 0;
    this.t = 0;
    this.tx = clamp(this.startX, -H, H); this.ty = clamp(this.startY, -H, H);
    this.goal = -1;                          // index of the cell the target is heading for
    this.candidates = [];                    // the cells it chose among (random-neighbor mode)
    this.trail = [this.tx, this.ty];
    this.history = [];                       // [t, nEaten] each time the count changes (plus t = 0)
    this.doneAt = -1;                        // step at which the last cell was eaten
    this.cam = null;
    this.eatAlong(this.tx, this.ty, this.tx, this.ty);
    this.history.push([0, this.nEaten]);
    this.chooseGoal();
    if (this.onSetupChange) this.onSetupChange();
  }

  /* eat every free cell within eatRadius of the segment the target just travelled */
  eatAlong(ax, ay, bx, by) {
    const N = this.N, X = this.X, R = this.eatRadius;
    for (let i = 0; i < N; i++) {
      if (this.eaten[i]) continue;
      if (distToSegment(X[2 * i], X[2 * i + 1], ax, ay, bx, by) <= R) {
        this.eaten[i] = 1; this.eatenAt[i] = this.t; this.nEaten++;
      }
    }
    if (this.nEaten === N && this.doneAt < 0) this.doneAt = this.t;
  }

  /* pick the next free cell to go to */
  chooseGoal() {
    const N = this.N, X = this.X;
    this.candidates = [];
    if (this.nEaten >= N) { this.goal = -1; return; }
    const closest = () => {
      let best = Infinity, bi = -1;
      for (let i = 0; i < N; i++) {
        if (this.eaten[i]) continue;
        const d2 = (X[2 * i] - this.tx) ** 2 + (X[2 * i + 1] - this.ty) ** 2;
        if (d2 < best) { best = d2; bi = i; }
      }
      return bi;
    };
    if (this.mode === "closest") { this.goal = closest(); return; }
    // random-neighbor: Voronoi (Delaunay) neighbours of the target among the free cells
    const idx = [];
    for (let i = 0; i < N; i++) if (!this.eaten[i]) idx.push(i);
    const nf = idx.length, P = new Float64Array(2 * nf + 2);
    for (let k = 0; k < nf; k++) { P[2 * k] = X[2 * idx[k]]; P[2 * k + 1] = X[2 * idx[k] + 1]; }
    P[2 * nf] = this.tx; P[2 * nf + 1] = this.ty;
    const nb = nf >= 2 ? delaunayNeighbors(P, nf + 1)[nf].map((k) => idx[k]) : [];
    if (!nb.length) { this.goal = closest(); this.candidates = [this.goal]; return; } // 1 cell left, or a degenerate layout
    this.candidates = nb;
    this.goal = nb[Math.floor(this.rngC() * nb.length)];
  }

  /* move the target exactly targetSpeed along its route (it may reach its cell
     and turn toward the next one within the same step) */
  moveTarget() {
    let rem = this.targetSpeed, guard = 0;
    while (rem > 1e-12 && this.goal >= 0 && guard++ < 1000) {
      const gx = this.X[2 * this.goal], gy = this.X[2 * this.goal + 1];
      const dx = gx - this.tx, dy = gy - this.ty, d = Math.hypot(dx, dy);
      const ax = this.tx, ay = this.ty;
      if (d <= rem) { this.tx = gx; this.ty = gy; rem -= d; }
      else { this.tx += (dx / d) * rem; this.ty += (dy / d) * rem; rem = 0; }
      this.eatAlong(ax, ay, this.tx, this.ty);
      if (this.eaten[this.goal]) this.chooseGoal();
    }
    this.trail.push(this.tx, this.ty);
    if (this.trail.length > 2 * PARAMS.TRAIL_LEN) this.trail.splice(0, this.trail.length - 2 * PARAMS.TRAIL_LEN);
  }

  /* VTP velocities of the attached cells (free cells stay still) */
  dynamics() {
    const N = this.N, X = this.X, L = this.L, nu = this.nu, E = this.eaten;
    this.Unext.fill(0); this.U1.fill(0);
    if (this.nEaten === 0 || this.skipDynamics) return;
    // VTP among the attached (active) cells only. Free cells are not agents yet,
    // so they are left out of the triangulation: no repulsion from them, no
    // alignment with them, and they do not bound the attached cells' Voronoi
    // cells in the speed governor.
    const act = [];
    for (let i = 0; i < N; i++) if (E[i]) act.push(i);
    const na = act.length, XA = new Float64Array(2 * na);
    for (let k = 0; k < na; k++) { XA[2 * k] = X[2 * act[k]]; XA[2 * k + 1] = X[2 * act[k] + 1]; }
    const nbA = na === 2 ? [[1], [0]] : delaunayNeighbors(XA, na);
    const nbr = new Array(N);
    for (let k = 0; k < na; k++) nbr[act[k]] = nbA[k].map((q) => act[q]);
    const nx = new Float64Array(N), ny = new Float64Array(N);
    for (let i = 0; i < N; i++) {
      const m = Math.hypot(this.U[2 * i], this.U[2 * i + 1]);
      if (m > 0) { nx[i] = this.U[2 * i] / m; ny[i] = this.U[2 * i + 1] / m; }
    }
    for (let i = 0; i < N; i++) {
      if (!E[i]) continue;
      const px = X[2 * i], py = X[2 * i + 1];
      // repulsion from the nearest Delaunay neighbour (neighborhoods.m)
      let best = Infinity, bj = -1;
      for (const j of nbr[i]) {
        const d2 = (px - X[2 * j]) ** 2 + (py - X[2 * j + 1]) ** 2;
        if (d2 < best) { best = d2; bj = j; }
      }
      let s = 0, rx = 0, ry = 0;
      if (bj >= 0) {
        const d = Math.sqrt(best);
        s = expReciprocal(d / L);
        if (d > 0) { rx = s * (px - X[2 * bj]) / d; ry = s * (py - X[2 * bj + 1]) / d; }
      }
      // alignment (alignTo.m) with the Delaunay neighbours, times 1/6
      let ax = 0, ay = 0;
      for (const j of nbr[i]) {
        let dp = nx[i] * nx[j] + ny[i] * ny[j];
        if (dp > 1) dp = 1; else if (dp < -1) dp = -1;
        const w = expReciprocal(Math.acos(dp) / Math.PI);
        ax += w * nx[j]; ay += w * ny[j];
      }
      ax /= 6; ay /= 6;
      // homing toward the designated target, length (1 - s)
      let hx = this.tx - px, hy = this.ty - py;
      const hn = Math.hypot(hx, hy);
      if (hn > 0) { hx = ((1 - s) * hx) / hn; hy = ((1 - s) * hy) / hn; } else { hx = 0; hy = 0; }
      const u1x = (rx + hx + nu * ax) / (1 + nu), u1y = (ry + hy + nu * ay) / (1 + nu);
      this.U1[2 * i] = u1x; this.U1[2 * i + 1] = u1y;
      // speed governor: distance to the Voronoi cell boundary along u1
      const m = Math.hypot(u1x, u1y);
      let ux = 1, uy = 0;
      if (m > 0) { ux = u1x / m; uy = u1y / m; }
      let l = Infinity;
      for (const j of nbr[i]) {
        const dx = X[2 * j] - px, dy = X[2 * j + 1] - py, den = ux * dx + uy * dy;
        if (den > 1e-12) { const tt = (dx * dx + dy * dy) / (2 * den); if (tt < l) l = tt; }
      }
      const sp = Math.tanh(l / L);
      this.Unext[2 * i] = sp * u1x; this.Unext[2 * i + 1] = sp * u1y;
    }
  }

  step() {
    this.t++;
    const before = this.nEaten;
    this.moveTarget();
    this.dynamics();
    for (let i = 0; i < 2 * this.N; i++) { this.X[i] += this.Unext[i]; this.U[i] = this.Unext[i]; }
    if (this.nEaten !== before) this.history.push([this.t, this.nEaten]);
  }

  updateCamera() {
    let cx = 0, cy = 0, hw = 1.08 * this.H + 2;
    if (this.viewMode === "target") { cx = this.tx; cy = this.ty; hw = Math.max(0.4 * this.H, 12); }
    if (!this.cam) this.cam = { cx, cy, hw };
    const a = 0.1;
    this.cam.cx += (cx - this.cam.cx) * a;
    this.cam.cy += (cy - this.cam.cy) * a;
    this.cam.hw += (hw - this.cam.hw) * a;
  }

  draw() {
    const canvas = this.canvas, ctx = this.ctx;
    const dpr = window.devicePixelRatio || 1;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    this.updateCamera();
    const { cx, cy, hw } = this.cam;
    const scale = Math.min(w, h) / (2 * hw);
    const toPx = (x, y) => [w / 2 + (x - cx) * scale, h / 2 - (y - cy) * scale];

    // field boundary
    {
      const [x0, y0] = toPx(-this.H, this.H), [x1, y1] = toPx(this.H, -this.H);
      ctx.strokeStyle = "#2a2f3c"; ctx.lineWidth = 1; ctx.setLineDash([4, 4]);
      ctx.strokeRect(x0, y0, x1 - x0, y1 - y0); ctx.setLineDash([]);
    }
    // trail of the designated target
    const tr = this.trail;
    if (tr.length >= 4) {
      ctx.strokeStyle = "rgba(242,104,95,0.35)"; ctx.lineWidth = 1;
      ctx.beginPath();
      let [qx, qy] = toPx(tr[0], tr[1]); ctx.moveTo(qx, qy);
      for (let k = 2; k < tr.length; k += 2) { [qx, qy] = toPx(tr[k], tr[k + 1]); ctx.lineTo(qx, qy); }
      ctx.stroke();
    }
    const [tpx, tpy] = toPx(this.tx, this.ty);
    // the cells it chose among (random-neighbor mode) and the chosen one
    if (this.goal >= 0) {
      ctx.strokeStyle = "rgba(90,164,242,0.55)"; ctx.lineWidth = 1;
      for (const j of this.candidates) {
        const [px, py] = toPx(this.X[2 * j], this.X[2 * j + 1]);
        ctx.beginPath(); ctx.arc(px, py, 5, 0, Math.PI * 2); ctx.stroke();
      }
      const [gx, gy] = toPx(this.X[2 * this.goal], this.X[2 * this.goal + 1]);
      ctx.setLineDash([3, 3]); ctx.strokeStyle = "rgba(242,104,95,0.8)";
      ctx.beginPath(); ctx.moveTo(tpx, tpy); ctx.lineTo(gx, gy); ctx.stroke(); ctx.setLineDash([]);
      ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(gx, gy, 6, 0, Math.PI * 2); ctx.stroke();
    }
    // headings of the attached cells
    const N = this.N;
    if (this.showHeadings) {
      ctx.strokeStyle = "#5aa4f2"; ctx.lineWidth = 1; ctx.globalAlpha = 0.85;
      for (let i = 0; i < N; i++) {
        if (!this.eaten[i]) continue;
        const x0 = this.X[2 * i], y0 = this.X[2 * i + 1];
        const [a0, b0] = toPx(x0, y0), [a1, b1] = toPx(x0 + this.U1[2 * i], y0 + this.U1[2 * i + 1]);
        ctx.beginPath(); ctx.moveTo(a0, b0); ctx.lineTo(a1, b1); ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
    // cells: free = grey, eaten / attached = orange
    const r = clamp(0.3 * scale, 1.6, 4);
    for (let pass = 0; pass < 2; pass++) {
      ctx.fillStyle = pass === 0 ? "#9aa1ad" : "#f5a33b";
      for (let i = 0; i < N; i++) {
        if ((this.eaten[i] === 1) !== (pass === 1)) continue;
        const [px, py] = toPx(this.X[2 * i], this.X[2 * i + 1]);
        ctx.beginPath(); ctx.arc(px, py, pass === 1 ? r * 1.2 : r, 0, Math.PI * 2); ctx.fill();
      }
    }
    // designated target with its eating radius
    ctx.fillStyle = "rgba(242,104,95,0.18)";
    ctx.beginPath(); ctx.arc(tpx, tpy, Math.max(this.eatRadius * scale, 6), 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#f2685f";
    ctx.beginPath(); ctx.arc(tpx, tpy, 6, 0, Math.PI * 2); ctx.fill();
  }
}

if (typeof module !== "undefined") module.exports = { VTPSim, PARAMS, MODE, delaunayNeighbors, expReciprocal };
