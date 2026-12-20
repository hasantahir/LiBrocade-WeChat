"""Compares the pattern stitches of a cloth woven by librocade (export JSON) with the app's
(dump-app.js): counts the stitches that differ and draws both and their difference.
Usage: python3 compare.py latex.json <label> app.json out.png"""
import json, sys
from PIL import Image, ImageDraw

latex = next(e for e in json.load(open(sys.argv[1])) if e['label'] == sys.argv[2])
app = json.load(open(sys.argv[3]))
nc, nr = latex['nc'], latex['nr']
A = {(c, r) for c, r, v in latex['cells']}
B = {(c, r) for c, r, v in app['cells']}
print(f"latex {nc}x{nr}, app {app['nc']}x{app['nr']}; pattern stitches latex {len(A)}, app {len(B)}; "
      f"in both {len(A & B)}, only latex {len(A - B)}, only app {len(B - A)}")
s = 4
pinzi = latex['lattice'] == 'pinzi'
asp = 2 if pinzi else 1
W, H = nc * s * asp, nr * s
img = Image.new('RGB', (3 * W + 40, H + 30), 'white')
d = ImageDraw.Draw(img)
def cellbox(c, r, ox):
    off = (0.5 if (pinzi and r % 2 == 1) else 0)
    x = ox + (c + off) * s * asp
    y = H - (r + 1) * s + 25
    return [x, y, x + s * asp - 1, y + s - 1]
def rgb(col):
    return tuple(int(255 * v) for v in col[:3])
for c, r, v in latex['cells']:
    d.rectangle(cellbox(c, r, 0), fill=rgb(latex['colours'][v - 1]))
for c, r, v in app['cells']:
    d.rectangle(cellbox(c, r, W + 20), fill=rgb(app['colours'][v]))
for (c, r) in A | B:
    col = (60, 60, 60) if (c, r) in A and (c, r) in B else ((210, 40, 40) if (c, r) in A else (40, 90, 220))
    d.rectangle(cellbox(c, r, 2 * W + 40), fill=col)
d.text((5, 5), 'librocade', fill='black'); d.text((W + 25, 5), 'mini program', fill='black')
d.text((2 * W + 45, 5), 'both (grey), only librocade (red), only app (blue)', fill='black')
img.save(sys.argv[4])
