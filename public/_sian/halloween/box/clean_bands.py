"""band_*_raw.png (제미나이) → 오른쪽 아래 생성 표식이 있는 오른쪽 끝(x ≥ 1200)을 잘라 band_*.png 로.
코드에서 좌우 반전을 번갈아 이어 붙이므로 잘라도 이음매가 생기지 않는다."""
import cv2, os
D = os.path.dirname(os.path.abspath(__file__)) + '/'
for k in ('pumpkin', 'slime', 'witch'):
    im = cv2.imread(D + f'band_{k}_raw.png')
    cv2.imwrite(D + f'band_{k}.png', im[:, :1200])
print('ok')
