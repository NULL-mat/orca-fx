import math, random, json
from pathlib import Path
P=Path(__file__).parent
# Each motif is a scalable decorative SVG, not a crop of the reference.
G=[('宇宙幻想',[('whale','星海鲸歌','#181b45','#9a9cff'),('blackhole','黑洞浩瀚','#211529','#ff9e60'),('nebula','星云折叠','#1a2046','#b49bff'),('galaxy','银河碎屑','#171b3b','#8faaff')]),('晶核能量',[('quantum','量子晶体','#20183e','#b898ff'),('pulse','能量脉冲','#152441','#64c7ff'),('reactor','核心反应堆','#29202a','#ffc378'),('lattice','晶格生长','#162c43','#a7e6ff')]),('流体异质',[('iridescent','液态虹彩','#23223d','#b2b9ff'),('gel','玻色凝胶','#242047','#b2c2ff'),('mercury','水银环流','#1c2638','#c2d5ef'),('ink','流光油墨','#251737','#ed96ff')]),('自然灵境',[('sakura','繁樱流舞','#382335','#ffb0d4'),('maple','枫焰秋境','#38241c','#ffad62'),('rain','雨夜玻璃','#112a3c','#81d7ed'),('frost','霜绒雪境','#192e43','#c0e9ff')]),('科技未来',[('grid','赛博格栅','#152344','#759bff'),('matrix','数字矩阵','#211a48','#a38dff'),('holo','全息投影','#142d47','#69dcff'),('neural','神经网络','#152b42','#75baff')]),('神秘魔法',[('magic','魔法咒印','#271940','#c397ff'),('butterfly','灵蝶幻境','#2a1c42','#eda8ff'),('rune','符文流光','#172c49','#a1d2ff'),('crystal','秘境水晶','#241c40','#c4a0ff')])]
def art(id,edge):
 r=random.Random(id); s=[]
 def add(x):s.append(x)
 def path(d,stroke=edge,w=1,opacity=1,fill='none',extra=''):
  add(f'<path d="{d}" fill="{fill}" stroke="{stroke}" stroke-width="{w}" opacity="{opacity}" stroke-linecap="round" stroke-linejoin="round" {extra}/>')
 def circ(x,y,rr,fill=edge,o=1,extra=''):
  add(f'<circle cx="{x:.2f}" cy="{y:.2f}" r="{rr:.2f}" fill="{fill}" opacity="{o}" {extra}/>')
 def ell(x,y,rx,ry,stroke=edge,w=1,o=.8,angle=0,fill='none'):
  add(f'<ellipse cx="{x}" cy="{y}" rx="{rx}" ry="{ry}" fill="{fill}" stroke="{stroke}" stroke-width="{w}" opacity="{o}" transform="rotate({angle} {x} {y})"/>')
 def star(x,y,z,o=.8):path(f'M{x-z} {y} Q{x} {y-1} {x} {y-z} Q{x+1} {y} {x+z} {y} Q{x} {y+1} {x} {y+z} Q{x-1} {y} {x-z} {y}', 'none',0,o,'#e5efff')
 def dust(n=65):
  for i in range(n):
   x=r.uniform(20,472);y=r.uniform(8,174);o=r.uniform(.12,.75)*(x/480)**.7
   if i%11==0:star(round(x,1),round(y,1),r.uniform(1.6,3.5),o)
   else:circ(x,y,r.uniform(.25,1.4),r.choice([edge,'#ffffff','#84a9fa']),round(o,2))
 def halo(x,y,rx,ry):ell(x,y,rx,ry,'none',0,.75,0,'url(#halo)')
 def ribbon(y,c,amp=20,phase=0,width=18):
  d=f'M0 {y+15} C100 {y+amp} 180 {y-amp} 255 {y+phase} S410 {y-amp} 480 {y-25}'
  path(d,c,width,.18,extra='filter="url(#blur)"');path(d,c,width*.45,.35);path(d,'#f2e8ff',.65,.65)
 def gem(x,y,h,angle=0):
  w=h*.36;add(f'<g transform="translate({x} {y}) rotate({angle})">');path(f'M0 {-h*.65} L{w} {-h*.12} L{w*.62} {h*.5} L0 {h*.76} L{-w*.72} {h*.39} L{-w} {-h*.1} Z',edge,.9,.94,'url(#gem)');path(f'M0 {-h*.65} L0 {h*.76} M{-w} {-h*.1} L{w} {-h*.12} M{-w} {-h*.1} L0 {h*.28} L{w} {-h*.12} M0 {h*.28} L{w*.62} {h*.5}', '#d8f4ff',.65,.7);path(f'M0 {-h*.65} L{w} {-h*.12} L0 {h*.28} Z','none',0,.55,'#a8eaff');add('</g>')
 def ring(x,y,R,c=edge):
  halo(x,y,R*1.5,R*1.5)
  for k in range(3):ell(x,y,R-k*8,R-k*8,c,1 if k!=1 else 2,.7-k*.15)
  for i in range(32):
   a=i*math.tau/32;ri=R-(7 if i%4==0 else 3);path(f'M{x+ri*math.cos(a):.2f} {y+ri*math.sin(a):.2f} L{x+R*math.cos(a):.2f} {y+R*math.sin(a):.2f}',c,1,.7)
 if id=='whale':
  dust(90);halo(320,70,155,75)
  for k in range(4):ell(270,90,202-k*12,49+k*8,['#90baff','#dcb3ff','#9a8cff',edge][k],.8, .45,-12+k*7)
  add('<g transform="translate(128 5) scale(1.12)">')
  body='M15 96 C42 71 43 48 78 27 C125 -2 198 -4 233 12 C249 20 245 36 226 49 C196 72 135 78 83 84 C60 89 43 99 22 112 C26 99 19 99 0 101 Q8 91 15 96Z'
  path(body,'#b8edff',1.3,1,'url(#whale)');path('M70 76 C117 71 185 62 226 35 Q202 72 130 80Z','#b9eaff',.7,.92,'url(#belly)')
  path('M120 70 Q98 101 62 113 Q77 90 92 76Z','#a4e0ff',1,.94,'url(#whale)');path('M154 62 Q136 97 111 100 Q120 76 129 68Z','#b7dfff',.8,.7,'url(#gem)');path('M37 79 Q18 66 0 70 Q10 88 28 91 Q5 100 0 117 Q23 115 43 96','#a4e0ff',.8,.9,'url(#whale)')
  for i in range(8):path(f'M{90+i*12} {75-i*.7} Q{112+i*11} {64-i*.6} {132+i*10} {60-i*.4}','#b8eaff',.55,.44)
  for i in range(105):
   x=r.uniform(75,221);y=r.uniform(18,53);circ(x,y,r.uniform(.25,.8),'#e4f8ff',r.uniform(.15,.7))
  circ(218,28,2.3,'#102749',1);circ(218.5,27.6,.7,'white');path('M228 40 Q235 37 240 32','#c1eaff',.7,.65);add('</g>')
 elif id=='blackhole':
  dust(65);halo(375,92,105,85)
  for i in range(20):
   y=55+i*3.9;d=f'M35 {y+30} C200 {y-52} 276 {y+59} 348 {y} S430 {y-55} 470 {y-14}'
   path(d,r.choice(['#a951ea','#ff9e62','#ffc8a4','#685ad0']),r.uniform(.5,2.5),.3+i*.015)
  for i in range(12):ell(374,88,58+i*1.5,29+i*2.5,r.choice(['#ff8a58','#ffe1a0','#d468e4']),1.2,.75,-23+i*2)
  circ(374,88,32,'#070914',1);ell(374,88,35,35,'#ffce9b',2.5,.95);ell(374,88,38,38,'#ff7d46',4,.45)
 elif id=='nebula':
  dust(85)
  for i in range(15):
   y=128-i*4;path(f'M72 {y+30} C180 {y-24} 235 {y+40} 315 {y-20} S410 {y-55} 480 {y-68}',r.choice(['#9e79ee','#527ee4','#e6a4ff','#6fd5ff']),r.uniform(8,29),.16,extra='filter="url(#blur)"')
  for i in range(9):ribbon(140-i*6,'#a6baff',30,i*4,6)
 elif id in ('galaxy','quantum','crystal','lattice'):
  dust(75);halo(385,105,130,72)
  if id=='galaxy':
   for i in range(14):gem(r.randint(180,470),r.randint(20,155),r.randint(7,21),r.randint(-50,50))
  else:
   for x,y,h,a in [(365,114,76,-27),(410,93,114,14),(438,130,54,37),(326,135,43,-48),(390,145,35,58)]:gem(x,y,h,a)
   for i in range(10):gem(r.randint(225,475),r.randint(20,160),r.randint(7,17),r.randint(-50,50))
   if id=='lattice':
    for i in range(9):path(f'M{310+i*15} 171 l{r.randint(-55,55)} {-r.randint(35,95)}', '#c1ebff',.8,.5)
 elif id=='pulse':
  dust(35)
  for i,c in enumerate(['#7588ff','#c28bff','#6cdfff','#a9c7ff']):
   d='M0 115 '+' '.join(f'L{x} {90+math.sin(x/30+i*.8)* (8+32*(x/480)**2):.2f}' for x in range(0,481,4));path(d,c,12,.16,extra='filter="url(#blur)"');path(d,c,2,.9)
 elif id in ('reactor','magic','holo'):
  dust(50);x=378;y=90
  if id=='holo':
   for i in range(6):ell(380,45+i*15,55-i*4,13,edge,1.5,.85-i*.09);path('M325 45 L358 139 M435 45 L402 139',edge,.8,.3);halo(380,90,80,80)
  else:
   ring(x,y,58);ring(x,y,39,'#ffe1a8' if id=='reactor' else '#e9bdff')
   if id=='reactor':circ(x,y,23,'url(#core)',.95);circ(x,y,8,'#fff7d2',.9)
   else:
    for offset in (0,math.pi/3):
     pts=[(x+37*math.cos(offset+i*math.tau/3-math.pi/2),y+37*math.sin(offset+i*math.tau/3-math.pi/2)) for i in range(3)];path('M'+' L'.join(f'{a:.1f} {b:.1f}' for a,b in pts)+' Z', '#f0ccff',1,.92)
    for i in range(12):
     a=i*math.tau/12;add(f'<text x="{x+48*math.cos(a):.2f}" y="{y+48*math.sin(a):.2f}" fill="#e2bdff" font-size="8" text-anchor="middle">{r.choice("◇✦△⊕✧")}</text>')
 elif id in ('iridescent','mercury','ink'):
  cols={'iridescent':['#72dfd2','#eb91f1','#ffda88','#8aa2ff'],'mercury':['#e2f0ff','#7e91aa','#ffffff','#647793'],'ink':['#f782ce','#f3ab6a','#875bfa','#5298ff']}[id]
  for i in range(10):
   y=37+i*13;d=f'M0 {y+25} C130 {y+55} 210 {y-75} 310 {y-15} S435 {y+30} 480 {y-40}';path(d,cols[i%4],25,.13,extra='filter="url(#blur)"');path(d,cols[i%4],10,.34);path(d,cols[(i+1)%4],1.1,.83)
  if id=='mercury':
   for i in range(5):ell(390,90,70-i*7,36-i*5,cols[i%4],2,.7,-28)
 elif id=='gel':
  dust(30)
  for x,y,rr in [(365,66,34),(420,104,31),(310,124,20),(451,50,12),(392,145,15)]:circ(x,y,rr,'url(#bubble)',.92, f'stroke="{edge}" stroke-width=".8"');ell(x-rr*.28,y-rr*.43,rr*.33,rr*.11,'none',0,.75,-23,'#e4eeff')
 elif id in ('sakura','maple','butterfly'):
  dust(40)
  for i in range(22 if id!='butterfly' else 7):
   x=r.randint(215,465);y=r.randint(12,162);z=r.uniform(.3,1.15);a=r.randint(-60,65);add(f'<g transform="translate({x} {y}) rotate({a}) scale({z})">')
   if id=='sakura':
    for j in range(5):add(f'<path d="M0 0 C-12 -5 -12 -23 -3 -21 L0 -17 L3 -21 C12 -23 12 -5 0 0" fill="url(#petal)" stroke="#ffd4ea" stroke-width=".55" transform="rotate({j*72})"/>')
    circ(0,0,2.8,'#fff0aa');
    for j in range(5):circ(math.cos(j*1.26)*5,math.sin(j*1.26)*5,.7,'#ffdeaa')
   elif id=='maple':path('M0 20 L-3 7 L-19 9 L-12 1 L-25 -8 L-10 -7 L-11 -22 L-2 -12 L0 -30 L7 -12 L17 -22 L15 -7 L28 -9 L17 1 L22 9 L5 7 Z','#ffc383',.65,.95,'url(#petal)');path('M0 17 L0 -22 M0 3 L-15 -6 M0 3 L15 -6','#f9d79c',.65,.65)
   else:
    for sign in [-1,1]:
     add(f'<g transform="scale({sign} 1)">');path('M0 0 C-4 -22 -33 -32 -38 -22 C-41 -7 -20 3 -4 5 C-31 1 -30 23 -19 22 Q-7 20 0 0Z','#f5c7ff',.8,.92,'url(#gem)');path('M0 0 L-28 -20 M0 0 L-32 -9 M0 0 L-20 16','#e1ceff',.55,.65);add('</g>')
    path('M0 -9 V11 M0 -7 Q-5 -18 -10 -19 M0 -7 Q5 -18 10 -19','#f8e1ff',1,.95)
   add('</g>')
 elif id in ('rain','frost'):
  dust(40)
  for i in range(35):
   x=r.randint(100,470);y=r.randint(4,165);z=r.uniform(2,8)
   if id=='rain':path(f'M{x} {y-z*2} Q{x-z} {y} {x-z} {y+z} A{z} {z} 0 0 0 {x+z} {y+z} Q{x+z} {y} {x} {y-z*2} Z',edge,.55,.62,'url(#bubble)');path(f'M{x-z*.4} {y+z*.1} l0 {z*.5}','#efffff',.65,.75)
   else:
    for j in range(6):
     a=j*math.tau/6;xx=x+z*math.cos(a);yy=y+z*math.sin(a);path(f'M{x} {y} L{xx:.2f} {yy:.2f}','#d8f5ff',.65,.75)
     for k in (-1,1):path(f'M{x+z*.6*math.cos(a):.2f} {y+z*.6*math.sin(a):.2f} l{z*.36*math.cos(a+k*.9):.2f} {z*.36*math.sin(a+k*.9):.2f}','#b5e9ff',.5,.65)
  if id=='rain':
   for i in range(16):x=r.randint(150,480);path(f'M{x} 0 v{r.randint(8,55)}',edge,.6,.3)
 elif id in ('grid','matrix','neural','rune'):
  dust(35)
  if id=='grid':
   for i in range(20):x=120+i*19;path(f'M{x} 0 V180',edge,.7,.25+i*.02)
   for y in range(0,181,19):path(f'M100 {y} H480',edge,.7,.38)
   for i in range(12):x=r.randint(200,460);y=r.randint(5,150);path(f'M{x} {y} h14 l8 8 h17', '#95c7ff',1,.8)
  elif id=='matrix':
   for i in range(88):
    x=r.randrange(16,39)*12;y=r.randrange(0,15)*12;z=r.choice([3,5,8,10]);add(f'<rect x="{x}" y="{y}" width="{z}" height="{z}" fill="{r.choice([edge,"#6751ef","#dc8dff","#688bff"])}" opacity="{round(r.uniform(.15,.85)*(x/480)**2,2)}"/>')
  elif id=='neural':
   pts=[(r.randint(180,475),r.randint(5,175)) for _ in range(30)]
   for i,(x,y) in enumerate(pts):
    for a,b in pts[i+1:]:
     if math.hypot(a-x,b-y)<67:path(f'M{x} {y} L{a} {b}',edge,.75,.35)
    circ(x,y,r.uniform(1,3),'url(#core)',.95)
  else:
   for i in range(85):
    x=r.randint(170,470);y=r.randint(5,170);add(f'<text x="{x}" y="{y}" font-size="{r.randint(6,13)}" fill="{edge}" opacity="{r.uniform(.15,.7):.2f}">{r.choice("ᚠᚢᚦᚱᚲᚷᚹᛟ◇⊕")}</text>')
 return f'''<svg xmlns="http://www.w3.org/2000/svg" width="480" height="180" viewBox="0 0 480 180"><defs>
 <radialGradient id="halo"><stop stop-color="{edge}" stop-opacity=".3"/><stop offset="1" stop-color="{edge}" stop-opacity="0"/></radialGradient>
 <linearGradient id="gem" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#d8f7ff"/><stop offset=".28" stop-color="{edge}"/><stop offset=".55" stop-color="#4b63b5"/><stop offset=".8" stop-color="#bb9aff"/><stop offset="1" stop-color="#202a66"/></linearGradient>
 <linearGradient id="whale" x1="0" y1="0" x2=".4" y2="1"><stop stop-color="#e8f9ff"/><stop offset=".2" stop-color="#82d5ff"/><stop offset=".45" stop-color="#317ec9"/><stop offset=".75" stop-color="#5f8ce3"/><stop offset="1" stop-color="#d5e8ff"/></linearGradient>
 <linearGradient id="belly" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#5e9bdb"/><stop offset="1" stop-color="#edf4ff"/></linearGradient>
 <radialGradient id="bubble" cx=".27" cy=".22" r=".85"><stop stop-color="#f4fbff" stop-opacity=".85"/><stop offset=".18" stop-color="{edge}" stop-opacity=".48"/><stop offset=".65" stop-color="#2a345c" stop-opacity=".15"/><stop offset=".88" stop-color="{edge}" stop-opacity=".45"/><stop offset="1" stop-color="#ddf2ff" stop-opacity=".8"/></radialGradient>
 <radialGradient id="core"><stop stop-color="#fff"/><stop offset=".32" stop-color="#fff2c0"/><stop offset=".62" stop-color="{edge}"/><stop offset="1" stop-color="{edge}" stop-opacity="0"/></radialGradient>
 <linearGradient id="petal" x1="0" y1="0" x2=".5" y2="1"><stop stop-color="#fff0f3"/><stop offset=".45" stop-color="{edge}"/><stop offset="1" stop-color="#ab526c"/></linearGradient>
 <filter id="blur" x="-30%" y="-70%" width="160%" height="240%"><feGaussianBlur stdDeviation="6"/></filter></defs>{''.join(s)}</svg>'''
import urllib.parse
presets={}; assets={}
for group,items in G:
 for id,name,base,edge in items:
  presets[id]=dict(id=id,name=name,group=group,base=base,edge=edge);assets[id]='data:image/svg+xml,'+urllib.parse.quote(art(id,edge),safe='')
(P/'advanced-art.js').write_text('/* Generated by generate-art.py */\nwindow.OrcaAdvancedBubbleAssets='+json.dumps(assets,ensure_ascii=False,separators=(',',':'))+';\nwindow.OrcaAdvancedBubblePresets='+json.dumps(presets,ensure_ascii=False,separators=(',',':'))+';\n')
print(len(assets), 'assets')
