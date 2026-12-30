// ملف ناتج من make_page.py، لا تعدّله
#pragma once
const char PAGE[] = R"HTMLPAGE(<!DOCTYPE html>
<html lang="ar" dir="rtl"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>تحكم المنطاد</title>
<style>
*{box-sizing:border-box}
body{margin:0;background:#12202b;color:#eef4f7;font:16px system-ui,Tahoma,sans-serif}
main{max-width:640px;margin:auto;padding:16px;display:grid;gap:16px}
h1{font-size:20px;margin:0}
#demo{color:#ffc857;margin:0}
.view{width:100%;aspect-ratio:4/3;background:#0a1319;border-radius:8px;display:block}
section{background:#1b2e3c;border-radius:8px;padding:14px;display:grid;gap:12px}
.row{display:grid;grid-template-columns:52px 1fr 76px;gap:10px;align-items:center}
.row b{direction:ltr;text-align:left;font-variant-numeric:tabular-nums}
.bar{height:18px;background:#0a1319;border-radius:4px;overflow:hidden}
.bar i{display:block;height:100%;width:0;background:#4cc38a;transition:width .15s}
.bar i.loud{background:#ff6b5e}
input[type=range]{width:100%;direction:ltr;accent-color:#ffc857;height:32px}
label.auto{display:flex;gap:10px;align-items:center;min-height:44px}
label.auto input{width:22px;height:22px}
button{min-height:44px;border:0;border-radius:6px;background:#ffc857;color:#12202b;font:inherit;font-weight:600}
[hidden]{display:none!important}
</style></head><body><main>
<h1>تحكم المنطاد</h1>
<p id="demo" hidden>وضع المحاكاة: الأرقام والصورة غير حقيقية</p>
<p id="err" role="alert" hidden>انقطع الاتصال بالمنطاد</p>
<img class="view" id="cam" alt="بث الكاميرا">
<canvas class="view" id="sim" width="640" height="480" hidden></canvas>
<section>
<div class="row"><span>يسار</span><div class="bar"><i id="bl"></i></div><b id="l">--</b></div>
<div class="row"><span>يمين</span><div class="bar"><i id="br"></i></div><b id="r">--</b></div>
<div class="row"><span>الحد</span><input type="range" id="limit" min="30" max="120" aria-label="حد الصوت"><b id="limitv"></b></div>
</section>
<section>
<label class="auto"><input type="checkbox" id="auto">توجيه الكاميرا نحو الصوت تلقائيًا</label>
<div class="row"><span>أفقي</span><input type="range" id="pan" min="10" max="170" aria-label="الاتجاه الأفقي"><b id="panv"></b></div>
<div class="row"><span>رأسي</span><input type="range" id="tilt" min="40" max="140" aria-label="الاتجاه الرأسي"><b id="tiltv"></b></div>
<button id="center">توسيط الكاميرا</button>
</section>
</main><script>
const $=id=>document.getElementById(id)
const demo=location.protocol==='file:'||location.search.includes('demo')
const S={l:40,r:40,pan:90,tilt:90,auto:0,limit:65}
let src=0
function simulate(){           // شخص يتكلم وينتقل بين اليمين واليسار
  const t=Date.now()/1000
  src=Math.sin(t/3)
  const loud=(Math.sin(t*.7)>-.3?72:45)+Math.random()*3
  S.l=loud-src*4; S.r=loud+src*4
  const d=S.r-S.l
  if(S.auto&&Math.max(S.l,S.r)>=S.limit&&Math.abs(d)>=2)
    S.pan=Math.round(Math.min(170,Math.max(10,90+d*8)))
  const c=$('sim').getContext('2d')
  c.fillStyle='#24435a';c.fillRect(0,0,640,480)
  const x=320+(src*64-(S.pan-90))*7,y=260+(S.tilt-90)*5
  c.fillStyle='#ffc857';c.beginPath();c.arc(x,y,45,0,7);c.fill()
  c.fillRect(x-60,y+55,120,300)
  c.strokeStyle='#eef4f7';c.strokeRect(290,210,60,60)
}
async function send(k,v){
  S[k]=+v
  if(demo)return
  try{await fetch('/set?'+k+'='+v)}catch{}
}
function draw(){
  for(const k of['l','r']){
    $(k).textContent=S[k].toFixed(0)+' dB'
    const b=$('b'+k)
    b.style.width=Math.max(0,Math.min(100,(S[k]-30)/.9))+'%'
    b.className=S[k]>=S.limit?'loud':''
  }
  for(const k of['pan','tilt','limit']){
    if(document.activeElement!==$(k)||(k==='pan'&&S.auto))$(k).value=S[k]
    $(k+'v').textContent=S[k]+(k==='limit'?' dB':'°')
  }
  $('auto').checked=!!S.auto
}
async function tick(){
  if(demo)simulate()
  else try{
    const r=await fetch('/state',{signal:AbortSignal.timeout(3000)})
    Object.assign(S,await r.json());$('err').hidden=true
  }catch{$('err').hidden=false}
  draw();setTimeout(tick,200)
}
for(const k of['pan','tilt','limit'])$(k).onchange=e=>{
  if(k==='pan'&&S.auto)send('auto',0)   // التحكم اليدوي يوقف التلقائي
  send(k,e.target.value)
}
$('auto').onchange=e=>send('auto',e.target.checked?1:0)
$('center').onclick=async()=>{await send('auto',0);await send('pan',90);await send('tilt',90)}
if(demo){$('demo').hidden=$('sim').hidden=false;$('cam').hidden=true}
else $('cam').src='http://'+location.hostname+':81/stream'
tick()
</script></body></html>
)HTMLPAGE";
