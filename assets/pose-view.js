// Orthographic 3D views of the plate/body geometry used by the PEC model.
// The two scenes share a camera, a rigid pose and a selected excitation.
import {loadPoseModel, evaluatePose} from "./pose-solver.js";

const shapes = [
  {key: "hexagon", name: "Hexagonal conductive plate"},
  {key: "blade", name: "Three-blade conductive plate"},
];
const axes = [
  {key:"x", label:"x", unit:"mm", step:.01},
  {key:"y", label:"y", unit:"mm", step:.01},
  {key:"z", label:"z gap", unit:"mm", step:.01},
  {key:"rx", label:"Roll", unit:"°", step:.01},
  {key:"ry", label:"Pitch", unit:"°", step:.01},
  {key:"rz", label:"Yaw", unit:"°", step:.05},
];
const rest = {x:0,y:0,z:1.5,rx:0,ry:0,rz:0};
const initialCamera = {azimuth:-1.19, elevation:.76, zoom:1};
const radians = Math.PI / 180;
const colorStops = [[234,211,182],[181,196,163],[97,163,155],[33,118,136],[19,73,106],[16,40,73]];
const palette = Array.from({length:128},(_,i) => {
  const t=i/127*(colorStops.length-1), k=Math.min(Math.floor(t),colorStops.length-2), frac=t-k;
  return 'rgb('+colorStops[k].map((v,j)=>Math.round(v+(colorStops[k+1][j]-v)*frac)).join(',')+')';
});

// Exact paper bead fills. Sign follows the displayed tenth of a nanohenry.
const beadColors = {negative:'#8ab6e0',neutral:'#ffffff',positive:'#ec8a8f'};
function beadColor(n) {
  return Math.abs(n).toFixed(1)==='0.0'?beadColors.neutral:n>0?beadColors.positive:beadColors.negative;
}
function signed(n){return (n>0 && Math.abs(n).toFixed(1)!=='0.0'?'+':'')+formatted(n);}
function isDriven(drive,index){return drive==='ring'?index<6:drive===index;}
// The archived change map uses RdBu and a symmetric logarithmic scale
// with a 0.05 kA/m linear core and Matplotlib's linscale of 0.5.
const changeStops = ['#053061','#2166ac','#4393c3','#92c5de','#d1e5f0','#ffffff',
                     '#fddbc7','#f4a582','#d6604d','#b2182b','#67001f'];
const changeRgb=changeStops.map(hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)));
const diverging=Array.from({length:255},(_,i)=>{
  const u=i*(changeRgb.length-1)/254,j=Math.min(Math.floor(u),changeRgb.length-2);
  return 'rgb('+changeRgb[j].map((v,k)=>Math.round(v+(u-j)*(changeRgb[j+1][k]-v))).join(',')+')';
});
function signedLog(value) {
  const v=Math.abs(value)/50,linear=.5/(1-.1);
  return Math.sign(value)*(v<=1 ? v*linear : linear+Math.log10(v));
}

function formatted(v,digits=1) {
  const m=Math.abs(v).toFixed(digits);
  return (v<0 && Number(m) ? '−':'')+m;
}

// Rz(yaw) Ry(pitch) Rx(roll), with translation in the fixed PCB frame.
function bodyTransform(pose) {
  const angles=[pose.rx,pose.ry,pose.rz].map(v=>v*radians);
  const [sx,sy,sz]=angles.map(Math.sin), [cx,cy,cz]=angles.map(Math.cos);
  return (x,y,z=0)=>[
    pose.x + cz*cy*x + (cz*sy*sx-sz*cx)*y + (cz*sy*cx+sz*sx)*z,
    pose.y + sz*cy*x + (sz*sy*sx+cz*cx)*y + (sz*sy*cx-cz*sx)*z,
    pose.z - sy*x + cy*sx*y + cy*cx*z,
  ];
}

function trace(ctx,points,close=false) {
  ctx.beginPath();
  points.forEach(([x,y],i)=>i ? ctx.lineTo(x,y) : ctx.moveTo(x,y));
  if(close) ctx.closePath();
}

function projectFor(camera,width,height) {
  const ca=Math.cos(camera.azimuth),sa=Math.sin(camera.azimuth);
  const ce=Math.cos(camera.elevation),se=Math.sin(camera.elevation);
  const scale=Math.min(width/32,height/27)*camera.zoom;
  return ([x,y,z])=>[
    width*.5 + scale*(-sa*x+ca*y),
    height*.53 - scale*(-se*(ca*x+sa*y)+ce*(z-.8)),
  ];
}

function coilPoints(cx,cy) {
  // Eleven turns on the top layer, with the model's 0.8–2.8 mm centerlines.
  return Array.from({length:397},(_,i)=>{
    const t=i/396,angle=2*Math.PI*11*t,r=.8+2*t;
    return [cx+r*Math.cos(angle),cy+r*Math.sin(angle),.02];
  });
}

function ringPoints(radius,z) {
  return Array.from({length:72},(_,i)=>{
    const a=2*Math.PI*i/72;return [radius*Math.cos(a),radius*Math.sin(a),z];
  });
}

function makeMask(outline) {
  const xs=outline.map(p=>p[0]),ys=outline.map(p=>p[1]);
  const x0=Math.min(...xs)-.1,y0=Math.min(...ys)-.1,scale=12;
  const canvas=document.createElement('canvas');
  canvas.width=Math.ceil((Math.max(...xs)-x0+.1)*scale);
  canvas.height=Math.ceil((Math.max(...ys)-y0+.1)*scale);
  const ctx=canvas.getContext('2d');
  ctx.setTransform(scale,0,0,scale,-x0*scale,-y0*scale);
  trace(ctx,outline,true);ctx.fill();
  const pixels=ctx.getImageData(0,0,canvas.width,canvas.height).data;
  return (x,y)=>{
    const i=Math.floor((x-x0)*scale),j=Math.floor((y-y0)*scale);
    return i>=0 && j>=0 && i<canvas.width && j<canvas.height && pixels[(j*canvas.width+i)*4+3]>127;
  };
}

// Trace integral curves using midpoint steps through bilinearly interpolated
// plate-local K vectors. Zero-weight samples never introduce a vector outside
// the solver mask. The final canvas clips both color and paths to the CAD.
function traceCurrents(field,inside,pitch,maxK) {
  if(!field.length || !maxK) return [];
  const x0=Math.min(...field.map(p=>p[0])), y0=Math.min(...field.map(p=>p[1]));
  const nx=Math.round((Math.max(...field.map(p=>p[0]))-x0)/pitch)+1;
  const ny=Math.round((Math.max(...field.map(p=>p[1]))-y0)/pitch)+1;
  const cells=new Array(nx*ny);
  for(const p of field) cells[Math.round((p[1]-y0)/pitch)*nx+Math.round((p[0]-x0)/pitch)]=p;
  function direction(x,y) {
    const u=(x-x0)/pitch,v=(y-y0)/pitch,i=Math.floor(u),j=Math.floor(v);
    let fx=0,fy=0,weight=0;
    for(let b=0;b<2;b++) for(let a=0;a<2;a++){
      if(i+a<0 || i+a>=nx || j+b<0 || j+b>=ny) continue;
      const p=cells[(j+b)*nx+i+a];if(!p) continue;
      const w=(a ? u-i:1-u+i)*(b ? v-j:1-v+j);
      fx+=p[2]*w;fy+=p[3]*w;weight+=w;
    }
    const mag=Math.hypot(fx,fy);
    return weight>.55 && mag>maxK*.025 ? [fx/mag,fy/mag] : null;
  }
  const occupied=new Set(), key=(x,y)=>Math.round(x/.8)+','+Math.round(y/.8);
  const lines=[], h=pitch*.4;
  const seeds=field.map(p=>[Math.hypot(p[2],p[3]),p]).sort((a,b)=>b[0]-a[0]);
  for(const [mag,p] of seeds) {
    if(mag<maxK*.09 || lines.length>=13) break;
    if(occupied.has(key(p[0],p[1]))) continue;
    const walk=sign=>{
      const path=[[p[0],p[1]]];
      for(let i=0;i<240;i++){
        const [x,y]=path.at(-1),a=direction(x,y);if(!a) break;
        const b=direction(x+sign*a[0]*h/2,y+sign*a[1]*h/2);if(!b) break;
        const next=[x+sign*b[0]*h,y+sign*b[1]*h];
        if(!inside(...next) || (i>3 && occupied.has(key(...next)))) break;
        path.push(next);
        if(i>12 && Math.hypot(next[0]-p[0],next[1]-p[1])<h*1.1) return {points:path,closed:true};
      }
      return {points:path,closed:false};
    };
    const forward=walk(1);
    const points=forward.closed ? forward.points : walk(-1).points.reverse().concat(forward.points.slice(1));
    if(points.length<13) continue;
    for(const q of points) occupied.add(key(...q));
    lines.push(points);
  }
  return lines;
}

// A shared square-root color scale shows absolute sheet-current magnitudes for
// the selected excitation. The field cells and flow paths remain on the
// rigid plate even as the operator rotates the camera.
function currentTexture(field,outline,inside,pitch,maxK,values,maxColor,change) {
  const xs=outline.map(p=>p[0]),ys=outline.map(p=>p[1]);
  const left=Math.min(...xs)-pitch,top=Math.max(...ys)+pitch;
  const w=Math.max(...xs)+pitch-left,h=top-Math.min(...ys)+pitch;
  const image=document.createElement('canvas'),px=19;
  image.width=Math.ceil(w*px);image.height=Math.ceil(h*px);
  const ctx=image.getContext('2d');
  ctx.setTransform(px,0,0,-px,-left*px,top*px);
  trace(ctx,outline,true);ctx.clip();
  ctx.fillStyle=change ? "#ffffff" : palette[0];ctx.fillRect(left,top-h,w,h);
  // Color at model sample centers; interpolate colors on the surface.
  // Extend one cell beyond the plate to avoid false low values at its edge.
  const x0=Math.min(...field.map(p=>p[0])),y0=Math.min(...field.map(p=>p[1]));
  const nx=3+Math.round((Math.max(...field.map(p=>p[0]))-x0)/pitch);
  const ny=3+Math.round((Math.max(...field.map(p=>p[1]))-y0)/pitch);
  const intensities=new Float32Array(nx*ny).fill(NaN);
  const maxLevel=change?signedLog(maxColor):maxColor;
  for(let k=0;k<field.length;k++){
    const [x,y]=field[k];
    const ix=1+Math.round((x-x0)/pitch),iy=1+Math.round((y-y0)/pitch);
    const value=change?signedLog(values[k]):values[k];
    const normal=maxLevel? Math.max(-1,Math.min(1,value/maxLevel)):0;
    intensities[iy*nx+ix]=change?normal:Math.sqrt(normal);
  }
  const coarse=document.createElement('canvas');coarse.width=nx;coarse.height=ny;
  const small=coarse.getContext('2d');
  for(let iy=0;iy<ny;iy++)for(let ix=0;ix<nx;ix++){
    let level=intensities[iy*nx+ix];
    if(!Number.isFinite(level)){
      let sum=0,count=0;
      for(let j=Math.max(0,iy-1);j<=Math.min(ny-1,iy+1);j++){
        for(let i=Math.max(0,ix-1);i<=Math.min(nx-1,ix+1);i++){
          const v=intensities[j*nx+i];if(Number.isFinite(v)){sum+=v;count++;}
        }
      }
      level=count?sum/count:0;
    }
    small.fillStyle=change ? diverging[Math.round(level*127)+127] : palette[Math.round(level*127)];small.fillRect(ix,iy,1,1);
  }
  ctx.drawImage(coarse,x0-pitch*1.5,y0-pitch*1.5,nx*pitch,ny*pitch);
  const lines=change ? [] : traceCurrents(field,inside,pitch,maxK);
  for(const points of lines) {
    trace(ctx,points);
    ctx.lineWidth=.20;ctx.strokeStyle='#ffffff';ctx.stroke();
    ctx.lineWidth=.105;ctx.strokeStyle='#2b2b2b';ctx.stroke();
    // Forward tangents indicate conventional current for this drive phase.
    const i=Math.floor(points.length*.57);
    const [x,y]=points[i],dx=x-points[i-1][0],dy=y-points[i-1][1],m=Math.hypot(dx,dy);
    if(!m) continue;
    const ux=dx/m,uy=dy/m;
    trace(ctx,[[x+.32*ux,y+.32*uy],[x-.26*ux-.17*uy,y-.26*uy+.17*ux],[x-.26*ux+.17*uy,y-.26*uy-.17*ux]],true);
    ctx.fillStyle='#2b2b2b';ctx.fill();
  }
  return {image,left,top,w:image.width/px,h:image.height/px};
}

function drawScene(canvas,scene,pose,camera,drive,showCurrent) {
  const box=canvas.getBoundingClientRect(), w=box.width,h=box.height;
  if(!w || !h) return;
  const ratio=Math.min(2,window.devicePixelRatio||1);
  const bw=Math.round(w*ratio),bh=Math.round(h*ratio);
  if(canvas.width!==bw || canvas.height!==bh){canvas.width=bw;canvas.height=bh;}
  const ctx=canvas.getContext('2d');
  ctx.setTransform(ratio,0,0,ratio,0,0);ctx.clearRect(0,0,w,h);
  ctx.lineJoin='round';ctx.lineCap='round';
  const project=projectFor(camera,w,h),body=bodyTransform(pose);
  const mapped=(x,y,z=0)=>project(body(x,y,z));
  function poly(points,fill,outline,lineWidth=.8) {
    trace(ctx,points,true);ctx.fillStyle=fill;ctx.fill();
    if(outline){ctx.strokeStyle=outline;ctx.lineWidth=lineWidth;ctx.stroke();}
  }
  function board() {
    if(camera.elevation < 0){
      poly(scene.boardTop.map(project),'#bbc5b8','#768574');
      poly(scene.boardLow.map(project),'#bec6bc','#788475');
      return;
    }
    poly(scene.boardLow.map(project),'#a4ada1','#69786e');
    poly(scene.boardTop.map(project),'#d8dfd4','#7c8c7c');
    scene.coils.forEach((path,i)=>{
      trace(ctx,path.map(project));
      const driven=isDriven(drive,i);
      ctx.strokeStyle=driven?'#984623':'#a6864b';
      ctx.lineWidth=Math.max(.38,Math.min(driven?1.5:1.05,(w/32)*camera.zoom*.09));ctx.stroke();
    });
  }
  function plate() {
    const top=scene.outline.map(([x,y])=>mapped(x,y,.3));
    const bottom=scene.outline.map(([x,y])=>mapped(x,y));
    // The silhouette includes side faces between the parallel plate surfaces.
    for(let i=0;i<top.length;i++){
      const j=(i+1)%top.length;
      poly([bottom[i],bottom[j],top[j],top[i]],'#af704e');
    }
    const o=mapped(0,0),a=mapped(1,0),b=mapped(0,1);
    const topFacesCamera=(a[0]-o[0])*(b[1]-o[1])-(a[1]-o[1])*(b[0]-o[0])<0;
    const face=topFacesCamera?top:bottom, z=topFacesCamera?.3:0;
    poly(face,'rgba(216,148,107,.93)','#895539');
    if(showCurrent && scene.texture){
      const {image,left,top:upper,w:tw,h:th}=scene.texture;
      const p=mapped(left,upper,z),q=mapped(left+tw,upper,z),r=mapped(left,upper-th,z);
      ctx.save();trace(ctx,face,true);ctx.clip();
      ctx.transform((q[0]-p[0])/image.width,(q[1]-p[1])/image.width,
                    (r[0]-p[0])/image.height,(r[1]-p[1])/image.height,p[0],p[1]);
      ctx.drawImage(image,0,0);ctx.restore();
      trace(ctx,face,true);ctx.strokeStyle='#745642';ctx.lineWidth=.8;ctx.stroke();
    }
  }
  if(camera.elevation<0){plate();board();} else {board();plate();}
  // Place outer beads just beyond their coils so the plate remains visible.
  ctx.font='600 '+Math.max(9,Math.min(12,w*.034))+'px system-ui,sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';
  scene.beads=[];
  scene.centers.forEach(([x,y],i)=>{
    const point=project(i===6?[0,0,0]:[x*1.55,y*1.55,0]);
    const radius=w<200?6.8:10;
    scene.beads.push(point);
    if(isDriven(drive,i)){
      ctx.beginPath();ctx.arc(point[0],point[1],radius+2.7,0,2*Math.PI);ctx.strokeStyle='#111';ctx.lineWidth=1.3;ctx.stroke();
    }
    ctx.beginPath();ctx.arc(point[0],point[1],radius,0,2*Math.PI);
    ctx.fillStyle=beadColor(scene.delta[i]);ctx.fill();
    ctx.strokeStyle='#151515';ctx.lineWidth=.85;ctx.stroke();
    ctx.fillStyle='#111';ctx.fillText(String(i+1),point[0],point[1]+.15);
  });
  const origin=project([0,0,0]),start=[w<200?18:25,w<200?26:34],ls=Math.min(18,Math.min(w,h)*.10);
  ctx.font='11px system-ui,sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';
  for(const [i,label,color] of [[0,'x','#915337'],[1,'y','#3b735e'],[2,'z','#406584']]){
    const v=[0,0,0];v[i]=1;
    const dest=project(v),dx=dest[0]-origin[0],dy=dest[1]-origin[1],s=ls/(Math.min(w/32,h/27)*camera.zoom);
    const end=[start[0]+dx*s,start[1]+dy*s];
    trace(ctx,[start,end]);ctx.strokeStyle=color;ctx.lineWidth=1.4;ctx.stroke();
    ctx.fillStyle=color;ctx.fillText(label,end[0]+Math.sign(dx)*5,end[1]+Math.sign(dy)*5);
  }
}

const style=`<style>
#pose-demo{font:inherit;color:#202723;--pv-border:#d5d7ce;--pv-ink:#202723;--pv-copper:#a24c31}
#pose-demo *{box-sizing:border-box}
#pose-demo .pv-inputs{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px 24px}
#pose-demo .pv-input{min-width:0}
#pose-demo .pv-input label{font-size:.88rem;font-weight:640;display:flex;align-items:center;justify-content:space-between}
#pose-demo .pv-limits{display:flex;justify-content:space-between;font-size:.72rem;color:#657168;line-height:1.15;font-variant-numeric:tabular-nums}
#pose-demo .pv-input output{font-size:.82rem;color:#8b412c;font-variant-numeric:tabular-nums}
#pose-demo input[type=range]{display:block;min-width:0;width:100%;margin:4px 0 0;height:24px;accent-color:#a24c31;cursor:pointer}
#pose-demo button{font:inherit;cursor:pointer;color:var(--pv-ink)}
#pose-demo :is(button,input,canvas):focus-visible{outline:2px solid var(--pv-copper);outline-offset:2px}
#pose-demo .pv-toolbar{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:17px 0;border-block:1px solid var(--pv-border);padding:10px 0}
#pose-demo .pv-actions{display:flex;align-items:center;gap:6px}
#pose-demo .pv-toolbar button{background:transparent;border:1px solid #b7bdb2;border-radius:3px;padding:4px 8px;min-height:32px;font-size:.82rem}
#pose-demo .pv-toolbar button[data-action=pose]{border-color:#25372c;background:#25372c;color:#fff;font-weight:650}
#pose-demo .pv-toolbar select{font:inherit;font-size:.82rem;padding:4px 7px;border:1px solid #b7bdb2;background:#faf9f5;border-radius:3px;color:#202723}
#pose-demo .pv-toolbar label{font-size:.84rem;display:flex;align-items:center;gap:5px;margin-right:auto;cursor:pointer}
#pose-demo input[type=checkbox]{accent-color:#35636a}
#pose-demo .pv-scenes{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:clamp(8px,2vw,22px)}
#pose-demo .pv-scene{margin:0;min-width:0}
#pose-demo .pv-title{margin:0;font-family:inherit;font-size:clamp(.87rem,1.5vw,1.1rem);line-height:1.25;font-weight:650;letter-spacing:normal}
#pose-demo canvas{display:block;width:100%;height:auto;aspect-ratio:1.27;touch-action:none;cursor:grab;border-bottom:1px solid var(--pv-border)}
#pose-demo canvas:active{cursor:grabbing}
#pose-demo .pv-values{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:2px}
#pose-demo .pv-values button{display:flex;flex-direction:column;align-items:center;min-width:0;padding:6px 1px 5px;background:transparent;border:0;border-radius:3px;color:#36443c;font-variant-numeric:tabular-nums;font-size:clamp(11px,1.1vw,14px);line-height:1.35}
#pose-demo .pv-values span:first-child{display:grid;place-items:center;border-radius:50%;width:24px;height:24px;border:1px solid #161616;color:#111;font-weight:650;background:var(--bead,#fff);margin:3px 0}
#pose-demo .pv-values [data-driven] span:first-child{outline:1.5px solid #131313;outline-offset:2px}
#pose-demo .pv-key{display:flex;gap:12px;align-items:center;flex-wrap:wrap;margin:12px 0 0;color:#374038;font-size:.82rem}
#pose-demo .pv-key span{display:inline-flex;align-items:center;gap:5px}
#pose-demo .pv-key i{width:13px;height:13px;border-radius:50%;border:1px solid #131313}
#pose-demo .pv-key i.pv-active{outline:1px solid #131313;outline-offset:2px}
#pose-demo .pv-readout-title{margin:9px 0 5px;font-size:.81rem;font-weight:600}
#pose-demo .pv-legend{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:16px;font-size:.82rem}
#pose-demo .pv-legend [data-minimum],#pose-demo .pv-legend [data-maximum]{white-space:nowrap}
#pose-demo .pv-scale{height:8px;width:clamp(75px,12vw,148px);background:linear-gradient(90deg,#ead3b6,#b5c4a3,#61a39b,#217688,#13496a,#102849);border-radius:2px}
#pose-demo .pv-note{font-size:.82rem;color:#4d5951;margin:9px 0 0;line-height:1.45}
@media(max-width:700px){
 #pose-demo .pv-inputs{grid-template-columns:repeat(2,minmax(0,1fr));gap:8px 15px}
 #pose-demo .pv-scenes{gap:7px}
 #pose-demo .pv-values{grid-template-columns:repeat(4,minmax(0,1fr))}
 #pose-demo .pv-values button{font-size:11px;min-height:34px}
 #pose-demo .pv-toolbar{gap:5px}
 #pose-demo .pv-title{font-size:clamp(12px,3vw,16px);min-height:2.5em}
 #pose-demo .pv-legend strong{flex-basis:100%}
 #pose-demo canvas{aspect-ratio:.99}
 #pose-demo .pv-toolbar button{font-size:.75rem}
}
@media(max-width:360px){#pose-demo .pv-values{grid-template-columns:repeat(3,minmax(0,1fr))}}
</style>`;

function markup(limits) {
  const endpoint=(value,unit)=>String(value).replace('-','−')+(unit==='mm'?' mm':'°');
  const inputs=limits.map(a=>`<div class="pv-input"><label for="pv-${a.key}">${a.label}<output for="pv-${a.key}" data-value="${a.key}"></output></label>
    <input type="range" id="pv-${a.key}" min="${a.min}" max="${a.max}" step="${a.step}" value="${rest[a.key]}">
    <div class="pv-limits" aria-hidden="true"><span>${endpoint(a.min,a.unit)}</span><span>${endpoint(a.max,a.unit)}</span></div></div>`).join('');
  const figures=shapes.map(shape=>`<figure class="pv-scene" data-shape="${shape.key}">
    <h3 class="pv-title">${shape.name}</h3>
    <canvas role="img" tabindex="0" aria-label="${shape.name} and coil array. Drag to orbit or use the arrow keys. Use plus or minus to zoom."></canvas>
    <div class="pv-readout-title">Coil ΔL (nH)</div>
    <div class="pv-values" aria-label="${shape.name} coil readings">${Array.from({length:7},(_,i)=>`<button type="button" data-coil="${i}" aria-pressed="false"><span>C${i+1}</span><span data-reading>—</span></button>`).join('')}</div>
  </figure>`).join('');
  return style+`<div class="pv-inputs">${inputs}</div>
    <div class="pv-toolbar"><label>Show <select data-field><option value="current">Current |K|</option><option value="change">Change from rest Δ|K|</option><option value="bare">Conductive plate only</option></select></label>
      <label>Excitation <select data-drive><option value="ring">Six outer coils</option>${Array.from({length:7},(_,i)=>`<option value="${i}">C${i+1}${i===6?' (auxiliary)':''}</option>`).join('')}</select></label>
      <div class="pv-actions"><button type="button" data-action="pose">Reset pose</button><button type="button" data-action="view">Reset view</button>
      <button type="button" data-action="out" aria-label="Zoom out">−</button><button type="button" data-action="in" aria-label="Zoom in">+</button></div>
    </div><div class="pv-scenes">${figures}</div>
    <div class="pv-key" aria-label="Inductance bead signs"><span><i style="background:#8ab6e0"></i>Decrease</span><span><i style="background:#ffffff"></i>Zero</span><span><i style="background:#ec8a8f"></i>Increase</span><span><i class="pv-active"></i>Driven coil</span></div>
    <div class="pv-legend"><strong data-field-name>Sheet current |K|</strong><span data-minimum>0</span><span class="pv-scale" aria-hidden="true"></span><span data-maximum></span></div>
    <p class="pv-note" data-excitation></p>
    <p class="pv-note">Drag either view to orbit both. Scroll or use the zoom buttons to magnify. Select a bead to drive its coil. The z control sets the center gap. Roll, pitch and yaw rotate the plate about x, y and z.</p>`;
}

function install(root,model) {
  const limits=axes.map((axis,i)=>({...axis,min:model.ranges[i][0],max:model.ranges[i][1]}));
  root.innerHTML=markup(limits);
  const pose={...rest},camera={...initialCamera};
  let drive='ring',mode="current",pending=0,dirty=true,results;
  const restFields=new Map();
  const controls=limits.map(a=>({...a,input:root.querySelector('#pv-'+a.key),value:root.querySelector(`[data-value="${a.key}"]`)}));
  const spirals=model.coils.map(([x,y])=>coilPoints(x,y));
  const scenes=shapes.map(({key})=>{
    const el=root.querySelector(`[data-shape="${key}"]`);
    return {key,el,canvas:el.querySelector('canvas'),buttons:[...el.querySelectorAll('[data-coil]')],outline:model.plates[key].outline,
      boardTop:ringPoints(12.1,0),boardLow:ringPoints(12.1,-.8),coils:spirals,centers:model.coils,inside:makeMask(model.plates[key].outline),texture:null};
  });
  const peakLabel=root.querySelector('[data-maximum]'),excitation=root.querySelector('[data-excitation]');
  function frame(){
    pending=0;
    if(dirty){
      results=evaluatePose(model,pose,mode==='bare'?-1:drive);
      const change=mode==='change';
      if(change && !restFields.has(drive)){
        const atRest=axes.every(({key})=>pose[key]===rest[key]);
        const ref=atRest?results:evaluatePose(model,rest,drive);
        restFields.set(drive,Object.fromEntries(shapes.map(({key})=>[key,ref[key].currents.map(p=>Math.hypot(p[2],p[3]))])));
      }
      let peak=0,maxColor=0;
      for(const scene of scenes){
        scene.values=results[scene.key].currents.map((p,k)=>{
          const magnitude=Math.hypot(p[2],p[3]);
          const value=change?magnitude-restFields.get(drive)[scene.key][k]:magnitude;
          peak=Math.max(peak,magnitude);maxColor=Math.max(maxColor,Math.abs(value));return value;
        });
      }
      for(const scene of scenes){
        const r=results[scene.key];
        scene.delta=r.delta_nH;
        scene.texture=mode==='bare'?null:currentTexture(r.currents,scene.outline,scene.inside,model.fieldStep_mm,peak,scene.values,maxColor,change);
        scene.buttons.forEach((button,i)=>{
          const val=signed(r.delta_nH[i]);
          button.style.setProperty('--bead',beadColor(r.delta_nH[i]));
          button.title='C'+(i+1)+': '+val+' nH';
          button.querySelector('[data-reading]').textContent=val;
          button.setAttribute('aria-pressed',String(i===drive));
          button.toggleAttribute('data-driven',isDriven(drive,i));
          button.setAttribute('aria-label',`Drive coil ${i+1}. Inductance change ${val} nanohenries.`);
        });
      }
      root.querySelector('.pv-legend').style.display=mode==='bare'?'none':'flex';
      root.querySelector('[data-field-name]').textContent=change?'Change in sheet current Δ|K|':'Sheet current |K|';
      root.querySelector('.pv-scale').style.background=change ? (maxColor?'linear-gradient(90deg,'+changeStops.join(',')+')':'#fff') : '';
      root.querySelector('[data-minimum]').textContent=change && maxColor?'−'+formatted(maxColor/1000,2):'0';
      peakLabel.textContent=(change && maxColor?'+':'')+formatted(maxColor/1000,2)+' kA/m';
      const scaleNote=change?'Red shows an increase in |K| and blue a decrease at matching points on the plate. Both maps share a symmetric logarithmic scale, linear within ±0.05 kA/m.':
        mode==='current'?'Arrows follow the induced current. Both maps use the same square-root color scale.':'';
      const source=drive==='ring'?'C1–C6 each carry 1 A in phase':'C'+(drive+1)+' carries 1 A';
      excitation.textContent=`${mode==='bare'?'':source+' for the field map. '}Each ΔL bead gives that coil’s independent change from rest at a 1.5 mm gap. ${scaleNote}`;
      dirty=false;
    }
    for(const scene of scenes) drawScene(scene.canvas,scene,pose,camera,drive,mode!=='bare');
  }
  function schedule(physics=false){dirty ||= physics;if(!pending) pending=requestAnimationFrame(frame);}
  function synchronizeInputs(){
    for(const c of controls){
      const n=formatted(pose[c.key],2)+(c.unit==='mm'?' mm':'°');
      c.input.value=pose[c.key];c.value.textContent=n;c.input.setAttribute('aria-valuetext',n);
    }
  }
  for(const c of controls)c.input.addEventListener('input',()=>{
    pose[c.key]=Number(c.input.value);
    synchronizeInputs();schedule(true);
  });
  function zoom(factor){camera.zoom=Math.max(.65,Math.min(2.5,camera.zoom*factor));schedule();}
  function orbit(dx,dy){camera.azimuth+=dx;camera.elevation=Math.max(-1.45,Math.min(1.45,camera.elevation+dy));schedule();}
  const driveSelect=root.querySelector('[data-drive]');
  function selectDrive(value){
    drive=value==='ring'?'ring':Number(value);
    driveSelect.value=String(drive);
    schedule(true);
  }
  driveSelect.addEventListener('change',()=>selectDrive(driveSelect.value));
  root.querySelector('[data-field]').addEventListener('change',e=>{mode=e.target.value;schedule(true);});
  root.querySelector('[data-action=pose]').addEventListener('click',()=>{Object.assign(pose,rest);synchronizeInputs();schedule(true);});
  root.querySelector('[data-action=view]').addEventListener('click',()=>{Object.assign(camera,initialCamera);schedule();});
  root.querySelector('[data-action=in]').addEventListener('click',()=>zoom(1.22));
  root.querySelector('[data-action=out]').addEventListener('click',()=>zoom(1/1.22));
  for(const scene of scenes){
    scene.buttons.forEach((b,i)=>b.addEventListener('click',()=>selectDrive(i)));
    const c=scene.canvas,pointers=new Map();
    let tap=null;
    const beadAt=(e)=>{
      const box=c.getBoundingClientRect(),x=e.clientX-box.left,y=e.clientY-box.top;
      return (scene.beads||[]).findIndex(p=>Math.hypot(p[0]-x,p[1]-y)<(box.width<200?10:13));
    };
    c.addEventListener('pointerdown',e=>{
      if(e.pointerType==='mouse' && e.button!==0) return;
      tap=pointers.size?null:[e.clientX,e.clientY,beadAt(e)];
      c.setPointerCapture(e.pointerId);pointers.set(e.pointerId,[e.clientX,e.clientY]);
    });
    c.addEventListener('pointermove',e=>{
      const prev=pointers.get(e.pointerId);
      if(!prev){const i=beadAt(e);c.title=i<0?'':scene.buttons[i].title;return;}
      if(tap && Math.hypot(e.clientX-tap[0],e.clientY-tap[1])>4) tap=null;
      const next=[e.clientX,e.clientY];
      if(pointers.size===1) orbit((next[0]-prev[0])*.009,(next[1]-prev[1])*.009);
      else if(pointers.size===2){
        const other=[...pointers].find(([id])=>id!==e.pointerId)[1];
        const a=Math.hypot(prev[0]-other[0],prev[1]-other[1]),b=Math.hypot(next[0]-other[0],next[1]-other[1]);
        if(a>1 && b>1)zoom(b/a);
      }
      pointers.set(e.pointerId,next);
    });
    c.addEventListener('pointerup',e=>{
      if(tap && tap[2]>=0 && beadAt(e)===tap[2])selectDrive(tap[2]);
      tap=null;
    });
    for(const type of ['pointerup','pointercancel','lostpointercapture'])c.addEventListener(type,e=>pointers.delete(e.pointerId));
    c.addEventListener('wheel',e=>{e.preventDefault();zoom(Math.exp(Math.max(-1,Math.min(1,-e.deltaY*.002))));},{passive:false});
    c.addEventListener('keydown',e=>{
      if(e.key==='ArrowLeft')orbit(-.12,0);
      else if(e.key==='ArrowRight')orbit(.12,0);
      else if(e.key==='ArrowUp')orbit(0,.12);
      else if(e.key==='ArrowDown')orbit(0,-.12);
      else if(e.key==='+' || e.key==='=')zoom(1.15);
      else if(e.key==='-')zoom(1/1.15);
      else return;
      e.preventDefault();
    });
  }
  const ro=new ResizeObserver(()=>schedule());
  for(const s of scenes)ro.observe(s.canvas);
  synchronizeInputs();schedule(true);
}

const root=document.getElementById('pose-demo');
if(root){
  root.textContent='Loading the 3D plate comparison…';
  try{install(root,await loadPoseModel());}
  catch(error){console.error(error);root.textContent='The 3D model could not be loaded. Reload the page to try again.';}
}
