# NookPlay Art Style Specification

## Visual goal

NookPlay uses a readable handcrafted 2D arcade language: bold silhouettes, clean color blocks, controlled dark outlines, and restrained shading. Art exists to clarify play first; decoration stays outside collision-critical areas.

## Shared rules

- **Perspective:** top-down or flat three-quarter arena view; do not mix camera conventions inside one level.
- **Outlines:** one consistent dark navy family, approximately 4–8 design pixels depending on sprite scale.
- **Palette:** deep navy ink for structure, warm cream UI surfaces, and four player colors: red, blue, green, and gold.
- **Shading:** one simple offset shadow or a single darker color region; no glossy rim lighting or ambient-occlusion piles.
- **Playable surface:** calm mid-value material with enough contrast for player sprites, hazards, projectiles, and pickups.
- **Environment:** broad silhouettes and a small number of purposeful props; never bake moving gameplay objects into backgrounds.
- **Characters:** primary silhouette first, then one or two recognition features. Avoid tiny details that disappear at mobile landscape scale.
- **Animation:** preserve anchors and readable poses; squash/stretch is allowed for feedback but must not change collision geometry.

## Environment treatments

Arena fields are rendered by a deterministic hand-authored vector layer in `src/core/arena-surface.ts`: grass clearings, rink lines, road lanes, gravel material, and beige dune/shell landmarks each have their own composition. The existing field sheets remain only as an asset-compatible fallback/reference; the readable 2D composition is drawn directly in code. No generated image or AI texture is shipped.

## Gameplay readability checklist

1. The playable boundary is visible at a glance.
2. Characters and moving objects contrast with the surface.
3. Static decoration never resembles a pickup or hazard.
4. Particle bursts are short-lived and localized.
5. HUD plates stay compact and do not cover the arena's main action.
6. The same visual rules hold at the 16:9 authored viewport and wider landscape ratios.
