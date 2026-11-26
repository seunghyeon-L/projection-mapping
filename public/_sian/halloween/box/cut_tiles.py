"""tiles_1.png (제미나이, 4×2 할로윈 타일) → 표식 지우고 타일 8장을 한 줄 시트(tiles.png, 칸 256×256)로."""
import numpy as np, cv2, os
D = os.path.dirname(os.path.abspath(__file__)) + '/'
im = cv2.imread(D + 'tiles_1.png')
mask = np.zeros(im.shape[:2], np.uint8)
cv2.circle(mask, (1256, 648), 24, 255, -1)               # 오른쪽 아래 생성 표식
im = cv2.inpaint(im, mask, 9, cv2.INPAINT_TELEA)
bright = im.max(axis=2) > 50
def spans(prof, min_len):
    on = prof > 0.25; out, s = [], None
    for k, v in enumerate(on):
        if v and s is None: s = k
        if not v and s is not None: out.append((s, k)); s = None
    if s is not None: out.append((s, len(on)))
    return [o for o in out if o[1] - o[0] > min_len]
ys = spans(bright.mean(axis=1), 150)
cells = []
for y0, y1 in ys:
    xs = spans(bright[y0:y1].mean(axis=0), 150)
    for x0, x1 in xs:
        cells.append(cv2.resize(im[y0:y1, x0:x1], (256, 256), interpolation=cv2.INTER_AREA))
print('tiles', len(cells), ys)
cv2.imwrite(D + 'tiles.png', np.hstack(cells))
