import base64, pathlib
s = pathlib.Path("src")
h = (s/"page.src.html").read_text("utf-8")
h = h.replace("@@LOGO@@", "data:image/jpeg;base64," + base64.b64encode((s/"logo.jpg").read_bytes()).decode()).replace("@@QR@@", (s/"qrcode.js").read_text("utf-8").replace("</script", "<\\/script"))
(s/"page.html").write_text(h, "utf-8")
