# Pictures of the pieces from free chess fonts, 12 in a row (white K Q R B N P, black), in sets/
import freetype, numpy as np, cv2, os, glob
E='dl/ctan/enpassant.d/enpassant/'; K='dl/ctan/skaknew.d/skaknew/'
M={ 'alpha':(E+'chess-alpha-board-fig-raw.pfb',[1,2,3,4,5,6,16,17,12,15,13,14]),
 'berlin':(E+'chess-berlin-board-fig-raw.pfb',[25,33,42,29,37,23,26,34,38,30,40,49]),
 'cheq':(E+'chess-cheq-board-raw.pfb',[15,21,23,13,17,19,2,8,10,30,4,6]),
 'pirat':(E+'chess-pirat-board-raw.pfb',[83,84,85,86,87,88,95,96,97,98,99,100]),
 'utrecht':(E+'chess-utrecht-board-raw.pfb',[8,20,32,4,12,16,6,18,31,2,10,14]),
 'skakk6':(E+'skak-k6.pfb',[107,100,116,108,115,98,75,68,84,76,83,66]),
 'alphadia':(K+'AlphaDia.otf',[12,18,19,10,15,17,25,31,32,23,28,30]),
 'alphadia2':(K+'AlphaDia.otf',[12,18,19,10,15,17,41,45,43,44,42,46]),
 'skaknew':(K+'SkakNew-Diagram.otf',[2,5,6,13,3,4,8,11,12,7,9,10]),
 'skaknew2':(K+'SkakNew-Diagram.otf',[2,5,6,13,3,4,34,38,36,37,35,39])}
U=[0x2654+i for i in range(12)]
for n,f in {'dejavu':'/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf','dejavub':'/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf','dejavum':'/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf','freeserif':'/usr/share/fonts/truetype/freefont/FreeSerif.ttf','freemono':'/usr/share/fonts/truetype/freefont/FreeMono.ttf','noto':'dl/noto/sym2.ttf'}.items(): M[n]=(f,None)
C=96; os.makedirs('sets',exist_ok=True)
for name,(f,ids) in M.items():
    face=freetype.Face(f); face.set_pixel_sizes(0,300)
    g=ids or [face.get_char_index(c) for c in U]; bm=[]
    for i in g:
        face.load_glyph(i, freetype.FT_LOAD_RENDER|freetype.FT_LOAD_NO_HINTING); b=face.glyph.bitmap
        a=np.array(b.buffer,np.uint8).reshape(b.rows,b.pitch)[:,:b.width]; bm.append((a,face.glyph.bitmap_top))
    top=max(t for a,t in bm); bot=min(t-a.shape[0] for a,t in bm); H=top-bot; wmax=max(a.shape[1] for a,t in bm); Z=int(max(H,wmax)/0.9)
    out=np.zeros((C,C*12,4),np.uint8)
    for k,(a,t) in enumerate(bm):
        cv=np.zeros((Z,Z),np.uint8); y=(Z-H)//2+top-t; x=(Z-a.shape[1])//2; cv[y:y+a.shape[0],x:x+a.shape[1]]=a
        pad=cv2.copyMakeBorder(cv,2,2,2,2,cv2.BORDER_CONSTANT); free=(pad<110).astype(np.uint8); m=np.zeros((pad.shape[0]+2,pad.shape[1]+2),np.uint8)
        # close hair gaps in the outline before filling
        shut=cv2.morphologyEx((pad>=110).astype(np.uint8),cv2.MORPH_CLOSE,np.ones((5,5),np.uint8)); free=1-shut
        ff=free.copy(); cv2.floodFill(ff,m,(0,0),2); outside=(ff==2); sil=(~outside)[2:-2,2:-2].astype(np.uint8)*255
        al=cv2.resize(np.maximum(sil,cv),(C,C),interpolation=cv2.INTER_AREA); ink=cv2.resize(cv,(C,C),interpolation=cv2.INTER_AREA)
        out[:,k*C:(k+1)*C,3]=al; v=255-np.clip(ink.astype(float)*255/np.maximum(al,1),0,255)
        out[:,k*C:(k+1)*C,:3]=v[...,None]
    cv2.imwrite('sets/font-%s.png'%name,out)
fs=sorted(glob.glob('sets/*.png')); rows=[]
for f in fs:
    a=cv2.imread(f,cv2.IMREAD_UNCHANGED).astype(float); al=a[...,3:]/255; bg=np.full(a.shape[:2]+(3,),180.)
    r=(a[...,:3]*al+bg*(1-al)).astype(np.uint8); cv2.putText(r,os.path.basename(f)[:-4],(2,12),0,.4,(0,0,200),1); rows.append(r)
n=(len(rows)+1)//2; L=np.vstack(rows[:n]); R=np.vstack(rows[n:]+[np.full_like(rows[0],180)]*(n-len(rows)+n)); cv2.imwrite('sets.jpg',cv2.resize(np.hstack([L,R]),None,fx=.6,fy=.6,interpolation=cv2.INTER_AREA)); print(len(fs))
