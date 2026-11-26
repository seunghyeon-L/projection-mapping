"""나선 기둥용 스프라이트 오리기 (제미나이 원본 → 검은 배경 투명, 칸별로 잘라 저장).
  할로윈: sp_hw_spirits_raw.png → spiral_ghost_0..2 · spiral_bat_0..2,  sp_hw_eye_raw.png → eye_white · eye_iris
  크리스마스: ../../winter/box/sp_xm_bits_raw.png → spiral_bell_0..2 · spiral_gift_0..2,  ../../winter/ball_peppermint_raw.png → mint.png"""
from PIL import Image
import numpy as np
from collections import deque
import os
D = os.path.dirname(os.path.abspath(__file__)) + '/'
X = D + '../../winter/box/'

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

def cutout(path, mark=None):
    a = np.asarray(Image.open(path).convert('RGB')).astype(np.int16)
    H, W, _ = a.shape
    if mark:                                     # 생성 표식(회색 반짝이) 지움: 채도 낮은 중간 밝기만 검정으로
        x0, y0, x1, y1 = mark
        sub = a[y0:y1, x0:x1]
        mx, mn = sub.max(axis=2), sub.min(axis=2)
        g = (mx - mn < 25) & (mx > 35) & (mx < 215)
        sub[g] = 0
    dark = a.max(axis=2) < 34
    bg = flood(dark, [(y, x) for x in range(W) for y in (0, H - 1)] + [(y, x) for y in range(H) for x in (0, W - 1)])
    alpha = np.where(bg, 0, 255).astype(np.uint8)
    return np.dstack([np.clip(a, 0, 255).astype(np.uint8), alpha])

def save(rgba, box, name):
    x0, y0, x1, y1 = box
    sub = rgba[y0:y1, x0:x1].copy()
    on = sub[..., 3] > 0; done = np.zeros_like(on)
    for y, x in zip(*np.where(on)):              # 작은 부스러기(표식 잔여 등) 지움
        if done[y, x]: continue
        comp = flood(on, [(y, x)]); done |= comp
        if comp.sum() < 150: sub[comp, 3] = 0
    ys, xs = np.where(sub[..., 3] > 0)
    out = sub[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
    Image.fromarray(out).save(name, optimize=True)
    print(os.path.basename(name), out.shape[1], out.shape[0])

def grid(rgba, names, cols=3, rows=2):
    H, W = rgba.shape[:2]
    for k, n in enumerate(names):
        c, r = k % cols, k // cols
        save(rgba, (W * c // cols, H * r // rows, W * (c + 1) // cols, H * (r + 1) // rows), n)

grid(cutout(D + 'sp_hw_spirits_raw.png', (1225, 620, 1290, 680)), [D + f'spiral_ghost_{k}.png' for k in range(3)] + [D + f'spiral_bat_{k}.png' for k in range(3)])
eye = cutout(D + 'sp_hw_eye_raw.png', (870, 870, 940, 940))
save(eye, (0, 0, 540, 1024), D + 'eye_white.png'); save(eye, (540, 0, 1024, 1024), D + 'eye_iris.png')
grid(cutout(X + 'sp_xm_bits_raw.png', (1225, 620, 1290, 680)), [X + f'spiral_bell_{k}.png' for k in range(3)] + [X + f'spiral_gift_{k}.png' for k in range(3)])
save(cutout(X + '../ball_peppermint_raw.png', (870, 870, 940, 940)), (0, 0, 1024, 1024), X + 'mint.png')
