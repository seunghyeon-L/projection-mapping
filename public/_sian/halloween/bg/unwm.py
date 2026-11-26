"""Gemini 결과 오른쪽 아래의 반투명 흰 반짝이 표식을 되돌려 지운다 (흰색을 α 만큼 섞은 것을 역산)."""
import sys, numpy as np
from PIL import Image
import os
CX, CY, R, P, A = 1256.5, 648.5, 22.0, 0.8, 0.28            # 1376×768 결과
if os.environ.get('SQ'): CX, CY, R, P, A = 904, 901, 17.0, 0.8, 0.26   # 1024×1024 결과
def mask(h, w, ss=4):
    ys, xs = np.mgrid[0:h*ss, 0:w*ss] / ss
    dx, dy = np.abs(xs - CX + 0.5) / R, np.abs(ys - CY + 0.5) / R
    m = (dx ** P + dy ** P <= 1).astype(float)
    return m.reshape(h, ss, w, ss).mean((1, 3))
for f in sys.argv[1:]:
    a = np.array(Image.open(f).convert('RGB')).astype(float)
    m = mask(*a.shape[:2])[..., None] * A
    o = np.clip((a - 255 * m) / (1 - m), 0, 255)
    import cv2
    mm = mask(*a.shape[:2])
    ring = ((mm > 0.02) & (mm < 0.98)).astype(np.uint8)
    ring = cv2.dilate(ring, np.ones((3, 3), np.uint8))           # 가장자리 띠만 주변으로 메움
    o = cv2.inpaint(o.round().astype(np.uint8), ring, 2, cv2.INPAINT_TELEA)
    Image.fromarray(o).save(f.replace('.png', '_clean.png'))
    print('ok', f)
