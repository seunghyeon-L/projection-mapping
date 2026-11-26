"""door_*_1.png (제미나이 848×1264) → 오른쪽 아래 생성 표식을 지우고 정확한 2:3 으로 잘라
door_*_key.png(840×1260, Kling 시작·끝 장면) + door_*_600x900.png 로.
표식이 그림 선(크리스마스는 쥐 꼬리) 위에 겹치므로, 분홍 꼬리·짙은 외곽선 픽셀은 그대로 두고 나머지만 메운다."""
import cv2, numpy as np, os
D = os.path.dirname(os.path.abspath(__file__)) + '/'
CX, CY, R = 727, 1144, 30
import sys
NAMES = sys.argv[1:] or ['hw', 'xm']
for k in NAMES:
    im = cv2.imread(D + f'door_{k}_1.png')
    h, w = im.shape[:2]
    yy, xx = np.mgrid[0:h, 0:w]
    star = (xx - CX) ** 2 + (yy - CY) ** 2 < R ** 2
    b, g, r = [im[..., c].astype(int) for c in range(3)]
    keep = np.zeros_like(star)
    if k == 'xm':                                      # 그림체 버전 크리스마스: 표식 위에 쥐 꼬리
        pink = (r - b > 12) & (r > 150) & (r - g > 25)        # 분홍 꼬리
        dark = im.max(axis=2) < 110                          # 짙은 외곽선
        keep = star & (pink | dark)
    # 1) 꼬리까지 포함해 별 자리를 배경으로만 메움 (꼬리 색이 배경으로 번지지 않게, 꼬리 주변 고리도 같이 메움)
    grow = cv2.dilate(keep.astype(np.uint8), np.ones((5, 5), np.uint8)).astype(bool)
    bgonly = cv2.inpaint(im, ((star | grow) * 255).astype(np.uint8), 7, cv2.INPAINT_TELEA)
    # 2) 꼬리 픽셀만 원래 값으로 되돌려 올림
    im = bgonly.copy()
    im[keep] = cv2.imread(D + f'door_{k}_1.png')[keep]
    X0, Y0 = (w - 840) // 2, (h - 1260) // 2
    key = im[Y0:Y0 + 1260, X0:X0 + 840]
    cv2.imwrite(D + f'door_{k}_key.png', key)
    cv2.imwrite(D + f'door_{k}_600x900.png', cv2.resize(key, (600, 900), interpolation=cv2.INTER_AREA))
    cv2.imwrite(D + f'_wm_{k}.png', cv2.resize(im[1060:1230, 640:820], (360, 340)))
print('ok')
