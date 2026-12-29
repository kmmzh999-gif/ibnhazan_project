"""يضع page.html داخل firmware/page.h. شغّله بعد أي تعديل على الصفحة."""
from pathlib import Path
d = Path(__file__).parent
html = (d / "page.html").read_text(encoding="utf-8")
(d / "firmware/page.h").write_text(
    '// ملف ناتج من make_page.py، لا تعدّله\n#pragma once\n'
    'const char PAGE[] = R"HTMLPAGE(' + html + ')HTMLPAGE";\n', encoding="utf-8")
