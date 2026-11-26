"""door_real_*_1.png (제미나이 실사 848×1264) → 표식을 '도장 복제'로 지움: 바로 옆(왼쪽 위) 같은 질감 조각을 부드러운 원 마스크로 덮어씀.
실사 질감(돌·눈)은 메우기(inpaint)를 하면 뿌옇게 번져서 이 방법을 씀. 결과: door_real_*_key.png(840×1260), door_real_*_600x900.png"""
import cv2, numpy as np, os, sys
D = os.path.dirname(os.path.abspath(__file__)) + '/'
CX, CY, R = 727, 1144, 34
DX, DY = -78, -10                                   # 복제해 올 곳(표식 기준 왼쪽)
OFFSET = {'real_xm2b': (78, -6)}                     # 그림마다 왼쪽이 어두운 길바닥이면 위쪽에서 가져옴
for k in (sys.argv[1:] or ['real_hw', 'real_xm']):
    im = cv2.imread(D + f'door_{k}_1.png').astype(np.float32)
    h, w = im.shape[:2]
    y0, y1, x0, x1 = CY - R, CY + R, CX - R, CX + R
    dx, dy = OFFSET.get(k, (DX, DY))
    src = im[y0 + dy:y1 + dy, x0 + dx:x1 + dx].copy()
    yy, xx = np.mgrid[-R:R, -R:R]
    m = np.clip((R - np.hypot(xx, yy)) / 10.0, 0, 1)[..., None]       # 가장자리 10px 부드럽게
    # 밝기 맞추기: 표식 둘레(고리) 평균색에 복제 조각 평균을 맞춤 — 어둡거나 밝은 원이 보이지 않게
    ring = ((np.hypot(xx, yy) > R - 8) & (np.hypot(xx, yy) < R))
    dst_mean = im[y0:y1, x0:x1][ring].mean(axis=0)
    src = src - src[ring].mean(axis=0) + dst_mean
    im[y0:y1, x0:x1] = im[y0:y1, x0:x1] * (1 - m) + src * m
    im = np.clip(im, 0, 255).astype(np.uint8)
    X0, Y0 = (w - 840) // 2, (h - 1260) // 2
    key = im[Y0:Y0 + 1260, X0:X0 + 840]
    cv2.imwrite(D + f'door_{k}_key.png', key)
    cv2.imwrite(D + f'door_{k}_600x900.png', cv2.resize(key, (600, 900), interpolation=cv2.INTER_AREA))
    cv2.imwrite(D + f'_wm_{k}.png', cv2.resize(im[1060:1230, 640:820], (360, 340)))
print('ok')
