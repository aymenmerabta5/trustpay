import re
from collections import defaultdict

import pdfplumber

with pdfplumber.open("data/raw/ons/Prsphys_S2_2023.pdf") as doc:
    page = doc.pages[1]
    words = page.extract_words(use_text_flow=False)

# cluster lines by top with tolerance
words = sorted(words, key=lambda w: (w["top"], w["x0"]))
lines = []
for w in words:
    if lines and abs(w["top"] - lines[-1]["top"]) <= 3:
        lines[-1]["words"].append(w)
    else:
        lines.append({"top": w["top"], "words": [w]})

num_re = re.compile(r"^[\d`]+$")


def merge_numbers(ws):
    """Merge adjacent numeric tokens separated by a small gap (thousands separator)."""
    merged = []
    for w in sorted(ws, key=lambda w: w["x0"]):
        if merged and num_re.match(w["text"]) and num_re.match(merged[-1]["text"]) and w["x0"] - merged[-1]["x1"] <= 5:
            prev = merged[-1]
            merged[-1] = {"text": prev["text"] + w["text"], "x0": prev["x0"], "x1": w["x1"]}
        else:
            merged.append({"text": w["text"], "x0": w["x0"], "x1": w["x1"]})
    return merged


all_lines = [merge_numbers(l["words"]) for l in lines]

edges = sorted({round(t["x1"]) for line in all_lines for t in line if num_re.match(t["text"])})
clusters = []
for e in edges:
    if clusters and e - clusters[-1][-1] <= 3:
        clusters[-1].append(e)
    else:
        clusters.append([e])
centers = [sum(c) / len(c) for c in clusters]
print("column clusters:", len(centers))

rows = []
for line in all_lines:
    name = " ".join(t["text"] for t in line if not num_re.match(t["text"]))
    cells = defaultdict(list)
    for t in line:
        if num_re.match(t["text"]):
            idx = min(range(len(centers)), key=lambda i: abs(centers[i] - t["x1"]))
            cells[idx].append(t["text"])
    if not cells:
        continue
    row = [name] + [",".join(cells[i]) if len(cells[i]) > 1 else cells[i][0] for i in sorted(cells)]
    rows.append(row)

print("rows:", len(rows))
for r in rows[:6]:
    print(r)
print("...")
for r in rows[-3:]:
    print(r)
