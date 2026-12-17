from pathlib import Path
import numpy as np
from PIL import Image, ImageFilter
OUT=Path(__file__).parent/'textures'; OUT.mkdir(exist_ok=True)
W,H=1920,1080
rng=np.random.default_rng(51)
y,x=np.mgrid[0:H,0:W].astype('float32'); x/=W-1; y/=H-1

def noise(w,h):
    a=rng.integers(0,256,(h,w),dtype=np.uint8)
    return np.asarray(Image.fromarray(a).resize((W,H),Image.Resampling.BICUBIC),dtype=np.float32)/255-.5
n1,n2,n3=noise(8,5),noise(32,18),noise(180,100)
grain=rng.normal(0,.65,(H,W)).astype('float32')
def gauss(cx,cy,sx,sy): return np.exp(-((x-cx)/sx)**2-((y-cy)/sy)**2)
def tint(base, delta, amount): return np.array(base,np.float32)+amount[...,None]*np.array(delta,np.float32)
def save(name,a):
    a=a+grain[...,None]+n3[...,None]*.65
    Image.fromarray(np.clip(a,0,255).astype('uint8')).save(OUT/(name+'.webp'),'WEBP',quality=90,method=5)
# Each theme has a quiet reading field, with local material variation toward corners.
edge=np.clip(((x-.5)**2+(y-.45)**2)*1.9,0,1)
a=tint([29,30,32],[18,17,16],gauss(.05,.06,.49,.38)*.8+gauss(.96,.98,.40,.30)*.55+(n1*.14+n2*.10)*edge)
save('graphite',a)
a=tint([24,35,32],[27,38,31],gauss(.02,.95,.46,.38)*(.72+n1*.48)+gauss(.98,.04,.38,.29)*(.7+n1*.36)+n2*.11*edge)
save('sage',a)
a=tint([20,27,39],[26,37,52],gauss(.96,.10,.44,.44)*.82+gauss(.04,.96,.45,.32)*.38+n1*.08*edge)
save('moon',a)
a=tint([34,29,27],[42,29,17],gauss(.06,.93,.55,.38)*.72+gauss(.94,.06,.42,.38)*.4+n1*.16*edge+n2*.12*edge)
save('coffee',a)
a=tint([32,37,39],[17,20,20],gauss(.13,.05,.62,.45)*.35+n1*.12)
# Layered ink silhouettes, confined to bottom 22%; contours softened with mist.
for j,(base,amp,col) in enumerate([(0.87,.075,[65,73,75]),(.925,.055,[51,59,61]),(.985,.042,[42,49,51])]):
    curve=base-amp*(.38*np.sin(x*13+j*1.9)+.35*np.sin(x*27+j*.7)+.18*np.sin(x*63+j)+.09*np.sin(x*129+j))
    curve-=.045*gauss(.87,.8,.19,.8)
    m=np.clip((y-curve)*135,0,1)*(.58+j*.09)
    m*=.46+.54*(1-gauss(.48,.95,.24,.4))
    a=a*(1-m[...,None])+np.array(col)*m[...,None]
    mist=gauss(.5,base,.6,.035)*.085
    a=a*(1-mist[...,None])+np.array([74,82,83])*mist[...,None]
save('ink',a)
# Satin: broad, non-periodic folds, gated to lower-right and upper-left edges.
q=y-.46*x+.07*np.sin(4*x+2*y)+.034*np.sin(10*x-3*y)
fold=(np.sin(10*q)+.35*np.sin(19*q+1)+.13*np.sin(32*q-1))*.5
fold=fold*.55+.45
mask=gauss(1,.98,.39,.43)+gauss(.0,.0,.30,.35)*.6
a=tint([34,30,42],[37,29,43],mask*(.20+.55*fold)+n1*.12*edge)
save('silk',a)
print('generated',len(list(OUT.glob('*.webp'))),'textures')
