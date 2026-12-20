# TODO

Working list for the first build. See `BRIEF.md` for what and why.

## App

- [x] Scaffold (SvelteKit 3, static adapter, TypeScript, Vitest)
- [x] Puzzle model, solver, checker (`src/lib/puzzle.ts`, `solver.ts`) with tests
- [x] Share-link codec (`src/lib/codec.ts`) with tests
- [x] History store (localStorage) and hash router
- [x] Grid, board with drag ring, number pad
- [x] Play screen (pen/pencil, undo, check, solved stamp, share, menu)
- [x] Edit/review screen (digits, variant, region painting, photo compare)
- [x] Home screen (masthead, scan buttons, history)
- [x] Page shell, shared-link import, toast
- [x] First run in a desktop browser, plus a 375x667 frame for phone layout

## Scanner

- [x] Image toolkit (`src/lib/scan/image.ts`)
- [x] Grid detection (`detect.ts`)
- [x] Straighten + read digits, borders, shading (`parse.ts`)
- [x] Digit model: synthetic training set, train, export weights (`tools/train_digits.py`)
- [x] Digit model inference in TypeScript (`digits.ts`)
- [x] Synthetic test photos (`tools/synth.py pages`) and scanner tests
- [x] Scan screen (corner handles) and session glue
- [x] Tried the one real example image (Clarity Media iDoku): read correctly as iDoku, unique solution

## Shipping

- [x] Service worker + manifest + icons (installable, offline)
- [x] `static/CNAME` for sudoku.thestope.com
- [x] GitHub Actions workflow for Pages
- [x] `git init`, commit, push to https://github.com/Ananym/sudoku-web.git
- [x] GitHub Pages: source = Actions, custom domain, enforce HTTPS
- [x] Cloudflare DNS: CNAME sudoku -> ananym.github.io (DNS only)
- [ ] Confirm https://sudoku.thestope.com loads with a valid certificate
- [x] Update `BRIEF.md` with what changed during the build; write README

## Vision fallback (Cloudflare Worker)

- [x] Worker code (`worker/`), type-checked against the Anthropic SDK
- [x] App side: `#k=` set-up link, automatic second opinion on doubtful scans, manual button on the review screen
- [ ] Set the two secrets and deploy (needs the Anthropic API key, so this is for Sam: see README)
- [ ] First real call: not yet exercised end to end, since it needs the key

## Known gaps

- No real newspaper photos to test against. On 90 rendered fake photos the scanner finds and reads every one, but those are easier than real newsprint (no creases, show-through, curved pages, handwriting or coloured tints other than the "i").
- Not yet tried on an actual phone: camera capture, the drag ring under a thumb, install-to-home-screen.
- The solved stamp, ring and scan-reveal animations were only seen in passing in screenshots.
- Grid detection assumes the puzzle is roughly upright (within about 30 degrees) and that its frame is unbroken.
- A part-solved puzzle with handwritten digits will have them read as printed digits or flagged; they need rubbing out on the review screen.