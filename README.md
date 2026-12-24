# Pinecrest Plow

**▶ Play online: <https://chaython.github.io/pincrest-plow/>**

A cozy 3D isometric snow-plowing game set in an alpine village. Drive the
plow, clear every lane before the shift ends, and chase an S-grade.

## Features

- **Procedurally generated shifts** — every level is seeded; replay any saved
  level with its seed phrase (e.g. `Deep Drift · Level 1`) and get the same
  town back.
- **Level selector & leaderboard** — saved levels, grades, and best scores
  persist in `localStorage`.
- **High graphics mode** — emissive windows, dynamic lamp and building point
  lighting, 2048px shadows, and car turn blinkers.
- **Ultra Realistic Snow** — 46,000 instanced grain discs on the depth grid
  with stochastic beading deposition; Normal mode keeps the basic gameplay.
- **Forced time of day** — Auto / Day / Evening / Night.
- **Shop & upgrades** — blades, paint, vehicles, and a garage.

## Run

Prerequisites: Node.js 20+ (npm) or Bun.

    npm install
    npm run dev        # http://localhost:3000
    npm run lint       # tsc --noEmit
    npm test           # physics tests (tsx)
    npm run build

## Controls

| Key | Action |
| --- | --- |
| WASD / Arrows | Drive |
| H | Horn |
| Q / [ ] | Blade width |
| M | Mute |
| E | Garage |
| Z / C | Camera orbit |

## Project layout

    src/
      App.tsx            — engine wiring + HUD
      main.tsx           — entry point
      components/        — React UI (HUD, modals, level selector, touch)
      game/
        engine.ts        — Three.js render loop, lighting, modes
        snowGrid.ts      — depth grid, plow physics, ultra deposition
        townLayout.ts    — procedural town generation
        models.ts        — buildings, lamps, traffic cars
        entities.ts      — traffic / pedestrian simulation
        physics.ts       — truck physics
        levels.ts        — seed phrases, saved levels, leaderboard
        config.ts        — shifts, patterns, tracks, save defaults
        audio.ts         — Web Audio synth + music player
        types.ts         — shared types
    public/assets/music/ — soundtrack (MP3)

## Contributing

All contributions require a signed [CLA](CLA.md) before merging.

## License

[PolyForm Noncommercial License 1.0.0](LICENSE) — free for noncommercial
use, with attribution. © 2026 Chaython.
