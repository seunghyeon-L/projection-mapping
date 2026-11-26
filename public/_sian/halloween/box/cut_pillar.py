"""pillar_raw.png (제미나이: 기둥 머리 · 몸통 · 받침) →
   pillar_cap.png (머리 + 흘러내리는 슬라임, 배경 투명), pillar_base.png (받침, 배경 투명),
   pillar_shaft.png (벽돌 몸통 한 토막, 위아래로 이어 붙여도 이음매 없게)"""
from PIL import Image
import numpy as np, cv2, os
from collections import deque
D = os.path.dirname(os.path.abspath(__file__)) + '/'
raw = cv2.imread(D + 'pillar_raw.png')
m = np.zeros(raw.shape[:2], np.uint8); cv2.circle(m, (1256, 648), 24, 255, -1)        # 생성 표식
raw = cv2.inpaint(raw, m, 9, cv2.INPAINT_TELEA)
a = cv2.cvtColor(raw, cv2.COLOR_BGR2RGB)
H, W, _ = a.shape

def cutout(x0, y0, x1, y1, name):
    sub = a[y0:y1, x0:x1].copy(); h, w, _ = sub.shape
    dark = sub.max(axis=2) < 30
    seen = np.zeros((h, w), bool); dq = deque()
    for y in range(h):
        for x in (0, w - 1):
            if dark[y, x] and not seen[y, x]: seen[y, x] = True; dq.append((y, x))
    for x in range(w):
        for y in (0, h - 1):
            if dark[y, x] and not seen[y, x]: seen[y, x] = True; dq.append((y, x))
    while dq:
        y, x = dq.popleft()
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            ny, nx = y + dy, x + dx
            if 0 <= ny < h and 0 <= nx < w and dark[ny, nx] and not seen[ny, nx]: seen[ny, nx] = True; dq.append((ny, nx))
    rgba = np.dstack([sub, np.where(seen, 0, 255).astype(np.uint8)])
    ys, xs = np.where(rgba[..., 3] > 0)
    rgba = rgba[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
    Image.fromarray(rgba).save(D + name); print(name, rgba.shape[1], rgba.shape[0])

cutout(20, 60, 545, 500, 'pillar_cap.png')
cutout(860, 480, 1360, 725, 'pillar_base.png')

# 몸통: 벽돌 부분(테두리 선 안쪽)만. 벽돌 줄 두 개(엇갈림 한 번)가 한 주기 — 주기 배수로 잘라 위아래가 맞게
x0, x1 = 597, 806
gray = cv2.cvtColor(raw[:, x0:x1], cv2.COLOR_BGR2GRAY).astype(float)
prof = gray.mean(axis=1)                     # 줄눈(어두운 가로 줄)이 있는 y 찾기
rows = [y for y in range(140, 660) if prof[y] < prof[y - 3:y + 4].min() + 0.01 and prof[y] < np.median(prof[140:660]) - 12]
lines = []
for y in rows:
    if not lines or y - lines[-1] > 20: lines.append(y)
print('mortar lines', lines)
# 첫 줄눈부터 2줄 주기의 배수만큼
period = (lines[-1] - lines[0]) / (len(lines) - 1)
k = 2 * int((len(lines) - 1) // 2)
y0, y1 = lines[0], lines[k]
Image.fromarray(a[y0:y1, x0:x1]).save(D + 'pillar_shaft.png')
print('shaft', x1 - x0, y1 - y0, 'period', round(period, 1))
t = np.vstack([a[y0:y1, x0:x1]] * 2)
Image.fromarray(t).save(D + '_shaft_check.png')

# 받침 아래 계단의 표식 지운 자국: 같은 계단의 바로 왼쪽 조각으로 덮음 (계단은 가로로 똑같음)
b = np.asarray(Image.open(D + 'pillar_base.png')).copy()
b[118:172, 362:412] = b[118:172, 300:350]
Image.fromarray(b).save(D + 'pillar_base.png')
os.remove(D + '_shaft_check.png')
