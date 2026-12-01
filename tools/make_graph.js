// node tools/make_graph.js  ->  results/eaten_vs_time.svg
// Runs the simulation headless for RUNS random layouts (seeds PARAMS.SEED .. PARAMS.SEED + RUNS - 1, default
// parameters, N = 400) until every cell is eaten, and plots the number of cells
// eaten vs time. Seed PARAMS.SEED is the page's default layout (drawn bold). The target's path does not depend on the attached cells, so
// their VTP motion is skipped here to save time.
const fs = require("fs"), path = require("path");
const { VTPSim, PARAMS, MODE } = require(path.join(__dirname, "..", "assets", "sim.js"));
const RUNS = 10, N = PARAMS.N_DEFAULT, TMAX = 100000;

const runs = [];
for (let seed = PARAMS.SEED; seed < PARAMS.SEED + RUNS; seed++) {
  const s = new VTPSim(null, N);
  s.skipDynamics = true;
  s.setup(N, seed);
  while (s.doneAt < 0 && s.t < TMAX) s.step();
  runs.push({ seed, H: s.history, done: s.doneAt });
  console.log(`seed ${seed}: all ${N} eaten at t = ${s.doneAt}`);
}
const tLast = Math.max(...runs.map((r) => r.done));
const tick = 10 ** Math.floor(Math.log10(tLast / 5)) * ([1, 2, 5, 10].find((m) => m * 10 ** Math.floor(Math.log10(tLast / 5)) >= tLast / 5));
const tEnd = Math.ceil(tLast / tick) * tick;
const countAt = (H, t) => { let n = H[0][1]; for (const [tk, nk] of H) { if (tk > t) break; n = nk; } return n; };

const outDir = path.join(__dirname, "..", "results");
fs.mkdirSync(outDir, { recursive: true });

// SVG
const W = 900, Hh = 480, P = { l: 64, r: 24, t: 56, b: 56 }, pw = W - P.l - P.r, ph = Hh - P.t - P.b;
const X = (t) => (P.l + (t / tEnd) * pw).toFixed(0), Y = (n) => (P.t + ph - (n / N) * ph).toFixed(0);
const stair = (H, end) => {
  let d = `M${X(H[0][0])},${Y(H[0][1])}`;
  for (let k = 1; k < H.length; k++) d += `H${X(H[k][0])}V${Y(H[k][1])}`;
  return d + `H${X(end)}`;
};
const label = MODE === "closest" ? "closest free cell" : "random Voronoi neighbour";
const mean = runs.reduce((a, r) => a + r.done, 0) / RUNS;
let svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${Hh}" font-family="ui-monospace,Menlo,Consolas,monospace" font-size="12">
<rect width="${W}" height="${Hh}" fill="#ffffff"/>
<text x="${P.l}" y="24" font-size="16" font-weight="700" fill="#1f2430">Cells eaten by the designated target — next cell: ${label}</text>
<text x="${P.l}" y="42" fill="#5b6270">N = ${N}, ${RUNS} random layouts, speed ${PARAMS.TARGET_SPEED}, eat radius ${PARAMS.EAT_RADIUS}; all eaten after ${Math.min(...runs.map((r) => r.done))}–${tLast} steps (mean ${mean.toFixed(0)})</text>
`;
for (let k = 0; k <= 4; k++) {
  const v = (N * k) / 4;
  svg += `<line x1="${P.l}" x2="${W - P.r}" y1="${Y(v)}" y2="${Y(v)}" stroke="#e6e8ec"/><text x="${P.l - 8}" y="${Y(v)}" text-anchor="end" dominant-baseline="middle" fill="#5b6270">${v}</text>\n`;
}
for (let t = 0; t <= tEnd; t += tick) {
  svg += `<text x="${X(t)}" y="${Hh - P.b + 18}" text-anchor="middle" fill="#5b6270">${t}</text>\n`;
}
svg += `<text x="${P.l + pw / 2}" y="${Hh - 12}" text-anchor="middle" fill="#1f2430">time step t</text>
<text transform="translate(16 ${P.t + ph / 2}) rotate(-90)" text-anchor="middle" fill="#1f2430">cells eaten</text>
<line x1="${P.l}" x2="${W - P.r}" y1="${Y(0)}" y2="${Y(0)}" stroke="#9aa1ad"/>
`;
runs.forEach((r, i) => {
  svg += `<path d="${stair(r.H, r.done)}" fill="none" stroke="#e8890c" stroke-opacity="${i === 0 ? 1 : 0.35}" stroke-width="${i === 0 ? 2.2 : 1.2}"/>\n`;
});
svg += `<text x="${W - P.r}" y="${P.t + ph - 8}" text-anchor="end" fill="#5b6270">bold: seed ${PARAMS.SEED} (the page's default layout), faint: seeds ${PARAMS.SEED + 1}–${PARAMS.SEED + RUNS - 1}</text>
</svg>
`;
fs.writeFileSync(path.join(outDir, "eaten_vs_time.svg"), svg);
console.log("wrote results/eaten_vs_time.svg");
