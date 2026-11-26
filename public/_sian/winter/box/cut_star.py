"""pair_raw.png (제미나이: 순록 · 별 · 쿠키맨) 가운데 트리 별만 오려 star.png (반짝이 포함, 배경 투명)"""
from PIL import Image
import numpy as np, os
D = os.path.dirname(os.path.abspath(__file__)) + '/'
a = np.asarray(Image.open(D + 'pair_raw.png').convert('RGB')).astype(int)[40:310, 580:850]
v = a.max(axis=2)
alpha = np.clip((v - 25) * 6, 0, 255).astype(np.uint8)
rgba = np.dstack([a.astype(np.uint8), alpha])
ys, xs = np.where(alpha > 0)
Image.fromarray(rgba[ys.min():ys.max() + 1, xs.min():xs.max() + 1]).save(D + 'star.png'); print('ok', xs.max() - xs.min(), ys.max() - ys.min())
