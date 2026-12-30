# برنامج سبايك برايم (Pybricks): يستقبل الزاوية من صفحة التحكم ويدوّر القاعدة.
# وجّه الكاميرا إلى المنتصف قبل التشغيل، فموضع البداية هو الصفر.
from pybricks.hubs import PrimeHub
from pybricks.parameters import Port, Stop, Color
from pybricks.pupdevices import Motor
from usys import stdin, stdout

MAX_ANGLE = 80   # أقصى دوران لكل جهة، كي لا يلتف سلك الكاميرا
SPEED = 90       # درجة في الثانية
GEAR = 1         # عدد لفات المحرك لكل لفة من القاعدة

hub = PrimeHub()
motor = None
for port in (Port.A, Port.B, Port.C, Port.D, Port.E, Port.F):
    try:
        motor = Motor(port)
        break
    except OSError:
        pass

if motor is None:
    hub.light.on(Color.RED)
    raise SystemExit("no motor")

motor.reset_angle(0)
hub.light.on(Color.GREEN)
stdout.buffer.write(b"rdy\n")

line = ""
while True:
    c = stdin.buffer.read(1)
    if c != b"\n":
        line = (line + chr(c[0]))[-8:]
        continue
    try:
        angle = max(-MAX_ANGLE, min(MAX_ANGLE, int(line)))
        motor.run_target(SPEED * GEAR, angle * GEAR, Stop.HOLD, wait=False)
    except ValueError:
        pass
    line = ""
