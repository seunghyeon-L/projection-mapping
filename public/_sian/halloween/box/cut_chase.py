"""chase_1.png (제미나이) → 검은 배경을 투명하게 오려 고양이·쥐 두 장으로. 고양이 위쪽에 하나 더 그려진 꼬리는 지운다."""
from PIL import Image
import numpy as np
from collections import deque
import os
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

a = np.asarray(Image.open(D + 'chase_1.png').convert('RGB')).copy()
H, W, _ = a.shape
a[600:700, 1210:1300] = 0                         # 생성 표식 지움
# 고양이의 두 번째 꼬리(왼쪽 위 말린 것) 지움
yy, xx = np.mgrid[0:H, 0:W]
a[(xx > 255) & (xx < 392) & (yy > 80) & (yy < 182) & ~((xx > 380) & (yy > 150))] = 0
dark = a.max(axis=2) < 40
bg = flood(dark, [(y, x) for x in range(W) for y in (0, H - 1)] + [(y, x) for y in range(H) for x in (0, W - 1)])
# 바깥과 이어지지 않은 검은 구멍(꼬리 고리 안 등)도 크면 투명
rest = dark & ~bg; done = np.zeros_like(rest)
for y, x in zip(*np.where(rest)):
    if done[y, x]: continue
    comp = flood(rest, [(y, x)]); done |= comp
    if comp.sum() > 400: bg |= comp
alpha = np.where(bg, 0, 255).astype(np.uint8)
rgba = np.dstack([a, alpha])

def save(x0, x1, name):
    sub = rgba[:, x0:x1]
    ys, xs = np.where(sub[..., 3] > 0)
    # 작은 부스러기 무시하고 실제 그림 범위
    box = sub[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
    pad = 8
    out = np.zeros((box.shape[0] + pad * 2, box.shape[1] + pad * 2, 4), np.uint8); out[pad:-pad, pad:-pad] = box
    Image.fromarray(out).save(D + name); print(name, out.shape[1], out.shape[0])

save(100, 720, 'cat_fly.png')
save(740, 1300, 'mouse_run.png')
# 남은 꼬리 끄트머리 (망토 왼쪽 위 주황 조각)
c = np.asarray(Image.open(D + 'cat_fly.png')).copy()
reg = c[100:175, 130:215]
reg[(reg[..., 0] > 150) | ((reg[..., 3] > 0) & (reg[..., :3].max(axis=2) < 90) & False)] = 0
o = reg[..., 0] > 150
Image.fromarray(c).save(D + 'cat_fly.png')
# 꼬리 외곽선 찌꺼기: 망토 윗선보다 위쪽 조각
c = np.asarray(Image.open(D + 'cat_fly.png')).copy()
yy, xx = np.mgrid[0:c.shape[0], 0:c.shape[1]]
c[(xx > 135) & (xx < 205) & (yy > 100) & (yy < 147 - (xx - 145) * 0.3 - 4)] = 0
Image.fromarray(c).save(D + 'cat_fly.png')
