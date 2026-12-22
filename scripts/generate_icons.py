#!/usr/bin/env python3
"""Buat ikon launcher Android dari logo website. Butuh: rsvg-convert, Pillow.
Pakai: generate_icons.py <logo.svg> <android/app/src/main/res>"""
import subprocess, sys, tempfile
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter

svg, res = Path(sys.argv[1]), Path(sys.argv[2])
if not res.is_dir():
    sys.exit(f"Folder res tidak ditemukan: {res}")

with tempfile.TemporaryDirectory() as tmp:
    png = Path(tmp) / "logo.png"
    subprocess.run(["rsvg-convert", "-w", "1024", "-h", "1024", str(svg), "-o", str(png)], check=True)
    logo = Image.open(png).convert("RGBA")

def extended_background(size, inner):
    """Latar adaptive: warna tepi logo diteruskan ke luar, tanpa putih/transparan."""
    n = 216
    k = round(n * inner / size)
    base = Image.new("RGBA", (n, n))
    base.alpha_composite(logo.resize((k, k), Image.LANCZOS), ((n - k) // 2,) * 2)
    # Hanya piksel yang benar-benar solid yang dipakai sebagai sumber warna.
    solid = base.getchannel("A").point(lambda a: 255 if a > 250 else 0)
    out = Image.new("RGB", (n, n))
    out.paste(base.convert("RGB"), mask=solid)
    filled = solid
    while filled.getextrema()[0] == 0:
        acc_rgb, acc_mask = out.copy(), filled.copy()
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            m = Image.new("L", (n, n)); m.paste(filled, (dx, dy))
            c = Image.new("RGB", (n, n)); c.paste(out, (dx, dy))
            new = Image.composite(m, Image.new("L", (n, n)), acc_mask.point(lambda a: 255 - a))
            acc_rgb.paste(c, mask=new); acc_mask.paste(255, mask=new)
        out, filled = acc_rgb, acc_mask
    soft = out.filter(ImageFilter.GaussianBlur(6))
    return Image.composite(out, soft, solid).resize((size, size), Image.LANCZOS).convert("RGBA")

DENSITIES = {"mdpi": 1, "hdpi": 1.5, "xhdpi": 2, "xxhdpi": 3, "xxxhdpi": 4}
for name, scale in DENSITIES.items():
    d = res / f"mipmap-{name}"; d.mkdir(exist_ok=True)
    legacy, full = round(48 * scale), round(108 * scale)
    inner = round(72 * scale)  # area terlihat adaptive icon

    logo.resize((legacy, legacy), Image.LANCZOS).save(d / "ic_launcher.png")

    fg = Image.new("RGBA", (full, full))
    fg.alpha_composite(logo.resize((inner, inner), Image.LANCZOS), ((full - inner) // 2,) * 2)
    fg.save(d / "ic_launcher_foreground.png")

    bg = extended_background(full, inner)
    bg.save(d / "ic_launcher_background.png")

    comp = bg.copy(); comp.alpha_composite(fg)
    off = (full - inner) // 2
    rnd = comp.crop((off, off, off + inner, off + inner)).resize((legacy * 4,) * 2, Image.LANCZOS)
    mask = Image.new("L", rnd.size); ImageDraw.Draw(mask).ellipse((0, 0, rnd.width - 1, rnd.height - 1), fill=255)
    rnd.putalpha(mask)
    rnd.resize((legacy, legacy), Image.LANCZOS).save(d / "ic_launcher_round.png")

xml = """<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@mipmap/ic_launcher_background"/>
    <foreground android:drawable="@mipmap/ic_launcher_foreground"/>
</adaptive-icon>
"""
any_dir = res / "mipmap-anydpi-v26"; any_dir.mkdir(exist_ok=True)
for f in ("ic_launcher.xml", "ic_launcher_round.xml"):
    (any_dir / f).write_text(xml)
print("Ikon dibuat di", res)
