"""santa_raw.png (제미나이 산타 시트 5칸) → 검은 배경 투명하게 오려 santa_pop / santa_sneak(왼쪽을 봄) / santa_down / santa_give(오른쪽을 봄) / present .png"""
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
a = np.asarray(Image.open(D + 'santa_raw.png').convert('RGB')).copy()
a[610:700, 1210:1300] = 0
H, W, _ = a.shape
dark = a.max(axis=2) < 40
bg = flood(dark, [(y, x) for x in range(W) for y in (0, H - 1)] + [(y, x) for y in range(H) for x in (0, W - 1)])
rest = dark & ~bg; done = np.zeros_like(rest)
for y, x in zip(*np.where(rest)):
    if done[y, x]: continue
    comp = flood(rest, [(y, x)]); done |= comp
    if comp.sum() > 500: bg |= comp
rgba = np.dstack([a, np.where(bg, 0, 255).astype(np.uint8)])
for (x0, x1), name in zip([(15, 390), (395, 640), (645, 920), (930, 1180), (1190, 1350)], ['santa_pop', 'santa_sneak', 'santa_down', 'santa_give', 'present']):
    sub = rgba[:, x0:x1]; ys, xs = np.where(sub[..., 3] > 0)
    box = sub[ys.min():ys.max() + 1, xs.min():xs.max() + 1]; pad = 6
    out = np.zeros((box.shape[0] + 2 * pad, box.shape[1] + 2 * pad, 4), np.uint8); out[pad:-pad, pad:-pad] = box
    Image.fromarray(out).save(D + name + '.png'); print(name, out.shape[1], out.shape[0])
