"""Generate original fallback material textures (requires numpy and Pillow)."""
import numpy as np
from PIL import Image
from pathlib import Path
import io,base64,json
W,H=1100,220
x,y=np.meshgrid(np.linspace(0,1,W),np.linspace(1,0,H));p=x*W/H;q=y
rng=np.random.default_rng(84)
def sm(a,b,v):
 z=np.clip((v-a)/(b-a),0,1);return z*z*(3-2*z)
def noise(x,y):
 ix=np.floor(x);iy=np.floor(y);f=sm(0,1,x-ix);g=sm(0,1,y-iy)
 def h(a,b):
  v=np.sin(a*127.1+b*311.7)*43758.5453;return v-np.floor(v)
 return (h(ix,iy)*(1-f)+h(ix+1,iy)*f)*(1-g)+(h(ix,iy+1)*(1-f)+h(ix+1,iy+1)*f)*g
def fb(x,y):
 s=np.zeros_like(x);a=.5
 for i in range(6):
  s+=a*noise(x,y);x,y=(.8*x+.6*y)*2.03+7.1,(-.6*x+.8*y)*2.03+7.1;a*=.5
 return s
def rid(d,k):return np.exp(-np.abs(d)*k)
def rgb(c):return np.array(c)
def field(v,c):return v[...,None]*rgb(c)
def mix(a,b,v):return rgb(a)+(rgb(b)-rgb(a))*v[...,None]
def warp(a,b):return fb(a+7.1,b+2.3),fb(a+2.2,b+8.7)
textures={}
# Dense warped cloud bands and bright emission knots, with a separate star field.
a,b=p*1.7,q*1.7;u,v=warp(a*1.2,b*1.2);n=fb(a+3.5*u,b+3.5*v);f=fb(a*6+u*3,b*6+v*3)
path=.25+.49*sm(.34,1,x)+.11*np.sin(x*14+.4);d=y-path+(n-.48)*.85;cloud=np.exp(-d*d*10)*sm(.25,.95,x);fil=rid(d+(f-.5)*.32,20);body=cloud*np.maximum(n,.01)**1.6*2.3
col=mix([.035,.045,.11],[.12,.10,.24],y)+body[...,None]*mix([.18,.24,.72],[.68,.16,.64],sm(.37,.73,n))+field(fil*cloud*(.35+f*.9),[.76,.20,.51])+field(fil**2.5*cloud*.6,[1,.49,.50]);col+=field(cloud*f**3,[.30,.35,.8])
for _ in range(145):
 sx,sy=rng.random(2);r=rng.uniform(.0008,.0024);alpha=rng.uniform(.15,.9);dd=((x-sx)*5)**2+(y-sy)**2;col+=field(np.exp(-dd/(r*5)**2)*alpha,[.8,.8,1])
textures['nebula']=col
# Caustic filaments with broad blue scattering.
a,b=p*1.55,q*1.55;u,v=warp(a,b);f=np.sin(a*2.8+2.9*u+np.sin(b*3.4))+np.sin(b*4.3+a*.6+3.3*v);g=np.sin(a*4.4-b*3.8+4.4*v)+.55*np.sin(b*6.1+u*4);m=sm(.23,1,x)*(.36+.64*y)+.1
col=mix([.05,.12,.20],[.08,.19,.29],y)+field(rid(f,3.2)*m*.48,[.05,.31,.49])+field((rid(f,13)*.62+rid(g,18)*.35)*m,[.21,.57,.87])+field(rid(f,39)*m**2*.85,[.64,.85,1]);textures['ripple']=col
# Polished obsidian: broad curved facet plus narrow specular rim.
d=y-(.11+.86*x**2.65+.09*np.sin(x*6.5+.5));tip=np.exp(-((x-.88)*8)**2)
col=mix([.017,.025,.046],[.035,.045,.075],y)+field(sm(-.012,.012,d)*(.4+.6*x),[.045,.062,.106])+field(rid(d,13)*(.22+.78*tip),[.13,.22,.39])+field(rid(d,85)*(.18+.82*tip),[.50,.68,1])+field(rid(d+.017,165)*tip*.7,[.65,.78,1]);textures['obsidian']=col
# Dawn horizon with local sun and fog scattering.
horizon=.27+.15*np.sin(x*5.2-.7)+.13*np.sin(x*10.3+.8)+.37*x**4;d=y-horizon;glow=np.exp(-((x-.91)*4.8)**2-((y-.71)*3)**2);sun=((x-.887)*W/H)**2+(y-.66)**2
col=mix([.24,.25,.39],[.20,.20,.34],y)+field(glow,[.29,.17,.20])+field(fb(p*2,q*2),[.10,.10,.17])+field(rid(d,9)*glow*.8,[.49,.22,.15])+field(rid(d,60)*(.10+.9*glow),[.77,.42,.26]);disk=(1-sm(.095,.113,np.sqrt(sun)))*sm(-.01,.025,d);col=col*(1-disk[...,None])+field(disk,[1,.86,.64]);col+=field(np.exp(-sun*17),[.25,.12,.08]);textures['dawn']=col
# Digital circuit paths and a dissolving matrix.
col=mix([.025,.055,.115],[.06,.04,.13],x);gx=p*13;gy=q*13;dot=1-sm(.035,.13,np.hypot(gx%1-.5,gy%1-.5));fade=sm(.36,.96,x)*(.22+.78*np.sin(y*np.pi));col+=field(dot*fade*(.45+.55*noise(np.floor(gx),np.floor(gy)))*.75,[.4,.42,1])
def seg(a,b):
 dx=b[0]-a[0];dy=b[1]-a[1];v=np.clip(((x-a[0])*dx+(y-a[1])*dy)/(dx*dx+dy*dy),0,1);return np.hypot(x-a[0]-dx*v,y-a[1]-dy*v)
for points,c in [([(.53,0),(.56,.09),(.73,.09),(.76,0)],[.08,.47,1]),([(.72,1),(.745,.89),(.86,.89),(.89,1)],[.84,.18,.71])]:
 dist=np.minimum.reduce([seg(a,b) for a,b in zip(points,points[1:])]);col+=field(rid(dist,280)*.8,c)
textures['cyber']=col
# Jade mineral bands and irregular gold veins.
a,b=p*1.25,q*1.25;u,v=warp(a*.7,b*.7);n=fb(a+4.5*u,b+4.5*v);f=fb(a*3+u*4,b*3+v*4);band=np.sin(a*2.2-b*5+6*n+np.sin(a*1.1)*1.5);m=sm(.25,.95,x);marble=sm(-.65,.8,band)*(.3+.7*n)*m
col=mix([.025,.13,.13],[.045,.20,.18],y)+marble[...,None]*mix([.04,.22,.18],[.35,.67,.50],sm(.28,.72,n))+field(rid(band,2.6)**2*m*(.45+f),[.23,.48,.36]);vein=np.sin(a*3.4-b*6.3+5*n+2*f);col+=field(rid(vein,65)*sm(.43,.77,n)*m*.9,[.91,.63,.22])+field(rid(band,21)*m*m*.34,[.78,.94,.72]);textures['jade']=col
# Silk: overlapping soft folds, sharp anisotropic highlights and fine grain.
d=y-(.30+.53*x**1.65+.16*np.sin(x*7.4+.7));d2=y-(.89-.5*np.sin(x*2.9+.2)+.17*np.sin(x*7));d3=y-(.03+.72*x**1.7+.08*np.sin(x*11));col=mix([.17,.18,.32],[.24,.25,.42],y)-field(rid(d+.095,10)*x,[.07,.07,.12])+field(rid(d,8)*(.3+.7*x),[.36,.33,.52])+field(rid(d,32)*sm(.18,.84,x)*.75,[.65,.57,.77])+field(rid(d2,12)*.55,[.33,.31,.54])+field(rid(d2,42)*sm(.30,.95,x)*.75,[.58,.50,.76])+field(rid(d3,12)*.55,[.25,.24,.42]);textures['silk']=col
# Voronoi mineral facets, molten seams and branching micro-fractures.
a,b=p*1.45,q*1.45;u,v=warp(a*.72,b*.72);a+=(u-.5)*.42;b+=(v-.5)*.42;ix=np.floor(a);iy=np.floor(b);best=np.full_like(x,100.);second=best.copy();cid=np.zeros_like(x)
for j in range(-2,3):
 for i in range(-2,3):
  ax=ix+i;ay=iy+j;h=np.sin(ax*127.1+ay*311.7)*43758.5453;h=h%1;k=(np.sin((ax+19)*127.1+(ay+19)*311.7)*43758.5453)%1;dist=(ax+h-a)**2+(ay+k-b)**2;new=dist<best;second=np.where(new,best,np.minimum(second,dist));cid=np.where(new,h,cid);best=np.minimum(best,dist)
d=np.sqrt(second)-np.sqrt(best);n=fb(a*3,b*3);m=sm(.3,.94,x);crack=rid(d,30);hot=crack*m**.7*(.32+.68*noise(a*.8,b*.8));col=mix([.055,.044,.056],[.14,.087,.083],cid)*(.8+.36*n[...,None])+field(m,[.08,.037,.026])+field(rid(d,6)*m*.65,[.58,.12,.015])+field(hot*1.4,[1,.29,.025])+field(crack**3*m**1.6*1.15,[1,.80,.28]);seam=y-(.17+.58*sm(.48,1,x)+.08*np.sin(x*24));col+=field(rid(seam,16)*m,[.56,.12,.015])+field(rid(seam,100)*m*.75,[1,.49,.07]);textures['lava']=col
out={}
for key,col in textures.items():
 # subtle noise and dark left side for readability, not baked-in UI.
 base=col.mean(axis=(0,1))*.55;read=.66+.34*sm(.15,.8,x);col=base+(col-base)*read[...,None];col+=rng.normal(0,.006,(H,W,1));im=Image.fromarray(np.uint8(np.clip(col,0,1)*255));buf=io.BytesIO();im.save(buf,format='WEBP',quality=90);out[key]='data:image/webp;base64,'+base64.b64encode(buf.getvalue()).decode()
Path(__file__).with_name('fallback-textures.js').write_text('window.OrcaMaterialTextures='+json.dumps(out,separators=(',',':'))+';\n')
