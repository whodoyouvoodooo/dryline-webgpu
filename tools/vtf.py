"""Reads Source engine textures: the largest picture of each frame, as PIL images."""
import struct,io
from PIL import Image
def dds(w,h,four,data):
    b=struct.pack('<4s7I44x',b'DDS ',124,0x81007,h,w,len(data),0,1)+struct.pack('<2I4s5I',32,4,four,0,0,0,0,0)+struct.pack('<5I',0x1000,0,0,0,0);return Image.open(io.BytesIO(b+data)).convert('RGBA')
SIZE={0:4,1:4,2:3,3:3,5:1,8:1,12:4,13:.5,14:1,15:1,24:8}
def read(b):
    ma,mi,hs,w,h,fl,fr=struct.unpack_from('<4I2HI',b,4)[0:7] if False else (*struct.unpack_from('<3I',b,4),*struct.unpack_from('<2H',b,16),struct.unpack_from('<I',b,20)[0],struct.unpack_from('<H',b,24)[0])
    fmt=struct.unpack_from('<i',b,52)[0];mips=b[56];start=hs
    if mi>=3:
        n=struct.unpack_from('<I',b,68)[0]
        for k in range(n):
            t,o=struct.unpack_from('<2I',b,80+8*k)
            if t&0xffffff==0x30:start=o
    else:
        lo=struct.unpack_from('<i',b,57)[0];lw,lh=b[61],b[62];start+=(max(4,lw)//4*(max(4,lh)//4)*8 if lo==13 and lw else 0)
    size=lambda w,h:max(1,(w+3)//4)*max(1,(h+3)//4)*(8 if fmt==13 else 16) if fmt in(13,14,15) else int(w*h*SIZE[fmt])
    for m in range(mips-1,0,-1):start+=size(max(1,w>>m),max(1,h>>m))*fr
    out=[]
    for f in range(fr):
        d=b[start+f*size(w,h):start+(f+1)*size(w,h)]
        if fmt in(13,14,15):i=dds(w,h,{13:b'DXT1',14:b'DXT3',15:b'DXT5'}[fmt],d)
        elif fmt==12:i=Image.frombytes('RGBA',(w,h),d,'raw','BGRA')
        elif fmt==0:i=Image.frombytes('RGBA',(w,h),d)
        elif fmt==3:i=Image.frombytes('RGB',(w,h),d,'raw','BGR').convert('RGBA')
        elif fmt==2:i=Image.frombytes('RGB',(w,h),d).convert('RGBA')
        else:raise ValueError(f'format {fmt}')
        out.append(i)
    return out,fmt
