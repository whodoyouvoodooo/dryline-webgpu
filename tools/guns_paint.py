"""Paints a gun by its shape: for every texel of an unwrap without overlaps it finds the place on the gun, and from that decides
coat, wear on outer edges, dust in the corners, scratches and lettering. Used by guns_new.py; needs numpy, scipy and Pillow."""
import numpy as np
from PIL import Image,ImageDraw,ImageFont,ImageFilter
from scipy import ndimage as nd
from scipy.spatial import cKDTree
unit=lambda v:v/np.maximum(np.linalg.norm(v,axis=-1,keepdims=True),1e-9)
LAT=np.random.default_rng(3).random((48,48,48)).astype(np.float32)
def cloud(P,freq,seed=0):return nd.map_coordinates(LAT,(np.asarray(P)*freq+seed*7.31).T%47,order=1)
def fbm(P,freq,seed=0,n=4):return sum(cloud(P,freq*2**k,seed+k)*.5**k for k in range(n))/sum(.5**k for k in range(n))
def raster(U,P,N,part,n):
    """Texel by texel: place, normal and piece. U: corners in the atlas, v downwards."""
    pos=np.zeros((n,n,3),np.float32);nor=np.zeros((n,n,3),np.float32);who=np.full((n,n),-1,np.int16)
    for a in range(0,len(U),3):
        u=U[a:a+3]*n-.5;lo=np.maximum(np.floor(u.min(0)-.5),0).astype(int);hi=np.minimum(np.ceil(u.max(0)+.5),n-1).astype(int)
        if (hi<lo).any():continue
        x,y=np.meshgrid(np.arange(lo[0],hi[0]+1),np.arange(lo[1],hi[1]+1));e,f=u[1]-u[0],u[2]-u[0];D=e[0]*f[1]-e[1]*f[0]
        if abs(D)<1e-6:continue
        wx,wy=x-u[0,0],y-u[0,1];s=(wx*f[1]-wy*f[0])/D;t=(e[0]*wy-e[1]*wx)/D;pad=.02+.5/max(np.sqrt(abs(D)),1);ok=(s>-pad)&(t>-pad)&(s+t<1+pad)&((who[y,x]<0)|((s>=0)&(t>=0)&(s+t<=1)))
        if not ok.any():continue
        s,t=np.clip(s[ok],0,1)[:,None],np.clip(t[ok],0,1)[:,None];i=(y[ok],x[ok]);pos[i]=P[a]*(1-s-t)+P[a+1]*s+P[a+2]*t;nor[i]=N[a]*(1-s-t)+N[a+1]*s+N[a+2]*t;who[i]=part[a]
    return pos,unit(nor),who
def ridges(P,part,step=.02,angle=32):
    """Points along the outer edges of the pieces."""
    T=P.reshape(-1,3,3);f=unit(np.cross(T[:,1]-T[:,0],T[:,2]-T[:,0]));key=np.unique(np.round(P*2000).astype(int),axis=0,return_inverse=True)[1].ravel().reshape(-1,3);cen=T.mean(1);seen={};out=[]
    for t in range(len(T)):
        for k in range(3):
            a,b=key[t,k],key[t,(k+1)%3];e=(min(a,b),max(a,b))
            if a==b:continue
            if e not in seen:seen[e]=t;continue
            o=seen[e]
            if f[t]@f[o]<np.cos(np.radians(angle)) and (cen[o]-cen[t])@f[t]<-1e-4:p,q=T[t,k],T[t,(k+1)%3];m=max(2,int(np.linalg.norm(q-p)/step)+1);out.append(p+(q-p)*np.linspace(0,1,m)[:,None])
    return np.concatenate(out)
def letters(items,scale=260):
    """Lettering on the sides: (left?, z, y, height, words, ink, drawing). Returns a sampler: place, side -> how much of each ink."""
    made=[]
    for left,z,y,h,words,ink,*more in items:
        px=int(h*scale*1.38);f=ImageFont.truetype(more[0] if more else 'arialbd.ttf',px);w=int(max(f.getlength(t) for t in words.split('\n')))+40;H=int(px*1.22*len(words.split('\n')))+40;im=Image.new('L',(w,H));d=ImageDraw.Draw(im)
        for k,t in enumerate(words.split('\n')):
            if t=='<>':c=(w/2,20+px*(1.22*k+.55));r=px*.62;hexa=[(c[0]+r*np.cos(a),c[1]+r*np.sin(a)) for a in np.arange(7)*np.pi/3+np.pi/6];d.line(hexa,fill=255,width=max(2,px//11),joint='curve');d.line([(c[0]-r*.5,c[1]+r*.34),(c[0],c[1]-r*.42),(c[0]+r*.5,c[1]+r*.34)],fill=255,width=max(2,px//8));d.line([(c[0]-r*.26,c[1]+r*.44),(c[0]+r*.26,c[1]+r*.44)],fill=255,width=max(2,px//10))
            else:d.text((w/2,20+px*1.22*k),t,font=f,fill=255,anchor='ma')
        made.append((left,z,y,np.asarray(im.filter(ImageFilter.GaussianBlur(.8)),np.float32)/255,ink))
    def ask(P,N):
        o={}
        for left,z,y,im,ink in made:
            ok=np.where((N[:,0]*(1 if left else -1)>.93)&(abs(P[:,2]-z)*scale<im.shape[1]/2)&(abs(P[:,1]-y)*scale<im.shape[0]/2))[0]
            if len(ok):v=nd.map_coordinates(im,[im.shape[0]/2-(P[ok,1]-y)*scale,im.shape[1]/2+(P[ok,2]-z)*scale*(-1 if left else 1)],order=1);o.setdefault(ink,np.zeros(len(P),np.float32));o[ink][ok]=np.maximum(o[ink][ok],v)
        return o
    return ask
def scratches(n=1024,many=260,seed=8):
    r=np.random.default_rng(seed);im=Image.new('L',(n,n));d=ImageDraw.Draw(im)
    for _ in range(many):x,y,a,l=*r.random(2)*n,r.normal(.35,.7),r.exponential(38)+8;d.line([(x,y),(x+np.cos(a)*l,y+np.sin(a)*l)],fill=int(r.integers(30,190)),width=1)
    return np.asarray(im,np.float32)/255
# a coat: colour (linear), roughness, metal; what shows where it is worn off, and how soon; grain of the surface
COATS=dict(black=dict(c=(.0125,.0130,.0150),r=.47,m=.30,bare=(.24,.24,.25),bm=1,br=.40,wear=.40,grain=.05),bronze=dict(c=(.088,.053,.027),r=.50,m=.35,bare=(.42,.40,.37),bm=1,br=.40,wear=.30,grain=.05),
    steel=dict(c=(.030,.030,.033),r=.36,m=.85,bare=(.42,.41,.40),bm=1,br=.30,wear=.48,grain=.03),bolt=dict(c=(.115,.112,.110),r=.27,m=1,bare=(.50,.49,.47),bm=1,br=.18,wear=.8,grain=.02),polymer=dict(c=(.0145,.0145,.0150),r=.74,m=0,bare=(.045,.045,.046),bm=0,br=.5,wear=.40,grain=.16))
INK=dict(white=((.62,.61,.57),.62,0),red=((.50,.035,.025),.55,0),cut=((.21,.21,.215),.42,.6))
def paint(P,N,U,part,coat,normal,n,ask,edge,heat=None):
    """The three maps of one atlas: colour, (.., roughness, metal), normal."""
    pos,nor,who=raster(U,P,N,part,n);on=who>=0;p,q,w=pos[on],nor[on],who[on];col=np.zeros((len(p),3),np.float32);rough,metal,wearing=[np.zeros(len(p),np.float32) for _ in range(3)];h=np.zeros((n,n),np.float32)
    nm=unit(np.asarray(Image.open(normal).convert('RGB').resize((n,n),Image.LANCZOS),np.float32)/127.5-1);G=lambda a,s:nd.gaussian_filter(a,s);bend=lambda s:(np.gradient(G(nm[...,0],s),axis=1)-np.gradient(G(nm[...,1],s),axis=0))*s;b=bend(1.4)+.8*bend(4.)
    out=np.clip(b*3.2,0,1)[on];into=np.clip(-b*2.6,0,1)[on];d=cKDTree(edge).query(p,distance_upper_bound=.12)[0];d=np.where(np.isfinite(d),d,.12);big=fbm(p,.55,2);mid=fbm(p,2.6,5);fine=fbm(p,17,9);tiny=cloud(p,70,4)
    side=np.where(abs(q[:,0])>.6,1,0);scr=nd.map_coordinates(scratches(),[(p[:,1]*150+p[:,0]*40)%1023,(p[:,2]*150)%1023],order=1)*np.clip((mid-.44)*6,0,1)*side
    for name,k in COATS.items():
        s=np.array([coat(x)==name for x in range(int(part.max())+1)])[w]
        if not s.any():continue
        rim=np.exp(-(d[s]/(.004+.026*np.clip(mid[s]-.38,0,1)))**1.3)*(1 if k['bm'] else .7)+.35*out[s]*np.clip((mid[s]-.4)*5,0,1);much=k['wear']*(.55+1.1*np.clip(big[s]-.32,0,1)*1.6);bare=np.clip((rim*(.35+1.2*fine[s])-(1-much))*4,0,1);bare=np.maximum(bare,scr[s]*.55*(k['bm'] or .4));soft=np.clip(rim*much*.9,0,1)
        c=np.array(k['c'])*(1+.35*(mid[s]-.5)+.5*k['grain']*(tiny[s]-.5)*4)[:,None];c=c*(1+1.1*soft)[:,None];r=k['r']+.20*(mid[s]-.5)+.22*(big[s]-.5)+k['grain']*(tiny[s]-.5);r=r-.12*soft                       # handled edges shine before they go bare
        if name=='polymer':h[tuple(x[s] for x in np.where(on))]=tiny[s]*1.4
        dust=np.clip(into[s]*1.3*(.35+fine[s]),0,1)*.3+np.clip(big[s]-.6,0,1)*.2*(q[s][:,1]>.3);c=c*(1-dust)[:,None]+np.array([.085,.078,.066])*dust[:,None]*.8;r=r*(1-dust)+.86*dust;m=np.full(s.sum(),k['m'])*(1-dust)
        c=c*(1-bare)[:,None]+np.array(k['bare'])*(.75+.5*fine[s])[:,None]*bare[:,None];r=r*(1-bare)+(k['br']+.18*(fine[s]-.5))*bare;m=m*(1-bare)+k['bm']*bare;col[s],rough[s],metal[s],wearing[s]=c,r,m,bare*(1 if k['bm'] else .3)
    if heat is not None:t=heat(p,w);tint=np.stack([np.interp(t,[0,.35,.6,.8,1],a) for a in([1,2.6,2.1,.9,1],[1,1.7,.9,1.1,1],[1,.8,1.5,2.6,1])],-1);col*=1+(tint-1)*(.65*(t>0))[:,None]
    for ink,v in ask(p,q).items():c,r,m=INK[ink];v=v*np.clip(1.15-1.4*wearing,0,1)*(1 if ink=='cut' else np.clip((fine-.16)*7,.25,1));col=col*(1-v)[:,None]+np.array(c)*v[:,None];rough=rough*(1-v)+r*v;metal=metal*(1-v)+m*v;h[on]-=v*2.2
    h[on]-=wearing*.7+scr*.35;I=nd.distance_transform_edt(~on,return_distances=False,return_indices=True);full=lambda a,z=0:(lambda x:(x.__setitem__(on,a),x[I[0],I[1]])[1])(np.zeros((n,n)+a.shape[1:],np.float32));h=h[I[0],I[1]];gy,gx=np.gradient(G(h,.6));k=.34;nn=unit(np.stack([nm[...,0]-gx*k,nm[...,1]+gy*k,nm[...,2]],-1))
    return 255*np.clip(full(col),0,1)**(1/2.2),255*np.stack([np.ones((n,n)),np.clip(full(rough),.08,1),np.clip(full(metal),0,1)],-1),nn*127.5+127.5
