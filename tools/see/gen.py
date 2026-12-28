# Made-up diagrams as a phone would photograph them. Classes: 0 empty, 1-6 KQRBNP white, 7-12 black
import numpy as np, cv2, glob, os, sys, math, random
cv2.setNumThreads(1)
HERE=os.getcwd(); C=96
SETS={}
for f in sorted(glob.glob(HERE+'/sets/*.png')):
    a=cv2.imread(f,cv2.IMREAD_UNCHANGED).astype(np.float32); g=cv2.cvtColor(a[...,:3].astype(np.uint8),cv2.COLOR_BGR2GRAY).astype(np.float32)
    SETS[os.path.basename(f)[:-4]]=[(g[:,k*C:(k+1)*C],a[:,k*C:(k+1)*C,3]/255) for k in range(12)]
FONTS=[s for s in SETS if s.startswith('font')]+[s for s in SETS if s in('svg-merida','svg-alpha','svg-leipzig','svg-companion','svg-cburnett','svg-chess7','svg-chessnut','svg-mpchess')]
ALL=list(SETS); U=random.uniform; R=random.random
WORDS='abcdefghijklmnopqrstuvwxyzABCDEFGHKLMNPRST0123456789+#=!?.,'
from PIL import Image, ImageDraw, ImageFont
FF=[f for f in glob.glob('/usr/share/fonts/truetype/**/*.ttf',recursive=True) if any(k in f for k in('Liberation','FreeS','DejaVuS')) and not any(k in f for k in('Mono','Math','Oblique'))]
GL={}
def glyph(ch,fi):
    if (ch,fi) not in GL:
        f=ImageFont.truetype(FF[fi],40); w=max(4,int(f.getlength(ch))+2); im=Image.new('L',(w,56),0); ImageDraw.Draw(im).text((1,42),ch,fill=255,font=f,anchor='ls'); GL[ch,fi]=np.asarray(im,np.float32)/255
    return GL[ch,fi]
def text(im,x,y,s,h,ink,th=1,font=None):
    """h: the height of a capital, about; (x, y): where the line starts, on its foot"""
    fi=random.randrange(len(FF)) if font is None else font%len(FF); k=h/28; m=np.hstack([glyph(c,fi) for c in s]); m=cv2.resize(m,(max(2,int(m.shape[1]*k)),max(3,int(56*k))),interpolation=cv2.INTER_AREA if k<1 else cv2.INTER_LINEAR)
    X,Y=int(x),int(y-42*k); x0,y0=max(0,X),max(0,Y); x1,y1=min(im.shape[1],X+m.shape[1]),min(im.shape[0],Y+m.shape[0])
    if x1>x0 and y1>y0: a=m[y0-Y:y1-Y,x0-X:x1-X]; im[y0:y1,x0:x1]=im[y0:y1,x0:x1]*(1-a)+ink*a
def position():
    r=R(); b=np.zeros((8,8),int)
    if r<.55:   # like a game
        n=random.randint(3,16)
        for side in(0,6):
            rows=[6,5,4,3,2,1] if side==0 else [1,2,3,4,5,6]
            for f in range(8):
                if R()<U(.4,1): b[random.choices(rows,[8,3,2,1,.5,.3])[0],f]=side+6
            home=7 if side==0 else 0
            for p in[1,2,3,3,4,4,5,5]:
                if p==1 or R()<n/16:
                    for _ in range(20):
                        y=home if R()<.5 else random.randrange(8); x=random.randrange(8)
                        if b[y,x]==0: b[y,x]=side+p; break
    elif r<.9:
        d=U(.1,.8)
        for y in range(8):
            for x in range(8):
                if R()<d: b[y,x]=random.randint(1,12)
    else:
        for _ in range(random.randint(2,7)): b[random.randrange(8),random.randrange(8)]=random.randint(1,12)
    return b[::-1,::-1].copy() if R()<.25 else b
def squares(S,screen):
    N=8*S; lo=U(225,255); light=np.full((N,N),lo,np.float32); yy,xx=np.mgrid[0:N,0:N].astype(np.float32)
    if screen:
        L=U(165,250); D=L-U(28,130); dark=np.full((N,N),max(20,D),np.float32); light[:]=L
        if R()<.25:
            n=cv2.resize(np.random.randn(8,N//4).astype(np.float32),(N,N))*U(2,9); dark+=n; light+=n*.7
        kind='flat'
    else:
        k=R(); ink=U(0,120)
        if k<.6:
            sp=S*U(.075,.2); a=math.radians(random.choice([45,135])+random.choice([0,0,0,U(-15,15)])); t=(xx*math.cos(a)+yy*math.sin(a))%sp; w=sp*U(.12,.5)
            c=np.clip(w-np.abs(t-sp/2)*2+.5,0,1); dark=lo*(1-c)+ink*c; kind='hatch'
            if R()<.08: t2=(xx*math.cos(a+1.57)+yy*math.sin(a+1.57))%sp; c2=np.clip(w-np.abs(t2-sp/2)*2+.5,0,1); dark=np.minimum(dark,lo*(1-c2)+ink*c2)
        elif k<.7:
            sp=S*U(.06,.15); d=np.hypot((xx+yy)%sp-sp/2,(xx-yy)%sp-sp/2); c=np.clip(sp*U(.2,.45)-d+.5,0,1); dark=lo*(1-c)+ink*c; kind='hatch'
        else: dark=np.full((N,N),U(95,225),np.float32); kind='flat'
        if kind=='flat' and R()<.1: light[:]=lo-U(0,25)
    m=((xx//S+yy//S)%2==1); out=np.where(m,dark,light)
    if screen and R()<.4:
        for _ in range(2):
            y,x=random.randrange(8),random.randrange(8); out[y*S:y*S+S,x*S:x*S+S]+=U(-40,25)
    if not screen and R()<.12:
        w=random.randint(1,2); v=U(0,120)
        for i in range(1,8): out[i*S-w//2:i*S-w//2+w]=v; out[:,i*S-w//2:i*S-w//2+w]=v
    return np.clip(out,0,255),kind,lo
def warp_glyph(g,al,S,p):
    n=max(8,int(S*p['size'])); m=cv2.INTER_AREA if n<C else cv2.INTER_LINEAR
    A=np.array([[p['wx'],p['shear'],C/2*(1-p['wx']-p['shear'])],[0,1,0]],np.float32)
    if abs(p['wx']-1)>.02 or abs(p['shear'])>.01: g=cv2.warpAffine(g,A,(C,C),borderMode=cv2.BORDER_REPLICATE); al=cv2.warpAffine(al,A,(C,C))
    if p['bold']: k=np.ones((3,3),np.uint8); g=cv2.erode(g,k) if p['bold']>0 else cv2.dilate(g,k)
    return cv2.resize(g,(n,n),interpolation=m),cv2.resize(al,(n,n),interpolation=m)
def board(S,screen=None,sets=None):
    """-> gray float image with a margin of M around the 8x8 squares, classes, M"""
    if screen is None: screen=R()<.25
    b=position(); sq,kind,lo=squares(S,screen); name=random.choice(sets or (ALL if screen or R()<.25 else FONTS)); st=SETS[name]
    p=dict(size=U(.74,1.0),wx=U(.88,1.1),shear=random.choice([0,0,0,U(-.08,.08)]),bold=random.choice([0,0,0,1,-1]) if name.startswith('font') else 0)
    dy=U(-.04,.05)*S; halo=0 if kind=='flat' else random.choice([0,1,2,3]); ink=0 if screen else U(0,75); wh=255 if screen else min(255,lo+U(-8,8))
    if not screen and R()<.06: wh=U(200,240)
    cache={}
    for y in range(8):
        for x in range(8):
            c=b[y,x]
            if not c: continue
            if c not in cache:
                g,al=warp_glyph(*st[c-1],S,p); g=ink+(wh-ink)*g/255; hm=None
                if halo: q=cv2.copyMakeBorder(al,4,4,4,4,cv2.BORDER_CONSTANT); hm=cv2.dilate(q,cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(2*halo+1,2*halo+1)))
                cache[c]=(g,al,hm)
            g,al,hm=cache[c]; n=g.shape[0]; X=int(round(x*S+(S-n)/2+U(-.5,.5)*S*.04)); Y=int(round(y*S+(S-n)/2+dy))
            def put(src,a,X,Y):
                h,w=a.shape; x0,y0=max(0,X),max(0,Y); x1,y1=min(8*S,X+w),min(8*S,Y+h)
                if x1<=x0 or y1<=y0: return
                a=a[y0-Y:y1-Y,x0-X:x1-X]; s=src if np.isscalar(src) else src[y0-Y:y1-Y,x0-X:x1-X]
                sq[y0:y1,x0:x1]=sq[y0:y1,x0:x1]*(1-a)+s*a
            if hm is not None: put(lo,hm,X-4,Y-4)
            put(g,al,X,Y)
    if R()<(.3 if screen else .04):   # arrows and rings, as chess sites draw them over the board
        lay=sq.copy(); v=U(30,200)
        for _ in range(random.randint(1,3)):
            p0,p1=[(int((random.randrange(8)+.5)*S),int((random.randrange(8)+.5)*S)) for _ in range(2)]
            if p0!=p1: cv2.arrowedLine(lay,p0,p1,v,max(2,int(S*U(.08,.3))),cv2.LINE_AA,0,min(.4,S*.45/max(1,math.hypot(p1[0]-p0[0],p1[1]-p0[1]))))
        if R()<.3: cv2.circle(lay,(int((random.randrange(8)+.5)*S),int((random.randrange(8)+.5)*S)),int(S*.44),v,max(1,int(S*.08)),cv2.LINE_AA)
        k=U(.4,.95); sq=sq*(1-k)+lay*k
    M=int(S*1.6); N=8*S; paper=lo if not screen else U(20,255); im=np.full((N+2*M,N+2*M),paper,np.float32); im[M:M+N,M:M+N]=sq
    tone=U(0,90) if paper>120 else U(170,255); br=R()
    if br<.85 and not(screen and R()<.7):
        w=max(1,int(S*U(.02,.1))); o=random.choice([0,0,0,int(S*U(0,.12))]); q=w+o
        for a,e in((M-q,M-o),(M+N+o,M+N+q)): im[a:e,M-q:M+N+q]=tone; im[M-q:M+N+q,a:e]=tone
        if br<.15: q2=q+w+int(S*.06); 
        if br<.15:
            for a,e in((M-q2,M-q2+max(1,w//2)),(M+N+q2-max(1,w//2),M+N+q2)): im[a:e,M-q2:M+N+q2]=tone; im[M-q2:M+N+q2,a:e]=tone
    if R()<.6:   # letters and numbers around it, or in the squares
        h=S*U(.25,.5)*(.6 if screen else 1); font=random.randrange(1000); flip=R()<.3; sides=random.choice([(1,0),(1,0),(1,1)]); inside=screen and R()<.7; th=max(1,int(S/26))
        for i in range(8):
            f='abcdefgh'[7-i if flip else i]; r=str(i+1 if flip else 8-i); f=f.upper() if R()<.02 else f
            if inside: text(im,M+i*S+S*.8,M+N-S*.06,f,h*.7,tone,1,font); text(im,M+S*.04,M+i*S+S*.25,r,h*.7,tone,1,font); continue
            g=S*U(.0,.02)
            text(im,M+i*S+S*.36,M+N+S*.15+h+g,f,h,tone,th,font); text(im,M-S*.18-h*.75,M+i*S+S*.5+h*.4,r,h,tone,th,font)
            if sides[1]: text(im,M+i*S+S*.36,M-S*.22,f,h,tone,th,font); text(im,M+N+S*.2,M+i*S+S*.5+h*.4,r,h,tone,th,font)
    return np.clip(im,0,255),b,M,paper,tone
def light(im):
    """shade, contrast, blur, noise, jpeg"""
    h,w=im.shape; yy,xx=np.mgrid[0:h,0:w].astype(np.float32); a=U(0,6.28); t=(xx/w-.5)*math.cos(a)+(yy/h-.5)*math.sin(a)
    s=1+t*U(0,.7)
    if R()<.4: d=((xx/w-U(0,1))*math.cos(a+1)+(yy/h-U(0,1))*math.sin(a+1)); s*=1-U(.1,.5)/(1+np.exp(-np.clip(d*U(4,40),-30,30)))
    if R()<.15: s+=np.exp(-((xx/w-U(0,1))**2+(yy/h-U(0,1))**2)/U(.005,.05))*U(.1,.5)
    k=U(.45,1.05); o=U(0,60)*(1-min(k,1)+.2); im=im*s*k+o
    if R()<.8: im=cv2.GaussianBlur(im,(0,0),U(.3,1.25))
    if R()<.12:
        n=random.randint(3,6); q=np.zeros((n,n),np.float32); (cv2.line(q,(0,random.randrange(n)),(n-1,random.randrange(n)),1.)); im=cv2.filter2D(im,-1,q/q.sum())
    if R()<.2: im=im+cv2.addWeighted(im,1,cv2.GaussianBlur(im,(0,0),1.2),-1,0)*U(.3,1.5)
    im=im+np.random.randn(h,w).astype(np.float32)*U(0,8); im=np.clip(im,0,255)
    if R()<.3: im=255*(im/255)**U(.6,1.6)
    im=im.astype(np.uint8)
    if R()<.6: im=cv2.imdecode(cv2.imencode('.jpg',im,[1,random.randint(25,92)])[1],0)
    return im
Q=25.6; PAD=3.2   # a square, and what is seen around it, in the 32x32 picture of one square
W=int(8*Q+2*PAD+.5)
def crops_sample(sets=None):
    S=random.choice([20,24,28,34,40,48]); im,b,M,_,_=board(S,sets=sets); N=8*S; j=.13*S
    src=np.array([[M,M],[M+N,M],[M+N,M+N],[M,M+N]],np.float32); src+=np.random.randn(4,2).astype(np.float32)*j*U(0,.7); src+=np.random.randn(1,2).astype(np.float32)*j*.5
    if R()<.3: # seen from the side: far rows are less sharp
        im=cv2.GaussianBlur(im,(0,0),U(.5,S/24+.4))
    d=PAD; dst=np.array([[d,d],[d+8*Q,d],[d+8*Q,d+8*Q],[d,d+8*Q]],np.float32); H=cv2.getPerspectiveTransform(dst,src)
    yy,xx=np.mgrid[0:W,0:W].astype(np.float32); z=H[2,0]*xx+H[2,1]*yy+H[2,2]; mx=(H[0,0]*xx+H[0,1]*yy+H[0,2])/z; my=(H[1,0]*xx+H[1,1]*yy+H[1,2])/z
    if R()<.5: # paper that is not flat
        A=j*U(0,1.4); ph=U(0,6.28); q=U(.5,1.4)*math.pi/W; mx+=A*np.sin((yy if R()<.7 else xx)*q+ph); my+=A*np.sin((xx if R()<.7 else yy)*q+ph*2)
    if S>30: im=cv2.GaussianBlur(im,(0,0),S/Q*.42)
    v=cv2.remap(im,mx.astype(np.float32),my.astype(np.float32),cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE)
    return light(v),b.reshape(-1)
B=192
def page_sample(sets=None,near=False):
    """-> B x B picture, list of quads (4x2, in 0..1), whole ones only, and cut-off ones"""
    P=640; paper=U(215,255); im=np.full((P,P),paper,np.float32); boards=[]; r=R()
    if r<.45: n=1; s=random.choice([28,34,40,48,54])
    elif r<.75: n=random.randint(2,3); s=random.choice([22,26,30])
    else: n=random.randint(4,7); s=random.choice([16,20,24])
    if n==1 and R()<.5: s=random.choice([48,54,58])
    placed=[]; on=[]
    if R()<.8:   # writing
        ink=U(0,100); y=U(5,40); h=U(8,20)
        while y<P:
            if R()<.75: text(im,U(5,200),y,''.join(random.choice(WORDS+'      ') for _ in range(random.randint(4,60))),h,ink,random.choice([1,1,2]))
            y+=h*U(1.3,3)
    sty=random.choice(sets or (ALL if R()<.25 else FONTS)); scr=R()<.25
    for _ in range(n*6):
        if len(placed)>=n: break
        bd,b,M,pp,tone=board(s,screen=scr,sets=[sty]); m2=int(U(.1,1.5)*s); bd=bd[M-m2:bd.shape[0]-M+m2,M-m2:bd.shape[1]-M+m2]; Z=bd.shape[0]
        x,y=int(U(-.45*Z if n>1 and R()<.4 else 0,max(1,P-Z*(.55 if n>1 and R()<.4 else 1)))),int(U(-.45*Z if n>1 and R()<.4 else 0,max(1,P-Z*(.55 if n>1 and R()<.4 else 1))))
        if any(x<u+z-m2*.8 and u<x+Z-m2*.8 and y<v+z-m2*.8 and v<y+Z-m2*.8 for u,v,z in placed): continue
        placed.append((x,y,Z)); x0,y0,x1,y1=max(0,x),max(0,y),min(P,x+Z),min(P,y+Z); im[y0:y1,x0:x1]=bd[y0-y:y1-y,x0-x:x1-x]
        a,e=x+m2,y+m2; boards.append(np.array([[a,e],[a+8*s,e],[a+8*s,e+8*s],[a,e+8*s]],np.float32)); on.append(min(a,e)>-2 and max(a,e)+8*s<P+2)
        if R()<.5: q=(int(a+8*s+s*U(.5,1)),int(e+8*s*random.choice([.06,.94]))); cv2.circle(im,q,int(s*U(.15,.28)),40.,random.choice([-1,1,2]),cv2.LINE_AA)
        if R()<.4: text(im,a+8*s+s*.6,e+U(.2,.8)*8*s,str(random.randint(1,999)),s*.45,30,2)
    # the camera
    ang=math.radians(random.gauss(0,7) if R()<.85 else U(-45,45)); main=random.choice([q for q,o in zip(boards,on) if o] or boards) if boards else np.array([[0,0],[P,0],[P,P],[0,P]],np.float32)
    ctr=main.mean(0) if R()<.8 else np.array([P/2,P/2]); size=np.linalg.norm(main[1]-main[0]); full=U(.2,.95) if R()<.45 else U(.6,.86); k=B*full/size; ctr=ctr+np.random.randn(2)*size*U(0,.14)
    if near: ctr=main.mean(0); k=B*.56/size
    c,s_=math.cos(ang),math.sin(ang); A=np.array([[c*k,-s_*k,0],[s_*k,c*k,0],[0,0,1]]); T=np.eye(3); T[:2,2]=-ctr; T2=np.eye(3); T2[:2,2]=B/2; Pm=np.eye(3); Pm[2,0]=random.gauss(0,1)*.0011*192/B; Pm[2,1]=random.gauss(0,1)*.0013*192/B
    ax=np.eye(3); ax[0,0]=U(.85,1.15); H=T2@Pm@ax@A@T
    SS=2; H2=np.diag([SS,SS,1.])@H; bg=U(10,240); desk=np.full((B*SS,B*SS),bg,np.float32)
    if R()<.5: desk+=cv2.resize(np.random.randn(6,6).astype(np.float32),(B*SS,B*SS),interpolation=cv2.INTER_CUBIC)*U(5,40)
    v=cv2.warpPerspective(im,H2,(B*SS,B*SS),flags=cv2.INTER_AREA if k>1 else cv2.INTER_LINEAR,borderMode=cv2.BORDER_CONSTANT,borderValue=-1); 
    if k*SS<1: v=cv2.warpPerspective(cv2.GaussianBlur(im,(0,0),.45/(k*SS)),H2,(B*SS,B*SS),flags=cv2.INTER_LINEAR,borderMode=cv2.BORDER_CONSTANT,borderValue=-1)
    ms=cv2.warpPerspective(np.ones((P,P),np.float32),H2,(B*SS,B*SS)); v=np.where(ms>.5,v,desk)
    v=cv2.resize(v.astype(np.float32),(B,B),interpolation=cv2.INTER_AREA); v=light(np.clip(v,0,255)); good=[]; cut=[]
    for q,o in zip(boards,on):
        z=cv2.perspectiveTransform(q[None],H)[0]/B; 
        (good if o and z.min()>-.012 and z.max()<1.012 else cut).append(z)
    return v,good,cut
if __name__=='__main__':
    what,seed,n,out=sys.argv[1],int(sys.argv[2]),int(sys.argv[3]),sys.argv[4]; hold=sys.argv[5].split(',') if len(sys.argv)>5 else []
    random.seed(seed); np.random.seed(seed)
    if hold and hold[0].startswith('-'): sets=[s for s in ALL if s not in [hold[0][1:]]+hold[1:]]; FONTS=[s for s in FONTS if s in sets]; ALL=sets; sets=None
    else: sets=hold or None
    if what=='near':   # one board in the middle, for the network that straightens the frame
        B=256; X=np.zeros((n,B,B),np.uint8); G=np.zeros((n,4,2),np.float32); i=0
        while i<n:
            x,g,c=page_sample(sets,True); g=[q for q in g if np.abs(q.mean(0)-.5).max()<.12]
            if g: X[i]=x; G[i]=min(g,key=lambda q:np.abs(q.mean(0)-.5).sum())*B; i+=1
        np.savez(out,X=X,G=G)
    elif what=='crops':
        X=np.zeros((n,W,W),np.uint8); Y=np.zeros((n,64),np.uint8)
        for i in range(n): X[i],Y[i]=crops_sample(sets)
        np.savez(out,X=X,Y=Y)
    else:
        X=np.zeros((n,B,B),np.uint8); G=np.full((n,8,4,2),np.nan,np.float32); K=np.full((n,8,4,2),np.nan,np.float32)
        for i in range(n):
            X[i],g,c=page_sample(sets)
            for j,q in enumerate(g[:8]): G[i,j]=q
            for j,q in enumerate(c[:8]): K[i,j]=q
        np.savez(out,X=X,G=G,K=K)
