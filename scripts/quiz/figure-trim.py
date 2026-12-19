"""
Piano 009, fase 2 — riquadro utile delle figure del ministero.

Le GIF del banco sono tutte 250×250, ma nei segnali col pannello (A/B) il
disegno occupa poco del quadro: rimpicciolite nelle caselle diventano
illeggibili. Qui si calcola, una volta, il riquadro che contiene il disegno
(senza il bianco intorno); Aula e sala quiz lo usano per inquadrare la figura.

Legge SOLO le immagini (mai i testi) da data/quiz-raw del repo principale.
Uso: python3 -I scripts/quiz/figure-trim.py <cartella quiz-raw> > lib/quiz/figure-trim.json
"""
import glob, json, os, sys
from PIL import Image

root = sys.argv[1]
PAD = 6  # margine attorno al disegno (pixel della GIF)
out = {}
for f in sorted(glob.glob(os.path.join(root, "*/public/images/*.gif"))):
    n = os.path.basename(f)[:-4]
    if n in out or not n.isdigit():
        continue
    im = Image.open(f)
    im.seek(0)
    im = im.convert("RGBA")
    W, H = im.size
    px = im.load()
    mask = Image.new("L", (W, H), 0)
    m = mask.load()
    for y in range(H):
        for x in range(W):
            r, g, b, a = px[x, y]
            if a > 40 and not (r > 232 and g > 232 and b > 232):
                m[x, y] = 255
    bb = mask.getbbox()
    if not bb:
        continue
    x0, y0 = max(0, bb[0] - PAD), max(0, bb[1] - PAD)
    x1, y1 = min(W, bb[2] + PAD), min(H, bb[3] + PAD)
    # Solo dove il ritaglio serve davvero (il disegno lascia almeno un 10% di bianco).
    if (x1 - x0) * (y1 - y0) > 0.9 * W * H:
        continue
    out[n] = [x0, y0, x1 - x0, y1 - y0, W, H]
json.dump(dict(sorted(out.items(), key=lambda kv: int(kv[0]))), sys.stdout, separators=(",", ":"))
