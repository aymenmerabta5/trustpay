from pathlib import Path

import pdfplumber

GIE = Path("data/raw/gie")
OUT = Path("data/processed/gie_extracted")
OUT.mkdir(parents=True, exist_ok=True)

for pdf in sorted(GIE.glob("*.pdf")):
    chunks = [f"PDF: {pdf.name}"]
    with pdfplumber.open(pdf) as doc:
        chunks.append(f"pages: {len(doc.pages)}")
        for i, page in enumerate(doc.pages):
            text = page.extract_text() or ""
            chunks.append(f"\n--- page {i + 1} ---\n{text}")
            for t_i, table in enumerate(page.extract_tables()):
                chunks.append(f"\n[table {t_i + 1}]")
                for row in table:
                    chunks.append(" | ".join("" if c is None else str(c) for c in row))
    dest = OUT / (pdf.stem + ".txt")
    dest.write_text("\n".join(chunks), encoding="utf-8")
    print("wrote", dest.name, len(chunks), "lines")
