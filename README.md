# designated_target_random_neighbor (Voronoi Topological Perception)

Built from [designated_target](https://github.com/ZAKKK23/designated_target).
The field has **no static targets**. The **cells** (VTP agents) start **still**,
placed uniformly at random in the square `[-H, H]^2` (`H = 50`). One
**designated target** moves at **constant speed** and eats them: every free cell
it goes over activates and **stays attached** to it for the rest of the run.

**Next cell: random Voronoi neighbour.** It looks at its **Voronoi neighbours** among the free cells (its Delaunay neighbours in the triangulation of the target plus the free cells, usually 5 or 6) and picks **one of them at random**. The target keeps that cell until it
is eaten, then chooses again. When every cell is eaten it stops.

Sister repo: [designated_target_closest](https://github.com/ZAKKK23/designated_target_closest) (next cell: closest free cell).

![cells eaten vs time](results/eaten_vs_time.svg)

## The model

- **Designated target.** Moves exactly `v` units per step (default 0.5) in a
  straight line toward its chosen cell (if it reaches it mid-step, it turns
  toward the next one with what is left of the step).
- **Eating.** A free cell within the eat radius (default 1) of the path the
  target travels is eaten. Eaten cells never come off.
- **Attached cells** follow the VTP rules: repulsion from the nearest Delaunay
  neighbour (magnitude *s* = transition(distance / L), `L = 1`), alignment with
  Delaunay neighbours weighted by ν (default 2.5), homing toward the designated
  target with magnitude 1 − *s*, and the Voronoi-cell speed governor
  tanh(*l* / L). Free cells are part of the triangulation but never move.

## The graph

- **Live:** under the simulation, a chart of the number of cells eaten over the
  whole run, with an *Export PNG* button.
- **Static:** `results/eaten_vs_time.svg` (above) shows 10 random layouts at the default settings, N = 400. Regenerate with

  ```
  node tools/make_graph.js
  ```

## Structure

```
index.html          about tab + live simulation
assets/sim.js       VTP engine (built-in Delaunay), static cells, designated target (MODE = "random-neighbor")
assets/app.js       page wiring, sliders, eaten-cells chart, PNG export
assets/style.css    styling
tools/make_graph.js headless runs -> results/eaten_vs_time.svg
```

## Running

No build step: `python3 -m http.server 8000`, then open `http://localhost:8000/`.
For GitHub Pages: **Settings → Pages → Deploy from a branch**, `main`, `/ (root)`.

The live controls cover N, ν, the field half-width, the target's speed, eat
radius and start position, steps per frame and the view (whole field or follow
the target). Only the browser version exists here; the MATLAB code of
designated_target was not carried over.
