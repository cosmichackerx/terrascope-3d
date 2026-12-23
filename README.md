# TerraScope 3D

Real-time 3D satellite globe, flight simulator, and multi-vehicle explorer built with React, TypeScript, CesiumJS, custom WebAssembly kernels, and **Rapier 3D WASM** rigid-body physics.

## Highlights

- **Global 3D Terrain & Imagery**: CesiumJS globe with Terrarium DEM elevation decoding offloaded to Web Workers and custom WASM kernels.
- **Rapier 3D WASM Physics**: Layered local tangent-plane rigid-body solver (`@dimforge/rapier3d-compat`) powering 4-wheel/2-wheel raycast vehicle suspension and aircraft landing-gear touchdown bounce.
- **Custom WASM Compute Kernels (7 kernels)**: `bilinear_terrarium`, `upscale_subquad`, `edge_luma_stats`, `seam_feather`, `hillshade_tile`, `egpws_slice_eval`, and `wind_field_eval`.
- **Living Airports & Approaches**: One-button ILS LOC/GS auto-capture (`APPR`), EGPWS forward terrain radar, synthesized touchdown/reverse-thrust audio, animated windsocks, rotating white/green beacons, cycling AI approach traffic, tire smoke, and persistent twin-track skid marks.
- **Replay, Ghosts & Shareable Challenges**: Approach timeline replay, 3D best-approach ghost overlay, Daily Featured Challenge with streak tracking, and compact `TS3D-...` shareable challenge codes/links.

## Development

```bash
bun install
bun run dev
```

## Checks & Build

```bash
bun run lint
bunx tsx --test src/geo/upgrades.test.ts src/geo/wasmKernels.test.ts src/geo/geodesy.test.ts src/geo/rapierPhysics.test.ts
bun run build
```

## Persistence

All flight logs, replays, best ghosts, ranks, medals, and daily streaks are stored locally in `localStorage` with no account required.
