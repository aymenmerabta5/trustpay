import re

import pdfplumber

with pdfplumber.open("data/raw/ons/Prsphys_S2_2023.pdf") as doc:
    page = doc.pages[1]
    words = page.extract_words(use_text_flow=False)

num_re = re.compile(r"^[\d`]+$")
words = sorted(words, key=lambda w: (w["top"], w["x0"]))
lines = []
for w in words:
    if lines and abs(w["top"] - lines[-1]["top"]) <= 3:
        lines[-1]["words"].append(w)
    else:
        lines.append({"top": w["top"], "words": [w]})

for line in lines:
    ws = sorted(line["words"], key=lambda w: w["x0"])
    if not any("Total" in w["text"] for w in ws):
        continue
    print("TOTAL LINE")
    for a, b in zip(ws, ws[1:]):
        gap = round(b["x0"] - a["x1"], 2)
        print(f"  {a['text']!r:>10} -> {b['text']!r:<10} gap={gap}  ({'nums' if num_re.match(a['text']) and num_re.match(b['text']) else 'text'})")
