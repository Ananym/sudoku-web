"""Synthetic data for the scanner.

There are no real newspaper photos to train or test on, so everything is rendered:

  python tools/synth.py cells  OUT.bin  COUNT [--heldout]   single cells, for training the digit model
  python tools/synth.py pages  OUT_DIR  COUNT [--seed N] [--jpg]   whole fake photos with ground truth, for tests

Fonts come from the Windows font folder. A handful of families are held out of training so the
tests say something about typefaces the model has never seen.
"""
import io
import json
import math
import os
import random
import struct
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

FONT_DIR = r"C:\Windows\Fonts"

TRAIN_FONTS = """arial.ttf arialbd.ttf ariblk.ttf times.ttf timesbd.ttf georgia.ttf georgiab.ttf
verdana.ttf verdanab.ttf tahoma.ttf tahomabd.ttf trebuc.ttf trebucbd.ttf calibri.ttf calibrib.ttf
cambriab.ttf Candara.ttf Candarab.ttf corbel.ttf corbelb.ttf constan.ttf constanb.ttf cour.ttf
courbd.ttf consola.ttf consolab.ttf DejaVuSans.ttf DejaVuSans-Bold.ttf DejaVuSerif.ttf
DejaVuSerif-Bold.ttf LiberationSerif-Regular.ttf LiberationSerif-Bold.ttf framd.ttf GOTHIC.TTF
GOTHICB.TTF pala.ttf palab.ttf CENTURY.TTF BKANT.TTF segoeui.ttf segoeuib.ttf seguisb.ttf
NotoSans-Regular.ttf NotoSans-Bold.ttf Rubik-Regular.ttf Rubik-Bold.ttf bahnschrift.ttf impact.ttf
Caladea-Regular.ttf Caladea-Bold.ttf Carlito-Regular.ttf Carlito-Bold.ttf LinLibertine_R_G.ttf
LinLibertine_RB_G.ttf GenBasR.ttf GenBasB.ttf sylfaen.ttf micross.ttf lucon.ttf
LiberationSansNarrow-Regular.ttf LiberationSansNarrow-Bold.ttf DejaVuSansMono.ttf
LiberationMono-Regular.ttf calibril.ttf segoeuil.ttf DejaVuSans-ExtraLight.ttf""".split()

HELDOUT_FONTS = """NotoSerif-Regular.ttf NotoSerif-Bold.ttf LiberationSans-Regular.ttf
LiberationSans-Bold.ttf ANTQUAB.TTF DejaVuSansCondensed.ttf DejaVuSansCondensed-Bold.ttf
REFSAN.TTF GenBkBasR.ttf GenBkBasB.ttf LinBiolinum_R_G.ttf LinBiolinum_RB_G.ttf malgun.ttf
malgunbd.ttf ebrima.ttf ebrimabd.ttf DejaVuSerifCondensed.ttf""".split()

_font_cache = {}


def font(name, size):
    key = (name, size)
    if key not in _font_cache:
        _font_cache[key] = ImageFont.truetype(os.path.join(FONT_DIR, name), size)
    return _font_cache[key]


def available(names):
    return [n for n in names if os.path.exists(os.path.join(FONT_DIR, n))]


def draw_centred(draw, text, cx, cy, fnt, fill):
    """Draw text with the centre of its ink box at (cx, cy)."""
    l, t, r, b = draw.textbbox((0, 0), text, font=fnt)
    draw.text((cx - (l + r) / 2, cy - (t + b) / 2), text, font=fnt, fill=fill)


def font_for_height(name, text, height):
    """A font size at which `text` is about `height` pixels tall."""
    size = max(6, int(height * 1.4))
    f = font(name, size)
    l, t, r, b = f.getbbox(text)
    if b - t > 0:
        size = max(6, int(size * height / (b - t)))
    return font(name, size)


# ---------------------------------------------------------------------------------------------
# Single cells
# ---------------------------------------------------------------------------------------------

CELL = 56
SS = 3  # supersampling


def degrade(img, rng, blur_max=1.5, noise_max=9.0):
    """Blur, uneven light, sensor noise and JPEG damage, as a phone photo would add."""
    a = np.asarray(img, dtype=np.float32)
    h, w = a.shape[:2]
    # Uneven light.
    gx, gy = rng.uniform(-0.12, 0.12), rng.uniform(-0.12, 0.12)
    yy, xx = np.mgrid[0:h, 0:w]
    light = 1 + gx * (xx / w - 0.5) + gy * (yy / h - 0.5)
    a = a * (light[..., None] if a.ndim == 3 else light)
    img = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))
    img = img.filter(ImageFilter.GaussianBlur(rng.uniform(0.2, blur_max)))
    a = np.asarray(img, dtype=np.float32)
    a += np.random.normal(0, rng.uniform(0.5, noise_max), a.shape)
    img = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))
    if rng.random() < 0.6:
        buf = io.BytesIO()
        img.save(buf, "JPEG", quality=rng.randint(45, 92))
        img = Image.open(io.BytesIO(buf.getvalue())).convert(img.mode)
    return img


def make_cell(rng, fonts):
    """One straightened cell, 56x56 grey. Returns (image, label). Label 0 = not a digit."""
    S = CELL * SS
    paper = rng.uniform(140, 250)
    if rng.random() < 0.2:
        paper *= rng.uniform(0.7, 0.95)  # shaded cell
    ink = rng.uniform(5, min(110, paper * 0.5))
    img = Image.new("L", (S, S), int(paper))
    d = ImageDraw.Draw(img)

    # Grid lines on the four sides, not always where they should be.
    for side in range(4):
        t = rng.choice([1, 1, 2, 2, 3, 4, 6]) * SS * rng.uniform(0.6, 1.2)
        off = rng.uniform(-3.5, 3.5) * SS
        if side == 0:
            d.rectangle([0, off - t / 2, S, off + t / 2], fill=int(ink))
        elif side == 1:
            d.rectangle([0, S + off - t / 2, S, S + off + t / 2], fill=int(ink))
        elif side == 2:
            d.rectangle([off - t / 2, 0, off + t / 2, S], fill=int(ink))
        else:
            d.rectangle([S + off - t / 2, 0, S + off + t / 2, S], fill=int(ink))

    kind = rng.random()
    label = 0
    layer = Image.new("L", (S, S), 0)
    ld = ImageDraw.Draw(layer)
    if kind < 0.86:
        label = rng.randint(1, 9)
        name = rng.choice(fonts)
        height = rng.uniform(0.42, 0.74) * S
        f = font_for_height(name, str(label), int(height))
        cx = S / 2 + rng.uniform(-0.09, 0.09) * S
        cy = S / 2 + rng.uniform(-0.09, 0.09) * S
        draw_centred(ld, str(label), cx, cy, f, 255)
    elif kind < 0.93:
        # A letter or symbol.
        ch = rng.choice("ABCDEFGHJKLMNPQRSTUVWXYZabdefghkmnqrtuwxy?*+#=%&@")
        f = font_for_height(rng.choice(fonts), ch, int(rng.uniform(0.4, 0.7) * S))
        draw_centred(ld, ch, S / 2 + rng.uniform(-0.08, 0.08) * S, S / 2 + rng.uniform(-0.08, 0.08) * S, f, 255)
    else:
        # Scribble: a few pen strokes.
        for _ in range(rng.randint(1, 4)):
            pts = [(rng.uniform(0.2, 0.8) * S, rng.uniform(0.2, 0.8) * S) for _ in range(rng.randint(2, 4))]
            ld.line(pts, fill=255, width=int(rng.uniform(1.5, 5) * SS), joint="curve")
    layer = layer.rotate(rng.uniform(-5, 5), resample=Image.BICUBIC)
    if rng.random() < 0.3:
        sh = rng.uniform(-0.12, 0.12)
        layer = layer.transform((S, S), Image.AFFINE, (1, sh, -sh * S / 2, 0, 1, 0), resample=Image.BICUBIC)
    # Thin or fatten the strokes a little.
    r = rng.random()
    if r < 0.15:
        layer = layer.filter(ImageFilter.MinFilter(3))
    elif r < 0.3:
        layer = layer.filter(ImageFilter.MaxFilter(3))
    img.paste(int(ink * rng.uniform(0.8, 1.3)), mask=layer)

    img = img.resize((CELL, CELL), Image.LANCZOS)
    img = degrade(img, rng)
    return img, label


def cmd_cells(out, count, heldout, seed):
    rng = random.Random(seed)
    np.random.seed(seed)
    fonts = available(HELDOUT_FONTS if heldout else TRAIN_FONTS)
    print(f"{len(fonts)} fonts", file=sys.stderr)
    with open(out, "wb") as f:
        f.write(struct.pack("<II", count, CELL))
        for i in range(count):
            img, label = make_cell(rng, fonts)
            f.write(bytes([label]))
            f.write(img.tobytes())
            if i % 20000 == 0:
                print(i, file=sys.stderr)


# ---------------------------------------------------------------------------------------------
# Whole pages
# ---------------------------------------------------------------------------------------------

BOXES = [(r // 3) * 3 + c // 3 for r in range(9) for c in range(9)]
I_CELLS = [(1, 4), (3, 3), (3, 4), (4, 4), (5, 4), (6, 4), (7, 3), (7, 4), (7, 5)]


def connected(regions, k):
    cells = [i for i in range(81) if regions[i] == k]
    if not cells:
        return False
    seen = {cells[0]}
    stack = [cells[0]]
    while stack:
        i = stack.pop()
        r, c = divmod(i, 9)
        for rr, cc in ((r + 1, c), (r - 1, c), (r, c + 1), (r, c - 1)):
            j = rr * 9 + cc
            if 0 <= rr < 9 and 0 <= cc < 9 and regions[j] == k and j not in seen:
                seen.add(j)
                stack.append(j)
    return len(seen) == len(cells)


def neighbours(i):
    r, c = divmod(i, 9)
    return [rr * 9 + cc for rr, cc in ((r + 1, c), (r - 1, c), (r, c + 1), (r, c - 1)) if 0 <= rr < 9 and 0 <= cc < 9]


def random_jigsaw(rng):
    """Wiggly regions: start from boxes and keep swapping border cells between neighbours."""
    reg = list(BOXES)
    for _ in range(400):
        a = rng.randrange(81)
        others = [j for j in neighbours(a) if reg[j] != reg[a]]
        if not others:
            continue
        A, B = reg[a], reg[rng.choice(others)]
        reg[a] = B
        cands = [b for b in range(81) if reg[b] == B and b != a and any(reg[j] == A for j in neighbours(b))]
        if not cands:
            reg[a] = A
            continue
        b = rng.choice(cands)
        reg[b] = A
        if not (connected(reg, A) and connected(reg, B)):
            reg[a], reg[b] = A, B
    # Renumber in reading order.
    seen = {}
    return [seen.setdefault(r, len(seen)) for r in reg]


def perspective_coeffs(src, dst):
    """Coefficients for PIL's PERSPECTIVE transform mapping output (dst) points back to src."""
    rows = []
    for (x, y), (u, v) in zip(dst, src):
        rows.append([x, y, 1, 0, 0, 0, -u * x, -u * y])
        rows.append([0, 0, 0, x, y, 1, -v * x, -v * y])
    A = np.array(rows, dtype=np.float64)
    b = np.array([p for pt in src for p in pt], dtype=np.float64)
    return np.linalg.solve(A, b).tolist()


WORDS = """the of and to in is that for it as was with be by on not he this are or his from at which but
have an had they you were their one all we can her has there been if more when will would who so no
puzzle solution yesterday fill grid every row column box digit once only easy medium hard fiendish
across down clue number answer page weather sport news today letters crossword""".split()


def make_page(rng, variant, fonts_all):
    S = 2  # draw at double size, shrink at the end
    W = rng.randint(900, 1250)
    H = rng.randint(900, 1250)
    tint = (rng.uniform(0.96, 1), rng.uniform(0.94, 1), rng.uniform(0.86, 0.98))
    base = rng.uniform(190, 245)
    paper = tuple(int(base * t) for t in tint)
    ink_v = rng.randint(15, 70)
    ink = (ink_v, ink_v, ink_v + rng.randint(0, 8))
    img = Image.new("RGB", (W * S, H * S), paper)
    d = ImageDraw.Draw(img)

    g = int(min(W, H) * rng.uniform(0.5, 0.8))
    cell = g / 9
    gx = rng.uniform(0.06 * W, W - g - 0.06 * W)
    gy = rng.uniform(0.08 * H, H - g - 0.08 * H)

    # Surrounding print: columns of words and a heading, kept clear of the grid.
    body = font(rng.choice(fonts_all), int(rng.uniform(11, 16) * S))
    y = 10 * S
    while y < H * S:
        x = 10 * S
        while x < W * S:
            word = rng.choice(WORDS)
            wlen = d.textlength(word + " ", font=body)
            clear = 14 * S
            if not (gx * S - clear - wlen < x < (gx + g) * S + clear and gy * S - clear - body.size < y < (gy + g) * S + clear):
                if rng.random() < 0.93:
                    d.text((x, y), word, font=body, fill=ink)
            x += wlen
        y += int(body.size * rng.uniform(1.25, 1.5))
    if rng.random() < 0.7:
        head = font(rng.choice(fonts_all), int(rng.uniform(20, 30) * S))
        d.rectangle([gx * S, (gy - 44) * S, (gx + g) * S, (gy - 8) * S], fill=paper)
        d.text((gx * S, (gy - 42) * S), rng.choice(["SUDOKU", "Sudoku", "Jigsaw Sudoku", "iDoku", "Puzzle No 4821"]), font=head, fill=ink)
    # Sometimes a box rule round a nearby column, the sort of thing that could be mistaken for a grid.
    if rng.random() < 0.3:
        bx = rng.uniform(0, W - 150)
        d.rectangle([bx * S, 4 * S, (bx + 140) * S, max(8, (gy - 60)) * S], outline=ink, width=S)

    regions = list(BOXES)
    if variant == "jigsaw":
        regions = random_jigsaw(rng)

    thin = max(1.0, cell * rng.uniform(0.012, 0.03))
    thick = max(thin * 2.2, cell * rng.uniform(0.05, 0.09))
    frame = thick * rng.uniform(1.0, 1.4)

    def X(c):
        return (gx + c * cell) * S

    def Y(r):
        return (gy + r * cell) * S

    d.rectangle([X(0), Y(0), X(9), Y(9)], fill=paper)
    if variant == "idoku":
        k = rng.uniform(0.68, 0.9)
        if rng.random() < 0.5:
            shade = (int(paper[0] * min(1, k + 0.1)), int(paper[1] * k * 0.92), int(paper[2] * k * 0.92))  # pink
        else:
            shade = tuple(int(p * k) for p in paper)  # grey
        for r, c in I_CELLS:
            d.rectangle([X(c), Y(r), X(c + 1), Y(r + 1)], fill=shade)
    if variant == "jigsaw" and rng.random() < 0.3:
        # Some papers tint alternate regions.
        k = rng.uniform(0.86, 0.94)
        for i in range(81):
            if regions[i] % 2:
                r, c = divmod(i, 9)
                d.rectangle([X(c), Y(r), X(c + 1), Y(r + 1)], fill=tuple(int(p * k) for p in paper))

    def hline(r, c, width):
        d.rectangle([X(c) - width * S / 2, Y(r) - width * S / 2, X(c + 1) + width * S / 2, Y(r) + width * S / 2], fill=ink)

    def vline(r, c, width):
        d.rectangle([X(c) - width * S / 2, Y(r) - width * S / 2, X(c) + width * S / 2, Y(r + 1) + width * S / 2], fill=ink)

    for r in range(9):
        for c in range(9):
            if r > 0:
                hline(r, c, thick if regions[r * 9 + c] != regions[(r - 1) * 9 + c] else thin)
            if c > 0:
                vline(r, c, thick if regions[r * 9 + c] != regions[r * 9 + c - 1] else thin)
    for k in range(9):
        hline(0, k, frame)
        hline(9, k, frame)
        vline(k, 0, frame)
        vline(k, 9, frame)

    name = rng.choice(fonts_all)
    height = cell * rng.uniform(0.45, 0.68)
    givens = [0] * 81
    for i in rng.sample(range(81), rng.randint(22, 38)):
        givens[i] = rng.randint(1, 9)
        r, c = divmod(i, 9)
        f = font_for_height(name, str(givens[i]), int(height * S))
        draw_centred(d, str(givens[i]), X(c) + cell * S / 2 + rng.uniform(-0.03, 0.03) * cell * S, Y(r) + cell * S / 2 + rng.uniform(-0.03, 0.03) * cell * S, f, ink)

    img = img.resize((W, H), Image.LANCZOS)

    # Tilt and skew as a hand-held photo would. Track where the grid's corners end up.
    ang = math.radians(rng.uniform(-7, 7))
    cxp, cyp = W / 2, H / 2
    jitter = 0.05 * min(W, H)

    def place(x, y):
        dx, dy = x - cxp, y - cyp
        return (cxp + dx * math.cos(ang) - dy * math.sin(ang), cyp + dx * math.sin(ang) + dy * math.cos(ang))

    src = [(0, 0), (W, 0), (W, H), (0, H)]
    dst = [tuple(p + rng.uniform(-jitter, jitter) for p in place(*s)) for s in src]
    back = perspective_coeffs(src, dst)  # output -> input
    fwd = perspective_coeffs(dst, src)  # input -> output

    def apply(co, x, y):
        den = co[6] * x + co[7] * y + 1
        return ((co[0] * x + co[1] * y + co[2]) / den, (co[3] * x + co[4] * y + co[5]) / den)

    table = tuple(int(rng.uniform(40, 120)) for _ in range(3))
    img = img.transform((W, H), Image.PERSPECTIVE, back, resample=Image.BICUBIC, fillcolor=table)
    half = frame / 2
    corners = [apply(fwd, gx - half, gy - half), apply(fwd, gx + g + half, gy - half), apply(fwd, gx + g + half, gy + g + half), apply(fwd, gx - half, gy + g + half)]

    img = degrade(img, rng, blur_max=1.2, noise_max=6.0)
    truth = {"variant": variant, "givens": givens, "regions": regions, "corners": [list(c) for c in corners], "font": name}
    return img, truth


def cmd_pages(out_dir, count, seed, jpg):
    rng = random.Random(seed)
    np.random.seed(seed)
    os.makedirs(out_dir, exist_ok=True)
    fonts_all = available(TRAIN_FONTS) + available(HELDOUT_FONTS) * 3
    for i in range(count):
        variant = ["classic", "jigsaw", "idoku"][i % 3]
        img, truth = make_page(rng, variant, fonts_all)
        truth["heldout"] = truth["font"] in HELDOUT_FONTS
        stem = os.path.join(out_dir, f"{i:03d}-{variant}")
        if jpg:
            img.save(stem + ".jpg", quality=85)
        else:
            img.save(stem + ".png", optimize=True)
        with open(stem + ".json", "w") as f:
            json.dump(truth, f)
    print(f"wrote {count} pages to {out_dir}", file=sys.stderr)


if __name__ == "__main__":
    cmd = sys.argv[1]
    seed = int(sys.argv[sys.argv.index("--seed") + 1]) if "--seed" in sys.argv else 0
    if cmd == "cells":
        cmd_cells(sys.argv[2], int(sys.argv[3]), "--heldout" in sys.argv, seed)
    elif cmd == "pages":
        cmd_pages(sys.argv[2], int(sys.argv[3]), seed, "--jpg" in sys.argv)
    else:
        sys.exit(__doc__)
