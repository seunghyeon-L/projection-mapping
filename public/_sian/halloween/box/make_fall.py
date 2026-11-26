"""fall_raw.png (제미나이 슬라임 폭포) → fall.png: 생성 표식이 있는 오른쪽 끝을 자르고, 위아래가 이어지게(세로로 이어 붙여도 이음매 없게) 다듬는다.
아래쪽 B줄을 위쪽 B줄에 서서히 섞어서, 그림의 맨 아래 다음에 맨 위가 와도 자연스럽게 이어진다."""
import numpy as np, cv2, os
D = os.path.dirname(os.path.abspath(__file__)) + '/'
im = cv2.imread(D + 'fall_raw.png')[:, :1200].astype(np.float32)
H, B = im.shape[0], 180
out = im[:H - B].copy()
for y in range(B):
    a = y / B
    out[y] = im[y] * a + im[H - B + y] * (1 - a)
cv2.imwrite(D + 'fall.png', out.astype(np.uint8))
# 확인용: 세로로 두 장 이어 붙인 것
cv2.imwrite(D + '_fall_tiled_check.png', np.vstack([out, out]).astype(np.uint8)[::2, ::2])
print(out.shape)
