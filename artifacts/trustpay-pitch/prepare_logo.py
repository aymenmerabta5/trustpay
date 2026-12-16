"""Trim and recolor the TrustPay logo for the dark pitch deck."""

from pathlib import Path

from PIL import Image

SRC = Path(r"C:\Users\Aymen\Downloads\TrustPay Modern Fintech Logo.png")
OUT = Path(__file__).parent / "assets"
OUT.mkdir(parents=True, exist_ok=True)


def main() -> None:
    im = Image.open(SRC).convert("RGBA")

    # Trim fully transparent margins so the mark sits flush in its frame.
    alpha = im.getchannel("A")
    bbox = alpha.getbbox()
    assert bbox is not None
    im = im.crop(bbox)
    print("trimmed size:", im.size)

    # White mark for dark backgrounds.
    white = im.copy()
    px = white.load()
    w, h = white.size
    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if a:
                px[x, y] = (255, 255, 255, a)
    white.save(OUT / "trustpay-mark-white.png")

    # Emerald mark for accents.
    emerald = im.copy()
    px = emerald.load()
    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if a:
                px[x, y] = (52, 211, 153, a)
    emerald.save(OUT / "trustpay-mark-emerald.png")

    # Keep the original (dark) mark too.
    im.save(OUT / "trustpay-mark-dark.png")
    print("saved assets to", OUT)


if __name__ == "__main__":
    main()
