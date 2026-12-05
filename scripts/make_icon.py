#!/usr/bin/env python3
"""Render root fonti.svg into multi-resolution fonti.ico and fonti.png, and sync to wwwroot."""
import base64
import shutil
import subprocess
import tempfile
from pathlib import Path
from PIL import Image


def main():
    root = Path(__file__).resolve().parent.parent
    svg_path = root / "fonti.svg"
    assets_dir = root / "FontiApp" / "Assets"
    assets_dir.mkdir(parents=True, exist_ok=True)
    shutil.copy2(svg_path, root / "FontiApp" / "wwwroot" / "fonti.svg")

    edge_candidates = [
        r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
        r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
    ]
    edge = next((p for p in edge_candidates if Path(p).exists()), None)
    if not edge:
        raise RuntimeError("Microsoft Edge not found for SVG rasterization.")

    svg_b64 = base64.b64encode(svg_path.read_bytes()).decode("ascii")

    with tempfile.TemporaryDirectory() as td:
        html_file = Path(td) / "render.html"
        png_raw = Path(td) / "raw.png"
        html_file.write_text(
            f"""<!DOCTYPE html>
<html><body style="margin:0;padding:0;width:512px;height:512px;display:flex;align-items:center;justify-content:center;background:transparent;overflow:hidden;">
<img src="data:image/svg+xml;base64,{svg_b64}" style="width:460px;height:460px;object-fit:contain;" />
</body></html>""",
            encoding="utf-8",
        )

        subprocess.run(
            [
                edge,
                "--headless=new",
                "--disable-gpu",
                "--default-background-color=00000000",
                "--window-size=512,512",
                "--hide-scrollbars",
                f"--screenshot={png_raw}",
                html_file.as_uri(),
            ],
            check=True,
        )

        img = Image.open(png_raw).convert("RGBA")
        bbox = img.getbbox()
        if bbox:
            cropped = img.crop(bbox)
            side = max(cropped.width, cropped.height)
            pad = int(side * 0.06)
            canvas = Image.new("RGBA", (side + pad * 2, side + pad * 2), (0, 0, 0, 0))
            canvas.paste(
                cropped,
                ((canvas.width - cropped.width) // 2, (canvas.height - cropped.height) // 2),
                cropped,
            )
            img = canvas.resize((256, 256), Image.Resampling.LANCZOS)
        else:
            img = img.resize((256, 256), Image.Resampling.LANCZOS)

        png_out = assets_dir / "fonti.png"
        ico_out = assets_dir / "fonti.ico"
        img.save(png_out, format="PNG")
        img.save(
            ico_out,
            format="ICO",
            sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)],
        )
        print(f"Generated: {png_out} ({png_out.stat().st_size} bytes)")
        print(f"Generated: {ico_out} ({ico_out.stat().st_size} bytes)")


if __name__ == "__main__":
    main()
