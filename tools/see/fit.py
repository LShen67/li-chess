# fit.py seconds out.pt start.pt|- threads workers rate: trains the network that straightens a rough frame
import sys,os,time,random,glob,numpy as np,cv2,torch; sys.path.insert(0,os.path.dirname(__file__)); from nets import *
cv2.setNumThreads(0); secs,out,start,th,wk,lr0=float(sys.argv[1]),sys.argv[2],sys.argv[3],int(sys.argv[4]),int(sys.argv[5]),float(sys.argv[6]); torch.set_num_threads(th); BS=64; N=128; ROOM=1.5
yy,xx=np.mgrid[0:N,0:N].astype(np.float32); UU=((xx+.5)/N*(8+2*ROOM)-ROOM)/8; VV=((yy+.5)/N*(8+2*ROOM)-ROOM)/8
def flat(im,q):
    H=cv2.getPerspectiveTransform(np.array([[0,0],[1,0],[1,1],[0,1]],np.float32),q.astype(np.float32)); z=H[2,0]*UU+H[2,1]*VV+H[2,2]
    return cv2.remap(im,((H[0,0]*UU+H[0,1]*VV+H[0,2])/z-.5).astype(np.float32),((H[1,0]*UU+H[1,1]*VV+H[1,2])/z-.5).astype(np.float32),cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE)
def one(im,q,big):
    s=np.sqrt(abs(cv2.contourArea(q.astype(np.float32))))/8; n=np.random.randn; e=(n(1,2)*.45+n(4,2)*.35)*big; c=q.mean(0); p=c+(q-c)*(1+n()*.05*big)+e*s
    H=cv2.getPerspectiveTransform(p.astype(np.float32),np.array([[0,0],[8,0],[8,8],[0,8]],np.float32)); d=cv2.perspectiveTransform(q[None].astype(np.float32),H)[0]-np.array([[0,0],[8,0],[8,8],[0,8]])
    x=flat(im,p)
    if random.random()<.5: x=x[:,::-1]; d=(d*[-1,1])[[1,0,3,2]]
    if random.random()<.5: x=x.T; d=d[:,::-1][[0,3,2,1]]
    return np.ascontiguousarray(x),d.reshape(8).astype(np.float32)
class Data(torch.utils.data.IterableDataset):
    def __iter__(s):
        i=torch.utils.data.get_worker_info(); random.seed(time.time()+i.id); np.random.seed(int(time.time()*100)%10**8+i.id); fs=[f for f in glob.glob('data/near*.npz') if 'val' not in f]
        L=[np.load(f) for f in fs]; X=np.concatenate([l['X'] for l in L]); G=np.concatenate([l['G'] for l in L])
        while True:
            a=[one(X[j],G[j],random.choice([.12,.4,1,1])) for j in np.random.randint(0,len(X),BS)]; yield torch.from_numpy(np.stack([x for x,_ in a])),torch.from_numpy(np.stack([d for _,d in a]))
net=Fitter()
if start!='-': net.load_state_dict(torch.load(start))
np.random.seed(5); random.seed(5); v=np.load('data/nearval.npz'); st=random.getstate(); EV=[one(x,g,b) for b in(1,.15) for x,g in zip(v['X'],v['G'])]; EX=torch.from_numpy(np.stack([x for x,_ in EV])); EY=np.stack([d for _,d in EV])
def evaluate():
    net.eval()
    with torch.no_grad(): p=torch.cat([net(norm(EX[i:i+100])[:,None]) for i in range(0,len(EX),100)]).numpy()
    net.train(); r=[]
    for a in(0,1): k=len(EX)//2; d=np.hypot(*(p-EY)[a*k:(a+1)*k].reshape(-1,4,2).transpose(2,0,1)).max(1); r.append('median %.3f 90%% %.3f 98%% %.3f'%tuple(np.quantile(d,[.5,.9,.98])))
    return 'far: '+r[0]+' | near: '+r[1]
opt=torch.optim.AdamW(net.parameters(),lr=lr0,weight_decay=.01); dl=iter(torch.utils.data.DataLoader(Data(),batch_size=None,num_workers=wk,prefetch_factor=4)); t0=last=time.time(); step=0; run=None
while (f:=(time.time()-t0)/secs)<1:
    for g in opt.param_groups: g['lr']=lr0*min(1,(step+1)/100)*(.5*(1+np.cos(np.pi*f))*.98+.02)
    x,y=next(dl)
    with torch.autocast('cpu',dtype=torch.bfloat16): o=net(norm(x)[:,None])
    loss=torch.sqrt((o.float()-y)**2+1e-4).mean(); opt.zero_grad(); loss.backward(); torch.nn.utils.clip_grad_norm_(net.parameters(),1.); opt.step(); step+=1; run=loss.item() if run is None else run*.98+.02*loss.item()
    if time.time()-last>40: last=time.time(); torch.save(net.state_dict(),out); print('%4ds step %d loss %.4f | %s'%(time.time()-t0,step,run,evaluate()),flush=True)
torch.save(net.state_dict(),out); print('END step %d loss %.4f | %s'%(step,run,evaluate()),flush=True)
