# Helianthus — Interactive ASCII Sunflower

A responsive, max-detail animated ASCII art rendition of sunflowers (*Helianthus annuus*), built with zero build dependencies for instant deployment on Vercel.

## Features
- **Max-Detail Edge-Aware ASCII (`RWD`)**: Samples a crisp `360×270` botanical sunflower frame with Sobel gradient edge detection (`-`, `\`, `|`, `/`) and specialized tonal ramps for golden petals, Fibonacci seed discs, and green stems.
- **Botanical Motion**: Stem-anchored wind sway, petal/floret shimmer, sweeping wind gusts (`G`), and soft bokeh drift.
- **Interactive Modes**: **Breeze** (fluid wind wake), **Ripple** (trailing concentric waves), and **Lantern** (cursor spotlight), plus click/tap golden pollen bursts.
- **4 Color Palettes**: *Sunlit*, *Amber Noir*, *Phosphor*, and *Neon* (shortcuts `1`–`4`), plus plain-text ASCII copy (`C`) and Play/Pause (`Space`).

## Run Locally
Open `index.html` directly, or start a local server:
```bash
python -m http.server 8765
```

## Deploy to Vercel
```bash
npx vercel --prod
```
Or import the repository at [vercel.com/new](https://vercel.com/new) (Framework Preset: **Other**, no build command needed).
