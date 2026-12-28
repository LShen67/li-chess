# export.py squares.pt finder.pt see.bin fitter.pt: the networks in the form see.js reads
import sys,json,struct,numpy as np,torch,os
sys.path.insert(0,os.path.dirname(__file__)); from nets import *
c=Squares(); c.load_state_dict(torch.load(sys.argv[1])); f=Finder(); f.load_state_dict(torch.load(sys.argv[2])); L=[]
def conv(name,seq):
    k,b=seq[0].weight.data,seq[1]; g=b.weight.data/torch.sqrt(b.running_var+b.eps); L.append((name,(k*g[:,None,None,None]).numpy(),(b.bias.data-b.running_mean*g).numpy()))
for i in range(6): conv('f%d'%i,c.f[i])
for n,m in(('fa',c.a),('fb',c.b),('fc',c.c)): L.append((n,m.weight.data.numpy(),m.bias.data.numpy()))
for i in range(5): conv('a%d'%i,f.a[i])
for i in range(2): conv('b%d'%i,f.b[i])
for i in range(3): conv('c%d'%i,f.c[i])
conv('d',f.d); conv('e',f.e); L.append(('h',f.h.weight.data.numpy(),f.h.bias.data.numpy()))
g=Fitter(); g.load_state_dict(torch.load(sys.argv[4]))
for i in range(7): conv('g%d'%i,g.f[i])
for n,m in(('ga',g.a),('gb',g.b)): L.append((n,m.weight.data.numpy(),m.bias.data.numpy()))
head=json.dumps([dict(name=n,shape=list(w.shape)) for n,w,b in L]).encode(); head+=b' '*(-(len(head)+4)%4); out=struct.pack('<I',len(head))+head
for n,w,b in L:
    q=w.reshape(w.shape[0],-1); s=np.maximum(np.abs(q).max(1),1e-9)/127; out+=s.astype('<f4').tobytes()+b.astype('<f4').tobytes()+np.round(q/s[:,None]).astype(np.int8).tobytes()
open(sys.argv[3],'wb').write(out); print(len(out))
