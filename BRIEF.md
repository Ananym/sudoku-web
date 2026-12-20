# Sudoku scanner: project brief

Draft 2, 2026-12-20 (updated after the first build; see "What changed in the build" at the end)

## What it is

A mobile-first web app that turns a photo of a printed sudoku (e.g. from a newspaper) into a playable puzzle on the phone. Everything runs on the device by default: no accounts, and no backend apart from an optional, token-gated vision fallback.

**Audience:** my parents, and realistically no one else. That means large touch targets, legible type, no jargon and nothing that needs explaining. It does not need analytics, onboarding or a public-product polish bar.

## Supported variants (v1)

A fixed list of three rule sets. There is no general constraint engine.

| Variant | Rules |
|---|---|
| Classic | 9×9; rows, columns and 3×3 boxes each contain 1–9 once |
| Jigsaw ("wiggly") | 9×9; rows, columns and nine irregular 9-cell regions each contain 1–9 once. Regions differ per puzzle |
| iDoku (the *i* paper) | Classic, plus a 28th region: a shaded "i" in the middle whose nine cells also contain 1–9 once |

The iDoku region, read from one published example, is (row, column, 1-indexed from top-left):

```
r2c5                 <- the dot (not connected to the rest)
r4c4 r4c5
r5c5
r6c5
r7c5
r8c4 r8c5 r8c6
```

This is assumed to be the same in every puzzle because it is the paper's logo. **To confirm against a few real cuttings.** If it holds, the scanner only has to detect that the shading is present, not work out its shape.

Internally, represent every variant as "81 cells + a list of 9-cell regions" so the checker, solver and renderer share one code path. Regions need not be connected (the "i" is not).

## Scanning

### Flow

1. Tap "Scan", which opens the native camera/photo picker (`<input type="file" accept="image/*" capture>`). No live camera view.
2. The app finds the grid and shows the photo with four corner handles on it. The user drags them if the detection is off.
3. The app reads the digits, the variant and (for jigsaw) the region boundaries.
4. A review screen shows the parsed puzzle next to the deskewed photo. Here the user can:
   - change, add or remove any given digit;
   - switch variant;
   - for jigsaw, repaint cells into regions.
5. Tap "Play".

The same review screen, started blank, doubles as manual puzzle entry.

### Pipeline (all on device)

- **Grid location and deskew:** classic computer vision (threshold, largest quadrilateral, perspective warp).
- **Digits:** printed digits only. A small CNN classifies each cell as empty or 1–9. Handwriting in a part-solved puzzle is out of scope; ideally it is treated as empty, otherwise the user fixes it in review.
- **Jigsaw boundaries:** measure line thickness on each of the 144 interior cell edges and classify as thick or thin. Accept only if the result is nine connected regions of nine cells; otherwise flag it for the user to repaint.
- **iDoku:** detect shading in the nine known cells.
- **Variant guess:** thick edges on the standard 3×3 lines means classic (or iDoku if shaded); anything else means jigsaw.

### Sanity check after parsing

Run a solver on the parsed puzzle and show the result as information, never as a block:

- **No solution:** "This doesn't look right, check the digits." This is the strongest sign of a misread.
- **Exactly one solution:** fine.
- **More than one:** a soft note only, since the puzzle may still be playable.

### Constraints and open technical choices

- Hosting is static (GitHub Pages), so models and libraries are static assets. Load the scanning code and model lazily, on first scan, and cache them with the service worker so later scans work offline.
- Keep the download small. OpenCV.js is roughly 8–10 MB and ONNX Runtime Web is several MB, which is a lot for a phone on mobile data. Spike in this order:
  1. hand-written image processing in TypeScript plus a tiny CNN run by plain TS code (weights of the order of 100 KB);
  2. a trimmed OpenCV.js build and/or ONNX Runtime Web if (1) is not accurate enough.
- The digit model is trained offline (synthetic printed digits rendered from newspaper-style fonts, with blur, skew, noise and print-through) and committed to the repo as a weights file.
- Keep the scanner behind one interface (`photo -> parsed puzzle + confidence`) so the approach can be swapped. A cloud vision model is the fallback of last resort and is not planned, because it would need a backend to protect a key.
- **No real test photos are available.** The digit model is trained, and the scanner is measured, on rendered fake photos only (	ools/synth.py). How it does on real newsprint is unknown until it is tried.

## Playing

- **Grid:** rendered in SVG, with region borders drawn from the region data, so wiggly borders and the "i" shading need no special cases.
- **Two entry modes**, with a clear toggle:
  - *Placed:* one definite digit in the cell.
  - *Provisional:* any number of small candidate digits in the cell. Choosing a digit toggles it.
- **Input, primary:** press a cell, a ring of 1–9 appears around the finger, drag to a digit and release. Releasing in the centre cancels.
- **Input, secondary:** tap a cell to select it, then tap a number pad below the grid. The pad also has erase.
- **Auto-clear** (setting, on by default): placing a digit removes that digit from provisional marks in the same row, column and region(s).
- **Undo:** multi-step. No redo needed, no timer, no hints, no same-digit highlighting in v1.
- **Givens** are visually distinct and cannot be edited during play. "Edit puzzle" goes back to the review screen.

### Checking

Nothing is checked while playing. A "Check" button runs a check on demand:

- A placed digit is marked wrong if no solution of the original puzzle has that digit in that cell. This works whether the puzzle has one solution or several.
- If the puzzle has no solution at all, say so and point to "Edit puzzle".
- Marks clear on the next edit.
- Filling the last cell correctly triggers the completion animation without pressing Check.

### Needs prototyping

The ring near the edges of the screen. Candidates to try on a real phone:

- clamp the ring inside the viewport and keep drag direction relative to where the finger went down;
- use a 3×3 block instead of a ring, offset so the finger does not cover it;
- flip the ring to a half-arc pointing away from the nearest edge.

Pick whichever my parents get right without being told how.

## Sharing

- "Share" produces a URL with the whole puzzle in the fragment (`#...`). Optionally it includes the current state: placed digits and provisional marks. Nothing is stored on a server.
- Opening a shared URL loads the puzzle and adds it to the local history.
- **Keep it short.** Bit-pack rather than use JSON or general compression:
  - a version/variant header;
  - givens as an 81-bit mask plus the digits, packed in base 9;
  - jigsaw regions as 144 edge bits (24 characters in base64url);
  - state as a second mask-plus-digits block, and 9 bits per cell that has provisional marks.
- Targets: about 35 characters for a classic or iDoku puzzle, about 60 for a jigsaw, and under about 250 with a full state.
- Use the Web Share API where available, with copy-to-clipboard as the fallback.

## History

- A list of puzzles on the device, each with a small grid thumbnail, variant, date and progress. Tap to resume.
- Progress saves automatically after every move.
- Stored in localStorage (puzzles are about 1 KB each, so IndexedDB was not needed). The original photo is not kept.
- Delete is per item.

## Look and feel

- Newspaper: paper-toned background, ink-black serif numerals, fine rules. Provisional digits look like pencil.
- A dark mode that follows the system setting.
- A little animation, used sparingly:
  - the scanned photo morphing into the clean grid (the showpiece);
  - a digit inking in when placed;
  - a ripple across a row, column or region when it is completed;
  - a completion flourish.
- Respect `prefers-reduced-motion`.
- The visual direction is open to experiment; try two or three treatments early.

## Platform

- **Phone first**, portrait. The grid fills the width and the controls sit within thumb reach.
- **Desktop** works without a redesign: wider layout, click to select, digit keys to enter, arrow keys to move, a key to toggle mode, Ctrl+Z to undo.
- **PWA:** installable and fully offline after first load (and after first scan for the scanning assets).
- **Hosting:** GitHub Pages, deployed by a GitHub Action on push to `main`.

## Stack

- SvelteKit with the static adapter, TypeScript, Vite.
- `vite-plugin-pwa` for the service worker and manifest.
- Vitest for the rules, solver, URL codec and scanner. Playwright is not set up; the screens were checked by hand in a browser.
- The solver and scanner run on the main thread: both take tens of milliseconds, so a web worker was not needed.
- Python (offline only) for training the digit model.

## Build order

1. **Play:** puzzle model, solver/checker, grid, both input methods, modes, undo, manual entry via the review screen. Usable on its own.
2. **Share and history:** URL codec, IndexedDB, PWA shell, GitHub Pages deploy.
3. **Scan, classic:** grid detection, corner adjustment, digit model, review screen.
4. **Scan, jigsaw and iDoku:** edge thickness, shading detection, region repainting.
5. **Polish:** animations, dark mode, desktop layout, input iteration with my parents.

## Out of scope for v1

Other variants (killer, X, minis), handwriting recognition, live camera overlay, hints, timer, accounts, sync, short links, any backend.

## What changed in the build

- **Scanning approach settled:** hand-written image processing in TypeScript plus a small convolutional network run in plain TypeScript. No OpenCV, no ML runtime. The scanner code is a few kilobytes and the model is about 128 KB.
- **Jigsaw regions** are found by joining cells across the lightest walls first, capped at nine cells per group, instead of classifying each wall as thick or thin. This needs no threshold.
- **Edge behaviour of the drag ring:** the ring is centred on the finger but pushed inwards near a screen edge, and the digit is chosen by direction of travel only, with a dot showing the finger's movement. The other two candidates were not built.
- **Share links** came out at 29 characters for classic and iDoku and about 51 for jigsaw, without progress.
- **Vision fallback added:** an optional Cloudflare Worker (`worker/`) sends the straightened photo to Claude when the on-device reading looks doubtful. It is gated by an access token delivered once in a `#k=` link and stored on the device, so it is not open to the public. See the README.
- **Hosting:** custom domain `sudoku.thestope.com`, so the site is served from the root and needs no base path.

## Open items

- Try it on real newspaper photos, from the i paper in particular, and see what breaks.
- Confirm the "i" cells against a real cutting. (The one published example solves uniquely with these cells and has many solutions without them, which is good evidence but still one puzzle.)
- Have my parents try the drag input and see whether it needs explaining.