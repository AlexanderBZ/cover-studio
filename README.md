# Cover Studio

A deterministic **5:2 (`1630×652` / `3260×1304`) X Article Cover Generator** built with React and pure SVG. Every cover is driven by a seeded PRNG (`mulberry32`), so any design can be reproduced pixel-identically from its seed and JSON recipe.

**Live App:** [cover-studio-liard.vercel.app](https://cover-studio-liard.vercel.app)

---

## Features

- **22 Deterministic Styles** — 14 minimal architectural templates and 8 playful/stylized templates, all rendered as crisp, resolution-independent SVGs.
- **Painted ASCII Art** — Soft-blurred underpainting topped with a luminance-mapped, color-tuned monospace ASCII grid. Includes 4 procedural impressionist scenes (*Meadow*, *Sky*, *Sunset*, *Nocturne*) plus **custom image upload** to stylize any painting or photo.
- **Seeded Determinism & 6-Up Variations** — Step through seeds, undo seed history, hash your article title into a repeatable seed, or compare 6 deterministic variations side-by-side.
- **Safe-Zone Typography** — Automatic multi-line wrapping and font-size fitting so long headlines stay legible and never collide with template geometry.
- **Dark & Light Surfaces** — Presets for *Pitch Black*, *Carbon*, and *Inverted Light*, plus custom hex pickers with contrast-aware palettes.
- **Pin & Compare** — Pin favorite seeds to a comparison tray and restore any cover with one click.
- **Instant Client-Side Export** — Download **2× Retina PNG (`3260×1304`)**, **1× PNG (`1630×652`)**, **Vector SVG**, or copy/paste a reproducible **JSON recipe**.

---

## Styles

| Category | Templates |
| --- | --- |
| **Minimal (14)** | Timeline Clipping, Orbital Circles, Node Graph, Orbital Ellipses, Circle Crosshairs, Circuit Branches, Wireframe Cards, Live Studio, Dot Grid, Spectrum Ruler, Minimal Aperture, Swiss Editorial Grid, Minimal Waveform, Isometric Blueprint |
| **Fun & Stylized (8)** | Playful Blobs, Playful Stickers, 8-Bit Arcade Critters, Bauhaus Pop, Curious Characters, Playful Stamps, Kinetic Squiggles, **Painted ASCII Art** |

---

## Quick Start

### Prerequisites

- Node.js 18+ and npm

### Installation & Local Development

```bash
git clone https://github.com/AlexanderBZ/cover-studio.git
cd cover-studio
npm install
npm start
```

Open [http://localhost:3000](http://localhost:3000) in your browser (or run `PORT=3030 npm start` if port 3000 is in use).

### Available Scripts

| Command | Description |
| --- | --- |
| `npm start` | Runs the development server with hot reload |
| `CI=true npm test` | Runs the Jest & React Testing Library test suite (including determinism & dark/light smoke tests for every template) |
| `npm run build` | Creates an optimized production build in `build/` |

---

## Project Structure

```text
cover-studio/
├── public/                     # Static assets, favicon, manifest
├── src/
│   ├── components/
│   │   ├── CoverCanvas.js      # Pure deterministic SVG renderer & typography engine
│   │   └── CoverCanvas.test.js # Determinism, safe-zone & template smoke tests
│   ├── templates/
│   │   └── coverTemplates.js   # Single source of truth for templates, palettes & defaults
│   ├── utils/
│   │   ├── asciiArt.js         # Procedural impressionist scenes & image-to-ASCII sampler
│   │   ├── exportCover.js      # Client-side SVG & 1×/2× PNG exporter
│   │   ├── prng.js             # Seeded mulberry32 PRNG & hashing helpers
│   │   └── prng.test.js        # PRNG determinism tests
│   ├── App.js                  # Studio shell (1-Up, 6-Up, Styles strip, Customize drawer)
│   └── App.css                 # Studio styling
└── AGENTS.md                   # Engineering invariants & checklist for adding styles
```

---

## Adding a New Style

1. Add the template metadata object to `TEMPLATES` in `src/templates/coverTemplates.js`.
2. Implement `render<TemplateName>(config, rng)` in `src/components/CoverCanvas.js` using only the passed `rng` (never `Math.random()` or `Date.now()`).
3. Register its safe-zone bounds in `getSafeZones(template)` and wire it into the template `switch`.
4. Run `CI=true npm test && npm run build` — `CoverCanvas.test.js` automatically smoke-tests every template on both dark and light surfaces.

---

## Tech Stack

- **React** (Create React App)
- **Pure SVG** + seeded `mulberry32` PRNG
- **HTML5 Canvas** (client-side 1×/2× PNG export & image-to-ASCII sampling)
- **Vercel** (automatic Git deployments on push to `main`)
