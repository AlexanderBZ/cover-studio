# AGENTS.md — X Article Cover Generator

Guidelines for coding agents working in `cover-studio`.

## Project Overview

A deterministic **5:2 (`1630×652` / `3260×1304`) X Article Cover Generator** built with React (`create-react-app`). Every cover is rendered as a resolution-independent SVG driven by a seeded PRNG (`mulberry32`), ensuring any cover can be reproduced pixel-identically from its JSON recipe and seed.

### Key Files
- `src/templates/coverTemplates.js` — Single source of truth for all templates (`TEMPLATES`), categories (`minimal` | `fun`), color palettes (`BLOB_PALETTES`), and `DEFAULT_CONFIG`.
- `src/components/CoverCanvas.js` — Pure deterministic SVG renderer, safe-zone typography auto-wrap/auto-fit engine, and per-template vector renderers.
- `src/utils/prng.js` — Deterministic PRNG (`mulberry32`, `hashString`, `randRange`, `randInt`, `pick`, `chance`).
- `src/utils/exportCover.js` — Client-side vector SVG and 1× (`1630×652`) / 2× (`3260×1304`) PNG export.
- `src/App.js` & `src/App.css` — Studio shell (`Canvas` 1-Up, `Variations (6)` 6-Up grid, unified `Styles` strip, `Pinned Covers` tray, collapsible `Customize` drawer, and `Export ▾` popover).

---

## Commands

```bash
# Run locally (use PORT=3030 if 3000 is occupied)
PORT=3030 npm start

# Run full test suite (non-interactive)
CI=true npm test

# Verify zero-warning production build
npm run build
```

Always run `CI=true npm test && npm run build` before finishing any change.

---

## Core Engineering Invariants

### 1. Strict Determinism
- **Never** call `Math.random()`, `Date.now()`, or `performance.now()` inside `CoverCanvas.js` or any template renderer.
- **Always** pass `rng` as the first argument to PRNG helpers: `randRange(rng, min, max)`, `randInt(rng, min, max)`, `pick(rng, arr)`, `chance(rng, p)`.
- Same `config` + `seed` must always produce byte-identical SVG output (enforced by `CoverCanvas.test.js`).

### 2. 5:2 Canvas & Safe-Zone Typography
- The SVG viewBox is strictly `0 0 1630 652` (`CANVAS_WIDTH × CANVAS_HEIGHT`).
- Never set `height="auto"` as an SVG attribute; use CSS `style={{ width: '100%', height: 'auto' }}` to avoid browser console errors.
- Every template must have a safe zone entry in `getSafeZones(template)` so `layoutTypography()` auto-wraps and auto-fits long multi-line titles without colliding with perimeter geometry or HUD elements.

### 3. Surface & Contrast Truthfulness
- All templates must render legibly on both dark (`#000000`) and light (`#FFFFFF`) backgrounds.
- For fun/character templates using `BLOB_PALETTES`, always resolve colors via `getActivePalette(config)` so `monochrome` automatically switches to dark inks on light surfaces.

### 4. Product & UI Craft ("The Swan Principle")
- Keep the default workspace serene: primary editing (inline Title input, Seed stepper/history, `Variations (6)`, `Styles` strip) stays attached to the 5:2 canvas and visible above the fold even at `900×700` split-screen.
- Avoid duplicating surfaces (do not create separate preset lists that duplicate `TEMPLATES`).
- Keep secondary controls tucked inside the collapsible `Customize` drawer (`Pieces` / `Type` / `Surface` tabs).
- Every icon-only or action button must have a descriptive `title` tooltip, and validation errors (such as invalid JSON in Paste Recipe) must render inline where the user acted.

---

## Checklist: Adding a New Template

1. Add the template metadata object to `TEMPLATES` in `src/templates/coverTemplates.js` with `id`, `name`, `fullName`, `category` (`'minimal'` or `'fun'`), `description`, `sampleTitle`, and `sampleOverrides`.
2. If `category === 'fun'`, add its `id` to `FUN_TEMPLATE_IDS` so it inherits palette & element-count controls in `Customize → Pieces`.
3. Implement `render<TemplateName>(config, rng)` in `src/components/CoverCanvas.js`, wire it into the `switch (config.template)` statement, and add its safe zone bounds in `getSafeZones(template)`.
4. Run `CI=true npm test && npm run build` — `CoverCanvas.test.js` automatically smoke-tests every entry in `TEMPLATES` across both dark and light surfaces.
