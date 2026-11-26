"""고양이 옆모습을 부위로 나눈다. 시안 전체 그림에서 가운데 고양이와 이어진 픽셀만 골라 쓰므로 지팡이 별·꼬리 끝이 잘리지 않는다."""
from PIL import Image, ImageDraw
import numpy as np, json
from collections import deque
P = 70
full = np.asarray(Image.open('cat_a_cut.png').convert('RGBA')); FH, FW = full.shape[:2]
al = full[..., 3] > 0
# 예전에 쓰던 자르기 원점 (부위 경계 좌표가 이 원점 기준이라 그대로 둔다)
sub = al[:, 470:830]; ys = np.where(sub.any(axis=1))[0]; xs = np.where(sub.any(axis=0))[0]
ox, oy = 470 + xs[0] - 12, ys[0] - 12; w0, h0 = 384, 597
# 가운데 고양이와 이어진 덩어리만 (옆 고양이의 별·꼬리는 제외)
seen = np.zeros((FH, FW), bool); dq = deque([(oy + 430, ox + 260)]); seen[oy + 430, ox + 260] = True
assert al[oy + 430, ox + 260]
while dq:
    y, x = dq.popleft()
    for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
        ny, nx = y + dy, x + dx
        if 0 <= ny < FH and 0 <= nx < FW and not seen[ny, nx] and al[ny, nx]: seen[ny, nx] = True; dq.append((ny, nx))
cy, cx = np.where(seen); print('cat spans x', cx.min() - ox, cx.max() - ox, 'y', cy.min() - oy, cy.max() - oy, '(old crop 0..383, 0..596)')
W, H = w0 + 2 * P, h0 + 2 * P
a = np.zeros((H, W, 4), np.uint8)
for yy in range(H):
    fy = oy - P + yy
    if not (0 <= fy < FH): continue
    x0 = max(0, ox - P); x1 = min(FW, ox - P + W)
    row = full[fy, x0:x1].copy(); row[~seen[fy, x0:x1]] = 0
    a[yy, x0 - (ox - P):x1 - (ox - P)] = row
src = Image.fromarray(a, 'RGBA'); src.save('cat_side_full.png'); opaque = a[..., 3] > 128
ORANGE = (254, 137, 31, 255); CAPE = (40, 12, 70, 255)
sh = lambda pts: [(x + P, y + P) for x, y in pts]
def part(poly):
    m = Image.new('L', (W, H), 0); ImageDraw.Draw(m).polygon(sh(poly), fill=255); return np.asarray(m) > 0
head_m = part([(-P, -P), (w0 + P, -P), (w0 + P, 270), (344, 292), (338, 318), (300, 342), (250, 352), (200, 352), (150, 345), (118, 322), (95, 300), (-P, 300)])
# 꼬리: 원본에서 꼬리는 엉덩이 외곽선(비스듬한 선) 뒤로 들어간다. 그 선 바로 왼쪽까지만 꼬리로 잡아, 엉덩이 외곽선은 몸에 남긴다
tail_m = part([(-P, 455), (60, 470), (100, 478), (115.5, 492.5), (133, 515), (133, 524), (128, 560), (-P, 560)])
legB_m = part([(192, 537), (243, 537), (243, h0 + P), (192, h0 + P)])
legF_m = part([(243, 537), (275, 537), (275, h0 + P), (243, h0 + P)])
body_m = ~(head_m | tail_m | legB_m | legF_m)
PIV = {'tail': (160, 515), 'legB': (222, 518), 'legF': (254, 518), 'body': (215, 520), 'head': (225, 345)}
def save(name, m, fill=None, hide=None):
    out = np.zeros_like(a)
    if fill is not None:
        u = Image.new('RGBA', (W, H), (0, 0, 0, 0)); fill(ImageDraw.Draw(u)); u = np.asarray(u)
        ok = (u[..., 3] > 0) & hide & opaque; out[ok] = u[ok]
    mm = m & opaque; out[mm] = a[mm]
    Image.fromarray(out, 'RGBA').save('parts/' + name + '.png')
from PIL import ImageFilter
# 외곽선 색: 몸 아래쪽 외곽선에서 뽑는다
reg = a[P + 470:P + 540, P + 150:P + 330].reshape(-1, 4).astype(int)
ol = reg[(reg[:, 3] > 200) & (reg[:, 0] < 120) & (reg[:, 2] > 50) & (reg[:, 1] < 70)]
OUTLINE = tuple(int(v) for v in np.median(ol[:, :3], axis=0)) + (255,); print('outline', OUTLINE)
# 다리: 따로 그린 다리 한 짝(part_leg_src.png)을 쓴다 — 위가 둥글게 닫혀 있어 어느 각도로 돌려도 잘린 면이 없다
L = np.asarray(Image.open('part_leg_src.png').convert('RGB')).astype(int)
lm = L.max(axis=2) > 40; lm[860:, 840:] = False                              # 생성 표식 제외
ys_, xs_ = np.where(lm); bx0, bx1, by0, by1 = xs_.min(), xs_.max(), ys_.min(), ys_.max()
leg = np.dstack([L[by0:by1 + 1, bx0:bx1 + 1].astype(np.uint8), np.where(lm[by0:by1 + 1, bx0:bx1 + 1], 255, 0).astype(np.uint8)])
leg[..., :3][(leg[..., 0] > 200) & (leg[..., 1] > 90)] = ORANGE[:3]          # 주황을 몸 색과 똑같이
leg[..., :3][(leg[..., 0] < 120) & (leg[..., 3] > 0)] = OUTLINE[:3]          # 외곽선 색도 똑같이
leg = Image.fromarray(leg, 'RGBA')
def leg_part(name, foot_bottom, cx, height):
    k = height / leg.height; im = leg.resize((round(leg.width * k), round(height)), Image.LANCZOS)
    sil = im.getchannel('A').filter(ImageFilter.MaxFilter(5))                 # 외곽선을 몸과 비슷한 굵기로
    thick = Image.new('RGBA', im.size, OUTLINE); thick.putalpha(sil); thick.alpha_composite(im)
    shaft = 0.475 * im.width                                                  # 다리 기둥의 가운데 (발은 오른쪽으로 더 나와 있음)
    out = Image.new('RGBA', (W, H), (0, 0, 0, 0)); x = round(cx + P - shaft); y = round(foot_bottom + P - im.height)
    out.alpha_composite(thick, (x, y)); out.save('parts/' + name + '.png')
    return (cx, foot_bottom - height + 0.16 * height)                         # 회전축: 둥근 윗부분의 가운데쯤
PIV = {'tail': (131, 507), 'body': (215, 520), 'head': (225, 345)}
PIV['legB'] = leg_part('legB', 585, 219, 96)
PIV['legF'] = leg_part('legF', 583, 253, 88)
save('head', head_m)
# 꼬리 뿌리: 엉덩이 뒤에 숨는 둥근 주황 (회전축 중심의 원이라 돌아도 틈이 안 생김)
save('tail', tail_m, lambda d: d.ellipse([131 + P - 15, 507 + P - 15, 131 + P + 15, 507 + P + 15], fill=ORANGE), body_m)
# 몸통: 다리를 떼어 낸 자리(배 아래)를 둥글게 닫는다 — 주황으로 메우고 외곽선을 이어 그린다
save('body', body_m, lambda d: d.ellipse([140 + P, 300 + P, 335 + P, 372 + P], fill=CAPE), head_m)
bd = Image.open('parts/body.png'); d = ImageDraw.Draw(bd)
curve = [(184 + (282 - 184) * t, 529 + (527 - 529) * t + 4 * 21 * t * (1 - t)) for t in [0.13 + 0.74 * i / 24 for i in range(25)]]   # 배 아래 곡선
d.polygon(sh([(186, 518)] + curve + [(280, 516)]), fill=ORANGE)
d.line(sh(curve), fill=OUTLINE, width=5, joint='curve')
bd.save('parts/body.png')
json.dump({'size': [W, H], 'pad': P, 'pivots': {k: [x + P, y + P] for k, (x, y) in PIV.items()}}, open('parts/parts.json', 'w'))
chk = Image.new('RGB', (W * 2, H), (60, 60, 70)); re = Image.new('RGBA', (W, H), (0, 0, 0, 0))
for nm in ('tail', 'legB', 'legF', 'body', 'head'): re.alpha_composite(Image.open(f'parts/{nm}.png'))
chk.paste(src, (0, 0), src); chk.paste(re, (W, 0), re); chk.save(r'C:/Users/lee60/rive-install/parts_check.png')
