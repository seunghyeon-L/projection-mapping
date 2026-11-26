"""chase_raw.png (제미나이, 크리스마스 고양이·쥐 — 할로윈 그림과 같은 자세) → 검은 배경을 투명하게 오려 cat_fly.png · mouse_run.png"""
from PIL import Image
import numpy as np, os
from collections import deque
D = os.path.dirname(os.path.abspath(__file__)) + '/'
def flood(ok, seeds):
    H, W = ok.shape; seen = np.zeros((H, W), bool); dq = deque()
    for y, x in seeds:
        if ok[y, x] and not seen[y, x]: seen[y, x] = True; dq.append((y, x))
    while dq:
        y, x = dq.popleft()
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            ny, nx = y + dy, x + dx
            if 0 <= ny < H and 0 <= nx < W and not seen[ny, nx] and ok[ny, nx]: seen[ny, nx] = True; dq.append((ny, nx))
    return seen
a = np.asarray(Image.open(D + 'chase_raw.png').convert('RGB')).copy()
H, W, _ = a.shape
a[600:700, 1210:1300] = 0                         # 생성 표식
dark = a.max(axis=2) < 40
bg = flood(dark, [(y, x) for x in range(W) for y in (0, H - 1)] + [(y, x) for y in range(H) for x in (0, W - 1)])
rest = dark & ~bg; done = np.zeros_like(rest)
for y, x in zip(*np.where(rest)):
    if done[y, x]: continue
    comp = flood(rest, [(y, x)]); done |= comp
    if comp.sum() > 400: bg |= comp
rgba = np.dstack([a, np.where(bg, 0, 255).astype(np.uint8)])
def save(x0, x1, name):
    sub = rgba[:, x0:x1]; ys, xs = np.where(sub[..., 3] > 0)
    box = sub[ys.min():ys.max() + 1, xs.min():xs.max() + 1]; pad = 8
    out = np.zeros((box.shape[0] + pad * 2, box.shape[1] + pad * 2, 4), np.uint8); out[pad:-pad, pad:-pad] = box
    Image.fromarray(out).save(D + name); print(name, out.shape[1], out.shape[0])
save(60, 700, 'cat_fly.png')
save(730, 1320, 'mouse_run.png')
