# train.py crops|pages seconds out.pt start.pt|- threads workers rate [piece styles to leave out, with commas]
import sys, os, time, random, numpy as np, torch, torch.nn.functional as F, importlib
sys.path.insert(0,os.path.dirname(__file__)); from nets import *
kind,secs,out,start,threads,workers,lr0=sys.argv[1],float(sys.argv[2]),sys.argv[3],sys.argv[4],int(sys.argv[5]),int(sys.argv[6]),float(sys.argv[7]); hold=sys.argv[8] if len(sys.argv)>8 else ''
torch.set_num_threads(threads); BS=10 if kind=='crops' else 32; AC=lambda: torch.autocast('cpu',dtype=torch.bfloat16)
class Stream(torch.utils.data.IterableDataset):
    def __iter__(s):
        i=torch.utils.data.get_worker_info(); seed=int(time.time()*1000)%10**8+i.id*7919; random.seed(seed); np.random.seed(seed); torch.set_num_threads(1)
        import gen
        if hold: gen.ALL=[x for x in gen.ALL if x not in hold.split(',')]; gen.FONTS=[x for x in gen.FONTS if x not in hold.split(',')]
        while True:
            if kind=='crops':
                a=[gen.crops_sample() for _ in range(BS)]; yield torch.from_numpy(np.stack([x for x,_ in a])),torch.from_numpy(np.stack([y for _,y in a]).astype(np.int64))
            else:
                X=[];T=[]
                for _ in range(BS):
                    x,g,c=gen.page_sample(); X.append(x); T.append(target(g,c))
                yield torch.from_numpy(np.stack(X)),torch.from_numpy(np.stack(T))
yy,xx=np.mgrid[0:24,0:24]; P=np.stack([(xx+.5)/24,(yy+.5)/24],-1).astype(np.float32)
def target(g,c):
    # 0: is a board (1), nothing (0), do not ask (-1); 1-8: corners seen from here; 9: size
    t=np.zeros((10,24,24),np.float32)
    def inside(q,k):
        m=q.mean(0); z=m+(q-m)*k; w=np.ones((24,24),bool)
        for i in range(4):
            a,b=z[i],z[(i+1)%4]; w&=((b[0]-a[0])*(P[...,1]-a[1])-(b[1]-a[1])*(P[...,0]-a[0]))>=0
        return w
    for q in c: t[0][inside(q,.45)]=0
    for q in g: t[0][inside(q,.75)]=-1
    for q in g:
        w=inside(q,.42); d=np.abs(P-q.mean(0)).sum(-1); w[np.unravel_index(d.argmin(),d.shape)]=True; t[0][w]=1; t[9][w]=np.linalg.norm(q[2]-q[0])
        for i in range(4): t[1+2*i][w]=(q[i,0]-P[...,0])[w]; t[2+2*i][w]=(q[i,1]-P[...,1])[w]
    return t
net=(Squares if kind=='crops' else Finder)()
if start!='-': net.load_state_dict(torch.load(start))
opt=torch.optim.AdamW(net.parameters(),lr=lr0,weight_decay=.01); t0=time.time(); step=0; run=None
if kind=='crops': v=np.load('data/cval.npz'); VX,VY=torch.from_numpy(v['X']),torch.from_numpy(v['Y'].astype(np.int64))
else:
    v=np.load('data/pval.npz'); VX=torch.from_numpy(v['X']); VG=v['G']; VK=v['K']
def evaluate():
    net.eval()
    with torch.no_grad():
        if kind=='crops':
            p=torch.cat([net(cuts(norm(VX[i:i+50]))).argmax(-1) for i in range(0,len(VX),50)]); ok=p==VY; r='squares %.3f%% whole boards %.1f%%'%(100*ok.float().mean(),100*ok.all(1).float().mean())
        else:
            e=[];miss=0;false=0;none=0;n=0
            for i in range(0,len(VX),50):
                o=net(norm(VX[i:i+50])[:,None]).numpy()
                for j in range(len(o)):
                    g=[q for q in VG[i+j] if not np.isnan(q).any()]; s=1/(1+np.exp(-o[j,0])); k=np.unravel_index(s.argmax(),s.shape)
                    if not g: none+=1; false+=s.max()>.5; continue
                    n+=1
                    if s.max()<.5: miss+=1; continue
                    q=o[j,1:,k[0],k[1]].reshape(4,2)+P[k]; e.append(min(np.abs(q-h).max()/(np.linalg.norm(h[2]-h[0])/1.414/8) for h in g))
            e=np.array(e); r='missed %.1f%% false %.1f%% worst corner, in squares: median %.2f 90%% %.2f over .5: %.1f%%'%(100*miss/n,100*false/max(1,none),np.median(e),np.quantile(e,.9),100*(e>.5).mean())
    net.train(); return r
def pages():   # from disk, turned and mirrored at random
    fs=__import__('glob').glob('data/pg*.npz')
    while True:
        random.shuffle(fs)
        for f in fs:
            d=np.load(f); X,G,K=d['X'],d['G'],d['K']; ix=np.random.permutation(len(X))
            for s in range(0,len(ix)-BS+1,BS):
                xs=[];ts=[]
                for i in ix[s:s+BS]:
                    x=X[i]; g=[q for q in G[i] if not np.isnan(q).any()]; c=[q for q in K[i] if not np.isnan(q).any()]
                    if random.random()<.45:   # a photo is not square: even strips on both sides, and what they cover is not whole any more
                        x=x.copy(); w=random.randint(12,46); z=w/192-.012; m=int(x[:,w:-w].mean()); x[:,:w]=m; x[:,-w:]=m
                        bad=[q for q in g if q[:,0].min()<z or q[:,0].max()>1-z]; g=[q for q in g if not(q[:,0].min()<z or q[:,0].max()>1-z)]; c=c+bad
                    if random.random()<.5: x=x[:,::-1]; g=[np.stack([1-q[:,0],q[:,1]],1)[[1,0,3,2]] for q in g]; c=[np.stack([1-q[:,0],q[:,1]],1)[[1,0,3,2]] for q in c]
                    if random.random()<.5: x=x.T; g=[q[:,::-1][[0,3,2,1]] for q in g]; c=[q[:,::-1][[0,3,2,1]] for q in c]
                    xs.append(np.ascontiguousarray(x)); ts.append(target(g,c))
                yield torch.from_numpy(np.stack(xs)),torch.from_numpy(np.stack(ts))
class Disk(torch.utils.data.IterableDataset):
    def __iter__(s): i=torch.utils.data.get_worker_info(); random.seed(time.time()+i.id); np.random.seed(int(time.time()*100)%10**8+i.id); return pages()
if kind=='pages': Stream=Disk
dl=iter(torch.utils.data.DataLoader(Stream(),batch_size=None,num_workers=workers,prefetch_factor=4)); last=time.time(); net.train(); wait=0
while True:
    f=(time.time()-t0)/secs
    if f>=1: break
    lr=lr0*min(1,(step+1)/60)*(.5*(1+np.cos(np.pi*f))*.98+.02)
    for g in opt.param_groups: g['lr']=lr
    a=time.time(); x,y=next(dl); wait+=time.time()-a
    if kind=='crops': 
        with AC(): o=net(cuts(norm(x)))
        loss=F.cross_entropy(o.float().reshape(-1,13),y.reshape(-1),label_smoothing=.02)
    else:
        with AC(): o=net(norm(x)[:,None])
        o=o.float(); m=y[:,0]; w=(m>=0).float(); bce=F.binary_cross_entropy_with_logits(o[:,0],m.clamp(0),reduction='none'); pt=torch.exp(-bce); l1=(bce*(1-pt)**1.5*w*(1+3*m.clamp(0))).sum()/w.sum()*20
        pos=(m==1); d=(o[:,1:]-y[:,1:9]).permute(0,2,3,1)[pos]/y[:,9][pos][:,None]; l2=torch.sqrt(d*d+1e-6).mean()*10 if pos.any() else 0; loss=l1+l2
    opt.zero_grad(); loss.backward(); torch.nn.utils.clip_grad_norm_(net.parameters(),2.); opt.step(); step+=1; run=loss.item() if run is None else run*.98+.02*loss.item()
    if time.time()-last>45: last=time.time(); torch.save(net.state_dict(),out); print('%4ds step %d loss %.4f wait %.0fs | %s'%(time.time()-t0,step,run,wait,evaluate()),flush=True)
torch.save(net.state_dict(),out); print('END step %d loss %.4f | %s'%(step,run,evaluate()),flush=True)
