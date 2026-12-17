"""
REG-982 — ritaglio del bianco interno delle figure del quiz (quiz/images/*.gif).

Le figure del ministero sono GIF 250×250 con un margine bianco variabile: per
mostrarle grandi in Aula si mostra solo il riquadro utile. Lo si calcola una
volta qui e si scrive lib/aula/quiz-image-crop.ts (stesse figure su staging e
prod, verificato con gli ETag il 17/12/2026).

Uso: scarica le GIF da R2 (prefisso quiz/images/) in una cartella, poi
  python3 -I scripts/aula-quiz-image-crop.py <cartella> > lib/aula/quiz-image-crop.ts
"""
import glob
import os
import sys

from PIL import Image, ImageChops

THRESHOLD = 24  # differenza dal bianco oltre cui un pixel è figura
MARGIN = 2  # px di respiro attorno al contenuto

rows = []
for path in sorted(glob.glob(os.path.join(sys.argv[1], "*.gif"))):
    im = Image.open(path).convert("RGB")
    w, h = im.size
    diff = ImageChops.difference(im, Image.new("RGB", im.size, (255, 255, 255)))
    bb = diff.convert("L").point(lambda v: 255 if v > THRESHOLD else 0).getbbox()
    if not bb:
        continue
    x0, y0 = max(0, bb[0] - MARGIN), max(0, bb[1] - MARGIN)
    x1, y1 = min(w, bb[2] + MARGIN), min(h, bb[3] + MARGIN)
    if (x0, y0, x1, y1) == (0, 0, w, h):
        continue
    rows.append(f'  "{os.path.basename(path)}": [{w}, {h}, {x0}, {y0}, {x1 - x0}, {y1 - y0}],')

print("// GENERATO da scripts/aula-quiz-image-crop.py (REG-982): non modificare a mano.")
print("// File della figura → [larghezza, altezza, x, y, larghezza utile, altezza utile] in px.")
print("// Assenti: figure senza bianco da togliere.")
print("export const QUIZ_IMAGE_CROP: Record<string, [number, number, number, number, number, number]> = {")
print("\n".join(rows))
print("};")
