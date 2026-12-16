"""Build the 4-slide TrustPay pitch deck.

Usage: python build_deck.py [dark|light]
"""

import sys
from pathlib import Path

from PIL import Image
from pptx import Presentation
from pptx.dml.color import RGBColor
from pptx.enum.shapes import MSO_SHAPE
from pptx.enum.text import MSO_ANCHOR, PP_ALIGN
from pptx.util import Inches, Pt

ROOT = Path(__file__).parent
ASSETS = ROOT / "assets"

# ---------------------------------------------------------------- palettes
PALETTES = {
    "dark": {
        "bg": "070D17",
        "panel": "0D1624",
        "panel2": "111C2E",
        "stroke": "1E2B40",
        "text": "F3F6FA",
        "muted": "93A1B5",
        "dim": "5B6B81",
        "accent": "34D399",
        "accent_deep": "10B981",
        "on_accent": "04231A",
        "glow": True,
        "logo": "trustpay-mark-white.png",
        "qr_muted": "FFFFFF",
        "qr_alpha": 0.16,
    },
    "light": {
        "bg": "F7F3EA",
        "panel": "FFFFFF",
        "panel2": "FBF7EE",
        "stroke": "E3DAC9",
        "text": "15221D",
        "muted": "5C6862",
        "dim": "8B958F",
        "accent": "0F766E",
        "accent_deep": "115E59",
        "on_accent": "FFFFFF",
        "glow": False,
        "logo": "trustpay-mark-dark.png",
        "qr_muted": "15221D",
        "qr_alpha": 0.12,
    },
}

THEME = sys.argv[1] if len(sys.argv) > 1 and sys.argv[1] in PALETTES else "dark"
P = PALETTES[THEME]

BG = P["bg"]
PANEL = P["panel"]
PANEL2 = P["panel2"]
STROKE = P["stroke"]
TEXT = P["text"]
MUTED = P["muted"]
DIM = P["dim"]
ACCENT = P["accent"]
ACCENT_DEEP = P["accent_deep"]
ON_ACCENT = P["on_accent"]

OUT = ROOT / ("TrustPay-Pitch-4-slides.pptx" if THEME == "dark" else f"TrustPay-Pitch-4-slides-{THEME}.pptx")

DISPLAY = "Bahnschrift"
BODY = "Segoe UI"

W, H = 13.333, 7.5
M = 0.8  # content margin


def rgb(hex_str: str) -> RGBColor:
    return RGBColor.from_string(hex_str)


def blend(fg: str, bg: str, alpha: float) -> str:
    f = [int(fg[i : i + 2], 16) for i in (0, 2, 4)]
    b = [int(bg[i : i + 2], 16) for i in (0, 2, 4)]
    return "".join(f"{round(x * alpha + y * (1 - alpha)):02X}" for x, y in zip(f, b))


def ensure_glow(color: tuple[int, int, int], name: str, size: int = 700, peak: int = 120) -> Path:
    path = ASSETS / name
    if path.exists():
        return path
    im = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    px = im.load()
    cx = cy = size / 2
    maxd = size / 2
    for y in range(size):
        for x in range(size):
            d = (((x - cx) ** 2 + (y - cy) ** 2) ** 0.5) / maxd
            if d < 1:
                px[x, y] = (*color, int(peak * (1 - d) ** 2.8))
    im.save(path)
    return path


# ---------------------------------------------------------------- primitives
def rect(slide, x, y, w, h, fill=None, line=None, line_w=1.0, radius=None):
    shape_type = MSO_SHAPE.ROUNDED_RECTANGLE if radius is not None else MSO_SHAPE.RECTANGLE
    shp = slide.shapes.add_shape(shape_type, Inches(x), Inches(y), Inches(w), Inches(h))
    if radius is not None:
        shp.adjustments[0] = radius
    if fill:
        shp.fill.solid()
        shp.fill.fore_color.rgb = rgb(fill)
    else:
        shp.fill.background()
    if line:
        shp.line.color.rgb = rgb(line)
        shp.line.width = Pt(line_w)
    else:
        shp.line.fill.background()
    shp.shadow.inherit = False
    return shp


def text(slide, x, y, w, h, paras, anchor=MSO_ANCHOR.TOP, align=PP_ALIGN.LEFT):
    tb = slide.shapes.add_textbox(Inches(x), Inches(y), Inches(w), Inches(h))
    tf = tb.text_frame
    tf.word_wrap = True
    tf.vertical_anchor = anchor
    tf.margin_left = tf.margin_right = tf.margin_top = tf.margin_bottom = 0
    for i, spec in enumerate(paras):
        p = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
        p.alignment = spec.get("align", align)
        if "line" in spec:
            p.line_spacing = spec["line"]
        if "before" in spec:
            p.space_before = Pt(spec["before"])
        if "after" in spec:
            p.space_after = Pt(spec["after"])
        for rs in spec["runs"]:
            r = p.add_run()
            r.text = rs["t"]
            f = r.font
            f.name = rs.get("font", BODY)
            f.size = Pt(rs["size"])
            f.bold = rs.get("bold", False)
            f.italic = rs.get("italic", False)
            f.color.rgb = rgb(rs.get("color", TEXT))
            if "spc" in rs:
                r._r.get_or_add_rPr().set("spc", str(int(rs["spc"] * 100)))
    return tb


def eyebrow(slide, x, y, label, color=None):
    color = color or ACCENT
    rect(slide, x, y + 0.075, 0.34, 0.028, fill=color)
    text(
        slide,
        x + 0.5,
        y,
        8.0,
        0.3,
        [
            {
                "runs": [
                    {"t": label, "size": 10.5, "color": color, "spc": 2.4, "bold": True},
                ]
            }
        ],
    )


def pill(slide, x, y, w, h, label, line=None, color=None, size=9.5, fill=None):
    line = line or STROKE
    color = color or MUTED
    rect(slide, x, y, w, h, fill=fill, line=line, line_w=1.0, radius=0.5)
    text(
        slide,
        x,
        y,
        w,
        h,
        [{"runs": [{"t": label, "size": size, "color": color}], "align": PP_ALIGN.CENTER}],
        anchor=MSO_ANCHOR.MIDDLE,
        align=PP_ALIGN.CENTER,
    )


def footer(slide, num):
    rect(slide, M, 6.98, W - 2 * M, 0.012, fill=STROKE)
    text(
        slide,
        M,
        7.1,
        6.0,
        0.25,
        [{"runs": [{"t": "TrustPay", "size": 9, "color": MUTED, "bold": True},
                   {"t": "  ·  Simulated payments. No real money.", "size": 9, "color": DIM}]}],
    )
    text(
        slide,
        W - M - 1.2,
        7.1,
        1.2,
        0.25,
        [{"runs": [{"t": num, "size": 9, "color": MUTED}], "align": PP_ALIGN.RIGHT}],
        align=PP_ALIGN.RIGHT,
    )


def background(slide, glow=True):
    rect(slide, 0, 0, W, H, fill=BG)
    if glow and P["glow"]:
        g = ensure_glow((16, 185, 129), "glow-emerald.png")
        slide.shapes.add_picture(str(g), Inches(8.6), Inches(-1.6), width=Inches(8.2))
        g2 = ensure_glow((13, 148, 136), "glow-teal.png", peak=80)
        slide.shapes.add_picture(str(g2), Inches(-3.2), Inches(4.2), width=Inches(7.4))


def qr_motif(slide, x, y, cell=0.30, gap=0.11):
    step = cell + gap
    pattern = set()
    for r in range(7):
        for c in range(7):
            if (r < 3 and c < 3) or (r < 3 and c > 3) or (r > 3 and c < 3):
                continue
            if (r * 7 + c * 13) % 10 < 4:
                pattern.add((r, c))
    accent_cells = {(3, 3), (5, 1), (1, 5), (4, 4)}
    for r, c in pattern:
        color = ACCENT if (r, c) in accent_cells else blend(P["qr_muted"], BG, P["qr_alpha"])
        rect(slide, x + c * step, y + r * step, cell, cell, fill=color, radius=0.28)
    # finder patterns
    for fr, fc in ((0, 0), (0, 4), (4, 0)):
        size = 3 * cell + 2 * gap
        rect(slide, x + fc * step, y + fr * step, size, size,
             line=blend(P["qr_muted"], BG, 0.55), line_w=1.6, radius=0.16)
        rect(
            slide,
            x + fc * step + cell + gap,
            y + fr * step + cell + gap,
            cell,
            cell,
            fill=ACCENT if (fr, fc) == (0, 0) else blend(P["qr_muted"], BG, 0.5),
            radius=0.25,
        )


# ---------------------------------------------------------------- slides
def slide_cover(prs):
    s = prs.slides.add_slide(prs.slide_layouts[6])
    background(s)
    qr_motif(s, 9.05, 1.95)
    text(
        s, 9.05, 5.72, 3.4, 0.3,
        [{"runs": [{"t": "SCAN  ·  DECIDE  ·  PROTECT", "size": 9, "color": MUTED, "spc": 2.2}]}],
    )

    logo = ASSETS / P["logo"]
    s.shapes.add_picture(str(logo), Inches(M - 0.02), Inches(0.58), width=Inches(4.35))

    eyebrow(s, M, 2.62, "TRUSTPAY · ALGERIA · DZD-FIRST PAYMENTS")

    text(
        s, M, 2.98, 8.2, 2.2,
        [
            {"runs": [{"t": "Trust, ", "size": 52, "font": DISPLAY, "color": ACCENT},
                      {"t": "built into", "size": 52, "font": DISPLAY, "color": TEXT}], "line": 0.98},
            {"runs": [{"t": "every payment.", "size": 52, "font": DISPLAY, "color": TEXT}], "line": 0.98},
        ],
    )

    text(
        s, M, 5.12, 6.9, 0.9,
        [{"runs": [{"t": "A payments platform for Algeria, protected by a risk engine that explains every decision.",
                    "size": 14.5, "color": MUTED}], "line": 1.25}],
    )

    chips = [("DZD-first", 1.45), ("EN · FR · AR", 1.85), ("AI risk engine", 2.05)]
    x = M
    for label, w in chips:
        pill(s, x, 6.05, w, 0.38, label)
        x += w + 0.18

    footer(s, "01 / 04")
    return s


def slide_problem(prs):
    s = prs.slides.add_slide(prs.slide_layouts[6])
    background(s)
    if P["glow"]:
        g = ensure_glow((16, 185, 129), "glow-emerald.png")
        s.shapes.add_picture(str(g), Inches(9.8), Inches(-2.4), width=Inches(6.4))

    eyebrow(s, M, 0.62, "THE PROBLEM")
    text(
        s, M, 1.02, 11.6, 1.4,
        [{"runs": [{"t": "Two barriers keep Algerians from digital money.", "size": 36, "font": DISPLAY,
                    "color": TEXT}], "line": 1.0}],
    )

    cards = [
        (
            "01", "Trust",
            "A QR sticker on a wall can be swapped. Money leaves in under a second, and there is no undo. "
            "One bad experience sends people back to cash.",
        ),
        (
            "02", "Technology feels out of reach",
            "Apps built for engineers, English-first screens and jargon. A merchant in Algiers or a taxi "
            "driver in Oran should not need to understand risk scores to get paid safely.",
        ),
    ]
    cw, ch, cy = 5.72, 3.05, 2.62
    for i, (num, title, body) in enumerate(cards):
        cx = M + i * (cw + 0.29)
        rect(s, cx, cy, cw, ch, fill=PANEL, line=STROKE, radius=0.055)
        rect(s, cx, cy + 0.32, 0.05, 1.02, fill=ACCENT)
        text(s, cx + 0.38, cy + 0.28, 1.5, 0.55,
             [{"runs": [{"t": num, "size": 26, "font": DISPLAY, "color": ACCENT}]}])
        text(s, cx + 0.38, cy + 0.92, cw - 0.7, 0.45,
             [{"runs": [{"t": title, "size": 20, "font": DISPLAY, "color": TEXT}]}])
        text(s, cx + 0.38, cy + 1.48, cw - 0.7, 1.3,
             [{"runs": [{"t": body, "size": 12.5, "color": MUTED}], "line": 1.3}])

    rect(s, M, 6.02, W - 2 * M, 0.72, fill=PANEL2, line=STROKE, radius=0.16)
    text(
        s, M + 0.34, 6.02, W - 2 * M - 0.68, 0.72,
        [{
            "runs": [
                {"t": "Block everything and you lose customers.  ", "size": 12.5, "color": MUTED},
                {"t": "Approve everything and you lose trust.  ", "size": 12.5, "color": MUTED},
                {"t": "The product is the middle.", "size": 12.5, "color": TEXT, "bold": True},
            ]
        }],
        anchor=MSO_ANCHOR.MIDDLE,
    )
    footer(s, "02 / 04")
    return s


def slide_tiers(prs):
    s = prs.slides.add_slide(prs.slide_layouts[6])
    background(s)
    if P["glow"]:
        g = ensure_glow((16, 185, 129), "glow-emerald.png")
        s.shapes.add_picture(str(g), Inches(-2.6), Inches(-2.8), width=Inches(6.4))

    eyebrow(s, M, 0.62, "SOLUTION 01 · RISK ENGINE")
    text(
        s, M, 1.0, 11.6, 0.7,
        [{"runs": [{"t": "Five tiers decide every payment.", "size": 36, "font": DISPLAY, "color": TEXT}]}],
    )
    text(
        s, M, 1.72, 11.6, 0.35,
        [{"runs": [{"t": "Tier 0 → Tier 4  ·  from deterministic guards to human authority.",
                    "size": 12.5, "color": MUTED}]}],
    )

    tiers = [
        ("TIER 0", "Guardrails",
         "QR integrity, device checks, velocity and limits. Can stop a payment alone.", 2.00),
        ("TIER 1", "Score + policy",
         "CatBoost scores the payment. A cost-aware policy chooses: approve, review or block.", 2.25),
        ("TIER 2", "Case agent",
         "Investigates one case. Marks fraud or not fraud. Proposes allowlisted actions.", 2.50),
        ("TIER 3", "Portfolio agent",
         "Sweeps the whole queue. Finds clusters, SLA risks, layer gaps and load imbalance.", 2.75),
        ("TIER 4", "Human control",
         "Mission Control: approve, deny, revoke. Kill switch on top.", 3.00),
    ]
    cw, gap, bottom = 2.15, 0.17, 5.52
    for i, (tag, name, desc, ch) in enumerate(tiers):
        x = M + 0.15 + i * (cw + gap)
        y = bottom - ch
        human = i == 4
        rect(s, x, y, cw, ch, fill=ACCENT if human else PANEL,
             line=ACCENT if human else STROKE, radius=0.07)
        tag_color = blend(ON_ACCENT, ACCENT, 0.72) if human else ACCENT
        name_color = ON_ACCENT if human else TEXT
        desc_color = blend(ON_ACCENT, ACCENT, 0.85) if human else MUTED
        text(s, x + 0.2, y + 0.2, cw - 0.4, 0.25,
             [{"runs": [{"t": tag, "size": 9.5, "color": tag_color, "spc": 2.0, "bold": True}]}])
        text(s, x + 0.2, y + 0.48, cw - 0.4, 0.6,
             [{"runs": [{"t": name, "size": 15.5, "font": DISPLAY, "color": name_color}]}])
        text(s, x + 0.2, y + 1.0, cw - 0.4, ch - 1.15,
             [{"runs": [{"t": desc, "size": 9.8, "color": desc_color}], "line": 1.18}])

    # callout
    cy = 5.92
    rect(s, M, cy, W - 2 * M, 0.92, fill=PANEL2, line=STROKE, radius=0.12)
    rect(s, M, cy + 0.18, 0.05, 0.56, fill=ACCENT)
    text(
        s, M + 0.3, cy + 0.14, 8.7, 0.7,
        [
            {"runs": [{"t": "The agents act, but never alone.", "size": 12.5, "color": TEXT, "bold": True}],
             "line": 1.1},
            {"runs": [{"t": "Tier 2 and 3 mark fraud or not fraud and act through a gateway: request a human, assign a case, close a case. "
                            "Hash-bound, expiring, human-approved. Four eyes on high risk.",
                       "size": 9.4, "color": MUTED}], "line": 1.12, "before": 2},
        ],
    )
    text(
        s, 9.6, cy + 0.28, 2.9, 0.4,
        [{"runs": [{"t": "propose → approve → execute → revoke", "size": 9, "color": ACCENT, "spc": 0.4}],
          "align": PP_ALIGN.RIGHT}],
        align=PP_ALIGN.RIGHT,
    )
    footer(s, "03 / 04")
    return s


def slide_knowledge(prs):
    s = prs.slides.add_slide(prs.slide_layouts[6])
    background(s)
    if P["glow"]:
        g = ensure_glow((13, 148, 136), "glow-teal.png", peak=90)
        s.shapes.add_picture(str(g), Inches(7.6), Inches(3.4), width=Inches(7.0))

    eyebrow(s, M, 0.62, "SOLUTION 02 · KNOWLEDGE")
    text(
        s, M, 1.0, 11.6, 0.7,
        [{"runs": [{"t": "One agent that knows the whole platform.", "size": 36, "font": DISPLAY, "color": TEXT}]}],
    )
    text(
        s, M, 1.72, 11.6, 0.35,
        [{"runs": [{"t": "Hybrid Graph RAG for answers. Five skills for the work around it.",
                    "size": 12.5, "color": MUTED}]}],
    )

    # left panel: pipeline
    px, py, pw, ph = M, 2.34, 6.15, 4.22
    rect(s, px, py, pw, ph, fill=PANEL, line=STROKE, radius=0.045)
    text(s, px + 0.34, py + 0.28, pw - 0.68, 0.35,
         [{"runs": [{"t": "RAG + Graph RAG", "size": 15, "font": DISPLAY, "color": TEXT}]}])

    ix = px + 0.34  # inner x
    iw = pw - 0.68  # inner width
    pill_w = 1.55
    pill(s, ix + (iw - pill_w) / 2, py + 0.78, pill_w, 0.38, "Question", color=TEXT, fill=PANEL2)

    arms = ["Dense vectors", "BM25 keywords", "Knowledge graph"]
    aw, ag = 1.72, 0.165
    ax0 = ix + (iw - (3 * aw + 2 * ag)) / 2
    ay = py + 1.62
    for i, label in enumerate(arms):
        x = ax0 + i * (aw + ag)
        rect(s, x, ay, aw, 0.56, fill=PANEL2, line=STROKE, radius=0.12)
        text(s, x, ay, aw, 0.56,
             [{"runs": [{"t": label, "size": 10, "color": TEXT}], "align": PP_ALIGN.CENTER}],
             anchor=MSO_ANCHOR.MIDDLE, align=PP_ALIGN.CENTER)
    # connectors question -> arms
    rect(s, ix + iw / 2 - 0.006, py + 1.16, 0.012, 0.24, fill=STROKE)
    rect(s, ax0 + aw / 2, py + 1.38, (3 * aw + 2 * ag) - aw, 0.012, fill=STROKE)
    for i in range(3):
        x = ax0 + i * (aw + ag) + aw / 2
        rect(s, x - 0.006, py + 1.38, 0.012, 0.24, fill=STROKE)

    # fusion
    fy = py + 2.42
    for i in range(3):
        x = ax0 + i * (aw + ag) + aw / 2
        rect(s, x - 0.006, ay + 0.56, 0.012, fy - (ay + 0.56), fill=STROKE)
    rect(s, ax0 + aw / 2, fy, 2 * (aw + ag), 0.012, fill=STROKE)
    rect(s, ix + iw / 2 - 0.006, fy, 0.012, 0.18, fill=STROKE)
    fw = 2.65
    pill(s, ix + (iw - fw) / 2, fy + 0.18, fw, 0.38, "Reciprocal rank fusion", color=TEXT, fill=PANEL2)

    # answer
    ay2 = py + 3.12
    rect(s, ix + iw / 2 - 0.006, fy + 0.56, 0.012, ay2 - (fy + 0.56), fill=STROKE)
    rect(s, ix, ay2, iw, 0.5, fill=blend(ACCENT, PANEL, 0.14), line=ACCENT, radius=0.14)
    text(s, ix, ay2, iw, 0.5,
         [{"runs": [{"t": "Cited passages  →  the agent answers", "size": 10.5, "color": TEXT}],
           "align": PP_ALIGN.CENTER}],
         anchor=MSO_ANCHOR.MIDDLE, align=PP_ALIGN.CENTER)
    text(s, ix, py + 3.78, iw, 0.35,
         [{"runs": [{"t": "Postgres holds vectors + postings · Neo4j projects the graph · every answer cites ids",
                     "size": 8.6, "color": DIM}], "align": PP_ALIGN.CENTER}],
         align=PP_ALIGN.CENTER)

    # right panel: skills
    qx, qw = M + 6.5, 5.23
    rect(s, qx, py, qw, ph, fill=PANEL, line=STROKE, radius=0.045)
    text(s, qx + 0.34, py + 0.28, qw - 0.68, 0.35,
         [{"runs": [{"t": "Skills the agent brings", "size": 15, "font": DISPLAY, "color": TEXT}]}])

    skills = [
        ("TrustPay platform guide", "product"),
        ("Risk case investigation", "Tier 2"),
        ("Risk portfolio sweep", "Tier 3"),
        ("Module design · DDD", "design"),
        ("GhostInit workflow", "build"),
    ]
    sy = py + 0.78
    for name, tag in skills:
        rect(s, qx + 0.34, sy, qw - 0.68, 0.5, fill=PANEL2, line=STROKE, radius=0.14)
        rect(s, qx + 0.52, sy + 0.22, 0.07, 0.07, fill=ACCENT, radius=0.3)
        text(s, qx + 0.74, sy, qw - 2.1, 0.5,
             [{"runs": [{"t": name, "size": 11, "color": TEXT}]}], anchor=MSO_ANCHOR.MIDDLE)
        text(s, qx + qw - 1.42, sy, 0.94, 0.5,
             [{"runs": [{"t": tag, "size": 8.5, "color": MUTED}], "align": PP_ALIGN.RIGHT}],
             anchor=MSO_ANCHOR.MIDDLE, align=PP_ALIGN.RIGHT)
        sy += 0.6

    text(s, qx + 0.34, py + 3.62, qw - 0.68, 0.45,
         [{"runs": [{"t": "Same agent: answers a merchant’s question, then investigates a fraud case.",
                     "size": 8.6, "color": DIM}], "line": 1.15}])

    footer(s, "04 / 04")
    return s


def main():
    prs = Presentation()
    prs.slide_width = Inches(W)
    prs.slide_height = Inches(H)
    prs.core_properties.title = "TrustPay"
    prs.core_properties.author = "TrustPay"
    slide_cover(prs)
    slide_problem(prs)
    slide_tiers(prs)
    slide_knowledge(prs)
    prs.save(OUT)
    print("saved", OUT)


if __name__ == "__main__":
    main()
