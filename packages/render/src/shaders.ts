/** All shaders of the pipeline, in the order in which they run. */
const NOISE = `
float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.,1.)),f.x),f.y); }
float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<5;i++){ s+=a*noise(p); p=mat2(1.6,1.2,-1.2,1.6)*p; a*=.5; } return s; }
`;

/**
 * The same noise with its random numbers in a texture. The materials use noise about sixty times,
 * and the compiler writes every use out in full: with this it needs a tenth of the time.
 */
const GRAIN = `
uniform sampler2D grain;
float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return textureLod(grain,(i+f+.5)/256.,0.).r; }
float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<5;i++){ s+=a*noise(p); p=mat2(1.6,1.2,-1.2,1.6)*p; a*=.5; } return s; }
`;

export const SCREEN = `
out vec2 uv;
void main(){ vec2 p=vec2(float(gl_VertexID&1),float(gl_VertexID>>1))*2.; uv=p; gl_Position=vec4(p*2.-1.,0.,1.); }`;

export const SHAPE_VERT = `
layout(location=0) in vec4 aPlace; layout(location=1) in vec4 aTurn; layout(location=2) in vec4 aParam;
layout(location=3) in vec4 aColor; layout(location=4) in vec4 aLook; layout(location=5) in vec4 aColor2;
uniform vec4 view; // left, bottom, 2/width, 2/height
uniform float px;
out vec2 q; out vec2 w; flat out vec2 h; flat out vec4 turn; flat out vec4 param; flat out vec4 color; flat out vec4 look; flat out vec3 color2;
void main(){
  vec2 c=vec2(float(gl_VertexID&1),float(gl_VertexID>>1))*2.-1.;
  h=aPlace.zw; q=c*(h+px*1.5);
  w=aPlace.xy+vec2(q.x*aTurn.x-q.y*aTurn.y,q.x*aTurn.y+q.y*aTurn.x);
  turn=aTurn; param=aParam; color=aColor; look=aLook; color2=aColor2.rgb;
  gl_Position=vec4((w-view.xy)*view.zw-1.,0,1);
}`;

/** One shader for every part: a signed distance, a normal and a material. */
/** Paint of the balls and flat materials. */
const DETAIL = `
const float G=.5257311, H=.8506508, P=.5773503, Q=.3568221, R=.9341724;
void hex(vec3 n, out float five, out float seam){
  vec3 a=abs(n); five=max(max(dot(a,vec3(0.,G,H)),dot(a,vec3(G,H,0.))),dot(a,vec3(H,0.,G)));
  float d0=dot(a,vec3(P)), d1=dot(a,vec3(0.,R,Q)), d2=dot(a,vec3(Q,0.,R)), d3=dot(a,vec3(R,Q,0.));
  float m1=max(max(d0,d1),max(d2,d3)); float m2=max(min(max(d0,d1),max(d2,d3)),max(min(d0,d1),min(d2,d3)));
  seam=m1-m2;
}
/** Paint, bump and shine of a ball at the point n of its surface. */
void paint(int id, vec3 n, float aa, inout vec3 c, inout vec3 bump, inout float rough, inout float metal){
  vec3 dark=vec3(.012,.011,.016);
  if(id==1){ float five,seam; hex(n,five,seam); float b=smoothstep(.925-aa*.5,.925+aa*.5,five); c=mix(vec3(.86,.85,.8),dark,b);
    float s=line(seam,.012,aa)*(1.-b); c*=1.-.72*s; bump-=n*s*.3; rough=.42; }
  else if(id==2){ c=vec3(.72,.2,.035); float g=noise(n.xy*46.+n.z*31.); bump+=(vec3(g,noise(n.yz*46.),noise(n.zx*46.))-.5)*.16;
    float s=max(max(line(n.x,.022,aa),line(n.y,.022,aa)),line(abs(n.x)-.68,.02,aa)); c=mix(c,dark,s); rough=.7; }
  else if(id==3){ c=vec3(.6,.82,.06); float a=atan(n.z,n.x); float s=line(n.y-.42*sin(2.*a)*sqrt(max(0.,1.-n.y*n.y)),.045,aa);
    float f=noise(n.xy*60.+n.z*20.); c*=.78+.4*f; c=mix(c,vec3(.93),s); bump+=(vec3(f,noise(n.yz*70.),noise(n.zx*70.))-.5)*.4*(1.-s); rough=.95; }
  else if(id==4){ c=vec3(.42,.014,.012)*(.8+.4*noise(n.xy*9.)); float s=line(n.y,.05,aa); float st=step(.5,fract(atan(n.z,n.x)*9.))*max(line(n.y-.085,.016,aa),line(n.y+.085,.016,aa));
    c=mix(c,vec3(.75,.7,.55),max(s*step(.35,fract(atan(n.z,n.x)*14.+n.y*6.)),st)); bump+=vec3(0.,1.,0.)*s*sign(n.y)*.35; rough=.22; }
  else if(id==5){ vec3 a=abs(n); vec3 m; vec2 s; float k; if(a.x>a.y&&a.x>a.z){ s=n.yz; k=0.; } else if(a.y>a.z){ s=n.zx; k=1.; } else { s=n.xy; k=2.; }
    float big=max(a.x,max(a.y,a.z)); float e=s.x/big; float band=floor((e+1.)*1.5); m=mod(band+k,3.)<.5?vec3(.02,.12,.5):mod(band+k,3.)<1.5?vec3(.9,.62,.04):vec3(.88);
    float se=max(line(abs(e)-.333,.028,aa*1.4),line(big-max(min(a.x,a.y),max(min(max(a.x,a.y),a.z),min(a.x,a.y))),.02,aa)); c=mix(m,m*.3,se); rough=.45; }
  else if(id==6){ float a=(atan(n.z,n.x)/6.2831853+.5)*6.; float k=mod(floor(a),6.); c=k<.5?vec3(.85,.03,.03):k<1.5?vec3(.9):k<2.5?vec3(.02,.2,.75):k<3.5?vec3(.95,.6,.02):k<4.5?vec3(.9):vec3(.02,.5,.16);
    c=mix(c,vec3(.92),smoothstep(.93-aa,.93+aa,abs(n.y))); c*=1.-.35*line(fract(a+.5)-.5,.012,aa*3.)*step(abs(n.y),.93); rough=.16; }
  else if(id==7){ c=vec3(.88,.88,.86); vec3 g=n*6.5; vec3 cell=floor(g)+.5; vec3 o=g-cell; float d=length(o); float k=smoothstep(.46,.2,d); bump-=o*k*1.1; c*=1.-.22*k; rough=.3; }
  else if(id==8){ c=dark; float d=length(n.xy-vec2(0.,.12)); if(n.z>0.){ c=mix(c,vec3(.9,.88,.8),1.-smoothstep(.44-aa,.44+aa,d)); vec2 e=n.xy-vec2(0.,.12);
    float eight=max(line(length(e-vec2(0.,.13))-.1,.036,aa),line(length(e+vec2(0.,.12))-.125,.04,aa)); c=mix(c,dark,eight); } rough=.08; }
  else if(id==9){ float m=fbm(n.xy*3.+n.z*2.+fbm(n.yz*4.)*2.5); c=mix(vec3(.015,.02,.14),vec3(.1,.3,.8),smoothstep(.35,.75,m)); rough=.06; }
  else if(id==10){ float la=asin(clamp(n.y,-1.,1.)), lo=atan(n.z,n.x); float rows=9.; float r=floor((la/3.1415927+.5)*rows); float cnt=max(4.,floor(18.*cos((r+.5)/rows*3.1415927-1.5707963)));
    float co=floor((lo/6.2831853+.5)*cnt); vec2 f=vec2(fract((lo/6.2831853+.5)*cnt),fract((la/3.1415927+.5)*rows)); float e=min(min(f.x,1.-f.x),min(f.y,1.-f.y));
    float a=((co+.5)/cnt-.5)*6.2831853, b=((r+.5)/rows-.5)*3.1415927; vec3 flat_=vec3(cos(b)*cos(a),sin(b),cos(b)*sin(a)); bump+=(flat_-n)*2.4+(vec3(hash(vec2(co,r)),hash(vec2(r,co)),.5)-.5)*.5;
    c=mix(vec3(.05),mix(vec3(.75,.78,.85),color.rgb,.25),smoothstep(.03,.09,e)); rough=.1; metal=1.; }
  else if(id==11){ /* the balls you throw */ float s=line(abs(n.y)-.32,.05,aa); c=mix(color.rgb,color2,s); float g=line(fract(n.y*7.)-.5,.06,aa*4.); bump+=vec3(0.,g,0.)*.12; rough=.5; }
  else if(id==12){ c=dark*1.6; rough=.3; } // bomb
}
/** Flat materials in world coordinates. */
void cover(int id, vec2 p, inout vec3 c, inout vec2 bump, inout float rough, inout float metal){
  float e=.02;
  if(id==1){ // parquet edge
    vec2 g=vec2(p.x/1.9+floor(p.y/.24)*.37,p.y/.24); vec2 i=floor(g), f=fract(g); float t=hash(i); float grain=fbm(vec2(p.x*2.2+t*19.,p.y*46.+t*7.));
    c=mix(c,color2,t*.7)*(.72+.5*grain); float gap=min(f.x*1.9,f.y*.24); c*=smoothstep(0.,.018,gap)*.6+.4; bump.y+=(grain-.5)*.25; rough=.34+.2*grain; }
  else if(id==2){ // tiles
    vec2 g=p/.5; vec2 i=floor(g), f=fract(g)-.5; float t=hash(i); float k=max(abs(f.x),abs(f.y)); c*=.86+.22*t; c=mix(c,vec3(.55,.57,.55),smoothstep(.455,.475,k));
    bump+=smoothstep(.4,.46,k)*sign(f)*.35*step(vec2(.4),abs(f)); bump+=(vec2(hash(i+3.),hash(i+7.))-.5)*.07; rough=mix(.16,.85,smoothstep(.455,.475,k)); }
  else if(id==3){ // brick with old paint
    vec2 g=vec2(p.x/.86,p.y/.3); g.x+=.5*mod(floor(g.y),2.); vec2 i=floor(g), f=fract(g); float t=hash(i); vec2 d=min(f,1.-f)*vec2(.86,.3); float k=min(d.x,d.y);
    float n=fbm(p*5.); c*=.84+.16*t+.22*(n-.5); c*=.7+.3*smoothstep(.0,.035,k); bump+=(step(.5,f)*2.-1.)*(1.-smoothstep(.0,.045,k))*vec2(d.x<d.y?1.:0.,d.x<d.y?0.:1.)*.6; bump+=(vec2(noise(p*22.),noise(p*22.+9.))-.5)*.16; rough=.82; }
  else if(id==4){ // wood
    float n=fbm(vec2(p.x*1.4,p.y*17.)+fbm(p*2.)*1.4); c*=.66+.6*n; bump.y+=(n-.5)*.35; rough=.5; }
  else if(id==5){ // brushed metal
    float n=noise(vec2(p.x*2.,p.y*150.)); c*=.85+.25*n; bump.y+=(n-.5)*.16; rough=.34; metal=1.; }
  else if(id==6){ // concrete
    float n=fbm(p*3.); float s=smoothstep(.62,.8,fbm(p*1.1+4.)); c*=.72+.45*n; c=mix(c,c*.55,s); bump+=(vec2(noise(p*31.),noise(p*31.+5.))-.5)*.3; rough=mix(.9,.35,s); }
  else if(id==7){ // leather
    vec2 g=p*16.; float n=noise(g)*.6+noise(g*2.3)*.4; c*=.85+.25*n; bump+=(vec2(noise(g),noise(g+7.))-.5)*.5; rough=.46; }
  else if(id==8){ // hazard stripes
    float s=smoothstep(.47,.53,abs(fract((p.x+p.y)*1.25)-.5)*2.); c=mix(c,color2,s); rough=.5; }
  else if(id==9){ // glass front with sky
    float n=fbm(p*vec2(.55,1.6)); c=mix(c,color2,smoothstep(.35,.7,n+(p.y-11.)*.07)); rough=.1; }
  else if(id==10){ // cloth
    vec2 g=p*26.; float n=.5+.5*sin(g.x*3.1)*sin(g.y*3.1); c*=.86+.18*n; bump+=vec2(cos(g.x*3.1),cos(g.y*3.1))*.09; rough=.95; }
}
`;
const PLAIN = `
void paint(int id, vec3 n, float aa, inout vec3 c, inout vec3 bump, inout float rough, inout float metal){ if(id!=11&&id!=0) c=vec3(.4); }
void cover(int id, vec2 p, inout vec3 c, inout vec2 bump, inout float rough, inout float metal){}
`;

/** `detail` is off for the light field, which is too small to see patterns. */
const shape = (detail: boolean) => `
in vec2 q; in vec2 w; flat in vec2 h; flat in vec4 turn; flat in vec4 param; flat in vec4 color; flat in vec4 look; flat in vec3 color2;
uniform float px; uniform float time; uniform sampler2D ink; uniform vec2 inkSize;
${GRAIN}
vec3 spin(vec4 r, vec3 v){ return v+2.*cross(r.xyz,cross(r.xyz,v)+r.w*v); }
float line(float d, float half_, float aa){ return 1.-smoothstep(half_-aa,half_+aa,abs(d)); }

${detail ? DETAIL : PLAIN}
struct Surface { float a; vec3 c; vec3 n; float rough; float metal; vec3 light; };
Surface surface(){
  int kind=int(turn.z+.5), id=int(turn.w+.5);
  Surface s; s.c=color.rgb; s.rough=look.x; s.metal=look.y; s.n=vec3(0.,0.,1.); float d=0.; vec2 bump=vec2(0.);
  if(kind==0||kind==6){
    vec2 b=h; vec2 u=q; if(kind==6){ float k=mix(1.,param.x,(q.y/h.y)*.5+.5); u.x/=max(k,.05); }
    float r=kind==0?min(param.x,min(h.x,h.y)):.03; vec2 e=abs(u)-(b-r); d=length(max(e,0.))+min(max(e.x,e.y),0.)-r;
    float bev=min(.09,min(h.x,h.y)*.6); vec2 g=e.x>e.y?vec2(sign(u.x),0.):vec2(0.,sign(u.y)); if(e.x>0.&&e.y>0.) g=normalize(e)*sign(u);
    s.n.xy=g*smoothstep(-bev,0.,d)*.75; cover(id,w-param.yz,s.c,bump,s.rough,s.metal); if(kind==6) s.n.x+=u.x/h.x*.7;
  } else if(kind==1){
    vec2 u=q/h; float l=length(u); d=(l-1.)*h.x; float z=sqrt(max(0.,1.-l*l)); vec3 n=vec3(u,z); vec4 r=param; vec3 m=spin(vec4(-r.xyz,r.w),n); vec3 b3=vec3(0.);
    float aa=px/h.x*1.1/max(z,.35); paint(id,m,aa,s.c,b3,s.rough,s.metal); s.n=normalize(n+spin(r,b3)); if(id==0) s.n=n;
  } else if(kind==2){
    float t=clamp(q.x/max(param.x,1e-4),-1.,1.); float r=mix(param.y,param.z,t*.5+.5); vec2 e=q-vec2(t*param.x,0.); d=length(e)-r; s.n.xy=e/r; s.n.z=sqrt(max(.04,1.-dot(s.n.xy,s.n.xy))); cover(id,w,s.c,bump,s.rough,s.metal);
  } else if(kind==3){
    vec2 u=q/h; float l=length(u); d=(l-1.)*min(h.x,h.y); s.n.xy=u*.8;
  } else if(kind==4){
    float l=length(q/h); s.a=0.; float k=max(0.,1.-l); s.light=color.rgb*look.z*k*k*k; s.c=vec3(0.); return s;
  } else if(kind==5){
    float l=length(q); d=abs(l-param.x)-param.y; s.n.xy=(q/max(l,1e-4))*clamp((l-param.x)/param.y,-1.,1.)*.8;
  } else if(kind==8){
    vec2 e=abs(q)-h; d=max(e.x,e.y); vec2 u=mix(param.xy,param.zw,vec2(q.x,-q.y)/h*.5+.5); vec2 k=abs(param.zw-param.xy)*inkSize*px/(2.*h);
    vec4 t=textureLod(ink,u,max(0.,log2(max(k.x,k.y))-.35)); s.c=pow(t.rgb,vec3(2.2))*color.rgb; s.a=t.a*color.a*clamp(.5-d/px,0.,1.); s.light=s.c*look.z;
    float r=noise(w*3.)+.5*noise(w*7.); s.n=normalize(vec3(dFdx(r)/px*.05,dFdy(r)/px*.05,1.)); return s;
  } else {
    float n=param.x, a=atan(q.x,q.y), k=3.1415927/n; a=mod(a+k,2.*k)-k; vec2 e=length(q)/h.x*vec2(cos(a),abs(sin(a))); vec2 t=vec2(1.,0.), v=vec2(cos(k),sin(k))*.52; vec2 g=v-t; float cr=(e.x-t.x)*g.y-(e.y-t.y)*g.x; d=cr/length(g)*h.x; s.n.xy=q/h*.5;
  }
  s.n.xy+=bump; s.n=normalize(vec3(s.n.xy,max(s.n.z,.15)));
  if(kind!=1) s.n.xy=vec2(s.n.x*turn.x-s.n.y*turn.y,s.n.x*turn.y+s.n.y*turn.x);
  s.a=color.a*clamp(.5-d/px,0.,1.); s.light=(id==0||kind!=1?color.rgb:s.c)*look.z; return s;
}`;

export const SHAPE_FRAG = `${shape(true)}
layout(location=0) out vec4 oColor; layout(location=1) out vec4 oNormal; layout(location=2) out vec4 oLight;
void main(){ Surface s=surface(); if(s.a<=0.&&look.z<=0.) discard;
  float t=int(turn.z+.5)==4?1.:s.a;
  oColor=vec4(s.c*s.a,s.a); oNormal=vec4((s.n.xy*.5+.5)*s.a,min(s.rough,.94)*.5*s.a+(s.metal>.5?.5*s.a:0.),s.a);
  oLight=vec4(s.light*t*.125,s.a); }`;

/** The same parts, small: what blocks light and what gives light. */
export const BLOCK_FRAG = `${shape(false)}
uniform sampler2D before; uniform vec2 room; uniform float bounce;
out vec4 o;
void main(){ Surface s=surface(); if(int(turn.z+.5)==4) discard; if(s.a<=0.) discard;
  vec3 back=textureLod(before,w/room+s.n.xy*.012,1.).rgb*s.c*bounce; o=vec4((s.light+back)*s.a,s.a); }`;

export const SEED_FRAG = `uniform sampler2D map; out vec4 o;
void main(){ float a=texelFetch(map,ivec2(gl_FragCoord.xy),0).a; o=a>.35?vec4(gl_FragCoord.xy,0.,1.):vec4(-999.,-999.,0.,1.); }`;
export const FLOOD_FRAG = `uniform sampler2D map; uniform float jump; uniform vec2 size; out vec4 o;
void main(){ vec2 best=vec2(-999.); float d=1e9; for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 p=gl_FragCoord.xy+vec2(x,y)*jump; if(p.x<0.||p.y<0.||p.x>size.x||p.y>size.y) continue;
  vec2 c=texelFetch(map,ivec2(p),0).xy; if(c.x<0.) continue; vec2 e=c-gl_FragCoord.xy; float k=dot(e,e); if(k<d){ d=k; best=c; } } o=vec4(best,0.,1.); }`;
export const DISTANCE_FRAG = `uniform sampler2D map; out vec4 o;
void main(){ vec2 c=texelFetch(map,ivec2(gl_FragCoord.xy),0).xy; o=vec4(c.x<0.?999.:distance(c,gl_FragCoord.xy),0,0,1); }`;

/**
 * Radiance cascades. Level n has a quarter of the probes of level n-1 and four times the rays, and
 * its rays begin where the shorter ones end. Every texel holds the mean of four rays.
 */
export const CASCADE_FRAG = `
uniform sampler2D far; uniform sampler2D gap; uniform sampler2D block; uniform vec2 size; uniform float level; uniform float last; uniform float reach; uniform vec3 sky; uniform vec3 ground;
layout(location=0) out vec4 o; layout(location=1) out vec4 oDir;
void main(){
  float n=exp2(level); vec2 grid=size/n; vec2 tile=floor(gl_FragCoord.xy/grid); vec2 probe=floor(mod(gl_FragCoord.xy,grid)); vec2 at=(probe+.5)*n;
  float dir=tile.x+tile.y*n, rays=4.*n*n; float t0=reach*(n*n-1.)/3., t1=t0+reach*n*n; vec3 sum=vec3(0.); vec2 lean=vec2(0.); float lum=0.;
  for(float k=0.;k<4.;k++){
    float a=(dir*4.+k+.5)/rays*6.2831853; vec2 d=vec2(cos(a),sin(a)); float t=t0; float through=1.; vec3 c=vec3(0.); bool out_=false;
    for(int i=0;i<28;i++){ if(t>=t1) break; vec2 p=at+d*t; if(p.x<0.||p.y<0.||p.x>=size.x||p.y>=size.y){ out_=true; break; }
      float g=textureLod(gap,p/size,0.).r; if(g<1.){ vec4 b=textureLod(block,p/size,0.); float stop=1.-exp(-b.a*.62); if(b.a>.02) c+=through*stop*b.rgb/max(b.a,.02); through*=1.-stop; if(through<.04){ through=0.; break; } t+=1.3; } else t+=g; }
    if(through>0.){
      if(out_||level>=last) c+=through*mix(ground,sky,smoothstep(-.35,.5,d.y));
      else { float m=n*2.; vec2 g2=size/m; float e=dir*4.+k; vec2 t2=vec2(mod(e,m),floor(e/m)); vec2 p=clamp(at/m,vec2(.5),g2-.5); c+=through*textureLod(far,(t2*g2+p)/size,0.).rgb; } }
    sum+=c; float l=dot(c,vec3(.3,.6,.1)); lean+=d*l; lum+=l; }
  o=vec4(sum*.25,1.); oDir=vec4(lean/max(lum,1e-4),0,1); }`;

/** Puts the hall, the players and the light together. */
export const LIGHT_FRAG = `
in vec2 uv; uniform sampler2D backColor; uniform sampler2D backNormal; uniform sampler2D backLight; uniform sampler2D color; uniform sampler2D normal; uniform sampler2D light;
uniform sampler2D glow; uniform sampler2D lean; uniform sampler2D block; uniform vec2 room; uniform vec4 shown; uniform vec3 fill; uniform vec3 key; uniform float power; uniform float air; uniform float blur; uniform float wet;
out vec4 o;
void unpack(vec4 t, float a, out vec3 n, out float rough, out float metal){ vec3 v=t.rgb/max(a,1e-3); metal=step(.5,v.z); rough=(v.z-.5*metal)*2.; n.xy=v.xy*2.-1.; n.z=sqrt(max(.02,1.-dot(n.xy,n.xy))); }
void main(){
  vec2 w=shown.xy+uv*shown.zw; vec2 r=w/room; // r: place in the room, 0 to 1
  vec4 fg=texture(color,uv); vec3 lit=vec3(0.);
  vec3 soft=textureLod(glow,r,4.).rgb;
  if(fg.a<.996){
    vec3 n; float rough,metal; vec4 bn=textureLod(backNormal,r,blur); unpack(bn,1.,n,rough,metal); vec3 c=textureLod(backColor,r,blur).rgb; vec3 g=textureLod(glow,r,1.).rgb; vec2 l=textureLod(lean,r,1.).xy;
    float shade=1.; float k=0.; for(float i=0.;i<4.;i++){ vec2 s=r+vec2(-.012,.03)*(.35+i*.3); k+=textureLod(block,s,1.5+i*.5).a; } shade=1.-.5*min(1.,k*.33);
    vec3 e=g*(.62+.9*dot(n.xy,l))*1.25+soft*.35; vec3 back=c*(e+fill*mix(.55,1.1,r.y)*shade); 
    vec3 hv=normalize(vec3(l,.9)); float sp=pow(max(dot(n,hv),0.),mix(90.,6.,rough))*mix(.55,.05,rough); back+=g*sp; back*=mix(.72,1.,shade); back+=textureLod(backLight,r,blur).rgb*8.*power; lit+=back*(1.-fg.a);
  }
  if(fg.a>.004){
    vec3 n; float rough,metal; unpack(texture(normal,uv),fg.a,n,rough,metal); vec3 c=fg.rgb/fg.a; vec2 step_=n.xy*vec2(.017,.03);
    vec3 side=textureLod(glow,r+step_,0.).rgb*.6+textureLod(glow,r+step_*1.8,1.5).rgb*.4; vec3 front=textureLod(glow,r,3.5).rgb; vec2 l=textureLod(lean,r+step_*1.5,1.).xy;
    float up=.5+.5*n.y; vec3 e=side*(.5+.5*length(n.xy))+front*n.z*.7+fill*mix(.55,1.3,up)+key*max(dot(n,normalize(vec3(-.45,.7,.55))),0.);
    vec3 body=c*(1.-metal)*e; vec3 hv=normalize(vec3(l*1.2+vec2(-.1,.35),.8)); float nh=max(dot(n,hv),0.); float sp=pow(nh,mix(260.,8.,sqrt(rough)))*mix(1.6,.06,rough);
    vec3 f0=mix(vec3(.045),c,metal); float fr=pow(1.-n.z,4.); vec3 mirror=textureLod(glow,r+n.xy*vec2(.05,.09),rough*4.).rgb+fill*(.4+.8*up)+key*.35; body+=(sp*(side+front+key)*mix(vec3(.7),c,metal)+(f0+(1.-rough)*fr*.55)*mirror*mix(.7,.25+3.2*smoothstep(.1,.95,.5+.5*sin(n.y*6.+n.x*3.5+1.)),metal));
    lit+=body*fg.a;
  }
  lit+=texture(light,uv).rgb*8.; lit+=soft*air; o=vec4(lit,1.); }`;

export const DOWN_FRAG = `in vec2 uv; uniform sampler2D map; uniform vec2 texel; uniform float first; out vec4 o;
vec3 s(vec2 d){ vec3 c=textureLod(map,uv+d*texel,0.).rgb; if(first>.5){ float l=max(c.r,max(c.g,c.b)); c*=max(0.,l-1.05)/max(l,1e-3); c=min(c,vec3(24.)); } return c; }
void main(){ vec3 c=s(vec2(0.))*4.+s(vec2(-1.,-1.))+s(vec2(1.,-1.))+s(vec2(-1.,1.))+s(vec2(1.,1.)); o=vec4(c/8.,1.); }`;
export const UP_FRAG = `in vec2 uv; uniform sampler2D map; uniform vec2 texel; uniform float gain; out vec4 o;
void main(){ vec3 c=vec3(0.); for(int i=0;i<4;i++){ vec2 d=vec2(float(i&1),float(i>>1))*2.-1.; c+=textureLod(map,uv+d*texel,0.).rgb*2.; } c+=texture(map,uv+vec2(2.,0.)*texel).rgb+texture(map,uv-vec2(2.,0.)*texel).rgb+texture(map,uv+vec2(0.,2.)*texel).rgb+texture(map,uv-vec2(0.,2.)*texel).rgb; o=vec4(c/12.*gain,1.); }`;

/** Lens, tone curve, color grading, grain. */
export const FINAL_FRAG = `
in vec2 uv; uniform sampler2D map; uniform sampler2D bloom; uniform float time; uniform float hit; uniform float fade; uniform float bloomGain; uniform vec3 warm; uniform float flip; uniform float gray; out vec4 o;
${NOISE}
vec3 tone(vec3 x){ x*=.92; return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }
void main(){
  vec2 c=uv-.5; vec2 u=uv; float k=hit*.0022*dot(c,c)*4.; vec3 v=vec3(texture(map,u+c*k).r,texture(map,u).g,texture(map,u-c*k).b);
  v+=texture(bloom,u).rgb*bloomGain; v=tone(v); v=pow(v,vec3(1./2.2));
  float l=dot(v,vec3(.25,.65,.1)); v=mix(vec3(l),v,1.14*(1.-gray)); v=mix(v*warm,v,smoothstep(.1,.9,l)); v=mix(v,v*v*(3.-2.*v),.3);
  v*=1.-.3*smoothstep(.32,.85,length(c*vec2(1.,.92))); v+=(hash(gl_FragCoord.xy+fract(time)*71.)-.5)*.022; o=vec4(v*fade,1.); }`;
