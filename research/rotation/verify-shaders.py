"""Compile/link the actual avatar shaders using Mesa GLES2 (surfaceless).
This verifies shader syntax/interface, not Android rendering performance.
"""
import ctypes as C,os,re
from pathlib import Path
os.environ.setdefault('EGL_PLATFORM','surfaceless')
egl=C.CDLL('libEGL.so.1');gl=C.CDLL('libGLESv2.so.2');ptr=C.c_void_p;I=C.c_int;U=C.c_uint
def call(lib,name,restype,*argtypes):
 f=getattr(lib,name);f.restype=restype;f.argtypes=argtypes;return f
display=call(egl,'eglGetDisplay',ptr,ptr)(None)
major,minor=I(),I()
assert call(egl,'eglInitialize',U,ptr,C.POINTER(I),C.POINTER(I))(display,C.byref(major),C.byref(minor))
assert call(egl,'eglBindAPI',U,U)(0x30A0)
attrs=(I*13)(0x3033,1,0x3040,4,0x3024,8,0x3023,8,0x3022,8,0x3021,8,0x3038)
config=ptr();count=I()
assert call(egl,'eglChooseConfig',U,ptr,C.POINTER(I),C.POINTER(ptr),I,C.POINTER(I))(display,attrs,C.byref(config),1,C.byref(count)) and count.value
ca=(I*3)(0x3098,2,0x3038)
context=call(egl,'eglCreateContext',ptr,ptr,ptr,ptr,C.POINTER(I))(display,config,None,ca)
pa=(I*5)(0x3057,1,0x3056,1,0x3038)
surface=call(egl,'eglCreatePbufferSurface',ptr,ptr,ptr,C.POINTER(I))(display,config,pa)
assert context and surface and call(egl,'eglMakeCurrent',U,ptr,ptr,ptr,ptr)(display,surface,surface,context)
source=(Path(__file__).resolve().parents[2]/'web/avatar.js').read_text()
program=call(gl,'glCreateProgram',U)()
for key,kind in [('vert',0x8B31),('frag',0x8B30)]:
 code=re.search(r'const '+key+r'=`(.*?)`;',source,re.S).group(1).encode()
 shader=call(gl,'glCreateShader',U,U)(kind)
 ss=C.c_char_p(code);call(gl,'glShaderSource',None,U,I,C.POINTER(C.c_char_p),C.POINTER(I))(shader,1,C.byref(ss),None)
 call(gl,'glCompileShader',None,U)(shader);status=I();call(gl,'glGetShaderiv',None,U,U,C.POINTER(I))(shader,0x8B81,C.byref(status))
 log=C.create_string_buffer(8192);call(gl,'glGetShaderInfoLog',None,U,I,C.POINTER(I),C.c_char_p)(shader,len(log),None,log)
 assert status.value,(key,log.value.decode());print(key,'compiled')
 call(gl,'glAttachShader',None,U,U)(program,shader)
call(gl,'glLinkProgram',None,U)(program)
status=I();call(gl,'glGetProgramiv',None,U,U,C.POINTER(I))(program,0x8B82,C.byref(status))
log=C.create_string_buffer(8192);call(gl,'glGetProgramInfoLog',None,U,I,C.POINTER(I),C.c_char_p)(program,len(log),None,log)
assert status.value,log.value.decode()
print('GLES2 shaders linked; EGL',major.value,minor.value)
