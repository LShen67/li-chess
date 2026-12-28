import torch, torch.nn as nn, torch.nn.functional as F
def cb(i,o,s=1): return nn.Sequential(nn.Conv2d(i,o,3,s,1,bias=False),nn.BatchNorm2d(o),nn.ReLU())
class Squares(nn.Module):
    """64 pictures of one square each (32x32), read together: what the others look like tells how this diagram draws things"""
    def __init__(s):
        super().__init__(); s.f=nn.Sequential(cb(1,16),cb(16,24,2),cb(24,32),cb(32,48,2),cb(48,64),cb(64,64,2)); s.a=nn.Linear(1024,64); s.b=nn.Linear(192,96); s.c=nn.Linear(96,13)
    def forward(s,x):              # B,64,32,32
        B=x.shape[0]; z=s.f(x.reshape(B*64,1,32,32)).flatten(1); z=F.relu(s.a(z)).reshape(B,64,64); m=z.mean(1,keepdim=True).expand_as(z); q=z.amax(1,keepdim=True).expand_as(z)
        return s.c(F.relu(s.b(torch.cat([z,m,q],2))))
class Finder(nn.Module):
    """Where is a board? For each of 24x24 places: is it the middle part of a whole board, and where are its corners"""
    def __init__(s):
        super().__init__(); s.a=nn.Sequential(cb(1,12,2),cb(12,24,2),cb(24,24),cb(24,48,2),cb(48,48)); s.b=nn.Sequential(cb(48,64,2),cb(64,64)); s.c=nn.Sequential(cb(64,96,2),cb(96,96),cb(96,96)); s.d=cb(160,64); s.e=cb(112,64); s.h=nn.Conv2d(64,9,1)
    def forward(s,x):
        a=s.a(x); b=s.b(a); c=s.c(b); up=lambda t:F.interpolate(t,scale_factor=2,mode='nearest')
        return s.h(s.e(torch.cat([up(s.d(torch.cat([up(c),b],1))),a],1)))
class Fitter(nn.Module):
    """A board laid out flat by a rough frame, with 1.5 squares around it, 128x128: how far is each corner of the frame off, in squares"""
    def __init__(s):
        super().__init__(); s.f=nn.Sequential(cb(1,16,2),cb(16,32,2),cb(32,32),cb(32,48,2),cb(48,48),cb(48,64,2),cb(64,24)); s.a=nn.Linear(24*64,96); s.b=nn.Linear(96,8)
    def forward(s,x): return s.b(F.relu(s.a(s.f(x).flatten(1))))
def norm(x): # one picture (or board): the same light and contrast for all
    x=x.float(); d=tuple(range(1,x.dim())); return (x-x.mean(d,keepdim=True))/(x.std(d,keepdim=True)+4)
W,Q=211,25.6
CUT=[round(k*Q) for k in range(8)]
def cuts(x): # B,W,W -> B,64,32,32
    return torch.stack([x[:,CUT[r]:CUT[r]+32,CUT[c]:CUT[c]+32] for r in range(8) for c in range(8)],1)
