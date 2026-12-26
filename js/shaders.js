/* All the GLSL shaders of the scene. */
'use strict';
const GLSL = {};

GLSL.head = `#version 300 es
precision highp float; precision highp int; precision highp sampler3D; precision highp sampler2D; precision highp sampler2DShadow;
`;

/* Shared functions: sky, haze, shadows, clouds, lighting */
GLSL.common = GLSL.head + `
uniform sampler2D uSky, uN2; uniform sampler3D uN3; uniform sampler2DShadow uShad;
uniform vec3 uCam, uSun, uLight, uLightCol, uAmb, uGrey, uFlashPos, uDustCol;
uniform float uTime, uOver, uFog, uFogH, uHaze, uFlash, uWind, uSnow, uWet, uDust, uNight, uLeafAmt, uTemp, uGust;
uniform vec2 uWindDir, uCloudOff; uniform vec4 uCloud; uniform float uCov; uniform vec4 uTor; uniform mat4 uShM;
#define PI 3.14159265
float sat(float x){ return clamp(x,0.,1.); }
float lum(vec3 c){ return dot(c,vec3(.2126,.7152,.0722)); }
float h11(float p){ p=fract(p*.1031); p*=p+33.33; p*=p+p; return fract(p); }
float h21(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
vec3 h31(float p){ vec3 q=fract(vec3(p)*vec3(.1031,.1030,.0973)); q+=dot(q,q.yzx+33.33); return fract((q.xxy+q.yzz)*q.zyx); }
float remap(float x,float a,float b,float c,float d){ return c+(x-a)/(b-a)*(d-c); }
vec2 skyUV(vec3 d){ float e=asin(clamp(d.y,-1.,1.))/1.5707963; return vec2(atan(d.x,-d.z)/6.2831853+.5, .5+.5*sign(e)*sqrt(abs(e))); }
vec3 skyL(vec3 d){ return textureLod(uSky,skyUV(d),0.).rgb; }
vec3 fogCol(vec3 d){
  vec3 c=skyL(normalize(vec3(d.x,max(d.y,0.)+.035,d.z)));
  c=mix(c,uGrey,uOver);
  c=mix(c,uDustCol*(.35+lum(uGrey)),uDust);
  vec3 f=normalize(uFlashPos-uCam);
  return c+uFlash*vec3(.55,.66,1.)*(.10+.55*pow(sat(dot(d,f)),10.));
}
float fogT(vec3 p){
  vec3 v=p-uCam; float d=length(v), dy=max(p.y,0.)/uFogH;
  float hf=dy<.01?1.:(1.-exp(-dy))/dy;
  return uFog*d*hf;
}
vec3 fogged(vec3 c, vec3 p){
  vec3 v=p-uCam; float d=length(v);
  vec3 T=exp(-(vec3(.62,1.,1.75)*uHaze*d+fogT(p)));
  return c*T+fogCol(v/d)*(1.-T);
}
/* Same, with the haze colour already computed per vertex: it varies slowly and is costly per pixel */
vec3 foggedV(vec3 c, vec3 p, vec3 fc){
  vec3 T=exp(-(vec3(.62,1.,1.75)*uHaze*length(p-uCam)+fogT(p))); return c*T+fc*(1.-T);
}
#define NOLIGHT (uLightCol.x+uLightCol.y+uLightCol.z<.004)
/* uCloud = base, top, type (0 cumulus, 1 stratus), density */
float cov(vec2 xz){
  float w=textureLod(uN3,vec3(xz*1.9e-5,.37),0.).a;
  return sat(uCov*1.18-.08+(w-.5)*1.5*(1.-uCov*.75)*smoothstep(0.,.12,uCov));
}
float cden(vec3 p, bool detail){
  float h=(p.y-uCloud.x)/(uCloud.y-uCloud.x); if(h<0.||h>1.) return 0.;
  vec3 w=p; w.xz+=uCloudOff; float c=cov(w.xz); if(c<.02) return 0.;
  float pr=mix(smoothstep(0.,.07,h)*smoothstep(1.,.18,h), smoothstep(0.,.12,h)*smoothstep(1.,.6,h), uCloud.z);
  vec4 n=textureLod(uN3,w*vec3(1.35e-4,1.9e-4,1.35e-4),0.);
  float b=sat(n.r*.78+n.g*.30);
  float d=sat(remap(b*pr,1.-c*.93,1.,0.,1.)); if(d<=0.) return 0.;
  if(detail){ vec4 e=textureLod(uN3,w*7.7e-4+vec3(uTime*.0022,0.,0.),0.); float er=e.g*.55+e.b*.45; d=sat(remap(d,(1.-er)*.42*(1.-d),1.,0.,1.)); }
  return d*uCloud.w*(.35+.65*h+uCloud.z*.4);
}
float cloudShade(vec3 p){
  if(uCov<.03||NOLIGHT) return 1.;
  vec3 q=p+uLight*((uCloud.x+(uCloud.y-uCloud.x)*.22-p.y)/max(uLight.y,.12));
  return 1.-.82*smoothstep(0.,.22,cden(q,false))*(1.-uOver*.8);
}
#ifdef FRAG
float shadow(vec3 p, float bias){
  if(NOLIGHT) return 1.;
  vec3 s=(uShM*vec4(p,1.)).xyz*.5+.5; if(any(lessThan(s,vec3(.005)))||any(greaterThan(s,vec3(.995)))) return 1.;
  float a=0., r=h21(gl_FragCoord.xy)*6.283; s.z-=bias; mat2 m=mat2(cos(r),-sin(r),sin(r),cos(r));
  vec2 o[5]=vec2[5](vec2(0.),vec2(.9,.2),vec2(-.6,.8),vec2(-.4,-.9),vec2(.5,-.55));
  for(int i=0;i<5;i++) a+=texture(uShad,vec3(s.xy+m*o[i]*.00085,s.z)); return a*.2;
}
#endif
vec3 flashL(vec3 n, vec3 p){ return uFlash*vec3(.62,.74,1.)*(.18+.7*max(dot(n,normalize(uFlashPos-p)),0.)); }
vec3 ambL(vec3 n){ return uAmb*(.55+.45*n.y)+uLightCol*.035*(1.-n.y*.5); }
`;

GLSL.fsq = GLSL.head + `out vec2 v; uniform float uZ; void main(){ vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2)); v=p; gl_Position=vec4(p*2.-1.,uZ,1.); }`;

/* Tileable 3D Perlin-Worley noise, computed slice by slice on the GPU */
GLSL.noise3 = GLSL.head + `
in vec2 v; out vec4 o; uniform float uSlice;
uvec3 pcg(uvec3 q){ q=q*1664525u+1013904223u; q.x+=q.y*q.z; q.y+=q.z*q.x; q.z+=q.x*q.y; q^=q>>16u; q.x+=q.y*q.z; q.y+=q.z*q.x; q.z+=q.x*q.y; return q; }
vec3 hs(vec3 c,float f,uint s){ c=mod(c,f); return vec3(pcg(uvec3(c)+s))/4294967295.; }
float wor(vec3 p,float f){ p*=f; vec3 i=floor(p),r=p-i; float d=9.; for(int x=-1;x<2;x++)for(int y=-1;y<2;y++)for(int z=-1;z<2;z++){ vec3 c=vec3(x,y,z); vec3 q=c+hs(i+c+f,f,uint(f))-r; d=min(d,dot(q,q)); } return 1.-min(sqrt(d),1.); }
float per(vec3 p,float f){ p*=f; vec3 i=floor(p),r=p-i,u=r*r*r*(r*(r*6.-15.)+10.); float s=0.;
  for(int k=0;k<8;k++){ vec3 c=vec3(k&1,(k>>1)&1,(k>>2)&1); vec3 g=normalize(hs(i+c,f,91u+uint(f))*2.-1.+1e-4); vec3 w=mix(1.-u,u,c); s+=dot(g,r-c)*w.x*w.y*w.z; } return s; }
float wf(vec3 p,float f){ return wor(p,f)*.625+wor(p,f*2.)*.25+wor(p,f*4.)*.125; }
void main(){ vec3 p=vec3(v,uSlice);
  float pf=0.,a=1.; float f=4.; for(int i=0;i<4;i++){ pf+=per(p,f)*a; a*=.55; f*=2.; }
  pf=clamp(pf*.62+.5,0.,1.); float w=wf(p,4.);
  float pw=clamp((pf-(w-1.)*.9)/(1.9-w)*1.0,0.,1.);
  float lo=clamp(per(p,3.)*1.0+per(p,6.)*.5+per(p,13.)*.22,-.6,.6)/1.2+.5;
  o=vec4(clamp((pw-.42)*1.9,0.,1.),wf(p,6.),wf(p,12.),lo); }`;

/* Atmosphere: Rayleigh + Mie + ozone scattering in a small table */
GLSL.sky = GLSL.head + `
in vec2 v; out vec4 o; uniform vec3 uSunT,uSunV,uMoonV; uniform float uMie,uMoonI; uniform vec3 uNightCol;
const float R=6.36e6,A=6.425e6; const vec3 bR=vec3(5.8e-6,13.5e-6,33.1e-6), bO=vec3(1.1e-6,2.9e-6,.15e-6);
float exitT(vec3 p,vec3 d){ float b=dot(p,d); return -b+sqrt(max(b*b-dot(p,p)+A*A,0.)); }
vec3 scat(vec3 d,vec3 s,vec3 sv){
  vec3 p0=vec3(0.,R+400.,0.); float T=exitT(p0,d),dt=T/20.; vec2 od=vec2(0.); vec3 sr=vec3(0.),sm=vec3(0.);
  for(int i=0;i<20;i++){ vec3 p=p0+d*(float(i)+.5)*dt; float h=length(p)-R; vec2 de=exp(-h/vec2(8000.,1300.))*dt; od+=de;
    float b=dot(p,s), g=sqrt(max(dot(p,p)-b*b,0.)); float vis=b>0.?1.:smoothstep(R-14000.,R+9000.,g); if(vis<=0.) continue;
    float t2=exitT(p,s),d2=t2/7.; vec2 o2=vec2(0.); for(int j=0;j<7;j++){ float h2=max(length(p+s*(float(j)+.5)*d2)-R,0.); o2+=exp(-h2/vec2(8000.,1300.))*d2; }
    vec3 e=exp(-(bR+bO)*(od.x+o2.x)-uMie*1.1*(od.y+o2.y))*vis; sr+=e*de.x; sm+=e*de.y; }
  float m=dot(d,sv),g=.78; float pr=.0597*(1.+m*m), pm=.1194*((1.-g*g)*(1.+m*m))/((2.+g*g)*pow(1.+g*g-2.*g*m,1.5));
  return sr*bR*(pr+.045)+sm*uMie*(pm+.012); }
void main(){ float e=(v.y-.5)*2.; e=sign(e)*e*e*1.5707963; float a=(v.x-.5)*6.2831853; e=e<0.?-e*.15:e;
  vec3 d=vec3(sin(a)*cos(e),sin(e),-cos(a)*cos(e));
  vec3 c=scat(d,uSunT,uSunV)*24.; if(uMoonI>0.) c+=scat(d,uMoonV,uMoonV)*uMoonI;
  c*=mix(vec3(1.),vec3(.70,.88,1.10),smoothstep(.10,.42,uSunT.y)); c+=uNightCol*(1.+1.4*pow(1.-max(d.y,0.),4.)); o=vec4(c,1.); }`;

/* Volumetric clouds */
GLSL.clouds = GLSL.common + `
in vec2 v; out vec4 o; uniform mat4 uIVP,uPVP; uniform sampler2D uHist; uniform float uFrame,uBlend; uniform int uSteps; uniform float uEye;
float hg(float m,float g){ return (1.-g*g)/(12.566*pow(1.+g*g-2.*g*m,1.5)); }
float hit(float H,float dy){ const float a=1./(2.*2.6e6); return 2.*H/(dy+sqrt(dy*dy+4.*a*H)); }
void main(){
  vec4 q=uIVP*vec4(v*2.-1.,1.,1.); vec3 d=normalize(q.xyz/q.w-uCam);
  vec4 res=vec4(0.,0.,0.,1.);
  if(d.y>-.012 && uCov>.01){
    float dy=max(d.y,0.); float t0=hit(uCloud.x-uCam.y,dy), t1=hit(uCloud.y-uCam.y,dy);
    float len=min(t1-t0,11000.); float n=float(uSteps), dt=len/n;
    float j=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))+uFrame*.61803399);
    float t=t0+dt*j, T=1.; vec3 L=vec3(0.); float tw=0.,ts=0.;
    float mu=dot(d,uSun); float ph=mix(hg(mu,.80),hg(mu,-.15),.45)+.035; vec3 fc=fogCol(d);
    for(int i=0;i<uSteps;i++){
      vec3 p=uCam+d*t; p.y+=t*t/(2.*2.6e6);
      float de=cden(p,true);
      if(de>.002){
        float h=(p.y-uCloud.x)/(uCloud.y-uCloud.x);
        float od=0.,s=70.; vec3 lp=p; for(int k=0;k<5;k++){ lp+=uLight*s; od+=cden(lp,false)*s; s*=1.7; }
        float sg=.021; float b=max(exp(-od*sg),.55*exp(-od*sg*.22)); float pw=1.-.65*exp(-de*22.);
        float st=textureLod(uN3,vec3((p.xz+uCloudOff*1.3)*1.7e-4,uTime*.0016),0.).a*.62+textureLod(uN3,vec3((p.xz+uCloudOff*1.3)*5.3e-4,uTime*.003+.4),0.).r*.55; st=smoothstep(.24,.80,st); vec3 c=uLightCol*b*pw*ph*7.5+uAmb*(.30+.70*h)*mix(1.1,.55,uOver)*mix(1.,.45+.9*st,uOver)+uGrey*uOver*(.14+.55*h+.62*st);
        c=mix(c,uDustCol*(lum(c)+.1),uDust*.7);
        float fd=length(p-uFlashPos); c+=uFlash*vec3(.6,.72,1.)*(2.6*exp(-fd/620.)+.55*exp(-fd/2600.));
        float ex=de*sg*dt; float a=1.-exp(-ex); L+=T*a*c; ts+=T*a*t; tw+=T*a; T*=1.-a; if(T<.012){T=0.;break;}
      }
      t+=dt;
    }
    float ad=tw>0.?ts/tw:t0; float f=1.-exp(-ad*(uHaze*1.0+uFog*.12)); f=max(f,smoothstep(26000.,62000.,t0));
    L/=1.+.22*lum(L); L=mix(L,fc*(1.-T),f); res=vec4(L,mix(T,1.,smoothstep(40000.,75000.,t0)*(1.-uOver)));
    res.rgb*=mix(1.,smoothstep(75000.,40000.,t0),1.-uOver);
  }
  vec4 pc=uPVP*vec4(uCam+d*1e4,1.); vec2 pu=pc.xy/pc.w*.5+.5;
  float bl=(any(lessThan(pu,vec2(0.)))||any(greaterThan(pu,vec2(1.))))?1.:uBlend;
  o=mix(texture(uHist,pu),res,bl); if(any(isnan(o))||any(isinf(o))) o=res;
}`;

/* Background: sky, sun, moon, stars, Milky Way, cirrus, aurora, then clouds */
GLSL.bg = GLSL.common + `
in vec2 v; out vec4 o; uniform mat4 uIVP; uniform sampler2D uClTex; uniform vec3 uMoonV,uSunDisc; uniform float uPhase,uStars,uCirrus,uAurora,uMoonVis;
vec3 stars(vec3 d,float s,float th){ vec3 p=d*s,i=floor(p),f=fract(p)-.5; float h=fract(sin(dot(i,vec3(127.1,311.7,74.7)))*43758.5453); if(h<th) return vec3(0.);
  vec3 o=(h31(h*917.)-.5)*.6; float r=length(f-o); float tw=.7+.3*sin(uTime*(2.+h*7.)+h*600.); float m=pow((h-th)/(1.-th),4.)*1.6+.12;
  return mix(vec3(1.,.82,.66),vec3(.7,.84,1.),h11(h*77.))*smoothstep(.16,.0,r)*m*tw; }
void main(){
  vec4 q=uIVP*vec4(v*2.-1.,1.,1.); vec3 d=normalize(q.xyz/q.w-uCam);
  vec3 c=skyL(vec3(d.x,max(d.y,-.02),d.z)); vec4 cl=texture(uClTex,v);
  if(uStars>.001){
    float rt=uTime*.002; vec3 s=vec3(d.x*cos(rt)-d.y*sin(rt),d.x*sin(rt)+d.y*cos(rt),d.z);
    vec3 st=stars(s,95.,.925)+stars(s,190.,.935)*.55;
    vec3 ax=normalize(vec3(.62,.55,.45)); float b=dot(s,ax); float bn=exp(-b*b*16.);
    float n=textureLod(uN3,s*.9+.2,0.).g*.6+textureLod(uN3,s*2.7,0.).b*.4; float dk=smoothstep(.45,.75,textureLod(uN3,s*1.6+.5,0.).g)*exp(-b*b*70.);
    st+=(vec3(.55,.62,.95)*.02+vec3(.9,.7,.5)*.014*exp(-b*b*60.))*bn*smoothstep(.25,.85,n)*2.6*(1.-dk*.8);
    c+=st*uStars*.34*smoothstep(-.02,.22,d.y);
  }
  if(uAurora>.01&&d.y>.02){
    vec3 a=vec3(0.); for(int i=0;i<18;i++){ float h=1.+float(i)*.11; vec2 p=d.xz/(d.y+.12)*h; float w=textureLod(uN3,vec3(p*.045+uTime*.0012,uTime*.0022),0.).a;
      float l=pow(sat(1.-abs(w-.5)*13.),2.5); float r=.5+.5*textureLod(uN3,vec3(p*.6,uTime*.01),0.).g; a+=l*r*mix(vec3(.08,1.,.42),vec3(.55,.12,.85),float(i)/17.)*exp(-float(i)*.13); }
    c+=a*uAurora*.05*smoothstep(.02,.22,d.y);
  }
  /* Textured moon with its real phase */
  { float m=dot(d,uMoonV); const float r=.0205; vec3 x=normalize(cross(vec3(0.,1.,0.),uMoonV)),y=cross(uMoonV,x); vec2 p=vec2(dot(d,x),dot(d,y))/r;
    float l=length(p); if(m>0.&&l<1.){ vec3 n=vec3(p,sqrt(1.-l*l)); float a=uPhase*6.2831853; vec3 s=vec3(sin(a),0.,-cos(a)); float li=smoothstep(-.06,.18,dot(n,s));
        float t=textureLod(uN3,n*.24+.3,0.).a; float t2=textureLod(uN3,n*.7,0.).g; float al=mix(.42,1.,smoothstep(.34,.62,t))*(.78+.35*t2);
        vec3 mc=vec3(1.,.96,.88)*al*(li+.012)*uMoonVis; float e=smoothstep(1.,.96,l); c=mix(c,c*(1.-e*uNight*.9*min(uMoonVis,1.))+mc,e); }
    c+=vec3(.55,.68,1.)*uMoonVis*.05*exp(-max(l-1.,0.)*.55)*(.5-.5*cos(uPhase*6.2831853))*step(0.,m)*uNight; }
  /* Cirrus filamenteux */
  if(uCirrus>.01&&d.y>.015){ vec2 p=d.xz/(d.y+.06); p+=uCloudOff*2e-5; mat2 m=mat2(.86,.5,-.5,.86); p=m*p;
    vec2 wv=vec2(textureLod(uN3,vec3(p*.13,.2),0.).a,textureLod(uN3,vec3(p*.13,.7),0.).a)-.5; vec2 u=p*vec2(.10,.42)+wv*.55;
    float n=textureLod(uN3,vec3(u*.55,.1),0.).a*.5+textureLod(uN3,vec3(u*1.7,.4),0.).g*.3+textureLod(uN3,vec3(u*4.6,.8),0.).b*.2;
    float a=smoothstep(.72-uCirrus*.36,.98,n+wv.x*.35)*smoothstep(.015,.2,d.y); float mu=dot(d,uSun);
    vec3 cc=uLightCol*(.13+.75*pow(sat(mu),18.))+uAmb*.5; c=mix(c,cc,a*.75); }
  /* Solar disc and halo */
  { float m=dot(d,uSun); float an=acos(clamp(m,-1.,1.)); float disc=smoothstep(.0125,.0108,an); float ld=sqrt(max(1.-pow(an/.0125,2.),0.));
    c+=uSunDisc*(disc*(.45+.55*ld)*46.+.9*exp(-an*38.)+.17*exp(-an*9.)); }
  c=c*cl.a+cl.rgb;
  c=mix(c,fogCol(d),(1.-exp(-uFog*900.*exp(-max(d.y,0.)*5.)))*(1.-smoothstep(.0,.9,d.y)*.4));
  c=mix(c,fogCol(d),uDust*.88);
  o=vec4(c,1.);
}`;

/* Terrain */
GLSL.terVS = GLSL.common + `
layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; out vec3 vW,vN,vFg; uniform mat4 uVP;
void main(){ vFg=fogCol(normalize(aP-uCam)); vW=aP; vN=aN; gl_Position=uVP*vec4(aP,1.); }`;
GLSL.terFS = GLSL.common + `
in vec3 vW,vN,vFg; out vec4 o; uniform vec3 uGrA,uGrB,uForest; uniform float uSnowLine,uWaterY,uAutumn;
void main(){
  vec3 n=normalize(vN),V=uCam-vW; float dist=length(V); V/=dist;
  vec4 a=texture(uN2,vW.xz*.0021),b=texture(uN2,vW.xz*.019),c=texture(uN2,vW.xz*.23),e=texture(uN2,vW.xz*.00047);
  float far=smoothstep(500.,1500.,dist), near=1.-smoothstep(20.,260.,dist);
  vec2 bump=(b.ba-.5)*mix(.45,.9,far)+(c.ba-.5)*near*.7+(a.ba-.5)*far*1.5+(texture(uN2,vec2(vW.x+vW.z*.6,vW.y*.55+vW.x*.2)*.0052).ba-.5)*far*1.1;
  float sl=n.y; n=normalize(n+vec3(bump.x,0.,bump.y)*mix(.8,1.1,far));
  /* Herbe et prairie */
  vec3 gr=mix(uGrA,uGrB,sat(a.r*.7+b.r*.6-.15)); gr*=.72+.55*c.r*near+.28*(1.-near);
  gr=mix(gr,vec3(.27,.21,.13),smoothstep(.63,.82,b.g)*.35);
  /* Chemin de terre vers le village */
  float d0=-vW.z; float px=4.+sin(d0*.028)*9.+d0*.16; float path=smoothstep(2.6,1.2,abs(vW.x-px)+(b.r-.5)*1.6)*smoothstep(150.,120.,d0)*step(0.,d0);
  gr=mix(gr,vec3(.33,.27,.19)*(.7+.6*c.r),path*.85);
  /* Rock, forests and high-altitude snow */
  float str=texture(uN2,vec2(vW.x*.0011+vW.z*.0008,vW.y*.0042+a.r*.35+vW.x*.0003)).r*.6+texture(uN2,vec2(vW.x*.0060+vW.z*.0041,vW.y*.0017)).g*.4;
  vec3 rock=mix(vec3(.15,.145,.15),vec3(.40,.37,.34),sat(str*.8+b.r*.5-.15))*(.75+.5*a.g);
  float fo=smoothstep(620.,380.,vW.y+(a.r-.5)*340.)*smoothstep(.60,.78,sl+(b.g-.5)*.12)*far;
  float tuft=texture(uN2,vW.xz*.031).r*.6+texture(uN2,vW.xz*.093).g*.4;
  vec3 forest=uForest*(.35+1.15*tuft); forest=mix(forest,forest*vec3(2.6,1.35,.55),uAutumn*smoothstep(.45,.65,a.g));
  float rk=smoothstep(.83,.66,sl+(b.r-.5)*.1)*smoothstep(1.5,16.,vW.y+far*30.);
  vec3 al=mix(gr,rock,max(rk,far*smoothstep(330.,640.,vW.y+(a.r-.5)*260.)));
  al=mix(al,forest,fo*(1.-rk*.75));
  /* Plage */
  float sh=smoothstep(uWaterY+.9,uWaterY+.15,vW.y+(b.r-.5)*.7); al=mix(al,vec3(.36,.31,.24)*(.65+.6*c.r),sh*(1.-far*.6)); al*=1.-.45*smoothstep(uWaterY+.35,uWaterY,vW.y);
  float wet=uWet*(1.-far*.6); al*=1.-.42*wet;
  float sn=smoothstep(uSnowLine-130.,uSnowLine+190.,vW.y+(a.r-.5)*420.+(e.r-.5)*300.)*smoothstep(.40,.66,sl+(b.r-.5)*.24);
  float sn2=smoothstep(.0,.35,uSnow-(1.-(b.r*.55+c.r*.25+a.r*.3))*.62)*smoothstep(.42,.70,sl)*step(uWaterY-.1,vW.y)*smoothstep(0.,.05,uSnow);
  float s=max(sn,sn2)*(1.-fo*.35*(1.-sn2)); al=mix(al,vec3(.80,.85,.93)*(.92+.12*c.r),s);
  float sd=shadow(vW,.0012)*cloudShade(vW); float nl=max(dot(n,uLight),0.);
  vec3 col=al*(uLightCol*nl*sd+ambL(n)+flashL(n,vW));
  /* Backlit grass translucency, snow sparkle */
  col+=al*uLightCol*sd*pow(sat(dot(-V,uLight)),5.)*.35*(1.-s)*(1.-rk)*(1.-far);
  float sp=pow(sat(1.-abs(fract(c.r*37.+c.g*91.)-.5)*2.),26.); col+=s*sd*uLightCol*sp*near*.8*pow(sat(dot(reflect(-V,n),uLight)),3.);
  /* Flaques */
  float pu=smoothstep(.735,.80,b.r+path*.12)*wet*near*smoothstep(.93,.99,sl)*(1.-s); if(pu>.01){ vec3 r=reflect(-V,vec3(0.,1.,0.)); float fr=.05+.95*pow(1.-sat(V.y),5.); col=mix(col,mix(col*.5,fogCol(r),fr),pu); }
  o=vec4(foggedV(col,vW,vFg),1.);
}`;

/* Grass blades and flowers */
GLSL.grassVS = GLSL.common + `
layout(location=0) in vec4 aI; layout(location=1) in vec2 aJ; uniform mat4 uVP; uniform float uGrassH; out vec3 vW,vFg; out float vT,vR,vF; out vec3 vN;
void main(){
  float t=float(gl_VertexID/2)/3., sd=float(gl_VertexID%2)*2.-1.; float r=aJ.y; vec3 p=vec3(aI.x,aI.y,aI.z); float ds=length(p-uCam);
  float H=aI.w*uGrassH*(1.-uSnow*.72); float a=r*6.283; vec2 sdv=vec2(cos(a),sin(a)); vF=step(.965,fract(r*57.3))*uLeafAmt;
  float w=(.007+ds*.00065)*(1.-t*.9)*(1.+vF*.2); if(vF>.5){ H*=1.15; w=t>.8?.03+ds*.0008:.004+ds*.0003; }
  vec2 g=texture(uN2,p.xz*.012-uWindDir*uTime*.035*(1.+uWind*.05)).rg-.42; float am=sat(uWind*.032)+.07;
  vec2 bend=uWindDir*(g.x*1.7+.38)*am*1.5+sdv.yx*.13+vec2(sin(uTime*3.1+r*40.),cos(uTime*2.7+r*31.))*.022*(1.+uWind*.09);
  vec2 td=uTor.xy-p.xz; float tl=length(td); bend+=normalize(vec2(-td.y,td.x)*.8+td)*uTor.w*exp(-tl/90.)*1.4;
  float bl=min(length(bend),1.35); bend=normalize(bend+1e-4)*bl;
  p.xz+=sdv*sd*w+bend*H*t*t; p.y+=H*t*(1.-.32*bl*t);
  vFg=fogCol(normalize(p-uCam)); vW=p; vT=t; vR=r; vN=normalize(vec3(-sdv.y*.55+sd*sdv.x*.4,.75,sdv.x*.55+sd*sdv.y*.4)); gl_Position=uVP*vec4(p,1.);
}`;
GLSL.grassFS = GLSL.common + `
in vec3 vW,vN,vFg; in float vT,vR,vF; out vec4 o; uniform vec3 uGrA,uGrB;
void main(){ vec3 V=normalize(uCam-vW); float a=texture(uN2,vW.xz*.0021).r,b=texture(uN2,vW.xz*.019).r;
  vec3 al=mix(uGrA,uGrB,sat(a*.7+b*.6-.15+(vR-.5)*.55))*mix(.34,1.45,vT); al=mix(al,vec3(.42,.36,.19),step(.86,fract(vR*13.7))*.5);
  if(vF>.5&&vT>.7){ float k=fract(vR*911.); al=k<.35?vec3(.85,.82,.78):k<.6?vec3(.85,.62,.06):k<.8?vec3(.62,.09,.07):vec3(.36,.22,.68); }
  al=mix(al,vec3(.8,.85,.93),sat(uSnow*1.25)*smoothstep(.1,.8,vT)*.85); al*=1.-.3*uWet;
  float sd=shadow(vW,.0014)*cloudShade(vW); vec3 n=normalize(vN);
  vec3 c=al*(uLightCol*(max(dot(n,uLight),0.)*.8+.12)*sd+ambL(vec3(0.,1.,0.))*mix(.5,1.,vT)+flashL(vec3(0.,1.,0.),vW));
  c+=al*uLightCol*sd*pow(sat(dot(-V,uLight)),4.)*vT*1.15*vec3(1.05,1.1,.6);
  c+=uWet*vT*.05*uGrey; o=vec4(foggedV(c,vW,vFg),1.); }`;

/* Objects: houses, trees, cars... (each instance is a solid the wind can tear away) */
GLSL.objVS = GLSL.common + `
layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in vec3 aU;
layout(location=3) in vec3 iP; layout(location=4) in vec4 iQ; layout(location=5) in vec3 iS; layout(location=6) in vec3 iC; layout(location=7) in vec2 iM;
uniform mat4 uVP; out vec3 vW,vN,vL,vC,vU,vFg; flat out vec3 vLN; flat out vec2 vM; flat out vec3 vS;
vec3 rq(vec4 q,vec3 v){ vec3 t=2.*cross(q.xyz,v); return v+q.w*t+cross(q.xyz,t); }
void main(){
  vec3 l=aP*iS; float leaf=aU.z;
  if(iM.x>9.5&&iM.x<11.5&&leaf>.5&&fract(leaf*7.31)>uLeafAmt) l=vec3(0.,.1,0.);
  vec3 p=iP+rq(iQ,l); vec3 up=rq(iQ,vec3(0.,1.,0.));
  if(iM.x>9.5){ float h=l.y; float k=h*h*(iM.x>11.5?.00062:.0016)*max(up.y,0.); float ph=iM.y*20.; float g=texture(uN2,iP.xz*.004-uWindDir*uTime*.03).r;
    float am=uWind*(.55+g*.9); p.xz+=uWindDir*k*am*(1.+.28*sin(uTime*(1.4+uWind*.03)+ph)); p.y-=k*am*.24*sat(uWind*.02);
    if(leaf>.5) p+=vec3(sin(uTime*5.+l.x*3.+ph),cos(uTime*4.3+l.z*3.),sin(uTime*4.7+l.y*2.))*.012*(1.+uWind*.16);
    vec2 td=uTor.xy-iP.xz; float tl=length(td)+1.; p.xz+=(td/tl+vec2(-td.y,td.x)/tl)*uTor.w*k*48.*exp(-tl/110.); }
  if(iM.x>12.5&&iM.x<13.5&&iP.y<2.5) p.y+=sin(uTime*1.1+iM.y*9.)*.10*(1.+uWind*.05);
  vFg=fogCol(normalize(p-uCam)); vW=p; vN=rq(iQ,aN/max(iS,1e-3)*min(iS.x,min(iS.y,iS.z))); vN=normalize(rq(iQ,iM.x>9.5?aN:normalize(aN/max(iS,1e-3)))); vL=l; vLN=aN; vC=iC; vU=aU; vM=iM; vS=iS;
  gl_Position=uVP*vec4(p,1.);
}`;
GLSL.objSh = GLSL.head + `in vec3 vU; flat in vec2 vM; uniform sampler2D uLeaf; out vec4 o; void main(){ if(vM.x>9.5&&vM.x<12.5&&vU.z>.5&&texture(uLeaf,vU.xy).a<.35) discard; o=vec4(1.); }`;
GLSL.objFS = GLSL.common + `
in vec3 vW,vN,vL,vC,vU,vFg; flat in vec3 vLN; flat in vec2 vM; flat in vec3 vS; out vec4 o; uniform sampler2D uLeaf; uniform vec3 uLeafTint; uniform float uLampOn;
void main(){
  vec3 n=normalize(vN),V=normalize(uCam-vW),al=vC,em=vec3(0.); float m=vM.x,gl=.08,tr=0.;
  vec3 an=abs(vLN); vec2 u=an.x>.5?vL.zy:an.y>.5?vL.xz:vL.xy; float ds=length(uCam-vW), fade=1.-smoothstep(60.,240.,ds);
  if(m>9.5&&m<12.5){
    if(vU.z>.5){ vec4 t=texture(uLeaf,vU.xy); if(t.a<.35) discard; vec3 lt=m<11.5?uLeafTint:vec3(1.); float r=fract(vU.z*13.7);
      al=vC*lt*(t.rgb/t.a)*(.62+.75*r); tr=m<11.5?1.:.45; al=mix(al,vec3(.82,.87,.95),sat(uSnow*1.2-.1)*smoothstep(-.1,.7,n.y+(r-.5)*.8)*(m>11.5?.85:.5)); }
    else { al=vec3(.17,.135,.105)*(.6+.8*texture(uN2,vec2(atan(vL.x,vL.z)*.3,vL.y*.12)).r); al=mix(al,vec3(.8,.85,.93),uSnow*.75*smoothstep(.25,.8,n.y)); }
  } else if(m<.5){ al*=.80+.28*texture(uN2,u*.11+vM.y).r+.1*texture(uN2,u*.7).g; al*=1.-.28*smoothstep(.5,.75,texture(uN2,vec2(u.x*.5,u.y*.04)+vM.y).r); }
  else if(m<1.5){ float k=u.x*4.6; float g=smoothstep(.0,.07,fract(k))*smoothstep(1.,.93,fract(k)); al*=(.62+.55*h11(floor(k)+vM.y*31.))*mix(1.,.38+.62*g,fade)*(.72+.5*texture(uN2,vec2(k*.2,u.y*.06)).r); }
  else if(m<2.5){ vec2 t=vec2(vL.x*3.4,vL.z*3.); float rw=floor(t.y); t.x+=mod(rw,2.)*.5; vec2 f=fract(t); float sh=smoothstep(0.,.22,f.y)*mix(1.,smoothstep(0.,.1,f.x)*smoothstep(1.,.9,f.x),.7);
      al*=(.68+.5*h21(floor(t)+vM.y*17.))*mix(.8,.42+.6*sh,fade); n=normalize(n+vec3(0.,0.,(f.y-.5)*.25*fade)); gl=.2; }
  else if(m<3.5){ vec2 t=u*vec2(1.5,2.3); float rw=floor(t.y); t.x+=mod(rw,2.)*.5+h11(rw)*.3; vec2 f=fract(t); float e=smoothstep(0.,.09,f.x)*smoothstep(1.,.91,f.x)*smoothstep(0.,.13,f.y)*smoothstep(1.,.87,f.y); al*=(.6+.6*h21(floor(t)+3.))*mix(.75,.5+.55*e,fade); }
  else if(m<4.5){ /* window */ vec2 w=vL.xy/vS.xy; float bar=step(.035,abs(w.x))*step(.03,abs(w.y-.12))*step(abs(w.x),.44)*step(abs(w.y),.45);
      vec3 r=reflect(-V,n); float fr=.10+.9*pow(1.-sat(dot(n,V)),5.); vec3 sk=fogCol(normalize(vec3(r.x,abs(r.y)+.05,r.z)));
      float on=step(.30,fract(vM.y*7.7))*uLampOn; al=mix(vec3(.62,.58,.52),vec3(.02,.025,.03),bar); em=bar*(sk*fr*1.3+on*vec3(1.,.55,.20)*(.75+.35*texture(uN2,vL.xy*.21+vM.y).r)*2.2); gl=0.; }
  else if(m<5.5){ gl=.7; if(vU.z>2.5){ al=vec3(.03); gl=.1; } else if(vU.z>1.5){ al=vec3(.02,.025,.03); gl=1.; } }
  else if(m<6.5){ al*=.7+.4*texture(uN2,u*.35).r; }
  else if(m<7.5){ em=vec3(1.,.66,.30)*uLampOn*9.; al=vec3(.7,.68,.6); }
  else if(m<8.5){ al*=.6+.8*texture(uN2,u*.5).r; }
  else if(m<13.5&&m>12.5){ al=vU.z>1.5?vec3(.86,.84,.78):vC; gl=.3; if(vU.z>1.5) tr=.7; }
  if(m<9.5&&vU.z<1.5&&m!=4.) al=mix(al,vec3(.82,.87,.95),smoothstep(.05,.5,uSnow)*smoothstep(.45,.72,n.y+(texture(uN2,vW.xz*.05).r-.5)*.3));
  al*=1.-.28*uWet*step(m,9.5);
  if(!gl_FrontFacing&&m>9.5&&vU.z>.5) n=n;
  float sd=shadow(vW,.0011)*cloudShade(vW); float nl=max(dot(n,uLight),0.); if(tr>0.) nl=nl*.75+.18;
  float ao=m>9.5?mix(.55,1.,sat(vL.y*.14)):mix(.72,1.,sat((vL.y+vS.y*.5)*.6+.35));
  vec3 c=al*(uLightCol*nl*sd+ambL(n)*ao+flashL(n,vW))+em;
  if(tr>0.) c+=al*uLightCol*sd*pow(sat(dot(-V,uLight)*.5+.5),6.)*tr*.95*vec3(1.1,1.12,.62);
  /* Warm glow of street lamps on the walls */
  if(m<9.5&&uLampOn>.01) c+=al*vec3(1.,.55,.22)*uLampOn*.22*exp(-max(vW.y-3.,0.)*.35);
  vec3 H=normalize(uLight+V); float sp=pow(max(dot(n,H),0.),mix(20.,260.,gl)); c+=uLightCol*sp*sd*(gl+uWet*.35)*(m>9.5?.12:1.)*.9;
  if(gl>.4||uWet>.2){ vec3 r=reflect(-V,n); float fr=(.04+.96*pow(1.-sat(dot(n,V)),5.))*max(gl,uWet*.5)*(m>9.5&&m<12.5?.15:1.); c+=fogCol(normalize(vec3(r.x,abs(r.y),r.z)))*fr; }
  o=vec4(foggedV(c,vW,vFg),1.);
}`;

/* Lake with screen-space reflections */
GLSL.watVS = GLSL.common + `
layout(location=0) in vec2 aP; uniform mat4 uVP; uniform float uWaterY; out vec3 vW; out float vCr;
void main(){ vec3 p=vec3(aP.x,uWaterY,aP.y); float d=length(p.xz-uCam.xz); float A=pow(sat(uWind/52.),1.7)*1.5*smoothstep(40.,170.,d); vCr=0.;
  for(int i=0;i<4;i++){ float f=float(i); float a=f*1.7-.8; vec2 dr=normalize(uWindDir+vec2(cos(a),sin(a))*.45); float k=.055*pow(1.75,f); float ph=dot(dr,p.xz)*k-uTime*sqrt(9.8*k)*1.05; float s=sin(ph); p.y+=A*s/pow(1.7,f); p.xz+=dr*cos(ph)*A*.6/pow(1.7,f); vCr+=s/pow(1.9,f)*.55; }
  vW=p; gl_Position=uVP*vec4(p,1.); }`;
GLSL.watFS = GLSL.common + `
in vec3 vW; in float vCr; out vec4 o; uniform sampler2D uCol,uDep; uniform mat4 uVP,uIVP; uniform vec2 uRes; uniform float uIce,uRainI;
vec3 wp(vec2 u,float z){ vec4 q=uIVP*vec4(vec3(u,z)*2.-1.,1.); return q.xyz/q.w; }
void main(){
  vec2 su=gl_FragCoord.xy/uRes; vec3 V=uCam-vW; float d=length(V); V/=d;
  float w=sat(uWind*.028)+.10; vec2 t=uWindDir*uTime;
  vec2 g=(texture(uN2,vW.xz*.021-t*.011).ba-.5)+(texture(uN2,vW.xz*.063*vec2(1.,1.4)-t*.021+.3).ba-.5)*.8+(texture(uN2,vW.xz*.21-t*.05).ba-.5)*.6*exp(-d*.004);
  g*=w*1.15*mix(1.,.36,smoothstep(120.,900.,d));
  if(uRainI>.01){ vec2 q=vW.xz*2.2; vec2 i=floor(q); float r=h21(i); vec2 f=fract(q)-.5; float a=fract(uTime*1.6+r); float l=length(f); g+=normalize(f+1e-3)*sin((l-a*.5)*42.)*smoothstep(.08,.0,abs(l-a*.5))*(1.-a)*uRainI*.55*exp(-d*.012); }
  vec3 n=normalize(vec3(g.x,1.,g.y)); vec3 R=reflect(-V,n); R.y=abs(R.y)+.002; R=normalize(R);
  /* March the reflected ray through the image */
  vec3 rc=fogCol(R); bool hit=false; float st=2.5+h21(gl_FragCoord.xy+fract(uTime)*60.)*2.; vec3 p=vW;
  for(int i=0;i<30;i++){ p+=R*st; vec4 c=uVP*vec4(p,1.); if(c.w<=0.) break; vec3 s=c.xyz/c.w*.5+.5; if(s.x<0.||s.x>1.||s.y>1.||s.y<0.) break; float z=textureLod(uDep,s.xy,0.).r;
    if(z<s.z&&z<.99999){ float sd=length(wp(s.xy,z)-uCam),rd=length(p-uCam); if(rd-sd<st*2.6+3.){ rc=textureLod(uCol,s.xy,0.).rgb; hit=true; break; } } st*=1.24; }
  if(!hit){ vec4 c=uVP*vec4(uCam+R*9e4,1.); if(c.w>0.){ vec2 s=c.xy/c.w*.5+.5; float e=smoothstep(0.,.06,s.x)*smoothstep(1.,.94,s.x)*smoothstep(1.,.90,s.y); if(s.y>0.&&e>0.&&textureLod(uDep,s,0.).r>.99999) rc=mix(rc,min(textureLod(uCol,s,0.).rgb,vec3(9.)),e); } }
  float fr=.025+.975*pow(1.-sat(dot(n,V)),5.); fr=mix(fr,min(fr,.62),sat(uWind*.02));
  float bz=length(wp(su,texture(uDep,su).r)-uCam)-d; vec3 bot=textureLod(uCol,su+g*.05,0.).rgb;
  vec3 deep=(vec3(.012,.052,.068)*(lum(uAmb)*1.6+lum(uLightCol)*.28)+flashL(vec3(0.,1.,0.),vW)*.02)*mix(vec3(1.),vec3(1.6,1.3,.9),sat(uWind*.018-.2));
  vec3 body=mix(bot*vec3(.62,.80,.82),deep,1.-exp(-max(bz,0.)*.16));
  vec3 c=mix(body,rc,fr); float sh=cloudShade(vW);
  /* Glittering light path */
  vec3 gn=normalize(vec3(g.x*1.6+(texture(uN2,vW.xz*.9+t*.09).b-.5)*.22,1.,g.y*1.6+(texture(uN2,vW.xz*.9-t*.07).a-.5)*.22)); vec3 H=normalize(uSun+V);
  c+=uLightCol*sh*pow(max(dot(gn,H),0.),420.)*7.*step(.0,uSun.y);
  /* Foam, crests and shoreline */
  float fo=smoothstep(.62,1.05,vCr+texture(uN2,vW.xz*.05-t*.02).r*.75)*smoothstep(11.,30.,uWind)*(.35+.65*texture(uN2,vW.xz*.33-t*.05).r);
  float edge=smoothstep(1.6,.0,bz+sin(uTime*.7+vW.x*.09)*.5)*texture(uN2,vW.xz*.4+uTime*.01).r; fo=max(fo,edge*.75);
  c=mix(c,(uAmb*.75+uLightCol*.24*sh+uGrey*.2)*.95,sat(fo)*.85);
  if(uIce>.01){ float ic=smoothstep(1.-uIce,1.25-uIce,texture(uN2,vW.xz*.006).r+.35*texture(uN2,vW.xz*.07).r); vec3 il=vec3(.72,.80,.88)*(uAmb+uLightCol*max(uLight.y,0.)*.6*sh)*(.8+.3*texture(uN2,vW.xz*.03).g); c=mix(c,mix(il,rc,fr*.5),ic); }
  o=vec4(fogged(c,vW),1.);
}`;

/* Volumetric tornado, with its wall cloud and debris skirt */
GLSL.torn = GLSL.common + `
in vec2 v; out vec4 o; uniform mat4 uIVP; uniform sampler2D uDep; uniform float uTorH,uFrame,uTouch; uniform int uTS; uniform vec3 uDirt;
const float HT=560.;
vec2 tc(float h){ float k=h/HT; return uTor.xy+vec2(sin(k*3.4+uTime*.42)*k*52.+k*k*70.,cos(k*2.6+uTime*.33)*k*34.-k*k*60.)+vec2(sin(uTime*1.3+k*9.),cos(uTime*1.1+k*8.))*4.*k; }
float tr(float h){ float k=clamp(h/HT,0.,1.); float R=uTor.z*(.62+.55*k+1.9*k*k*k)+smoothstep(.66,1.,k)*smoothstep(.66,1.,k)*330.; return R*mix(.22,1.,smoothstep(uTorH-10.,uTorH+190.,h)); }
float sg=0.; vec2 dens(vec3 p,out vec2 q,out float R){ float h=max(p.y,0.); q=p.xz-tc(h); float r=length(q)+1e-3; R=tr(h); float x=r/R; vec2 d=q/r;
  float a=uTime*(3.1-.9*h/HT)+h*.011; float ca=cos(a),sa=sin(a); vec2 e=vec2(ca*d.x-sa*d.y,sa*d.x+ca*d.y);
  float n=textureLod(uN3,vec3(e*.22*(1.+.3*x),h*.0030-uTime*.035),0.).g; float n2=textureLod(uN3,vec3(e*.55,h*.0095-uTime*.10),0.).b;
  sg=n*.6+n2*.55; float f=smoothstep(1.02,.74,x+(n-.5)*.60+(n2-.5)*.34)*smoothstep(uTorH-25.,uTorH+45.,h); f*=smoothstep(HT+20.,HT-150.,h)*.75+.25;
  float rs=uTor.z*(2.1+h*.028); float a2=uTime*1.7; vec2 e2=mat2(cos(a2),sin(a2),-sin(a2),cos(a2))*d; float m=textureLod(uN3,vec3(e2*.35*(1.+r/rs*.4),h*.012-uTime*.16),0.).r;
  float s=smoothstep(1.,.25,r/rs+(m-.45)*1.05)*exp(-h/(uTor.z*1.15))*uTouch;
  return vec2(f*step(h,HT+20.),s); }
void main(){
  vec4 a=uIVP*vec4(v*2.-1.,1.,1.); vec3 d=normalize(a.xyz/a.w-uCam); float z=texture(uDep,v).r; vec4 w=uIVP*vec4(vec3(v,z)*2.-1.,1.); float md=z>.99999?1e5:length(w.xyz/w.w-uCam);
  o=vec4(0.,0.,0.,1.); if(uTor.w<.003) return;
  float j=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))+uFrame*.618);
  vec2 c0=uTor.xy-uCam.xz; float B=560.; float dl=length(d.xz)+1e-4; float b=dot(c0,d.xz)/dl; float ds=dot(c0,c0)-b*b; if(ds>B*B) return;
  float hf=sqrt(B*B-ds); float t=max((b-hf)/dl,0.), te=min((b+hf)/dl,md); float T=1.; vec3 L=vec3(0.); vec2 q; float R;
  t+=j*7.; vec3 bs=vec3(0.);
  for(int i=0;i<uTS;i++){ if(t>te||T<.03) break; vec3 p=uCam+d*t; if(p.y>HT+20.&&d.y>0.) break;
    vec2 e=dens(p,q,R); float r=length(q); float sr=max(R,uTor.z*(2.1+p.y*.028)*step(p.y,uTor.z*4.)); float st=clamp((r-sr*1.15)*.55,mix(2.2,9.,sat(R/160.)),70.);
    float de=e.x+e.y; if(de>.003){
      vec3 nr=normalize(vec3(q.x,R*.25,q.y)); float li=.5+.5*dot(nr,uLight); float in_=sat(1.-r/R);
      vec3 lt=uLightCol*li*li*.42*exp(-in_*2.2)+uAmb*(.42+.35*p.y/HT)+uGrey*.30+uFlash*vec3(.6,.72,1.)*.5;
      vec3 al=mix(vec3(.50,.51,.53),uDirt,sat(e.y*1.6/(de+.01)*.8+exp(-p.y/85.)*.75*uTouch)); al*=.16+1.25*smoothstep(.28,.80,sg);
      float x=de*mix(.17,.045,sat(R/220.))*st; float al2=1.-exp(-x*1.6); L+=T*al2*lt*al; T*=1.-al2; }
    t+=st; }
  float dd=length(c0); float f=exp(-dd*uFog*.55-dd*uHaze); vec3 fc=fogCol(d); L=mix(fc*(1.-T),L,f); o=vec4(L,T);
}`;

/* Rain, snow, hail, leaves, dust, fireflies: everything is computed in the vertex shader */
GLSL.partVS = GLSL.common + `
uniform mat4 uVP; uniform int uMode; uniform vec3 uBox,uFwd,uRight; uniform float uSz; out vec2 vU; out float vA; out float vH;
void main(){
  float id=float(gl_InstanceID); vec3 h=h31(id*1.37+float(uMode)*91.); vec3 g=h31(id*2.91+7.); vec2 c=vec2(float(gl_VertexID%2),float(gl_VertexID/2))*2.-1.; vU=c; vH=g.x; vA=1.;
  vec3 vel; float wx=uWind; vec3 wd=vec3(uWindDir.x,0.,uWindDir.y);
  if(uMode==0) vel=vec3(0.,-9.5-g.x*3.,0.)+wd*wx*.62; else if(uMode==1) vel=vec3(0.,-1.1-g.x*.9,0.)+wd*wx*.55; else if(uMode==2) vel=vec3(0.,-17.-g.x*5.,0.)+wd*wx*.4;
  else if(uMode==3) vel=vec3(0.,-.9-g.x*.6,0.)+wd*(1.+wx*.75); else if(uMode==4) vel=vec3(0.,.1,0.)+wd*wx*.8; else vel=vec3(0.);
  vec3 cen=uCam+uFwd*uBox.z*.42; vec3 p=h*uBox+vel*uTime;
  if(uMode==1){ p.x+=sin(uTime*(.6+g.y)+g.z*30.)*.5; p.z+=cos(uTime*(.5+g.z)+g.y*30.)*.5; } if(uMode==3){ p.x+=sin(uTime*2.*(.5+g.y)+g.z*30.)*.7; p.y+=sin(uTime*3.+g.x*40.)*.25; }
  if(uMode==5){ p+=vec3(sin(uTime*.31+g.x*50.),sin(uTime*.43+g.y*50.)*.5,cos(uTime*.27+g.z*50.))*2.; vA=smoothstep(.35,1.,sin(uTime*(1.+g.x)+g.y*60.)); }
  p=mod(p-cen+uBox*.5,uBox)-uBox*.5+cen; float ds=length(p-uCam);
  vec3 to=normalize(uCam-p);
  if(uMode==0||uMode==2){ vec3 dir=normalize(vel); vec3 sd=normalize(cross(dir,to)); float len=uMode==0?.26+.028*wx*.4:.07, wi=(uMode==0?.0021:.011)*(1.+ds*.13); p+=dir*c.y*len+sd*c.x*wi; vA=smoothstep(uBox.z*.62,uBox.z*.2,ds)*smoothstep(.6,2.2,ds); if(uMode==0) vA*=.30/(1.+ds*.035); }
  else { float s=uSz*(.5+g.y)*(1.+ds*.02); vec3 up=normalize(cross(to,uRight)); vec3 rt=uRight; if(uMode==3){ float a=uTime*(3.+g.x*5.)+g.y*20.; float cs=cos(a),sn=sin(a); c=vec2(c.x*cs-c.y*sn,c.x*sn+c.y*cs)*vec2(1.,.35+.65*abs(sin(a*.7))); } p+=(rt*c.x+up*c.y)*s; vA*=smoothstep(uBox.z*.7,uBox.z*.3,ds)*smoothstep(.35,1.4,ds); }
  gl_Position=uVP*vec4(p,1.);
}`;
GLSL.partFS = GLSL.common + `
in vec2 vU; in float vA,vH; out vec4 o; uniform int uMode; uniform float uAlpha; uniform vec3 uLeafTint;
void main(){ float r=length(vU); float a=vA*uAlpha; vec3 c;
  if(uMode==0){ a*=smoothstep(1.,.1,abs(vU.x))*smoothstep(1.,.3,abs(vU.y)); c=uGrey*.95+uAmb*.35+uLightCol*.16+uFlash*vec3(.7,.82,1.)*.9; }
  else if(uMode==1){ a*=smoothstep(1.,.15,r); c=(uAmb*.85+uGrey*.4+uLightCol*.32)*1.05+uFlash*.4; }
  else if(uMode==2){ a*=smoothstep(1.,.5,r); c=uAmb*.9+uGrey*.55+uLightCol*.3+uFlash*.5; }
  else if(uMode==3){ float l=smoothstep(1.,.85,abs(vU.y)*1.6+vU.x*vU.x); a*=l; c=mix(vec3(.45,.2,.05),vec3(.55,.40,.08),vH)*(uAmb+uLightCol*.55); }
  else if(uMode==4){ a*=smoothstep(1.,0.,r)*.35; c=uDustCol*(uAmb*.7+uLightCol*.4+uGrey*.3); }
  else { a*=exp(-r*r*5.); c=vec3(.75,1.,.22)*2.4; }
  if(a<.003) discard; o=vec4(c*a,uMode==5?0.:a); }`;

/* Fine debris orbiting the tornado */
GLSL.debVS = GLSL.common + `
uniform mat4 uVP; uniform float uTouch; out vec2 vU; out float vA; out float vH;
void main(){ float id=float(gl_InstanceID); vec3 h=h31(id*1.91),g=h31(id*3.7+5.); vU=vec2(float(gl_VertexID%2),float(gl_VertexID/2))*2.-1.;
  float life=fract(uTime*(.06+.09*h.x)+h.y); float y=pow(life,1.25)*uTor.z*(2.+9.*g.x); float r=uTor.z*(.75+1.9*g.y*(1.-life*.45)+y*.006*g.z*3.); float a=h.z*6.283+uTime*(1.5+2.7/(.5+r/uTor.z))*(1.-.2*life);
  vec3 p=vec3(uTor.x+cos(a)*r,y+.6,uTor.y+sin(a)*r); vec3 to=normalize(uCam-p),rt=normalize(cross(vec3(0.,1.,0.),to)),up=cross(to,rt); float s=(.09+.55*pow(g.z,5.))*(1.+uTor.z*.018); float b=uTime*(4.+g.x*8.)+g.y*9.; vec2 c=mat2(cos(b),sin(b),-sin(b),cos(b))*vU*vec2(1.,.45);
  p+=(rt*c.x+up*c.y)*s; vA=uTouch*sin(life*3.14); vH=g.x; gl_Position=uVP*vec4(p,1.); }`;
GLSL.debFS = GLSL.common + `in vec2 vU; in float vA,vH; out vec4 o; void main(){ float a=vA*.9; if(a<.02) discard; o=vec4(mix(vec3(.10,.07,.05),vec3(.30,.25,.20),vH)*(uAmb+uGrey*.4+uLightCol*.4+uFlash*.5)*a,a); }`;

/* Lightning bolts */
GLSL.boltVS = GLSL.head + `layout(location=0) in vec3 aA; layout(location=1) in vec3 aB; layout(location=2) in vec2 aW; uniform mat4 uVP; uniform vec3 uCam; uniform float uGrow; out float vX,vI;
void main(){ float s=float(gl_VertexID%2)*2.-1.,e=float(gl_VertexID/2); vec3 p=mix(aA,aB,e); vec3 d=normalize(aB-aA+1e-4); vec3 sd=normalize(cross(d,uCam-p)); float ds=length(uCam-p); p+=sd*s*max(aW.x,.46)*ds*.0021; vX=s; vI=aW.x*step(aW.y,uGrow); gl_Position=uVP*vec4(p,1.); }`;
GLSL.boltFS = GLSL.head + `in float vX,vI; out vec4 o; uniform float uI; void main(){ float c=exp(-vX*vX*7.); o=vec4((vec3(.52,.62,1.)*c*5.+vec3(1.)*exp(-vX*vX*60.)*26.)*vI*uI,0.); }`;

/* Birds */
GLSL.birdVS = GLSL.common + `uniform mat4 uVP; uniform float uBirds; void main(){ float id=float(gl_InstanceID); vec3 h=h31(id*3.3+2.); float gp=floor(id/9.); float t=uTime*.018+gp*.37; vec3 c=vec3(sin(t*6.283)*190.,46.+gp*16.+sin(uTime*.2+gp)*5.,-260.-gp*70.+cos(t*6.283)*70.); vec3 dir=normalize(vec3(cos(t*6.283)*190.,0.,-sin(t*6.283)*70.)); vec3 rt=normalize(cross(dir,vec3(0.,1.,0.)));
  c+=(h-.5)*vec3(34.,14.,34.)+vec3(sin(uTime*.5+id),cos(uTime*.4+id*2.),0.)*2.; float fl=sin(uTime*(8.+h.x*3.)+id*4.)*(.35+.65*step(.3,fract(uTime*.13+h.y)));
  vec3 v[6]=vec3[6](vec3(0.,0.,.35),vec3(1.,fl*.8,-.1),vec3(0.,0.,-.25),vec3(0.,0.,.35),vec3(0.,0.,-.25),vec3(-1.,fl*.8,-.1)); vec3 q=v[gl_VertexID]*.85; gl_Position=uVP*vec4(c+rt*q.x+vec3(0.,q.y,0.)+dir*q.z,1.); if(id>=uBirds) gl_Position=vec4(2.,2.,2.,1.); }`;
GLSL.birdFS = GLSL.common + `out vec4 o; void main(){ o=vec4(fogCol(vec3(0.,.1,-1.))*.10,1.); }`;

/* Plain copy, rainbow */
GLSL.copy = GLSL.head + `in vec2 v; out vec4 o; uniform sampler2D uT; void main(){ o=texture(uT,v); }`;
GLSL.bow = GLSL.head + `in vec2 v; out vec4 o; uniform mat4 uIVP; uniform vec3 uCam; uniform sampler2D uDep; uniform float uBow; uniform vec3 uAmb;
vec3 sp(float x){ return clamp(vec3(1.-abs(x-.95)*3.1+smoothstep(.18,.0,x)*.55,1.-abs(x-.55)*3.4,1.-abs(x-.2)*3.6),0.,1.); }
void main(){ vec4 q=uIVP*vec4(v*2.-1.,1.,1.); vec3 d=normalize(q.xyz/q.w-uCam); vec3 c=normalize(vec3(.34,-.16,-1.)); float a=degrees(acos(dot(d,c))); float x=(a-26.5)/2.6; float x2=(a-33.)/3.8;
  float z=texture(uDep,v).r; vec4 w=uIVP*vec4(vec3(v,z)*2.-1.,1.); float ds=length(w.xyz/w.w-uCam); float k=smoothstep(250.,1400.,ds)*smoothstep(-.03,.03,d.y);
  vec3 b=sp(x)*step(0.,x)*step(x,1.)*smoothstep(0.,.14,x)*smoothstep(1.,.86,x)+sp(1.-x2)*step(0.,x2)*step(x2,1.)*.24*smoothstep(0.,.2,x2)*smoothstep(1.,.8,x2)+vec3(.10)*smoothstep(0.,-.5,x)*smoothstep(-9.,0.,x); o=vec4(b*uBow*k*(uAmb+.15)*.62,0.); }`;

/* Post-processing */
GLSL.down = GLSL.head + `in vec2 v; out vec4 o; uniform sampler2D uT; uniform vec2 uPx; uniform float uFirst; vec3 s(vec2 p){ vec3 c=min(textureLod(uT,v+p*uPx,0.).rgb,vec3(60.)); return uFirst>.5?c/(1.+max(c.r,max(c.g,c.b))*.06):c; }
void main(){ vec3 c=s(vec2(0.))*.25+(s(vec2(-1.,-1.))+s(vec2(1.,-1.))+s(vec2(-1.,1.))+s(vec2(1.,1.)))*.125+(s(vec2(-2.,0.))+s(vec2(2.,0.))+s(vec2(0.,-2.))+s(vec2(0.,2.)))*.0625; o=vec4(max(c,0.),1.); }`;
GLSL.up = GLSL.head + `in vec2 v; out vec4 o; uniform sampler2D uT,uB; uniform vec2 uPx; uniform float uW; void main(){ vec3 c=vec3(0.); for(int x=-1;x<2;x++)for(int y=-1;y<2;y++) c+=textureLod(uT,v+vec2(x,y)*uPx*1.1,0.).rgb*float((2-abs(x))*(2-abs(y))); o=vec4(mix(textureLod(uB,v,0.).rgb,c/16.,uW),1.); }`;
GLSL.mask = GLSL.head + `in vec2 v; out vec4 o; uniform sampler2D uT,uDep,uClTex; uniform vec2 uSunP; uniform float uAsp; void main(){ float z=texture(uDep,v).r; float a=length((v-uSunP)*vec2(uAsp,1.)); float s=z>.99999?texture(uClTex,v).a:0.; o=vec4(vec3(s*(exp(-a*7.)+.18*exp(-a*2.))),1.); }`;
GLSL.rays = GLSL.head + `in vec2 v; out vec4 o; uniform sampler2D uT; uniform vec2 uSunP; uniform float uLen; void main(){ vec2 d=(uSunP-v)*uLen/14.; vec2 p=v; float w=1.,s=0.,k=0.; for(int i=0;i<14;i++){ s+=textureLod(uT,p,0.).r*w; k+=w; w*=.95; p+=d; } o=vec4(vec3(s/k),1.); }`;

GLSL.final = GLSL.head + `
in vec2 v; out vec4 o; uniform sampler2D uT,uB,uB2,uRay,uN2; uniform float uTime,uAsp,uExp,uDrops,uFrost,uHeat,uBlur,uRayI,uSunVis,uSat,uGrain,uDark,uRainV,uBloom,uFade,uSmear,uSl; uniform vec3 uRayCol,uTint; uniform vec2 uSunP,uShake;
float h1(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
vec3 h3(vec2 p){ vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); q+=dot(q,q.yxz+33.33); return fract((q.xxy+q.yzz)*q.zyx); }
/* Gouttes qui ruissellent sur l'objectif */
vec3 slide(vec2 u,float t,float sc){ u*=sc; u.x*=3.; float c=floor(u.x),ch=h1(vec2(c,7.3)); u.y+=ch*10.+t*(.10+.26*ch); vec2 f=fract(u)-.5; vec3 r=h3(vec2(c,floor(u.y))+3.1); if(r.z>.6) return vec3(0.);
  float x=(r.x-.5)*.46, R=.09+.10*r.y; vec2 d=vec2(f.x-x,(f.y+.27)*3.); float l=length(d); float m=smoothstep(R,R*.45,l); vec2 n=d/R*m;
  float k=smoothstep(-.27,-.22,f.y)*smoothstep(.46,-.25,f.y); float xx=x+sin(f.y*11.+r.y*6.)*.035*(f.y+.27); float w=R*.62*k+1e-4; float b=.45+.55*smoothstep(.25,.6,abs(fract(u.y*9.+r.x)-.5)*2.); float q=smoothstep(w*b,w*b*.3,abs(f.x-xx))*step(.02,k); n+=vec2((f.x-xx)/w,0.)*q*.55; return vec3(n,max(m,q*.6)); }
vec3 dots(vec2 u,float t){ u*=17.; vec2 id=floor(u); vec3 n=h3(id); vec2 q=fract(u)-.5-(n.xy-.5)*.55; float R=.06+.17*n.z*n.z; float l=fract(t*.07+n.x*7.); float m=smoothstep(R,R*.4,length(q))*smoothstep(0.,.02,l)*smoothstep(1.,.5,l)*step(n.y,.75); return vec3(q/R*m,m); }
vec3 aces(vec3 x){ x*=.72; return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }
void main(){
  vec2 u=(v-.5)*.985+.5+uShake; vec2 un=(v-.5)*vec2(uAsp,1.); vec3 dr=vec3(0.);
  if(uHeat>.01) u+=vec2(sin(v.y*160.+uTime*5.)*.0007,sin(v.x*90.+v.y*60.+uTime*6.)*.0011)*uHeat*smoothstep(.62,.30,v.y);
  if(uDrops>.01){ dr=slide(un,uTime*.8,1.25)*sqrt(uDrops); vec3 b=slide(un+3.7,uTime*.95,2.1)*.75*uDrops; vec3 c=dots(un,uTime)*uDrops; dr+=b+c*.8; dr*=1.-uBlur; u-=dr.xy*vec2(.030,.034); }
  if(uSmear>.01) u+=(texture(uN2,un*.5+vec2(uTime*.7,uTime*.2)).ba-.5)*.012*uSmear;
  vec2 cd=(v-.5); float ca=dot(cd,cd)*.0022; vec3 c=vec3(texture(uT,u+cd*ca).r,texture(uT,u).g,texture(uT,u-cd*ca).b);
  vec3 bl=texture(uB,u).rgb; vec3 fr=texture(uB2,v).rgb;
  c=mix(c,bl,uBloom+dr.z*.10);
  float ray=texture(uRay,u).r; c+=uRayCol*ray*uRayI*(.8+.2*texture(uN2,vec2(atan(v.y-uSunP.y,(v.x-uSunP.x)*uAsp)*1.2,uTime*.008)).r);
  /* Reflets d'objectif face au soleil */
  if(uSunVis>.001){ vec2 s=(uSunP-.5)*vec2(uAsp,1.); float vis=uSunVis*texture(uRay,clamp(uSunP,0.,1.)).r; vec3 f=vec3(0.);
    f+=vec3(1.,.5,.2)*.16*smoothstep(.09,.0,length(un+s*.42)); f+=vec3(.25,.8,.55)*.09*smoothstep(.045,.035,length(un+s*.72)); f+=vec3(.35,.45,1.)*.09*smoothstep(.16,.0,length(un+s*1.15)); f+=vec3(1.,.75,.4)*.10*smoothstep(.022,.014,length(un-s*.38));
    float rg=length(un-s); f+=vec3(1.,.6,.35)*.05*smoothstep(.03,.0,abs(rg-.34)); float an=atan(un.y-s.y,un.x-s.x); f+=uRayCol*.46*exp(-rg*4.6)*(pow(abs(cos(an*3.+.35)),44.)+.5*pow(abs(cos(an*3.+1.4)),80.)); c+=f*vis*uRayCol*.75; }
  if(uRainV>.01){ vec2 q=vec2(un.x*2.4+un.y*(uShake.x*4.+.12+uSl),un.y*.16+uTime*(1.35+abs(uSl)*.25)); float r=texture(uN2,q*vec2(2.6,1.)).r*texture(uN2,q*vec2(5.1,1.6)+.4).g; c+=bl*(r-.23)*uRainV*(.13+abs(uSl)*.035); }
  if(uFrost>.01){ float e=length(un*vec2(.72,1.05)); float n=texture(uN2,un*.9).r*.55+texture(uN2,un*3.1).g*.35+texture(uN2,un*9.).r*.2; float f=smoothstep(.66,1.12,e+n*.5-.26)*uFrost*(1.-uBlur); c=mix(c,bl*1.1+vec3(.05,.07,.09)*n*uSunVis,f*.75); c+=f*n*n*.18*bl; }
  c=mix(c,fr,uBlur);
  c*=uExp*uTint; float vg=1.-dot(un*vec2(.62,.86),un*vec2(.62,.86))*.42; c*=mix(1.,vg,1.-uBlur*.5);
  c=aces(c); float l=dot(c,vec3(.2126,.7152,.0722)); c=mix(vec3(l),c,uSat); c=mix(c,c*c*(3.-2.*c),.22);
  c=pow(c,vec3(1./2.2)); c+=(h1(gl_FragCoord.xy+fract(uTime)*311.)-.5)*uGrain; o=vec4(c*uFade,1.);
}`;
