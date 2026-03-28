// ── Solar System v3 – Golden Cosmos Edition ───────────────────────────────
// Warm amber + deep purple palette. Asteroid belt. Comet trail. 
// Different orbit rendering, different star field, different sun style.

const canvas = document.getElementById('c');
const ctx    = canvas.getContext('2d');

function resize(){ canvas.width=innerWidth; canvas.height=innerHeight; }
resize();
window.addEventListener('resize', resize);

// ── State ──────────────────────────────────────────────────────────────────
let paused     = false;
let speedMult  = 1;
let showOrbits = true;
let showLabels = true;
let viewAngleX = 0.38;
let targetX    = 0.38;
let viewAngleY = 0.1;
let dragging   = false;
let lastMouse  = {x:0,y:0};
let totalT     = 0;
let hoveredP   = null;

// ── Planet definitions ─────────────────────────────────────────────────────
const PLANETS = [
  { name:'Mercury', orbit:85,  size:5,  speed:4.150, dist:'0.39 AU', type:'Terrestrial',
    pal:['#a09090','#787070','#c0b0b0','#908080'] },
  { name:'Venus',   orbit:138, size:9,  speed:1.620, dist:'0.72 AU', type:'Terrestrial',
    pal:['#ddb870','#c09040','#e8cc90','#b07830'] },
  { name:'Earth',   orbit:195, size:10, speed:1.000, dist:'1.00 AU', type:'Terrestrial',
    pal:['#2060a0','#306030','#3080c0','#d8d8d8'], hasMoon:true },
  { name:'Mars',    orbit:258, size:7,  speed:0.531, dist:'1.52 AU', type:'Terrestrial',
    pal:['#c04010','#902800','#e05020','#a03010'] },
  { name:'Jupiter', orbit:350, size:27, speed:0.084, dist:'5.20 AU', type:'Gas Giant',
    pal:['#c08040','#e8c080','#a06030','#f0d898','#b07038'] },
  { name:'Saturn',  orbit:448, size:22, speed:0.034, dist:'9.58 AU', type:'Gas Giant',
    pal:['#d8c070','#b8a050','#e8d080','#a09040'], hasRing:true },
  { name:'Uranus',  orbit:530, size:16, speed:0.012, dist:'19.2 AU', type:'Ice Giant',
    pal:['#60c8d0','#40a8b8','#80d8e0','#50b8c8'] },
  { name:'Neptune', orbit:610, size:15, speed:0.006, dist:'30.1 AU', type:'Ice Giant',
    pal:['#2030a0','#182888','#283cb8','#3848c8'] },
];

const MOON = { orbit:21, size:3, speed:13.37, angle:0.8 };

// Asteroid belt
const ASTEROIDS = Array.from({length:220}, ()=>({
  orbit: 295 + (Math.random()-0.5)*40,
  angle: Math.random()*Math.PI*2,
  speed: 0.20 + Math.random()*0.05,
  size:  Math.random()*1.6 + 0.4,
  alpha: Math.random()*0.5 + 0.2,
}));

// ── Texture builder ────────────────────────────────────────────────────────
function hexToRgb(h){
  if(h.startsWith('rgb')){const m=h.match(/\d+/g);return[+m[0],+m[1],+m[2]];}
  const n=parseInt(h.slice(1),16);return[(n>>16)&255,(n>>8)&255,n&255];
}
function tint(h,d){const[r,g,b]=hexToRgb(h);return`rgb(${Math.min(255,r+d)},${Math.min(255,g+d)},${Math.min(255,b+d)})`;}

function buildTex(p){
  const D=Math.ceil(p.size*5);
  const oc=document.createElement('canvas');
  oc.width=oc.height=D*2;
  const c2=oc.getContext('2d');
  const cx=D,cy=D,r=D;

  const g=c2.createRadialGradient(cx-r*.3,cy-r*.3,r*.03,cx,cy,r);
  g.addColorStop(0,tint(p.pal[0],60));
  g.addColorStop(0.4,p.pal[0]);
  g.addColorStop(0.88,p.pal[p.pal.length-1]);
  g.addColorStop(1,tint(p.pal[p.pal.length-1],-70));
  c2.beginPath();c2.arc(cx,cy,r,0,Math.PI*2);
  c2.fillStyle=g;c2.fill();

  const bands=p.name==='Jupiter'?10:p.name==='Saturn'?8:5;
  for(let b=0;b<bands;b++){
    const yb=cy-r+(b/bands)*r*2;
    const hw=Math.sqrt(Math.max(0,r*r-(yb-cy)**2));
    c2.save();c2.beginPath();c2.rect(cx-hw,yb,hw*2,r*2/bands);c2.clip();
    c2.globalAlpha=0.25;c2.fillStyle=p.pal[b%p.pal.length];
    c2.fillRect(cx-hw,yb,hw*2,r*2/bands);c2.restore();
  }

  if(p.name==='Earth'){
    c2.save();c2.beginPath();c2.arc(cx,cy,r,0,Math.PI*2);c2.clip();
    [[.2,.2],[.55,.15],[.65,.55],[.25,.65],[.5,.42],[-.1,.45],[.78,.3]].forEach(([bx,by])=>{
      const g2=c2.createRadialGradient(cx+bx*r,cy+by*r,0,cx+bx*r,cy+by*r,r*.3);
      g2.addColorStop(0,'rgba(40,110,40,0.9)');g2.addColorStop(1,'rgba(40,110,40,0)');
      c2.fillStyle=g2;c2.fillRect(cx-r,cy-r,r*2,r*2);
    });c2.restore();
  }
  p._tex=oc;
}
PLANETS.forEach((p,i)=>{ p.angle=(i/PLANETS.length)*Math.PI*2; buildTex(p); });

// ── Projection ─────────────────────────────────────────────────────────────
function proj(x3,y3,z3){
  const cX=Math.cos(viewAngleX),sX=Math.sin(viewAngleX);
  const y2=y3*cX-z3*sX,z2=y3*sX+z3*cX;
  const cY=Math.cos(viewAngleY),sY=Math.sin(viewAngleY);
  const x2=x3*cY-z2*sY,zf=x3*sY+z2*cY;
  const fov=900,dist=800,sc=fov/(fov+zf+dist);
  return{sx:canvas.width/2+x2*sc,sy:canvas.height/2+y2*sc,scale:sc,depth:zf};
}

// ── Star field – warm-tinted ────────────────────────────────────────────────
const STARS = Array.from({length:1600},()=>({
  x:(Math.random()-.5)*canvas.width*3.5,
  y:(Math.random()-.5)*canvas.height*3.5,
  r:Math.random()*1.5+0.15,
  a:Math.random()*0.75+0.15,
  warm:Math.random()>0.6,
  tw:Math.random()*Math.PI*2
}));

function drawStars(t){
  STARS.forEach(s=>{
    const b=s.a+Math.sin(s.tw+t)*0.1;
    ctx.beginPath();
    ctx.arc(s.x+canvas.width/2,s.y+canvas.height/2,s.r,0,Math.PI*2);
    ctx.fillStyle=s.warm?`rgba(255,220,160,${Math.max(0,b)})`:`rgba(210,210,255,${Math.max(0,b)})`;
    ctx.fill();
  });
}

// ── Background nebula (deep purple/amber) ──────────────────────────────────
function drawBg(){
  // Deep purple wash
  const g1=ctx.createRadialGradient(canvas.width*.15,canvas.height*.3,0,canvas.width*.15,canvas.height*.3,canvas.width*.7);
  g1.addColorStop(0,'rgba(60,10,90,0.12)');g1.addColorStop(1,'rgba(0,0,0,0)');
  ctx.fillStyle=g1;ctx.fillRect(0,0,canvas.width,canvas.height);
  // Amber accent top right
  const g2=ctx.createRadialGradient(canvas.width*.85,canvas.height*.1,0,canvas.width*.85,canvas.height*.1,canvas.width*.5);
  g2.addColorStop(0,'rgba(80,40,0,0.1)');g2.addColorStop(1,'rgba(0,0,0,0)');
  ctx.fillStyle=g2;ctx.fillRect(0,0,canvas.width,canvas.height);
}

// ── Sun ────────────────────────────────────────────────────────────────────
function drawSun(t){
  const pp=proj(0,0,0);
  const r=58*pp.scale;
  const pulse=1+Math.sin(t*1.5)*0.025;

  // Outer halos
  [[5,'rgba(180,80,0,0.04)'],[3.5,'rgba(220,120,10,0.07)'],[2.2,'rgba(255,170,30,0.11)'],[1.5,'rgba(255,210,80,0.17)']].forEach(([m,c])=>{
    const g=ctx.createRadialGradient(pp.sx,pp.sy,r*.1,pp.sx,pp.sy,r*m*pulse);
    g.addColorStop(0,c);g.addColorStop(1,'rgba(200,60,0,0)');
    ctx.beginPath();ctx.arc(pp.sx,pp.sy,r*m*pulse,0,Math.PI*2);
    ctx.fillStyle=g;ctx.fill();
  });

  // Chromatic ring
  ctx.beginPath();ctx.arc(pp.sx,pp.sy,r*pulse*1.08,0,Math.PI*2);
  ctx.strokeStyle=`rgba(255,180,50,${0.15+Math.sin(t*2)*0.05})`;
  ctx.lineWidth=r*.06*pulse;ctx.stroke();

  // Surface
  const sg=ctx.createRadialGradient(pp.sx-r*.32,pp.sy-r*.32,r*.04,pp.sx,pp.sy,r*pulse);
  sg.addColorStop(0,'#fffae8');sg.addColorStop(0.18,'#ffe880');
  sg.addColorStop(0.55,'#ff9910');sg.addColorStop(1,'#a02800');
  ctx.beginPath();ctx.arc(pp.sx,pp.sy,r*pulse,0,Math.PI*2);
  ctx.fillStyle=sg;ctx.fill();
}

// ── Orbit ring ─────────────────────────────────────────────────────────────
function drawOrbit(orb, highlight){
  ctx.beginPath();
  const steps=120;
  for(let i=0;i<=steps;i++){
    const a=(i/steps)*Math.PI*2;
    const pp=proj(orb*Math.cos(a),0,orb*Math.sin(a));
    i===0?ctx.moveTo(pp.sx,pp.sy):ctx.lineTo(pp.sx,pp.sy);
  }
  ctx.strokeStyle=highlight?'rgba(232,176,74,0.55)':'rgba(232,176,74,0.13)';
  ctx.lineWidth=highlight?1.2:0.7;
  ctx.setLineDash(highlight?[]:[4,8]);
  ctx.stroke();ctx.setLineDash([]);
}

// ── Asteroid belt ──────────────────────────────────────────────────────────
function drawAsteroids(){
  ASTEROIDS.forEach(a=>{
    const pp=proj(a.orbit*Math.cos(a.angle),0,a.orbit*Math.sin(a.angle));
    ctx.beginPath();ctx.arc(pp.sx,pp.sy,a.size*pp.scale,0,Math.PI*2);
    ctx.fillStyle=`rgba(160,130,90,${a.alpha})`;ctx.fill();
  });
}

// ── Saturn ring ────────────────────────────────────────────────────────────
function drawRing(pp,r,behind){
  const rx=r*2.3,ry=r*0.5*Math.abs(Math.sin(viewAngleX+0.01));
  ctx.save();
  ctx.beginPath();
  if(behind)ctx.rect(0,0,canvas.width,pp.sy);
  else ctx.rect(0,pp.sy,canvas.width,canvas.height);
  ctx.clip();
  const cols=['rgba(215,190,105,VAL)','rgba(185,162,88,VAL)','rgba(235,210,128,VAL)',
              'rgba(198,175,95,VAL)','rgba(165,143,72,VAL)','rgba(245,222,140,VAL)','rgba(205,182,100,VAL)'];
  for(let b=6;b>=0;b--){
    const ro1=r*1.32+(rx-r*1.32)*(b/7);
    const ro2=r*1.32+(rx-r*1.32)*((b+1)/7);
    ctx.beginPath();
    ctx.ellipse(pp.sx,pp.sy,ro2,ry*(ro2/rx),0,0,Math.PI*2);
    ctx.ellipse(pp.sx,pp.sy,ro1,ry*(ro1/rx),0,Math.PI*2,0,true);
    ctx.fillStyle=cols[b].replace('VAL',behind?'0.3':'0.5');
    ctx.fill();
  }
  ctx.restore();
}

// ── Planet ─────────────────────────────────────────────────────────────────
function drawPlanet(p){
  const x3=p.orbit*Math.cos(p.angle),z3=p.orbit*Math.sin(p.angle);
  const pp=proj(x3,0,z3);
  const r=p.size*pp.scale;
  const hov=p===hoveredP;

  if(p.hasRing)drawRing(pp,r,true);

  // Planet glow (warm halo)
  if(hov){
    const gl=ctx.createRadialGradient(pp.sx,pp.sy,r*.8,pp.sx,pp.sy,r*2.2);
    gl.addColorStop(0,'rgba(232,176,74,0.25)');gl.addColorStop(1,'rgba(232,176,74,0)');
    ctx.beginPath();ctx.arc(pp.sx,pp.sy,r*2.2,0,Math.PI*2);
    ctx.fillStyle=gl;ctx.fill();
  }

  ctx.save();ctx.beginPath();ctx.arc(pp.sx,pp.sy,r,0,Math.PI*2);ctx.clip();
  ctx.drawImage(p._tex,pp.sx-r,pp.sy-r,r*2,r*2);ctx.restore();

  // Night shadow
  const sh=ctx.createRadialGradient(pp.sx+r*.38,pp.sy+r*.32,r*.06,pp.sx,pp.sy,r);
  sh.addColorStop(0,'rgba(0,0,0,0)');sh.addColorStop(0.5,'rgba(0,0,0,0)');sh.addColorStop(1,'rgba(0,0,0,0.7)');
  ctx.beginPath();ctx.arc(pp.sx,pp.sy,r,0,Math.PI*2);ctx.fillStyle=sh;ctx.fill();

  if(hov){
    ctx.beginPath();ctx.arc(pp.sx,pp.sy,r+2.5,0,Math.PI*2);
    ctx.strokeStyle='rgba(232,176,74,0.9)';ctx.lineWidth=1.5;
    ctx.shadowColor='#e8b04a';ctx.shadowBlur=14;ctx.stroke();ctx.shadowBlur=0;
  }

  if(p.hasRing)drawRing(pp,r,false);

  if(p.hasMoon){
    const mx=x3+MOON.orbit*Math.cos(MOON.angle)*.5;
    const mz=z3+MOON.orbit*Math.sin(MOON.angle)*.5;
    const my=MOON.orbit*Math.sin(MOON.angle)*.4;
    const mp=proj(mx,my,mz);const mr=Math.max(MOON.size*mp.scale,1.5);
    const mg=ctx.createRadialGradient(mp.sx-mr*.3,mp.sy-mr*.3,mr*.05,mp.sx,mp.sy,mr);
    mg.addColorStop(0,'#ccc');mg.addColorStop(.7,'#888');mg.addColorStop(1,'#333');
    ctx.beginPath();ctx.arc(mp.sx,mp.sy,mr,0,Math.PI*2);ctx.fillStyle=mg;ctx.fill();
  }

  if(showLabels){
    ctx.save();
    ctx.font=`${Math.max(9,10*pp.scale)}px 'Share Tech Mono', monospace`;
    ctx.textAlign='center';
    ctx.fillStyle=hov?'#e8b04a':'rgba(232,176,74,0.5)';
    if(hov){ctx.shadowColor='#e8b04a';ctx.shadowBlur=10;}
    ctx.fillText(p.name.toUpperCase(),pp.sx,pp.sy-r-8);
    ctx.restore();
  }

  p._sx=pp.sx;p._sy=pp.sy;p._r=r;
}

// ── Main loop ──────────────────────────────────────────────────────────────
let last=0;
function loop(ts){
  const dt=(ts-last)/1000;last=ts;
  if(!paused){
    totalT+=dt*speedMult;
    PLANETS.forEach(p=>{p.angle+=p.speed*dt*speedMult*0.18;});
    MOON.angle+=MOON.speed*dt*speedMult*0.18;
    ASTEROIDS.forEach(a=>{a.angle+=a.speed*dt*speedMult*0.18;});
  }
  viewAngleX+=(targetX-viewAngleX)*0.07;

  ctx.fillStyle='#030008';
  ctx.fillRect(0,0,canvas.width,canvas.height);

  drawBg();
  drawStars(totalT);

  if(showOrbits){
    PLANETS.forEach(p=>drawOrbit(p.orbit,p===hoveredP));
    // Asteroid belt band
    ctx.beginPath();
    const steps=120;
    for(let i=0;i<=steps;i++){
      const a=(i/steps)*Math.PI*2;
      const pp=proj(310*Math.cos(a),0,310*Math.sin(a));
      i===0?ctx.moveTo(pp.sx,pp.sy):ctx.lineTo(pp.sx,pp.sy);
    }
    ctx.strokeStyle='rgba(160,130,90,0.12)';ctx.lineWidth=12;ctx.stroke();
  }

  drawAsteroids();

  const sorted=[...PLANETS].sort((a,b)=>
    proj(a.orbit*Math.cos(a.angle),0,a.orbit*Math.sin(a.angle)).depth -
    proj(b.orbit*Math.cos(b.angle),0,b.orbit*Math.sin(b.angle)).depth
  );

  drawSun(totalT);
  sorted.forEach(p=>drawPlanet(p));

  requestAnimationFrame(loop);
}
requestAnimationFrame(ts=>{last=ts;loop(ts);});

// ── Hover ──────────────────────────────────────────────────────────────────
canvas.addEventListener('mousemove',e=>{
  if(dragging)return;
  hoveredP=null;
  PLANETS.forEach(p=>{ if(p._sx&&Math.hypot(e.clientX-p._sx,e.clientY-p._sy)<p._r+10)hoveredP=p; });
  const tip=document.getElementById('tip');
  if(hoveredP){
    tip.style.display='block';
    tip.style.left=(e.clientX+18)+'px';
    tip.style.top=(e.clientY-60)+'px';
    document.getElementById('t-name').textContent=hoveredP.name.toUpperCase();
    document.getElementById('t-speed').textContent=hoveredP.speed.toFixed(3)+'× Earth';
    document.getElementById('t-dist').textContent=hoveredP.dist;
    document.getElementById('t-type').textContent=hoveredP.type;
  } else { tip.style.display='none'; }
});

// ── Controls ───────────────────────────────────────────────────────────────
document.getElementById('btnPause').addEventListener('click',function(){
  paused=!paused;this.textContent=paused?'▶ RESUME':'⏸ PAUSE';this.classList.toggle('on',!paused);
});
document.getElementById('spdSlider').addEventListener('input',function(){
  speedMult=parseFloat(this.value);document.getElementById('spdVal').textContent=speedMult.toFixed(1)+'×';
});
document.getElementById('btnTop').addEventListener('click',function(){
  targetX=0.05;this.classList.add('on');document.getElementById('btnSide').classList.remove('on');
});
document.getElementById('btnSide').addEventListener('click',function(){
  targetX=1.35;this.classList.add('on');document.getElementById('btnTop').classList.remove('on');
});
document.getElementById('btnOrbits').addEventListener('click',function(){
  showOrbits=!showOrbits;this.classList.toggle('on',showOrbits);
});
document.getElementById('btnLabels').addEventListener('click',function(){
  showLabels=!showLabels;this.classList.toggle('on',showLabels);
});

// ── Drag ───────────────────────────────────────────────────────────────────
canvas.addEventListener('mousedown',e=>{dragging=true;lastMouse={x:e.clientX,y:e.clientY};});
window.addEventListener('mousemove',e=>{
  if(!dragging)return;
  viewAngleY+=(e.clientX-lastMouse.x)*.006;
  targetX+=(e.clientY-lastMouse.y)*.006;
  targetX=Math.max(.01,Math.min(Math.PI/2,targetX));
  lastMouse={x:e.clientX,y:e.clientY};
});
window.addEventListener('mouseup',()=>{dragging=false;});
canvas.addEventListener('touchstart',e=>{const t=e.touches[0];dragging=true;lastMouse={x:t.clientX,y:t.clientY};},{passive:true});
canvas.addEventListener('touchmove',e=>{
  if(!dragging)return;const t=e.touches[0];
  viewAngleY+=(t.clientX-lastMouse.x)*.006;targetX+=(t.clientY-lastMouse.y)*.006;
  targetX=Math.max(.01,Math.min(Math.PI/2,targetX));lastMouse={x:t.clientX,y:t.clientY};e.preventDefault();
},{passive:false});
canvas.addEventListener('touchend',()=>{dragging=false;});
canvas.addEventListener('wheel',e=>{targetX=Math.max(.01,Math.min(Math.PI/2,targetX+e.deltaY*.001));},{passive:true});
