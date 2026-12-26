/* GPU radar rendering: interpolation along the motion, extrapolation, model, fictional echoes, palettes and relief. */
'use strict';
const RGL = (() => {
  let gl, cv, W = 0, H = 0, P = {}, T = {}, fb, fT, fw = 0, fh = 0, SC = .6;
  const VS = `#version 300 es
  out vec2 p;void main(){vec2 v=vec2((gl_VertexID<<1)&2,gl_VertexID&2);p=vec2(v.x,1.-v.y);gl_Position=vec4(v*2.-1.,0.,1.);}`;
  const HD = `#version 300 es
  precision highp float;precision highp sampler2D;in vec2 p;out vec4 o;uniform vec2 uR;`;
  /* Bicubic interpolation in four reads: removes the diamond pattern */
  const CUB = `vec4 cub(sampler2D t,vec2 uv,vec2 n){vec2 q=uv*n-.5,f=fract(q);q-=f;vec2 w0=(1.-f)*(1.-f)*(1.-f)/6.,w1=(4.-6.*f*f+3.*f*f*f)/6.,w3=f*f*f/6.,w2=1.-w0-w1-w3,a=w0+w1,b=w2+w3,A=(q-.5+w1/a)/n,B=(q+1.5+w3/b)/n;return (texture(t,vec2(A.x,A.y))*a.x+texture(t,vec2(B.x,A.y))*b.x)*a.y+(texture(t,vec2(A.x,B.y))*a.x+texture(t,vec2(B.x,B.y))*b.x)*b.y;}`;
  const REAL = HD + CUB + `
  uniform sampler2D tA,tB,tC,tM,tN;uniform vec4 uA,uB,uV,uG;uniform vec2 uAn,uBn,uGn;uniform float uDa,uDb,uMix,uLod,uMod,uFr,uCov,uHas,uNod;
  vec2 vel(vec2 r){return uV.z>0.?texture(tM,clamp((r+uV.xy)/uV.z,.03,.97)).rg:vec2(0.);}
  vec2 adv(vec2 r,float d){for(int i=0;i<5;i++)r-=vel(r)*d*.2;return r;}
  vec2 rad(sampler2D t,vec4 q,vec2 n,vec2 r,float l){vec2 u=(r+q.xy)/q.zw;if(u.x<0.||u.y<0.||u.x>1.||u.y>1.)return vec2(0.);return l>.05?textureLod(t,u,l).rg:cub(t,u,n).rg;}
  void main(){vec2 r=(p-.5)*uR;vec2 a=vec2(0.);float cov=0.;
   if(uHas>.5){a=rad(tA,uA,uAn,adv(r,uDa),uLod);if(uMix>0.)a=mix(a,rad(tB,uB,uBn,adv(r,-uDb),0.),uMix);vec2 u=(r+uA.xy)/uA.zw;cov=(u.x<0.||u.y<0.||u.x>1.||u.y>1.)?0.:1.-texture(tC,u).r*uCov;}
   vec3 m=vec3(0.);if(uNod>.5){vec2 g=(r+uG.xy)/uG.zw;vec2 v=vel(r);vec4 x=cub(tN,(r-v*uFr*.7+uG.xy)/uG.zw,uGn),y=cub(tN,(r+v*(1.-uFr)*.7+uG.xy)/uG.zw,uGn);float w=smoothstep(.1,.6,mix(x.a,y.a,uFr));m=vec3(mix(x.r,y.g,uFr),mix(x.b,y.b,uFr),w);m.x*=w;}
   float w=1.-(1.-uMod)*cov;vec2 v=mix(a,m.xy,w);o=vec4(v.x,v.x>.02?clamp(v.y,0.,1.):0.,w*(1.-step(.99,1.-m.z*.0)),1.);}`;
  const FICT = HD + `
  uniform sampler2D tZ;uniform vec4 uS[28],uH[28],uK[28];uniform int uN;uniform float uT;
  float nz(vec2 q){return texture(tZ,q/32.).r;}
  float fb(vec2 q){return nz(q)*.55+nz(q*2.1+vec2(5.2,1.3))*.3+nz(q*4.3+vec2(9.1,3.7))*.15;}
  float G(float x,float w){x/=w;return exp(-x*x);}
  float shp(int k,vec2 q,float sd,float t,float tor){
   vec2 q0=q;float w1=nz(vec2(q.x*1.7+sd,q.y*1.7+t*.35)),w2=nz(vec2(q.x*1.7+sd+7.3,q.y*1.7-t*.3+3.1));if(k!=5)q+=vec2(w1,w2)*.2;float n=fb(vec2(q.x*3.1+sd*1.7,q.y*3.1+t*.5)),u=q.x,v=q.y;
   if(k==0){float c=exp(-(u*u*3.4+v*v*5.2)),a=exp(-((u-.42)*(u-.42)*1.7+v*v*3.1))*.5;return max(c*(1.+n*.35),a+n*.16*min(1.,a*4.));}
   if(k==1){float d=length(q*vec2(1.02,.95)),s=1.-smoothstep(.35,1.05,d);return s*clamp(.66+n*.75,.12,1.05);}
   if(k==2){float co=exp(-((u-.02)*(u-.02)*16.+(v-.06)*(v-.06)*20.)),fu=u*.83+v*.56,fv=-u*.56+v*.83,ff=exp(-((fu-.42)*(fu-.42)*3.6+fv*fv*9.))*.74*(1.+n*.4);
    vec2 h=q0+vec2(.24+w1*.02,.2+w2*.02);float rr=length(h),a=atan(h.y,h.x);if(a<0.)a+=6.28318531;float hk=G(rr-.185-.012*(a-3.),.05)*smoothstep(.35,.95,a)*(1.-smoothstep(4.7,5.5,a))*(1.-.06*a);float s=max(max(co,ff),hk*.95);if(tor>.5)s=max(s,G(length(h+vec2(-.03,.185)),.045)*1.05);return s;}
   if(k==3){float x=u-.26*(1.-v*v)+.1,e=1.-smoothstep(.8,1.04,abs(q0.y)),cv=(x>0.?G(x,.045):G(x,.085))*clamp(.84+nz(vec2(v*7.+sd,t*.6))*.55,.3,1.08),st=smoothstep(-.8,-.42,x)*(1.-smoothstep(-.14,0.,x))*.52*clamp(.85+n*.8,0.,1.15);return e*max(cv,st);}
   if(k==4){float d=length(q*vec2(1.,1.15)),s=1.-smoothstep(.3,1.05,d),r=1.-abs(nz(vec2(u*3.4+sd*2.,v*3.4+t*.7)))*2.1,f=G(length(q+vec2(.25,0.))-.78,.1)*smoothstep(0.,.5,u);return max(s*clamp(.42+r*.42+n*.3,.08,1.),f*.98*(.8+n*.4));}
   float rr=length(q),a=atan(v,u)-t*.9,ey=smoothstep(.055,.1,rr),wall=G(rr-.125,.04),b=sin(a*2.+log(rr+.02)*5.2+n*1.5)*.5+.5,fall=1.-smoothstep(.45,1.08,rr+w1*.08);return ey*max(wall*(1.+n*.1),fall*(.3+.55*b*b*(1.+n*.5))*(1.-.25*smoothstep(.2,.6,rr)));}
  void main(){vec2 r=(p-.5)*uR;float d=0.,s=0.;for(int i=0;i<uN;i++){vec2 e=(r-uS[i].xy)*uS[i].z,h=uH[i].xy;int k=int(uH[i].z+.5);vec2 q=k==5?vec2(e.x,-e.y*uK[i].z):vec2(dot(e,h),(e.x*h.y-e.y*h.x)*uK[i].z);if(dot(q,q)>3.4)continue;float v=shp(k,q,uK[i].x,uT,uK[i].w)*uH[i].w;if(v>d){d=v;s=uK[i].y;}}o=vec4(clamp(d/85.,0.,1.),s,0.,1.);}`;
  const PAINT = HD + CUB + `
  uniform sampler2D tF,tP;uniform vec2 uPx;uniform float uPal,uRel,uAl,uMin,uObs;
  void main(){vec4 f=cub(tF,vec2(p.x,1.-p.y),1./uPx);float d=f.r*85.;float a=smoothstep(uMin,uMin+7.,d);if(a<=0.){o=vec4(0.);return;}
   float row=f.g>.5?3.:uPal;vec3 c=mix(texture(tP,vec2(f.r*.996+.002,(uPal+.5)/8.)).rgb,texture(tP,vec2(f.r*.996+.002,3.5/8.)).rgb,smoothstep(.35,.65,f.g));
   if(uRel>.01){vec2 e=uPx*1.6;vec2 u=vec2(p.x,1.-p.y);float gx=texture(tF,u+vec2(e.x,0.)).r-texture(tF,u-vec2(e.x,0.)).r,gy=texture(tF,u+vec2(0.,e.y)).r-texture(tF,u-vec2(0.,e.y)).r;vec3 n=normalize(vec3(-gx*9.,-gy*9.,1.));float l=dot(n,normalize(vec3(-.55,.62,.62)));c*=mix(1.,.62+.62*l,uRel);c+=pow(max(l,0.),14.)*.16*uRel*smoothstep(25.,50.,d);}
   a*=uAl*mix(.78,1.,smoothstep(12.,34.,d))*(1.-.42*f.b*uObs);o=vec4(c*a,a);}`;
  const SCAL = HD + CUB + `
  uniform sampler2D tN,tP;uniform vec4 uG;uniform vec2 uGn;uniform float uFr,uPal,uAl;
  void main(){vec4 x=cub(tN,((p-.5)*uR+uG.xy)/uG.zw,uGn);float v=mix(x.r,x.g,uFr),w=smoothstep(.3,.8,x.a);vec4 c=texture(tP,vec2(clamp(v,.002,.998),(uPal+.5)/8.));float a=c.a*uAl*w;o=vec4(c.rgb*a,a);}`;
  function prog(fs) { const p = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, fs]]) { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(h)); gl.attachShader(p, h); } gl.linkProgram(p); const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); for (let i = 0; i < n; i++) { const a = gl.getActiveUniform(p, i), k = a.name.replace('[0]', ''); u[k] = { l: gl.getUniformLocation(p, a.name), t: a.type, n: a.size }; } return { p, u }; }
  function tex(o = {}) { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); const f = o.near ? gl.NEAREST : gl.LINEAR, w = o.rep ? gl.REPEAT : gl.CLAMP_TO_EDGE; gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, f); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, f); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, w); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, w); return t; }
  function use(P, v) { gl.useProgram(P.p); let k = 0; for (const n in v) { const u = P.u[n]; if (!u) continue; const x = v[n]; if (u.t === gl.SAMPLER_2D) { gl.activeTexture(gl.TEXTURE0 + k); gl.bindTexture(gl.TEXTURE_2D, x || T.nul); gl.uniform1i(u.l, k++); } else if (u.t === gl.INT) gl.uniform1i(u.l, x); else if (u.t === gl.FLOAT) gl.uniform1f(u.l, x); else if (u.t === gl.FLOAT_VEC2) gl.uniform2fv(u.l, x); else gl.uniform4fv(u.l, x); } }
  /* Palettes: 0 vivid, 1 blue like MSN, 2 colour-blind safe, 3 snow, 4 temperature, 5 wind, 6 clouds, 7 instability and pressure */
  const RP = [
    [[0, '#a9d8ee'], [8, '#9fd6f0'], [16, '#5cbdf0'], [22, '#2b8fe0'], [27, '#1d66c4'], [30, '#1fa24a'], [35, '#7cc52a'], [39, '#f6e122'], [44, '#fca31a'], [49, '#ee3f1d'], [54, '#b80d2b'], [59, '#c5179b'], [65, '#f07cf5'], [74, '#ffffff'], [85, '#ffffff']],
    [[0, '#b7cdec'], [14, '#9ab8e6'], [24, '#6b93d6'], [32, '#3f6cb8'], [40, '#294a92'], [46, '#5a36a8'], [52, '#a02cae'], [58, '#ee4a8b'], [66, '#ffb0b0'], [85, '#ffffff']],
    [[0, '#3a4d86'], [14, '#3b5b8f'], [24, '#4d7a90'], [32, '#7d978a'], [40, '#b9b170'], [47, '#ecc94b'], [54, '#fff07a'], [62, '#ffffff'], [85, '#ffffff']],
    [[0, '#e6f3ff'], [10, '#d5ebff'], [20, '#b4d6ff'], [28, '#93b4fb'], [35, '#8c8df2'], [42, '#a26ae2'], [52, '#d14fc9'], [85, '#ffffff']]];
  const TC = [[-35, '#e9e2f5'], [-25, '#8f6bc4'], [-15, '#4f5cc4'], [-7, '#3388dd'], [0, '#64c3ee'], [6, '#7ed3b4'], [12, '#a9d867'], [18, '#f4e04a'], [24, '#fbb034'], [30, '#f2701f'], [36, '#d22a2a'], [42, '#8f0f3f'], [50, '#4a0626']], WC = [[0, '#22406b'], [10, '#2f6fa8'], [22, '#34a5a8'], [36, '#6cc35c'], [52, '#efd840'], [72, '#f5902a'], [95, '#e23b30'], [125, '#a51d74'], [170, '#e59af0'], [240, '#ffffff']], CC = [[0, '#ffffff', 0], [100, '#ffffff', .92]], IC = [[0, '#2a4a7a', .0], [150, '#2f8fb5', .25], [500, '#5cc27a', .7], [1000, '#f2d53c', .85], [2000, '#f2802a', .92], [3000, '#d9263a', .95], [4500, '#9b1fa8', 1]], PC = [[960, '#5b2a9a'], [985, '#3d6fd0'], [1005, '#58b7c8'], [1015, '#cfd8c8'], [1025, '#f0b45a'], [1045, '#c94b2a']];
  const RNG = { temp: [-35, 50], wind: [0, 240], cloud: [0, 100], cape: [0, 4500], pres: [960, 1045] };
  const hx = s => [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16));
  function pals() { const d = new Uint8Array(256 * 8 * 4), row = (r, L, a, b) => { for (let i = 0; i < 256; i++) { const x = a + i / 255 * (b - a); let k = 0; while (k < L.length - 2 && x > L[k + 1][0]) k++; const f = clamp((x - L[k][0]) / (L[k + 1][0] - L[k][0])), p = hx(L[k][1]), q = hx(L[k + 1][1]); for (let c = 0; c < 3; c++) d[(r * 256 + i) * 4 + c] = lerp(p[c], q[c], f); d[(r * 256 + i) * 4 + 3] = 255 * lerp(L[k][2] ?? 1, L[k + 1][2] ?? 1, f); } }; RP.forEach((l, i) => row(i, l, 0, 85)); row(4, TC, ...RNG.temp); row(5, WC, ...RNG.wind); row(6, CC, ...RNG.cloud); row(7, IC, ...RNG.cape); T.pal = tex(); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 256, 8, 0, gl.RGBA, gl.UNSIGNED_BYTE, d); T.palData = d; }
  const css = (r, v, a = 1) => { const i = clamp(Math.round(v * 255), 0, 255), d = T.palData, k = (r * 256 + i) * 4; return `rgba(${d[k]},${d[k + 1]},${d[k + 2]},${a})`; };
  const ramp = (r, a = 0, b = 1) => `linear-gradient(90deg,${Array.from({ length: 13 }, (_, i) => css(r, lerp(a, b, i / 12))).join()})`;
  function init(c) {
    cv = c; gl = c.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, powerPreference: 'low-power' }); if (!gl) return false; P = { real: prog(REAL), fict: prog(FICT), paint: prog(PAINT), scal: prog(SCAL) }; T.nul = tex(); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); pals(); gl.bindVertexArray(gl.createVertexArray()); fb = gl.createFramebuffer(); fT = tex();
    T.nz = tex({ rep: true }); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, Fic.NZ, Fic.NZ, 0, gl.RED, gl.FLOAT, Fic.noiseTex()); T.mo = tex(); T.nod = tex(); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); return true;
  }
  function size(w, h) { W = w; H = h; cv.width = w; cv.height = h; fw = Math.ceil(w * SC); fh = Math.ceil(h * SC); gl.bindTexture(gl.TEXTURE_2D, fT); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, fw, fh, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, fT, 0); }
  /* Mosaic of one radar image: two channels, reflectivity and snow */
  const mosaic = (w, h) => { const t = tex(); gl.texStorage2D(gl.TEXTURE_2D, 6, gl.RG8, w, h); return { t, w, h }; }, put = (m, x, y, d, n = 512) => { gl.bindTexture(gl.TEXTURE_2D, m.t); gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, n, n, gl.RG, gl.UNSIGNED_BYTE, d); m.dirty = true; }, mips = m => { if (!m.dirty) return; gl.bindTexture(gl.TEXTURE_2D, m.t); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); m.dirty = false; }, kill = m => m && gl.deleteTexture(m.t);
  const cover = (w, h) => { const t = tex(); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R8, w, h); return { t, w, h }; }, putC = (m, x, y, n, d) => { gl.bindTexture(gl.TEXTURE_2D, m.t); gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, n, n, gl.RED, gl.UNSIGNED_BYTE, d); };
  const setMotion = (V, n) => { gl.bindTexture(gl.TEXTURE_2D, T.mo); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG16F, n, n, 0, gl.RG, gl.FLOAT, V); }, setNodes = (D, w, h) => { gl.bindTexture(gl.TEXTURE_2D, T.nod); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.FLOAT, D); };
  const quad = () => gl.drawArrays(gl.TRIANGLES, 0, 3);
  function field(k, u) { gl.disable(gl.BLEND); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.viewport(0, 0, fw, fh); use(P[k], u); quad(); }
  function paint(u) { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H); use(P.paint, { tF: fT, tP: T.pal, uPx: [1 / fw, 1 / fh], ...u }); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); quad(); }
  function clear() { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); }
  function scal(u) { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); use(P.scal, { tP: T.pal, tN: T.nod, ...u }); quad(); }
  return { init, size, mosaic, put, mips, kill, cover, putC, setMotion, setNodes, field, paint, clear, scal, css, ramp, RNG, get T() { return T; }, get gl() { return gl; }, get ok() { return !!gl; } };
})();
