#!/usr/bin/env python3
"""يبني «سبورة العلوم»: ملف HTML واحد بلا إنترنت — المكتبات مضغوطة ومضمّنة وتُفكّ عند الطلب."""
import base64, gzip, pathlib, sys

HERE = pathlib.Path(__file__).parent
LIB = HERE / "lib"

src = (HERE / "app.src.html").read_text(encoding="utf-8")
items = {
    "pptxLibSrc":  (LIB / "lib-pptx.js").read_bytes(),
    "pdfLibSrc":   (LIB / "pdf.min.mjs").read_bytes(),
    "pdfWorkerSrc":(LIB / "pdf.worker.min.mjs").read_bytes(),
}
for k, data in items.items():
    block = ('<script type="text/plain" id="%s" data-gz="1">%s</script>'
             % (k, base64.b64encode(gzip.compress(data, 9)).decode("ascii")))
    src = src.replace("<!--%s-->" % k, block)

dest = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else HERE / "science-board.html"
dest.write_text(src, encoding="utf-8")
print(f"wrote {dest}  ({dest.stat().st_size/1e6:.2f} MB)")
