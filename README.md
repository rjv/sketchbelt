# Sketchbelt

A browser app for sketching practice: load a photo, block in its broad shapes as layers of flat-color polygons, then recreate them on paper and draw in the details.

Live at <https://sketch.rjv.dev>. See [docs/spec.md](docs/spec.md) for the full spec.

## Development

```sh
npm install
npm run dev      # dev server, also reachable from your phone on the same Wi-Fi
npm test         # unit tests (Vitest)
npm run check    # type-check
npm run build    # static build into dist/
```

Pushing to `main` builds and deploys to GitHub Pages via `.github/workflows/deploy.yml`.
