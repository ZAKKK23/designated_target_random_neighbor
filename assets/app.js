/* ===========================================================
   designated target eating cells — page glue
   =========================================================== */

/* ---------- tabs ---------- */
const tabButtons = document.querySelectorAll("nav.tabs button");
const views = document.querySelectorAll(".view");
function showView(name) {
  tabButtons.forEach((b) => b.classList.toggle("active", b.dataset.view === name));
  views.forEach((v) => v.classList.toggle("active", v.id === "view-" + name));
}
tabButtons.forEach((b) => b.addEventListener("click", () => showView(b.dataset.view)));
window.addEventListener("hashchange", () => { const h = location.hash.replace("#", ""); if (h) showView(h); });
if (location.hash) showView(location.hash.replace("#", ""));

/* ---------- simulation wiring ---------- */
const canvas = document.getElementById("simCanvas");
const sim = new VTPSim(canvas, PARAMS.N_DEFAULT);
const $ = (id) => document.getElementById(id);
const statusLine = $("statusLine"), numAgents = $("numAgents");
const spfSlider = $("spfSlider"), spfVal = $("spfVal");
const viewSelect = $("viewSelect"), headingsCb = $("headingsCb");
const nuSlider = $("nuSlider"), nuVal = $("nuVal");
const halfSlider = $("halfSlider"), halfVal = $("halfVal");
const tsSlider = $("tsSlider"), tsVal = $("tsVal");
const erSlider = $("erSlider"), erVal = $("erVal");
const sxSlider = $("sxSlider"), sxVal = $("sxVal");
const sySlider = $("sySlider"), syVal = $("syVal");
const eatInfo = $("eatInfo");
const btnPause = $("btnPause"), btnReset = $("btnReset"), btnRandom = $("btnRandom");

function showVals() {
  spfVal.textContent = String(sim.stepsPerFrame);
  nuVal.textContent = sim.nu.toFixed(2);
  halfVal.textContent = String(sim.fieldHalf);
  tsVal.textContent = sim.targetSpeed.toFixed(2);
  erVal.textContent = sim.eatRadius.toFixed(2);
  sxVal.textContent = sim.startX.toFixed(0);
  syVal.textContent = sim.startY.toFixed(0);
}
spfSlider.addEventListener("input", () => { sim.stepsPerFrame = +spfSlider.value; showVals(); });
viewSelect.addEventListener("change", () => { sim.viewMode = viewSelect.value; });
headingsCb.addEventListener("change", () => { sim.showHeadings = headingsCb.checked; });
nuSlider.addEventListener("input", () => { sim.nu = +nuSlider.value; showVals(); });
tsSlider.addEventListener("input", () => { sim.targetSpeed = +tsSlider.value; showVals(); });
erSlider.addEventListener("input", () => { sim.eatRadius = +erSlider.value; showVals(); });
/* field size and start position take effect with a new run of the same layout seed */
halfSlider.addEventListener("input", () => { sim.fieldHalf = +halfSlider.value; showVals(); sim.setup(sim.N, sim.seed); });
sxSlider.addEventListener("input", () => { sim.startX = +sxSlider.value; showVals(); sim.setup(sim.N, sim.seed); });
sySlider.addEventListener("input", () => { sim.startY = +sySlider.value; showVals(); sim.setup(sim.N, sim.seed); });
btnPause.addEventListener("click", () => { sim.paused = !sim.paused; btnPause.textContent = sim.paused ? "Resume" : "Pause"; });

function restoreDefaults() {
  sim.nu = PARAMS.NU_DEFAULT; nuSlider.value = sim.nu;
  sim.fieldHalf = PARAMS.FIELD_HALF; halfSlider.value = sim.fieldHalf;
  sim.targetSpeed = PARAMS.TARGET_SPEED; tsSlider.value = sim.targetSpeed;
  sim.eatRadius = PARAMS.EAT_RADIUS; erSlider.value = sim.eatRadius;
  sim.startX = PARAMS.TARGET_X0; sxSlider.value = sim.startX;
  sim.startY = PARAMS.TARGET_Y0; sySlider.value = sim.startY;
  showVals();
}
btnReset.addEventListener("click", () => { restoreDefaults(); sim.setup(+numAgents.value, PARAMS.SEED); });
btnRandom.addEventListener("click", () => sim.setup(+numAgents.value, null));
numAgents.addEventListener("change", () => sim.setup(+numAgents.value, sim.seed));
showVals();

/* ---------- chart: cells eaten (attached to the target) vs time, whole run ---------- */
const chart = $("eatChart"), cctx = chart.getContext("2d");
const chartNow = $("eatChartNow"), chartTip = $("eatChartTip");
let hover = null;
const PAD = { l: 38, r: 10, t: 8, b: 18 };

/* staircase points of the run so far: history plus the current step */
function series() {
  const H = sim.history.slice();
  if (!H.length || H[H.length - 1][0] < sim.t) H.push([sim.t, sim.nEaten]);
  return H;
}
function countAt(H, t) { let n = H[0][1]; for (const [tk, nk] of H) { if (tk > t) break; n = nk; } return n; }

function plotSeries(ctx, H, X, Y, lw) {
  ctx.beginPath(); ctx.moveTo(X(H[0][0]), Y(H[0][1]));
  for (let k = 1; k < H.length; k++) { ctx.lineTo(X(H[k][0]), Y(H[k - 1][1])); ctx.lineTo(X(H[k][0]), Y(H[k][1])); }
  ctx.strokeStyle = "#f5a33b"; ctx.lineWidth = lw; ctx.lineJoin = "round"; ctx.stroke();
  ctx.lineTo(X(H[H.length - 1][0]), Y(0)); ctx.lineTo(X(H[0][0]), Y(0)); ctx.closePath();
  ctx.fillStyle = "rgba(245,163,59,0.12)"; ctx.fill();
}

function drawChart() {
  const dpr = window.devicePixelRatio || 1;
  const w = chart.clientWidth, h = chart.clientHeight;
  if (!w || !h) return;
  if (chart.width !== Math.round(w * dpr) || chart.height !== Math.round(h * dpr)) { chart.width = Math.round(w * dpr); chart.height = Math.round(h * dpr); }
  const ctx = cctx;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, w, h);
  const N = sim.N;
  chartNow.textContent = `${sim.nEaten} of ${N} eaten (${(100 * sim.nEaten / N).toFixed(1)}%)` + (sim.doneAt >= 0 ? `, all eaten at t = ${sim.doneAt}` : "");
  const H = series();
  const t1 = Math.max(sim.t, 10), pw = w - PAD.l - PAD.r, ph = h - PAD.t - PAD.b;
  const X = (t) => PAD.l + (t / t1) * pw, Y = (n) => PAD.t + ph - (n / N) * ph;
  ctx.font = "10px " + getComputedStyle(document.body).getPropertyValue("--mono");
  ctx.strokeStyle = "#1c1f29"; ctx.fillStyle = "#7b8394"; ctx.lineWidth = 1; ctx.textAlign = "right"; ctx.textBaseline = "middle";
  for (const v of [0, N / 2, N]) {
    const y = Math.round(Y(v)) + 0.5;
    ctx.beginPath(); ctx.moveTo(PAD.l, y); ctx.lineTo(w - PAD.r, y); ctx.stroke();
    ctx.fillText(String(v), PAD.l - 5, y);
  }
  ctx.textBaseline = "alphabetic"; ctx.textAlign = "left"; ctx.fillText("t = 0", PAD.l, h - 4);
  ctx.textAlign = "right"; ctx.fillText(`t = ${sim.t}`, w - PAD.r, h - 4);
  plotSeries(ctx, H, X, Y, 2);
  if (hover !== null) {
    const t = clamp(Math.round(((hover - PAD.l) / pw) * t1), 0, sim.t), n = countAt(H, t);
    const px = X(t), py = Y(n);
    ctx.strokeStyle = "#7b8394"; ctx.beginPath(); ctx.moveTo(Math.round(px) + 0.5, PAD.t); ctx.lineTo(Math.round(px) + 0.5, Y(0)); ctx.stroke();
    ctx.fillStyle = "#f5a33b"; ctx.beginPath(); ctx.arc(px, py, 4, 0, Math.PI * 2); ctx.fill();
    chartTip.textContent = `t = ${t}: ${n} eaten`; chartTip.style.display = "block";
    chartTip.style.left = Math.min(Math.max(px + 8, 0), w - chartTip.offsetWidth) + "px";
  } else chartTip.style.display = "none";
}
chart.addEventListener("mousemove", (e) => { hover = e.clientX - chart.getBoundingClientRect().left; });
chart.addEventListener("mouseleave", () => { hover = null; });

/* ---------- export the run so far as a PNG ---------- */
$("btnExportPng").addEventListener("click", () => {
  const W = 1600, Hh = 600, pad = { l: 80, r: 30, t: 60, b: 70 };
  const c = document.createElement("canvas"); c.width = W; c.height = Hh;
  const ctx = c.getContext("2d");
  const mono = getComputedStyle(document.body).getPropertyValue("--mono") || "monospace";
  ctx.fillStyle = "#05060a"; ctx.fillRect(0, 0, W, Hh);
  const N = sim.N, H = series(), t1 = Math.max(sim.t, 10);
  const pw = W - pad.l - pad.r, ph = Hh - pad.t - pad.b;
  const X = (t) => pad.l + (t / t1) * pw, Y = (n) => pad.t + ph - (n / N) * ph;
  ctx.fillStyle = "#dfe3ea"; ctx.font = "bold 22px " + mono; ctx.textAlign = "left";
  ctx.fillText(`Cells eaten by the designated target (${MODE === "closest" ? "closest cell" : "random Voronoi neighbour"}, N = ${N})`, pad.l, 36);
  ctx.font = "16px " + mono; ctx.strokeStyle = "#1c1f29"; ctx.lineWidth = 1; ctx.fillStyle = "#7b8394";
  ctx.textAlign = "right"; ctx.textBaseline = "middle";
  for (let k = 0; k <= 4; k++) { const v = (N * k) / 4, y = Math.round(Y(v)) + 0.5; ctx.beginPath(); ctx.moveTo(pad.l, y); ctx.lineTo(W - pad.r, y); ctx.stroke(); ctx.fillText(String(+v.toFixed(1)), pad.l - 10, y); }
  ctx.textAlign = "center"; ctx.textBaseline = "top";
  for (let k = 0; k <= 5; k++) { const t = Math.round((t1 * k) / 5); ctx.fillText(String(t), X(t), Hh - pad.b + 10); }
  ctx.fillText("time step t", pad.l + pw / 2, Hh - pad.b + 36);
  plotSeries(ctx, H, X, Y, 2.5);
  c.toBlob((b) => {
    const a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = `eaten_${MODE}_N${N}_t${sim.t}.png`;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }, "image/png");
});

/* ---------- animation loop ---------- */
function loop() {
  if (!sim.paused) for (let k = 0; k < sim.stepsPerFrame; k++) sim.step();
  sim.draw();
  drawChart();
  eatInfo.textContent = MODE === "closest"
    ? "heading for the closest free cell"
    : `choosing among ${sim.candidates.length} Voronoi neighbours (ringed in blue)`;
  statusLine.textContent = `t = ${sim.t} | N = ${sim.N} | ${sim.nEaten} eaten | target v = ${sim.targetSpeed.toFixed(2)}, eat radius ${sim.eatRadius.toFixed(2)} | ν = ${sim.nu.toFixed(2)} | seed ${sim.seed}`;
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
