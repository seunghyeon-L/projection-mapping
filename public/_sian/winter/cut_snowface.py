"""snowface_raw.png (제미나이, 원 안 눈사람 얼빡) → snowface.png: 원 테두리 안쪽만 정사각형으로 잘라 원 밖은 투명하게 (512×512)"""
from PIL import Image, ImageDraw
import numpy as np, os
D = os.path.dirname(os.path.abspath(__file__)) + '/'
a = np.asarray(Image.open(D + 'snowface_raw.png').convert('RGB')).astype(int)
H, W, _ = a.shape
dark = a.max(axis=2) < 70
def edge(line):                                  # 바깥에서 처음 만나는 짙은 테두리의 안쪽 끝
    k = 0
    while k < len(line) and not line[k]: k += 1
    while k < len(line) and line[k]: k += 1
    return k
cy, cx = H // 2, W // 2
L, R = edge(dark[cy]), W - edge(dark[cy][::-1])
T, B = edge(dark[:, cx]), H - edge(dark[:, cx][::-1])
mx, my, r = (L + R) / 2, (T + B) / 2, min(R - L, B - T) / 2 - 4
print('circle', round(mx), round(my), round(r))
crop = Image.open(D + 'snowface_raw.png').convert('RGBA').crop((round(mx - r), round(my - r), round(mx + r), round(my + r))).resize((512, 512), Image.LANCZOS)
m = Image.new('L', (512, 512), 0); ImageDraw.Draw(m).ellipse((0, 0, 511, 511), fill=255)
crop.putalpha(m); crop.save(D + 'snowface.png'); print('ok')
