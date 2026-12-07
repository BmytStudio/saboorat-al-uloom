#!/usr/bin/env python3
"""يحقن مكتبة الأيقونات من data.json داخل app2.src.html بين العلامتين SCI_LIB_START/END."""
import json, pathlib, sys

base = pathlib.Path(__file__).resolve().parent
proj = base.parent
src = proj / "app2.src.html"
data = json.loads((base / "data.json").read_text(encoding="utf-8"))

# ترتيب ثابت: المجال ثم الاسم كما ورد
order = ["عام", "أحياء", "كيمياء", "فيزياء", "أرض", "فضاء", "بيئة"]
data.sort(key=lambda i: (order.index(i["dom"]) if i["dom"] in order else 99,))

lines = []
for it in data:
    parts = ",".join(f'"{k}":{json.dumps(it[k], ensure_ascii=False)}' for k in ("id", "name", "dom", "c1", "c2", "c3", "body"))
    lines.append("{" + parts + "}")
block = "const SCI_LIB=[\n" + ",\n".join(lines) + "\n];"

t = src.read_text(encoding="utf-8")
a = t.index("/*SCI_LIB_START*/") + len("/*SCI_LIB_START*/")
b = t.index("/*SCI_LIB_END*/")
t = t[:a] + "\n" + block + "\n" + t[b:]
src.write_text(t, encoding="utf-8")
print(f"injected {len(data)} icons · app2.src.html = {len(t)} chars")
