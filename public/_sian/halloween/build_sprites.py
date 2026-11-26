"""고양이 마녀 스프라이트 묶기: 제미나이로 뽑은 시트에서 프레임을 오려, 발 위치를 맞추고, 원화 사이에 중간 프레임을 끼워 한 줄짜리 시트로 만든다."""
from PIL import Image
import numpy as np, json
from collections import deque
FW, FH, AX, AY = 560, 440, 230, 416
def flood(ok, seeds, H, W):
    seen = np.zeros((H, W), bool); dq = deque()
    for y, x in seeds:
        if ok[y, x] and not seen[y, x]: seen[y, x] = True; dq.append((y, x))
    while dq:
        y, x = dq.popleft()
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            ny, nx = y + dy, x + dx
            if 0 <= ny < H and 0 <= nx < W and not seen[ny, nx] and ok[ny, nx]: seen[ny, nx] = True; dq.append((ny, nx))
    return seen
CACHE = {}
def cut(path):
    if path in CACHE: return CACHE[path]
    a = np.asarray(Image.open(path).convert('RGB')).copy(); H, W, _ = a.shape
    dark = a.max(axis=2) < 34
    bg = flood(dark, [(y, x) for x in range(W) for y in (0, H - 1)] + [(y, x) for y in range(H) for x in (0, W - 1)], H, W)
    # 생성 표식(오른쪽 아래 회색 반짝이)은 투명하게
    reg = a[600:700, 1215:1300].astype(int); gm = (reg.max(axis=2) - reg.min(axis=2) < 30) & (reg.max(axis=2) > 40) & (reg.max(axis=2) < 175)
    bg[600:700, 1215:1300] |= gm
    rest = dark & ~bg; done = np.zeros((H, W), bool)
    for y, x in zip(*np.where(rest)):
        if done[y, x]: continue
        comp = flood(rest, [(y, x)], H, W); done |= comp
        if comp.sum() > 120: bg |= comp
    CACHE[path] = np.dstack([a, np.where(bg, 0, 255).astype(np.uint8)]); return CACHE[path]
def grab(path, box, main_only=False):
    x0, y0, x1, y1 = box; cell = cut(path)[y0:y1, x0:x1].copy(); H, W = cell.shape[:2]
    al = cell[..., 3] > 0; R, G, B = cell[..., 0].astype(int), cell[..., 1].astype(int), cell[..., 2].astype(int)
    orange = al & (R > 200) & (G > 90) & (G < 190) & (B < 100)
    if main_only:                                   # 가장 큰 덩어리(고양이)만 남긴다 — 옆 칸에서 넘어온 조각 제거
        ys, xs = np.where(orange); best = None; seen = np.zeros((H, W), bool)
        for y, x in zip(ys[::400], xs[::400]):
            if seen[y, x]: continue
            comp = flood(al, [(y, x)], H, W); seen |= comp
            if best is None or comp.sum() > best.sum(): best = comp
        cell[..., 3] = np.where(best, cell[..., 3], 0); al = best; orange &= best
    ys = np.where(orange.any(axis=1))[0]; bottom = ys[-1]
    band = orange[max(0, bottom - 26):bottom + 1]; xs = np.where(band.any(axis=0))[0]
    top = np.where(al.any(axis=1))[0][0]
    return Image.fromarray(cell, 'RGBA'), (xs[0] + xs[-1]) / 2, bottom, bottom - top
def build(items, norm, scale={}):
    got = [grab(*it) for it in items]; med = float(np.median([g[3] for g in got])); out = []
    for (im, fx, bottom, h), it in zip(got, items):
        k = med / h if norm else scale.get(it[0], 1.0)
        if abs(k - 1) > 0.01: im = im.resize((round(im.width * k), round(im.height * k)), Image.LANCZOS); fx *= k; bottom *= k
        f = Image.new('RGBA', (FW, FH), (0, 0, 0, 0)); f.paste(im, (int(round(AX - fx)), int(round(AY - bottom)))); out.append(f)
    return out
def pack(name, fr):
    sh = Image.new('RGBA', (FW * len(fr), FH), (0, 0, 0, 0))
    for i, f in enumerate(fr): sh.paste(f, (i * FW, 0))
    sh.save(name)
C = [0, 459, 917, 1376]
cell = lambda n: (C[(n - 1) % 3], 0 if n <= 3 else 384, C[(n - 1) % 3 + 1], 384 if n <= 3 else 768)
W2, WI, CS, CI = 'sheet_walk2.png', 'sheet_walk_in.png', 'sheet_cast.png', 'sheet_cast_in.png'
IN = {1: (255, 40, 520, 375), 2: (800, 20, 1070, 365), 3: (1072, 40, 1320, 365), 4: (70, 420, 330, 740), 5: (380, 415, 640, 740), 6: (775, 420, 1000, 740), 7: (1050, 405, 1320, 730)}
walk_items = [(W2, cell(1), True), (WI, IN[4], True), (W2, cell(2), True), (WI, IN[1], True), (W2, cell(3), True), (WI, IN[6], True), (W2, cell(5), True), (WI, IN[2], True)]
cast_items = [(CS, cell(1)), (CS, cell(2)), (CI, cell(2)), (CS, cell(3)), (CI, cell(3)), (CS, (0, 384, 533, 768)), (CS, (533, 384, 1000, 768)), (CI, (500, 384, 917, 768)), (CI, (990, 384, 1376, 768)), (CS, cell(1))]
# 중간 프레임 시트의 고양이가 원화보다 작게 그려졌다: 같은 자세(정면으로 선 모습)의 키로 비율을 구해 맞춘다
k_in = grab(CS, cell(1))[3] / grab(CI, cell(1))[3]; print('cast in-between scale', round(k_in, 3))
walk = build(walk_items, True); cast = build(cast_items, False, {CI: k_in})
pack('cat_walk.png', walk); pack('cat_castanim.png', cast)
#           서 있기 치켜듦 내리침(스미어) 휘두름(스미어) 끝(스미어) 뻗음·불꽃 반동  추스름  정면으로  서 있기
hold = [0.45, 0.20, 0.06, 0.06, 0.06, 0.42, 0.16, 0.16, 0.16, 0.35]
json.dump({"frame": [FW, FH], "anchor": [AX, AY], "walk": {"file": "cat_walk.png", "frames": len(walk), "fps": 11}, "cast": {"file": "cat_castanim.png", "frames": len(cast), "hold": hold}}, open('cat.json', 'w'), indent=1)
n = max(len(walk), len(cast)); chk = Image.new('RGB', (FW * n, FH * 2), (40, 40, 48))
for i, f in enumerate(walk): chk.paste(f, (i * FW, 0), f)
for i, f in enumerate(cast): chk.paste(f, (i * FW, FH), f)
chk.resize((FW * n // 3, FH * 2 // 3)).save('cat_frames_check.png'); print('ok', len(walk), len(cast))
