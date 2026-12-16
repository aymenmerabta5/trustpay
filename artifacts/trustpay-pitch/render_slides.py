"""Render a deck to PNG via PowerPoint COM for visual QA.

Usage: python render_slides.py [deck.pptx] [out-dir-name]
"""

import sys
from pathlib import Path

from win32com.client import Dispatch

ROOT = Path(__file__).parent
deck = sys.argv[1] if len(sys.argv) > 1 else "TrustPay-Pitch-4-slides.pptx"
out_name = sys.argv[2] if len(sys.argv) > 2 else "render"
PPTX = ROOT / deck
OUT = ROOT / out_name
OUT.mkdir(exist_ok=True)

for f in OUT.glob("*.png"):
    f.unlink()

app = Dispatch("PowerPoint.Application")
pres = app.Presentations.Open(str(PPTX), WithWindow=False)
try:
    for i, slide in enumerate(pres.Slides, start=1):
        target = OUT / f"slide-{i}.png"
        slide.Export(str(target), "PNG", 1600, 900)
        print("exported", target)
finally:
    pres.Close()
    app.Quit()
