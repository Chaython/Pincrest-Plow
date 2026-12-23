# Snow Visual Audit — pinecrest-plow

**Scope (read-only, no source edits):** `src/game/engine.ts` (snow/ultra sections), `src/game/snowGrid.ts`, `src/game/models.ts` (snow caps, windows, lamps), `src/game/config.ts` (snow patterns).
**Complaints audited:** grains look like giant floating balls; chunky; float when plowed; two windows/canopies a foot apart; lamp clipping. No source files were modified.

## Complaint → finding map

| User complaint | Primary location | Verdict |
|---|---|---|
| Grains look like giant floating balls | `engine.ts:1029`, `engine.ts:1060-1063` | Confirmed — 0.56 m octagonal discs floating up to ~0.9 m above ground |
| Chunky grains | `engine.ts:1029`, `engine.ts:1024-1026` | Confirmed — 8-facet cylinders, 8 per cell, overlapping at ~0.74 m cell pitch |
| Float when plowed | `snowGrid.ts:408-412`, `snowGrid.ts:508-529`, `engine.ts:1065` | Confirmed — instant snap to residual 0.03, grains pop via binary scale, snow refills cleared cells each frame |
| Two windows/canopies a foot apart | `models.ts:177`, `models.ts:352-358` | Partially — cabin front windows ~1.9 m apart but only ~0.5 m from the door edge; garage posts sit inside the canopy footprint |
| Lamp clipping | `models.ts:609-637`, `models.ts:618-621` | Confirmed — pole runs through the bulb; base buried by ~0.6 m of unplowed snow, then floats |

## Ranked concrete visual fixes

### 1. Shrink ultra grain discs and seat them on the surface (`engine.ts:1029`, `engine.ts:1060-1063`, `engine.ts:1065`)
**What:** `CylinderGeometry(0.28, 0.28, 0.04, 8)` — 0.56 m diameter, 8-sided, 4 cm thick discs placed at `y = depth * 0.9 + 0.02`, hidden with binary `scale = 0.001 / 1` below depth 0.16.
**Why:** At full blanket depth (~1 m) a grain sits ~0.92 m in the air → "giant floating ball". Octagonal 0.56 m discs on a ~0.74 m cell pitch overlap into chunky clumps; the binary scale makes them pop in/out instead of melting out.
**Fix:** Radius ~0.12–0.16 m, ≥16 segments, thickness ~0.02 m; place at contact height ≈ ground + small fraction of depth (not `depth*0.9`); fade scale continuously with depth instead of a hard 0.16 cutoff.

### 2. Ultra snowfall flakes are oversized and fully opaque (`engine.ts:2322-2323`, `config.ts:410-489`)
**What:** In ultra mode `snowfallMat.size = visual.flakeSize * 1.4` and `opacity = 1`. Base flakeSize ranges 0.38–0.48 m per pattern (calm 0.38, noreaster 0.48), scaled up to +16% by intensity → ~0.45–0.77 m fully opaque white squares.
**Why:** Snowfall reads as giant floating balls, worse than normal mode (size 0.35–0.56 m, opacity ≤ ~0.9).
**Fix:** Drop the ultra ×1.4 multiplier and cap opacity ≤ 0.85–0.9; scale flakeSize with intensity more gently (e.g. +8% max) so flakes read as fine snow, not discs.

### 3. Snow blanket looks like a thick floating slab (`engine.ts:398-434`, `engine.ts:1634-1724`)
**What:** `alphaTest: 0.08`; vertex Y displaced up to `0.26 + 0.95*0.38 ≈ 0.62 m` while the plane base stays pinned at `y = 0`; cleared cells pop to alpha 0 at `y = 0.018`; slush band (0.16–0.56 m) ramps alpha 65→255.
**Why:** The blanket is a 0–0.6 m solid slab, not a thin dusting; cleared roads vanish in one frame; partially plowed cells show ghostly semi-transparent floating sheets.
**Fix:** Cap vertical displacement (~0.1–0.15 m), soften the alphaTest/ramp (keep slush translucent, cut hard only at residual), and consider displacing from the surface down rather than a slab floating above ground.

### 4. Plow clearing is an instant pop and snow refills immediately (`snowGrid.ts:404-412`, `snowGrid.ts:508-529`, `snowGrid.ts:317-320`)
**What:** `plowBlade` sets plowed cells straight to `residual = 0.03` in a single pass; cleared = depth ≤ 0.16; `addSnowfallUltra` tops every plowable cell below 0.92 each frame; cleared cells re-fill as soon as depth < 0.92.
**Why:** Clearing looks like a binary on/off pop with no scrape stages or windrow on the cleared strip, and cleared roads "float" snow back during the shift.
**Fix:** Staged plow residual (e.g. 0.03 → 0.10 → 0.16 over passes), leave a thin slush layer after the first pass, deposit windrows beside the blade rather than instant bare asphalt, and slow re-accumulation on recently cleared cells.

### 5. Snowfall streaks are long, stiff, and opaque (`config.ts:434-435, 451-452, 468-469, 485-486`; `engine.ts:2408-2424`)
**What:** streakLength fixed at 2.3–4.1 m, streakOpacity up to 0.78 (noreaster), drawn as full-length `LineSegments` regardless of intensity/gust.
**Why:** Streaks read as rigid white rods rather than wind-driven snow; in squalls they cover most of the sky layer (streakFraction up to ~0.89 of 160 streaks).
**Fix:** Scale streakLength with intensity/gust instead of fixed max, lower base opacity slightly (e.g. ×0.7), fade streaks near ground.

### 6. Roof snow caps clip into or float above roofs (`models.ts:117-131`, `models.ts:486-493`, `models.ts:426-428`)
**What:** Cabin roof slabs `BoxGeometry(slopeLen, 0.24, d+0.88)` centered at `roofH*0.5+0.1` (roughly mid-roof → slabs penetrate the roof plane); ridge cap 0.28 m thick block; business flat-roof snow at `h+0.36` vs cornice at `h+0.14` → floats 0.22 m above the roof; water-tower `snowCap` base at `y=8.18` sits inside the roof cone (roof spans 7.88–9.13) → sunken/clipped.
**Why:** Caps do not read as snow lying on roofs — they clip through, float above, or disappear into the geometry.
**Fix:** Thin caps (~0.04–0.08 m) flush to the surface, ridge as a thin bead along the apex, business roof snow sitting on the cornice top, water-tower cap placed above the roof apex (~y 9.2).

### 7. Beading is invisible (`snowGrid.ts:508-519`)
**What:** `addSnowfallUltra` transfers depth to a random diagonal neighbor with an 18% chance when saturated — purely numeric, no visible beads, and the ultra discs never represent shed grains.
**Why:** "Beading" never shows as distinct grains or droplets; saturation just moves depth numbers around.
**Fix:** Emit small visible bead discs/particles at shed cells, biased downhill/sideways rather than purely random, capped so beading doesn't re-pile cleared roads.

### 8. Lamp post clips through its bulb and is buried/floats with snow (`models.ts:597-641`)
**What:** Pole spans `y = 0.32→3.32`; bulb `OctahedronGeometry(0.28)` at `y = 3.23` (spans 2.95–3.51) → pole visibly passes through the glowing bulb. Lamp base sits at `y = 0` while unplowed road snow reaches ~0.6 m → base is swallowed by snow, then floats above cleared asphalt. Lamp height never tracks local snow depth.
**Fix:** End the pole below the bulb (or raise bulb above pole top), and lift the lamp base with local snow depth (or add a snow collar/skirt around the base).

### 9. Crowded window/canopy pairs (`models.ts:177`, `models.ts:352-358`)
**What:** Cabin front windows at `±(w * 0.27)` — for neighborhood homes (w ≈ 3.5–4.05 m) centers are ~1.9–2.2 m apart but only ~0.5 m from the 0.9 m door edge; garage canopy (`z = d*0.5+0.78`, half-depth 0.825) contains its two posts at `z = d*0.5+1.25` → posts pass through the canopy; warmBay glow box (top `y = 2.35`) pokes into canopy underside (`y = 2.16–2.4`).
**Why:** Paired openings read as cramped (~a foot from the door/each other) and canopy elements z-fight/clip.
**Fix:** Widen front windows to ~`±(w * 0.34)` with clearer door separation; move garage posts outside the canopy footprint; separate warmBay and canopy in z so they don't overlap.

## Evidence snapshot (values as shipped)

- `engine.ts:1029` `grainGeo = new THREE.CylinderGeometry(0.28, 0.28, 0.04, 8)`
- `engine.ts:1060-1063` grain `y = Math.max(0.01, depth * 0.9 + 0.02)`
- `engine.ts:1065` `depth < 0.16 ? 0.001 : 1`
- `engine.ts:1024-1026` `PER_CELL = 8` → 76×76×8 = 46,208 instances
- `engine.ts:2322-2323` ultra: `size = visual.flakeSize * 1.4`, `opacity = 1`
- `engine.ts:426` blanket `alphaTest: 0.08`; `engine.ts:1681-1682` thick-blanket vertex height up to ~0.62 m
- `snowGrid.ts:217` plowable initial depth clamped `0.68–1.08 m`
- `snowGrid.ts:408-412` plow residual `0.03`; cleared threshold `0.16` (`snowGrid.ts:272, 317`)
- `config.ts:410-489` pattern flakeSize 0.36–0.48 m, opacity 0.78–0.98, streakLength 2.3–4.1 m, streakOpacity 0–0.78
- `models.ts:117-131` roof slabs 0.24 m thick, ridge cap 0.28 m thick
- `models.ts:486-493` business roof snow 0.2 m thick at `h+0.36` vs cornice at `h+0.14`
- `models.ts:426-428` water-tower snowCap at `y = 8.18` inside roof cone (7.88–9.13)
- `models.ts:618-621` lamp pole `y = 0.32→3.32` through bulb at `y = 3.23` (radius 0.28)
- `models.ts:177` cabin windows at `±(w * 0.27)`, door 0.9 m wide centered

**Ranking rationale:** fixes 1–2 address the "giant floating balls" complaint most directly; fix 3 addresses blanket opacity/height; fix 4 addresses the plow clearing look; fix 5 addresses snowfall streaks; fix 6 addresses snow caps on roofs; fix 7 addresses beading; fixes 8–9 address lamp clipping and window/canopy crowding.

**File:** `snow-audit.md` (repo root). No source files were modified.

