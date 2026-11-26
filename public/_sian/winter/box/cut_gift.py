"""bow_raw.png → bow.png (검은 배경·고리 안 구멍 투명), wrap_raw.png → wrap.png (생성 표식 없는 왼쪽 위 860×860)"""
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
a = np.asarray(Image.open(D + 'bow_raw.png').convert('RGB')).copy()
a[580:680, 1150:1260] = 0
H, W, _ = a.shape
dark = a.max(axis=2) < 40
bg = flood(dark, [(y, x) for x in range(W) for y in (0, H - 1)] + [(y, x) for y in range(H) for x in (0, W - 1)])
rest = dark & ~bg; done = np.zeros_like(rest)
for y, x in zip(*np.where(rest)):
    if done[y, x]: continue
    comp = flood(rest, [(y, x)]); done |= comp
    if comp.sum() > 600: bg |= comp
rgba = np.dstack([a, np.where(bg, 0, 255).astype(np.uint8)])
ys, xs = np.where(rgba[..., 3] > 0)
Image.fromarray(rgba[ys.min():ys.max() + 1, xs.min():xs.max() + 1]).save(D + 'bow.png')
Image.open(D + 'wrap_raw.png').convert('RGB').crop((0, 0, 860, 860)).resize((512, 512), Image.LANCZOS).save(D + 'wrap.png')
print('ok', xs.max() - xs.min(), ys.max() - ys.min())
