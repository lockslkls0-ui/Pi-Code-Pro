from PIL import Image

COULEURS = ((15, 23, 42), (6, 182, 212), (244, 63, 94), (250, 204, 21))

def creer_image(octets, out_png):
    bits = list((b >> s) & 3 for b in octets for s in (6, 4, 2, 0))
    side = 8
    while side * side - 4 < len(bits): side += 2
    while len(bits) < side * side - 4: bits.append(0)
    coins = {(0, 0): 0, (0, side - 1): 1, (side - 1, 0): 2, (side - 1, side - 1): 3}
    im_s = Image.new("RGB", (side, side))
    for r in range(side):
        for c in range(side):
            idx = coins.get((r, c)) if (r, c) in coins else bits.pop(0)
            im_s.putpixel((c, r), COULEURS[idx])
    im = im_s.resize((side * 60, side * 60), Image.NEAREST)
    bg = Image.new("RGB", (side * 60 + 120, side * 60 + 120), (255, 255, 255))
    bg.paste(im, (60, 60))
    bg.save(out_png)

def lire_image(in_png):
    im = Image.open(in_png).convert("RGB")
    w, h = im.size
    xs = list(x for x in range(w) for y in range(h) if min(im.getpixel((x, y))) < 235)
    ys = list(y for x in range(w) for y in range(h) if min(im.getpixel((x, y))) < 235)
    if not xs: return None
    crop = im.crop((min(xs), min(ys), max(xs) + 1, max(ys) + 1))
    cw, ch = crop.size
    side = max(8, round(cw / 60))
    ref = tuple(crop.getpixel((int((c + 0.5) * cw / side), int((r + 0.5) * ch / side))) for r, c in ((0, 0), (0, side - 1), (side - 1, 0), (side - 1, side - 1)))
    cls = lambda rgb: min(range(4), key=lambda k: sum((a - b) ** 2 for a, b in zip(ref[k], rgb)))
    bits = list(cls(crop.getpixel((int((c + 0.5) * cw / side), int((r + 0.5) * ch / side)))) for r in range(side) for c in range(side) if (r, c) not in ((0, 0), (0, side - 1), (side - 1, 0), (side - 1, side - 1)))
    return list((bits.pop(0) << 6) | (bits.pop(0) << 4) | (bits.pop(0) << 2) | bits.pop(0) for _ in range(len(bits) // 4))
