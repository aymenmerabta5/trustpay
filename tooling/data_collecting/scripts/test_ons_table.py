import pdfplumber

with pdfplumber.open("data/raw/ons/Prsphys_S2_2023.pdf") as doc:
    page = doc.pages[1]
    tables = page.extract_tables()
    print("tables:", len(tables))
    for t in tables:
        print("shape:", len(t), "x", len(t[0]) if t else 0)
        for row in t[:4]:
            print(row)
        print("...")
        for row in t[-3:]:
            print(row)
    # also dump with explicit table settings
    t2 = page.extract_table({
        "vertical_strategy": "text",
        "horizontal_strategy": "text",
        "min_words_vertical": 2,
    })
    print("\nwith settings:", None if t2 is None else (len(t2), len(t2[0])))
    if t2:
        for row in t2[:3]:
            print(row)
