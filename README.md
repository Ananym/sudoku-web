# The Puzzle Page

A phone-first web app: photograph a sudoku in the newspaper, check the scan, play it. Runs entirely in the browser, with no server and no accounts.

Live at https://sudoku.thestope.com

Supports classic, jigsaw ("wiggly") and the i paper's iDoku. See `BRIEF.md` for the design and `TODO.md` for what is and isn't done.

## Running it

```
npm install
npm run dev        # local dev server
npm test           # unit tests + scanner test on the sample photos
npm run check      # type check
npm run build      # static site into build/
```

Pushing to `main` deploys to GitHub Pages (`.github/workflows/deploy.yml`).

## Layout

| Path | What |
|---|---|
| `src/lib/puzzle.ts` | Puzzle model: variants, regions, the iDoku "i" cells |
| `src/lib/solver.ts` | Solver, solution counting, the Check button's logic |
| `src/lib/codec.ts` | Share-link encoding (mixed-radix packing into base64url) |
| `src/lib/store.svelte.ts` | History and settings in localStorage |
| `src/lib/components/` | Grid (SVG), Board (drag-to-enter ring), number pad |
| `src/lib/views/` | Home, Scan (corner adjust), Edit (review), Play |
| `src/lib/scan/` | The scanner: grid detection, straightening, digit and border reading |
| `src/service-worker.ts` | Offline cache |
| `static/digits.bin` | Weights of the digit recogniser (about 128 KB) |
| `tools/` | Synthetic data generator and digit-model training (Python) |

## The scanner

1. `detect.ts` finds the largest grid-like connected shape and its four corners.
2. `parse.ts` straightens it, locates the ten lines each way, cuts out each cell, and:
   - reads printed digits with a small convolutional network (`digits.ts`, run in plain TypeScript);
   - measures how heavy each of the 144 inner walls is and grows regions across the lightest walls first, which gives the jigsaw shapes;
   - checks whether the nine "i" cells are shaded.
3. The user confirms or fixes the result on the Edit screen.

### Retraining the digit model

There are no real newspaper photos in this repo. The model is trained on rendered digits in fonts installed on the training machine (Windows fonts, see `tools/synth.py`), with blur, noise, skew and stray grid lines added. Training cells are passed through the app's own cell-cutting code so the model sees what the app will feed it.

```
python tools/synth.py cells CACHE/train_cells.bin 200000 --seed 1
python tools/synth.py cells CACHE/val_cells.bin 30000 --heldout --seed 7
npx tsx tools/patches.ts CACHE/train_cells.bin CACHE/train.bin
npx tsx tools/patches.ts CACHE/val_cells.bin CACHE/val.bin
$env:SUDOKU_CACHE = 'CACHE'; python tools/train_digits.py     # writes static/digits.bin
```

Needs Python with `torch`, `numpy` and `pillow`. Put `CACHE` somewhere outside any synced folder; the files are large.

### Measuring it

```
python tools/synth.py pages SOME_DIR 90 --seed 3
$env:SCAN_FIXTURES = 'SOME_DIR'; npx vitest run tests/scan.test.ts
```

This prints how many fake photos were located and read correctly. Real photos will be harder; if you collect some, they are the thing to test against.
