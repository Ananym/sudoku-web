"""Train the printed-digit recogniser and write static/digits.bin.

  python tools/synth.py cells tools/.cache/train_cells.bin 240000
  python tools/synth.py cells tools/.cache/val_cells.bin 30000 --heldout
  npx tsx tools/patches.ts tools/.cache/train_cells.bin tools/.cache/train.bin
  npx tsx tools/patches.ts tools/.cache/val_cells.bin tools/.cache/val.bin
  python tools/train_digits.py

The layer sizes must match src/lib/scan/digits.ts.
"""
import os
import struct
import sys

import numpy as np
import torch
import torch.nn as nn
import torch.nn.functional as F

C1, C2, HIDDEN, CLASSES = 12, 24, 48, 10


class Net(nn.Module):
    def __init__(self):
        super().__init__()
        self.c1 = nn.Conv2d(1, C1, 3)
        self.c2 = nn.Conv2d(C1, C2, 3)
        self.f1 = nn.Linear(C2 * 5 * 5, HIDDEN)
        self.f2 = nn.Linear(HIDDEN, CLASSES)
        self.drop = nn.Dropout(0.25)

    def forward(self, x):
        x = F.max_pool2d(F.relu(self.c1(x)), 2)
        x = F.max_pool2d(F.relu(self.c2(x)), 2)
        x = self.drop(x.flatten(1))
        return self.f2(self.drop(F.relu(self.f1(x))))


def load(path):
    raw = open(path, "rb").read()
    n = struct.unpack("<I", raw[:4])[0]
    a = np.frombuffer(raw, dtype=np.uint8, offset=4).reshape(n, 785)
    return torch.tensor(a[:, 1:].reshape(n, 1, 28, 28).astype(np.float32) / 255), torch.tensor(a[:, 0].astype(np.int64))


def main():
    torch.manual_seed(0)
    dev = "cuda" if torch.cuda.is_available() else "cpu"
    cache = os.environ.get("SUDOKU_CACHE", "tools/.cache")
    xt, yt = load(os.path.join(cache, "train.bin"))
    xv, yv = load(os.path.join(cache, "val.bin"))
    print(f"train {len(xt)}  held-out val {len(xv)}  on {dev}")
    xt, yt, xv, yv = xt.to(dev), yt.to(dev), xv.to(dev), yv.to(dev)
    net = Net().to(dev)
    epochs = 30
    opt = torch.optim.AdamW(net.parameters(), lr=2e-3, weight_decay=1e-4)
    sched = torch.optim.lr_scheduler.OneCycleLR(opt, max_lr=4e-3, total_steps=epochs * (len(xt) // 256 + 1))
    for ep in range(epochs):
        net.train()
        perm = torch.randperm(len(xt), device=dev)
        for i in range(0, len(xt), 256):
            idx = perm[i : i + 256]
            x = xt[idx]
            # Nudge by a pixel either way so the model isn't fussy about centring.
            dx, dy = np.random.randint(-1, 2), np.random.randint(-1, 2)
            x = torch.roll(x, (dy, dx), (2, 3))
            loss = F.cross_entropy(net(x), yt[idx], label_smoothing=0.05)
            opt.zero_grad()
            loss.backward()
            opt.step()
            sched.step()
        net.eval()
        with torch.no_grad():
            pred = torch.cat([net(xv[i : i + 4096]).argmax(1) for i in range(0, len(xv), 4096)])
            acc = (pred == yv).float().mean().item()
            dig = yv > 0
            dacc = (pred[dig] == yv[dig]).float().mean().item()
        print(f"epoch {ep + 1:2d}  loss {loss.item():.3f}  val all {acc:.4f}  val digits {dacc:.4f}")

    with torch.no_grad():
        conf = torch.zeros(CLASSES, CLASSES, dtype=torch.long)
        for t, p in zip(yv.cpu(), pred.cpu()):
            conf[t, p] += 1
    print("confusion (rows = truth, cols = predicted; 0 = not a digit)")
    print(conf.numpy())

    sd = net.state_dict()
    parts = [sd[k].detach().cpu().numpy().astype("<f4").ravel() for k in ["c1.weight", "c1.bias", "c2.weight", "c2.bias", "f1.weight", "f1.bias", "f2.weight", "f2.bias"]]
    blob = np.concatenate(parts)
    out = sys.argv[1] if len(sys.argv) > 1 else "static/digits.bin"
    blob.tofile(out)
    print(f"wrote {out}: {blob.size} weights, {blob.nbytes / 1024:.0f} KB")


if __name__ == "__main__":
    main()
