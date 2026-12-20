# Sketchbelt — Spec

A browser app for sketching practice. Load a photo, block in its broad shapes as layers of flat-color polygons, then recreate them on paper and draw in the details.

## Purpose

- **Practice tool: the user does the seeing.** The app helps you make and view simplified shapes. It does not analyze the photo for you or check your work.
- Automated helpers (posterization, auto-segmentation, comparison overlays) are out of scope for now. They may be considered later.

## Photo input

- File picker (`accept="image/*"`); on phones this offers the camera and photo library.
- Drag-and-drop and paste on a laptop.
- Large images are scaled down to about 2048px on the long side.

## Layers (color groups)

- A layer is a **color group**: one flat fill color, any number of shapes.
- Color is set with an **eyedropper** on the photo and can be adjusted by hand. Adding a layer goes straight into picking its color from the photo (cancellable).
- No hard limit on the number of layers; the current count is shown.
- Layer operations: create, rename, delete, reorder, show/hide, per-layer opacity.
- Layers stack in list order: higher layers cover lower ones.

## Shape tools

All shapes are polygons with **straight edges only**. No snapping between shapes.

- **Polygon:** tap or click to place points; close by tapping the first point or pressing "Done" (no double-tap).
- **Freehand:** drag an outline; it is smoothed and simplified into a polygon.
- **Magic wand:**
  - Tap a spot; a flood fill spreads through similar colors up to a **tolerance** slider.
  - Compares colors on a **slightly blurred** copy of the photo (blur amount adjustable).
  - The region's outline is traced and simplified into a polygon; the **simplification** slider defaults to aggressive (few corners).
  - The result is an ordinary editable polygon on the active layer.
  - A magnetic lasso is a possible later addition, not in v1.
- **Point editing:** on the selected shape, with the Select tool. On a phone, a magnifier bubble appears while dragging a point.
  - Drag a corner to move it. Tap or drag the handle in the middle of an edge to add one (hidden on edges too short to fit it; zoom in).
  - Tap a corner to select it, then press "Remove corner" (Backspace/Delete or double-click on a laptop). A shape keeps at least 3 corners.

## Shape operations

- **Select:** tap a shape. Tapping a shape on another layer selects it and switches to that layer. Tapping empty space deselects. Where shapes overlap, the topmost visible one is selected.
- **Move:** drag the selected shape. It stops at the photo's edges.
- **Delete:** button, plus Backspace/Delete on a laptop.
- **Move to another layer.**
- Not included: duplicate, union/subtract, rotate, scale.

## Appearance

- Shapes are filled with their layer's color, at the layer's opacity.
- **Outlines** toggle (on by default): thin outlines on all shapes.
- The active layer's shapes always have a highlighted outline.
- Points are shown only on the selected shape.

## Viewing aids

1. Zoom and pan.
2. Photo opacity slider.
3. Shapes-only view: photo hidden, paper-colored background, outline toggle still applies.
4. Grayscale photo toggle.
5. Grid overlay, adjustable from 3×3 to 8×8.

## Input and layout

- **Input:** one finger or a mouse drag uses the current tool. Two fingers always pinch-zoom and pan. On a laptop, two-finger scroll (or the mouse wheel) pans, trackpad pinch or Cmd/Ctrl+scroll zooms, and space+drag pans. Drawing tools never pan.
- **Move view tool:** a hand tool where one finger or mouse drag pans, for when two fingers or space+drag are awkward.
- **Undo/redo:** always-visible buttons, plus Cmd/Ctrl+Z and Shift+Cmd/Ctrl+Z. Covers changes to shapes, points, and layers.
- **Phone (portrait):** full-screen canvas, slim bottom tool bar, and a bottom sheet for layers and settings.
- **Laptop / phone landscape:** tools on the left, canvas in the middle, layers panel on the right (compact on a phone).
- Large touch targets for points and handles.
- **Visual style:** dark neutral interface around the canvas, so it doesn't skew how you judge the photo's colors.

## Saving

- One current session (photo, layers, shapes, any unfinished polygon, view settings) is autosaved to IndexedDB. Zoom position and undo history are not saved.
- Reopening the app restores the session; "New" starts over.
- The storage design should be able to grow into a gallery of sessions later.
- No export.

## Tech stack

- Svelte + TypeScript, built with Vite into static files.
- A single HTML canvas for rendering the photo, shapes, grid, and handles.
- Image processing written by hand (blur, flood fill, outline tracing, polygon simplification). Moves to a Web Worker if it's slow on large photos. No OpenCV.
- Storage: IndexedDB via `idb-keyval`.
- Tests: Vitest, focused on geometry and wand code (flood fill, tracing, simplification, hit-testing).
- PWA (installable, works offline) via a Vite PWA plugin.
- Targets current Safari on iPhone, and current Chrome, Safari, and Firefox on a laptop.

## Hosting

- Public GitHub repository `rjv/sketchbelt`.
- A GitHub Actions workflow builds the site and deploys it to GitHub Pages on every push to `main`.
- All file paths are relative, so the app isn't tied to one host.
- Custom domain **sketch.rjv.dev**:
  - In Cloudflare DNS: `CNAME sketch → rjv.github.io`, DNS only (grey cloud), so GitHub can issue the certificate.
  - Set the repository's Pages custom domain to `sketch.rjv.dev` (via `gh`), then turn on "Enforce HTTPS".
- During development, `vite --host` makes the dev server reachable from a phone on the same Wi-Fi. The offline/installable version needs HTTPS, so it won't work in that setup.
