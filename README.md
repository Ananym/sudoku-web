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

## Optional: second opinion from Claude

The app reads photos on the phone. As a fallback, `worker/` is a small Cloudflare Worker that sends the straightened photo to Claude (`claude-opus-5-5`) and returns the grid. It exists only to keep the Anthropic API key off the phone, and it is off by default.

How it is gated:

- The worker only answers requests carrying a shared access token.
- A device gets the token once, from a set-up link: `https://sudoku.thestope.com/#k=<token>`. The app stores it in that browser and removes it from the address bar. The part after `#` is never sent to any server.
- With the token present, the app asks for a second opinion automatically when its own reading looks doubtful (unsure digits, clashing digits, no solution or more than one, unreadable shapes), and shows a "Get a second opinion" button on the review screen. Squares where the two readings differ are underlined.
- Without the token, none of this appears and nothing is sent anywhere.

Deploying it (once):

```
cd worker
npm install
npx wrangler deploy
npx wrangler secret put ANTHROPIC_API_KEY    # paste your Anthropic API key
npx wrangler secret put ACCESS_TOKEN         # paste a long random string of your choosing
```

This serves the worker at `https://sudoku-api.thestope.com` (its own hostname; it does not touch any other worker on the domain). Then open `https://sudoku.thestope.com/#k=<the same ACCESS_TOKEN>` once on each device that should have the helper. To cut everyone off, change `ACCESS_TOKEN`.

Notes:

- An installed home-screen app on iOS has separate storage from Safari, so open the set-up link, then install, or open the link again inside the installed app.
- Anyone who has the token can spend API credit, so share the link only with people you trust. There is no per-day cap in the worker.
- Refusal fallbacks are enabled on the API call (`fallbacks: "default"`), so a declined request is retried on another model inside the same call.

### Saving puzzles online

The same token also unlocks a small online shelf, for photographing a puzzle on a phone and carrying on at a computer. In a puzzle, Menu has "Save online, with my progress"; the front page has "Puzzles saved online", which lists them with a picture, type, save time and id. Opening one copies it to that device (replacing that device's copy of the same puzzle, if it has one). Saving is manual each time: progress is not synced automatically. Puzzles are kept in a Cloudflare KV namespace bound to the worker as `PUZZLES`, capped at 300.

