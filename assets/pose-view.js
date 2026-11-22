// Orthographic 3D views of the plate/body geometry used by the PEC model.
// The two scenes share a camera, a rigid pose and six in-phase outer coils.
import {loadPoseModel, evaluatePose} from "./pose-solver.js";

const shapes = [
  {key: "hexagon", name: "Hexagonal conductive plate"},
  {key: "blade", name: "Three-blade conductive plate"},
];
// Motion names follow the paper: x, y, z and the rotations θx, θy, θz.
const symbol = {x:'<i>x</i>', y:'<i>y</i>', z:'<i>z</i>', rx:'<i>θ</i><sub><i>x</i></sub>',
  ry:'<i>θ</i><sub><i>y</i></sub>', rz:'<i>θ</i><sub><i>z</i></sub>'};
const coilName = i => `<i>c</i><sub>${i+1}</sub>`;
const axes = [
  {key:"x", label:symbol.x, unit:"mm", step:.01},
  {key:"y", label:symbol.y, unit:"mm", step:.01},
  {key:"z", label:symbol.z, unit:"mm", step:.01},
  {key:"rx", label:symbol.rx, unit:"°", step:.01},
  {key:"ry", label:symbol.ry, unit:"°", step:.01},
  {key:"rz", label:symbol.rz, unit:"°", step:.05},
];
// The hexagonal plate's rank loss (paper Fig. 4). Each demo moves both plates back and forth
// between two motions; the amplitudes are matched from the model when it loads.
const demos = {
  xty:{label:`${symbol.x} = ${symbol.ry}`, tag:'aliased', kind:'alias', lin:'x', ang:'ry'},
  ytx:{label:`${symbol.y} = −${symbol.rx}`, tag:'aliased', kind:'alias', lin:'y', ang:'rx'},
  tz:{label:symbol.rz, tag:'blind', kind:'blind', ang:'rz'},
};
// Small motions for the signature rings (paper Figs. 4 and 5), grouped as aliased pairs.
const signatureMotions = [
  {text:'+x', label:`+${symbol.x}`, amount:'0.5 mm', pose:{x:.5}},
  {text:'+θy', label:`+${symbol.ry}`, amount:'1°', pose:{ry:1}},
  {text:'+y', label:`+${symbol.y}`, amount:'0.5 mm', pose:{y:.5}},
  {text:'+θx', label:`+${symbol.rx}`, amount:'1°', pose:{rx:1}},
  {text:'−z', label:`−${symbol.z}`, amount:'0.25 mm', pose:{z:1.25}},
  {text:'+θz', label:`+${symbol.rz}`, amount:'1°', pose:{rz:1}},
];
const rest = {x:0,y:0,z:1.5,rx:0,ry:0,rz:0};
// Top view in paper Figs. 4(a) and 5(a): +x points down/right and +z outward.
const initialCamera = {azimuth:-Math.PI/3, elevation:Math.PI/2, zoom:1};
const radians = Math.PI / 180;
const colorStops = [[234,211,182],[181,196,163],[97,163,155],[33,118,136],[19,73,106],[16,40,73]];
const palette = Array.from({length:128},(_,i) => {
  const t=i/127*(colorStops.length-1), k=Math.min(Math.floor(t),colorStops.length-2), frac=t-k;
  return 'rgb('+colorStops[k].map((v,j)=>Math.round(v+(colorStops[k+1][j]-v)*frac)).join(',')+')';
});

// Exact paper bead fills. The browser model agrees with the full solution within 0.4 nH
// (hexagon) and 0.7 nH (three-blade), so readings are whole nanohenries and a change
// under 1 nH is drawn as no change (white).
const beadColors = {negative:'#8ab6e0',neutral:'#ffffff',positive:'#ec8a8f'};
const NO_CHANGE_NH = 1;
const wholeNH = n => Math.abs(n) < NO_CHANGE_NH ? 0 : Math.round(n);
function beadColor(n) {
  const r=wholeNH(n);
  return r===0?beadColors.neutral:r>0?beadColors.positive:beadColors.negative;
}
function signed(n){const r=wholeNH(n);return r>0?'+'+r:r<0?'−'+(-r):'0';}

// A ring of c1–c6 around c7, placed as in the top view (c1 upper right, clockwise).
function ringSvg(delta,coils) {
  const ca=Math.cos(initialCamera.azimuth),sa=Math.sin(initialCamera.azimuth),k=11/8;
  const beads=coils.map(([x,y],i)=>{
    const cx=(k*(-sa*x+ca*y)).toFixed(2),cy=(k*(ca*x+sa*y)).toFixed(2),r=wholeNH(delta[i]);
    const glyph=r>0?'+':r<0?'−':'';
    return `<circle cx="${cx}" cy="${cy}" r="${i===6?3.7:4.4}" fill="${beadColor(delta[i])}"/>`+
      (glyph?`<text x="${cx}" y="${cy}">${glyph}</text>`:'');
  }).join('');
  return `<svg viewBox="-16.5 -16.5 33 33" aria-hidden="true" focusable="false"><circle r="11" class="pv-ring-line"/>${beads}</svg>`;
}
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

// A streamfunction difference in amperes is the current crossing the band.
// Half offsets avoid the identically zero exterior. One fixed interval and
// phase are used for both geometries and throughout the six-axis domain.
const contourInterval = 1;

function currentContours(grid) {
  const {x0,y0,nx,ny,step,values}=grid;
  const levels=new Map();
  for(let y=0;y<ny-1;y++)for(let x=0;x<nx-1;x++){
    const base=y*nx+x,idx=[base,base+1,base+nx+1,base+nx];
    const v=idx.map(i=>values[i]);
    const first=Math.ceil(Math.min(...v)/contourInterval-.5);
    const last=Math.floor(Math.max(...v)/contourInterval-.5);
    for(let n=first;n<=last;n++){
      const level=(n+.5)*contourInterval;
      const above=v.map(a=>a>=level);
      if(above.every(b=>b===above[0]))continue;
      let graph=levels.get(n);
      if(!graph){graph=new Map();levels.set(n,graph);}
      // March the solver's zero-extended lattice at its physical node
      // locations. The rendered paths are clipped to the plate outline.
      function cross(c,d,vertical) {
        if(above[c]===above[d])return null;
        const i=idx[c],key=2*i+Number(vertical);
        if(graph.has(key))return graph.get(key);
        const u=(level-v[c])/(v[d]-v[c]);
        const px=x0+step*(i%nx+(vertical?0:u));
        const py=y0+step*(Math.floor(i/nx)+(vertical?u:0));
        const node={p:[px,py],neighbors:[]};graph.set(key,node);return node;
      }
      const es=[cross(0,1,false),cross(1,2,true),cross(3,2,false),cross(0,3,true)];
      function join(a,b) {
        a.neighbors.push(b);b.neighbors.push(a);
      }
      const cut=es.filter(Boolean);
      if(cut.length===2)join(cut[0],cut[1]);
      else if(cut.length===4){
        // Asymptotic decider for a bilinear saddle (corner order CCW).
        const saddle=(v[0]-level)*(v[2]-level)-(v[1]-level)*(v[3]-level);
        if(saddle>=0){join(es[0],es[1]);join(es[2],es[3]);}
        else{join(es[0],es[3]);join(es[1],es[2]);}
      }
    }
  }
  const lines=[];
  for(const [n,graph] of levels) {
    for(const node of graph.values()){
      if(node.seen)continue;
      const points=[];let curr=node,prev=null;
      while(curr && !curr.seen){
        curr.seen=true;points.push(curr.p);
        const next=curr.neighbors.find(b=>b!==prev);
        prev=curr;curr=next;
      }
      if(points.length>2 && points.some(p=>p[0]!==points[0][0] || p[1]!==points[0][1])){
        lines.push({level:(n+.5)*contourInterval,points,closed:curr===node});
      }
    }
  }
  return lines;
}

// A shared square-root color scale shows absolute sheet-current magnitudes for
// the selected excitation. The field cells and flow paths remain on the
// rigid plate even as the operator rotates the camera.
function currentTexture(field,streamfunction,outline,pitch,values,maxColor,change) {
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
  if(!change){
    const lines=currentContours(streamfunction);
    // Paths have no arbitrary seeds, termination threshold or line-count cap.
    ctx.beginPath();
    for(const {points,closed} of lines){
      ctx.moveTo(...points[0]);
      for(let i=1;i<points.length;i++)ctx.lineTo(...points[i]);
      if(closed)ctx.closePath();
    }
    ctx.lineWidth=.14;ctx.strokeStyle='rgba(255,255,255,.85)';ctx.stroke();
    ctx.lineWidth=.075;ctx.strokeStyle='#263235';ctx.stroke();
  }
  return {image,left,top,w:image.width/px,h:image.height/px};
}

// The paper's coil name c_i: an italic c with an upright subscript number.
function drawCoilLabel(ctx,i,x,y,size) {
  const name=`italic 600 ${size}px system-ui,sans-serif`, index=`600 ${(size*.74).toFixed(1)}px system-ui,sans-serif`;
  ctx.font=name;const cw=ctx.measureText('c').width;
  ctx.font=index;const iw=ctx.measureText(String(i+1)).width;
  const left=x-(cw+iw)/2;
  ctx.textAlign='left';
  ctx.font=name;ctx.fillText('c',left,y);
  ctx.font=index;ctx.fillText(String(i+1),left+cw+.3,y+size*.3);
  ctx.textAlign='center';
}

// Keep the large beads outside the projected field whenever the view allows.
function drawReadings(ctx,scene,project,w,h) {
  const radius=w<205?13.6:20;
  const labels=[], margin=radius+2, diameter=2*radius;
  const origin=project([0,0,0]);
  // Reserve the center coil first to keep it visibly at the hub in top view.
  for (const i of [6,0,1,2,3,4,5]) {
    const [x,y]=scene.centers[i];
    const anchor=project([x,y,0]), dx=anchor[0]-origin[0],dy=anchor[1]-origin[1];
    const distance=Math.hypot(dx,dy);
    let tx=origin[0],ty=origin[1];
    if(i<6 && distance>1e-5){
      tx+=1.53*dx+margin*dx/distance;
      ty=origin[1]+1.53*dy+margin*dy/distance;
    }
    tx=Math.max(margin,Math.min(w-margin,tx));ty=Math.max(margin,Math.min(h-margin,ty));
    let best=null;
    function consider(x,y) {
      x=Math.max(margin,Math.min(w-margin,x));y=Math.max(margin,Math.min(h-margin,y));
      if(x<50+radius && y<49+radius)return;
      if(labels.some(b=>Math.hypot(x-b.x,y-b.y)<diameter+2))return;
      const score=(x-tx)**2+(y-ty)**2;
      if(!best || score<best.score)best={x,y,score};
    }
    consider(tx,ty);
    for(let d=5;d<=Math.hypot(w,h) && (!best || d*d<=best.score+150);d+=5){
      for(let k=0;k<20;k++)consider(tx+d*Math.cos(k*Math.PI/10),ty+d*Math.sin(k*Math.PI/10));
    }
    if(best)labels.push({...best,i,anchor});
  }
  for(const {x,y,anchor} of labels){
    if(Math.hypot(x-anchor[0],y-anchor[1])<radius+3)continue;
    trace(ctx,[anchor,[x,y]]);ctx.strokeStyle='rgba(255,255,255,.84)';ctx.lineWidth=2.2;ctx.stroke();
    ctx.strokeStyle='#555d57';ctx.lineWidth=.8;ctx.stroke();
  }
  ctx.textBaseline='middle';ctx.textAlign='center';
  for(const {x,y,i} of labels){
    ctx.beginPath();ctx.arc(x,y,radius,0,2*Math.PI);
    ctx.fillStyle=beadColor(scene.delta[i]);ctx.fill();ctx.strokeStyle='#262b28';ctx.lineWidth=1;ctx.stroke();
    ctx.fillStyle='#243029';
    drawCoilLabel(ctx,i,x,y-radius*.53,radius<15?8.5:9.5);
    ctx.font='650 '+(radius<15?10:12)+'px system-ui,sans-serif';ctx.fillStyle='#111';
    ctx.fillText(signed(scene.delta[i]),x,y+radius*.16,diameter-4);
  }
}

function drawScene(canvas,scene,pose,camera,showCurrent) {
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
      const driven=i<6;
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
      ctx.imageSmoothingQuality='high';ctx.drawImage(image,0,0);ctx.restore();
      trace(ctx,face,true);ctx.strokeStyle='#745642';ctx.lineWidth=.8;ctx.stroke();
    }
  }
  if(camera.elevation<0){plate();board();} else {board();plate();}
  drawReadings(ctx,scene,project,w,h);
  const origin=project([0,0,0]),start=[w<200?18:25,w<200?26:34],ls=Math.min(18,Math.min(w,h)*.10);
  ctx.font='11px system-ui,sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';
  for(const [i,label,color] of [[0,'x','#915337'],[1,'y','#3b735e'],[2,'z','#406584']]){
    const v=[0,0,0];v[i]=1;
    const dest=project(v),dx=dest[0]-origin[0],dy=dest[1]-origin[1],s=ls/(Math.min(w/32,h/27)*camera.zoom);
    if(i===2 && Math.abs(Math.cos(camera.elevation))<1e-6){
      ctx.strokeStyle=color;ctx.fillStyle=color;ctx.lineWidth=1.2;
      ctx.beginPath();ctx.arc(start[0],start[1],4.2,0,2*Math.PI);ctx.stroke();
      if(camera.elevation>0){
        ctx.beginPath();ctx.arc(start[0],start[1],1.4,0,2*Math.PI);ctx.fill();
      }else{
        trace(ctx,[[start[0]-2,start[1]-2],[start[0]+2,start[1]+2]]);ctx.stroke();
        trace(ctx,[[start[0]-2,start[1]+2],[start[0]+2,start[1]-2]]);ctx.stroke();
      }
      ctx.fillText(label,start[0]-8,start[1]-4);
      continue;
    }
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
#pose-demo .pv-scenes{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:clamp(8px,2vw,22px)}
#pose-demo .pv-scene{margin:0;min-width:0}
#pose-demo .pv-title{margin:0;font-family:inherit;font-size:clamp(.87rem,1.5vw,1.1rem);line-height:1.25;font-weight:650;letter-spacing:normal}
#pose-demo .pv-axis-note{display:block;margin:9px 0 3px;color:#38443d;font-size:clamp(11px,1.1vw,14px);font-weight:400;line-height:1.46}
#pose-demo .pv-axis-note strong{display:block;color:#202723}
#pose-demo .pv-axis-note dl{display:grid;grid-template-columns:max-content auto;gap:2px 9px;margin:3px 0 0}
#pose-demo .pv-axis-note dt{font-weight:600}
#pose-demo .pv-axis-note dd{margin:0}
#pose-demo canvas{display:block;width:100%;height:auto;aspect-ratio:1.27;touch-action:none;cursor:grab;border-bottom:1px solid var(--pv-border)}
#pose-demo canvas:active{cursor:grabbing}
#pose-demo .pv-a11y{position:absolute;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
#pose-demo .pv-key{margin:11px 0 0;color:#374038;font-size:.82rem}
#pose-demo .pv-legend{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:16px;font-size:.82rem}
#pose-demo .pv-legend [data-minimum],#pose-demo .pv-legend [data-maximum]{white-space:nowrap}
#pose-demo .pv-scale{height:8px;width:clamp(75px,12vw,148px);background:linear-gradient(90deg,#ead3b6,#b5c4a3,#61a39b,#217688,#13496a,#102849);border-radius:2px}
#pose-demo .pv-note{font-size:.82rem;color:#4d5951;margin:9px 0 0;line-height:1.45}
#pose-demo sub{font-size:.72em;line-height:0}
#pose-demo .pv-sym{font-size:.98rem}
#pose-demo .pv-alias{display:flex;flex-wrap:wrap;align-items:center;gap:8px 14px;margin:0 0 16px;padding:10px 12px;background:#f3f1ec;border:1px solid var(--pv-border);border-radius:6px}
#pose-demo .pv-alias-title{margin:0;font-size:.88rem;color:#38443d}
#pose-demo .pv-alias-title strong{color:#202723}
#pose-demo .pv-chips{display:flex;flex-wrap:wrap;gap:6px}
#pose-demo .pv-chip{display:inline-flex;align-items:center;gap:7px;min-height:34px;padding:4px 12px 4px 10px;border:1px solid #9aa39a;border-radius:999px;background:#fff;font-size:.95rem;line-height:1.2}
#pose-demo .pv-chip svg{width:10px;height:10px;fill:currentColor;flex:none}
#pose-demo .pv-chip-tag{font-size:.68rem;font-weight:700;letter-spacing:.07em;text-transform:uppercase;color:#8b412c}
#pose-demo .pv-chip[data-kind=blind] .pv-chip-tag{color:#56615a}
#pose-demo .pv-chip:hover{border-color:#25372c}
#pose-demo .pv-chip[aria-pressed=true]{background:#25372c;border-color:#25372c;color:#fff}
#pose-demo .pv-chip[aria-pressed=true] .pv-chip-tag{color:#f3c4a8}
#pose-demo .pv-alias-status{flex-basis:100%;margin:0;font-size:.85rem;color:#4d5951;line-height:1.45}
#pose-demo .pv-sig{margin-top:28px;padding-top:18px;border-top:1px solid var(--pv-border)}
#pose-demo .pv-sig h3{margin:0;font-family:inherit;font-size:1.06rem;font-weight:650;letter-spacing:normal}
#pose-demo .pv-sig-lede{margin:4px 0 14px;font-size:.85rem;color:#4d5951;max-width:84ch;line-height:1.45}
#pose-demo .pv-sig{--ring:80px;--mark:2em;--gap:1.6em}
#pose-demo .pv-sig-groups{display:flex;flex-wrap:wrap;align-items:flex-start;gap:10px 26px}
#pose-demo .pv-sig-grid{display:grid;align-items:center;column-gap:4px;row-gap:2px;grid-template-rows:auto var(--ring) auto var(--ring)}
#pose-demo .pv-sig-grid[data-group=pairs]{grid-template-columns:max-content var(--ring) var(--mark) var(--ring) var(--gap) var(--ring) var(--mark) var(--ring)}
#pose-demo .pv-sig-grid[data-group=singles]{grid-template-columns:0 var(--ring) var(--gap) var(--ring)}
#pose-demo .pv-sig-grid[data-group=singles] .pv-sig-plate{display:none}
#pose-demo .pv-sig-head{text-align:center;font-size:.95rem;line-height:1.15;padding-bottom:4px}
#pose-demo .pv-sig-head small{display:block;font-size:.72rem;color:#657168}
#pose-demo .pv-sig-plate{font-size:.85rem;font-weight:650;padding-right:10px;line-height:1.2}
#pose-demo .pv-ring{display:block;width:var(--ring);height:var(--ring);margin:auto;padding:2px;border:1px solid transparent;border-radius:8px;background:transparent}
#pose-demo .pv-ring:hover{border-color:#c9cdc4;background:#fff}
#pose-demo .pv-ring[aria-pressed=true]{border-color:#25372c;background:#fff}
#pose-demo .pv-ring svg{display:block;width:100%;height:auto}
#pose-demo .pv-ring svg circle{stroke:#262b28;stroke-width:.45}
#pose-demo .pv-ring svg .pv-ring-line{fill:none;stroke:#b4b4b4;stroke-width:.8}
#pose-demo .pv-ring svg text{font:600 6.6px system-ui,sans-serif;fill:#333;text-anchor:middle;dominant-baseline:central}
#pose-demo .pv-sig-mark{text-align:center;font-size:1.1rem;font-weight:650;color:#25372c;white-space:nowrap}
#pose-demo .pv-sig-mark[data-relation=distinct]{color:#8a948c;font-weight:500}
#pose-demo .pv-sig-note{text-align:center;font-size:.68rem;font-weight:700;letter-spacing:.07em;text-transform:uppercase;color:#8b412c;padding-bottom:8px;line-height:1.2}
#pose-demo .pv-sig-note[data-kind=blind]{color:#56615a}
@media(max-width:700px){
 #pose-demo .pv-axis-note dl{display:block}
 #pose-demo .pv-axis-note dd+dt{margin-top:4px}
 #pose-demo .pv-inputs{grid-template-columns:repeat(2,minmax(0,1fr));gap:8px 15px}
 #pose-demo .pv-scenes{gap:7px}
 #pose-demo .pv-toolbar{gap:5px}
 #pose-demo .pv-title{font-size:clamp(12px,3vw,16px);min-height:2.5em}
 #pose-demo .pv-legend strong{flex-basis:100%}
 #pose-demo canvas{aspect-ratio:.99;min-height:185px}
 #pose-demo .pv-toolbar button{font-size:.75rem}
}
@media(max-width:640px){
 #pose-demo .pv-sig{--ring:52px;--mark:1.5em;--gap:1em}
 #pose-demo .pv-sig-grid{column-gap:2px}
 #pose-demo .pv-sig-plate{writing-mode:vertical-rl;transform:rotate(180deg);padding:0 4px 0 0;font-size:.74rem;text-align:center}
 #pose-demo .pv-sig-grid[data-group=singles]{grid-template-columns:max-content var(--ring) var(--gap) var(--ring)}
 #pose-demo .pv-sig-grid[data-group=singles] .pv-sig-plate{display:block}
}
@media(max-width:480px){
 #pose-demo .pv-scenes{grid-template-columns:1fr;gap:15px}
 #pose-demo .pv-title{font-size:14px;min-height:0}
 #pose-demo canvas{aspect-ratio:1.55;min-height:195px}
 #pose-demo .pv-sig-mark{font-size:.9rem}
 #pose-demo .pv-sig-head{font-size:.82rem}
 #pose-demo .pv-axis-note dl{display:grid}
 #pose-demo .pv-axis-note dd+dt{margin-top:0}
}

</style>`;

function markup(limits) {
  const endpoint=(value,unit)=>String(value).replace('-','−')+(unit==='mm'?' mm':'°');
  const inputs=limits.map(a=>`<div class="pv-input"><label for="pv-${a.key}"><span class="pv-sym">${a.label}</span><output for="pv-${a.key}" data-value="${a.key}"></output></label>
    <input type="range" id="pv-${a.key}" min="${a.min}" max="${a.max}" step="${a.step}" value="${rest[a.key]}">
    <div class="pv-limits" aria-hidden="true"><span>${endpoint(a.min,a.unit)}</span><span>${endpoint(a.max,a.unit)}</span></div></div>`).join('');
  const figures=shapes.map(shape=>`<figure class="pv-scene" data-shape="${shape.key}">
    <h3 class="pv-title">${shape.name}</h3>
    <canvas role="img" tabindex="0" aria-label="${shape.name} and coil array. Drag to orbit or use the arrow keys. Use plus or minus to zoom." aria-describedby="pv-readings-${shape.key}"></canvas>
    <div class="pv-a11y" id="pv-readings-${shape.key}">Coil inductance changes in nanohenries.
      ${Array.from({length:7},(_,i)=>`<span>Coil ${i+1}, <span data-reading>0</span>. </span>`).join('')}
    </div>
  </figure>`).join('');
  const chips=Object.entries(demos).map(([key,d])=>`<button type="button" class="pv-chip" data-demo="${key}" data-kind="${d.kind}" aria-pressed="false"><svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2 1l9 5-9 5z"/></svg><span class="pv-chip-sym">${d.label}</span><span class="pv-chip-tag">${d.tag}</span></button>`).join('');
  return style+`<div class="pv-inputs">${inputs}</div>
    <div class="pv-toolbar"><label>Show <select data-field><option value="current">Eddy current |K|</option><option value="change">Change in eddy current Δ|K|</option><option value="bare">Conductive plate only</option></select></label>
      <div class="pv-actions"><button type="button" data-action="pose">Reset pose</button><button type="button" data-action="view">Reset view</button>
      <button type="button" data-action="out" aria-label="Zoom out">−</button><button type="button" data-action="in" aria-label="Zoom in">+</button></div>
    </div>
    <div class="pv-alias" role="group" aria-labelledby="pv-alias-title">
      <p class="pv-alias-title" id="pv-alias-title">The <strong>hexagonal plate</strong> has two aliased motion pairs and one blind motion.</p>
      <div class="pv-chips">${chips}</div>
      <p class="pv-alias-status" data-demo-status aria-live="polite"></p>
    </div>
    <div class="pv-scenes">${figures}</div>
    <p class="pv-key"><strong>Coil Δ<i>L</i> (nH)</strong> in whole nanohenries. Blue is a decrease, red an increase and white a change under 1 nH.</p>
    <div class="pv-legend"><strong data-field-name>Eddy current |K|</strong><span data-minimum>0</span><span class="pv-scale" aria-hidden="true"></span><span data-maximum></span></div>
    <p class="pv-note" data-excitation></p>
    <p class="pv-note">Drag either view to orbit both. Pinch, hold Control while scrolling, or use the zoom buttons to magnify. The ${symbol.z} control sets the center gap. ${symbol.rx}, ${symbol.ry} and ${symbol.rz} rotate the plate about ${symbol.x}, ${symbol.y} and ${symbol.z}.</p>
    <section class="pv-sig" aria-labelledby="pv-sig-title" data-signatures></section>`;
}

// Signature rings of the six small motions for both plates. Marks between a pair compare the
// c1–c6 readings: = parallel, =− opposite, ≠ distinct. A motion that changes no coil by 1 nH is blind.
function signatureMarkup(model) {
  const results=signatureMotions.map(m=>evaluatePose(model,{...rest,...m.pose},-1));
  const plates=[['hexagon','Hexagonal'],['blade','Three-blade']];
  const relation=(a,b)=>{
    let ab=0,aa=0,bb=0;
    for(let i=0;i<6;i++){ab+=a[i]*b[i];aa+=a[i]*a[i];bb+=b[i]*b[i];}
    const c=ab/(Math.sqrt(aa*bb)||1);
    return c>.98?'same':c<-.98?'opposite':'distinct';
  };
  const mark={same:'=',opposite:'=−',distinct:'≠'};
  const note={same:'aliased',opposite:'aliased, opposite signs',distinct:''};
  // Two blocks, the aliased pairs and the two single motions. They sit side by side and stack on phones.
  const groups=[{name:'pairs',motions:[0,1,2,3],cols:[2,4,6,8],pairs:[[0,1,3],[2,3,7]]},
                {name:'singles',motions:[4,5],cols:[2,4],pairs:[]}];
  const grids=groups.map(g=>{
    let cells=g.motions.map((k,j)=>`<div class="pv-sig-head" style="grid-area:1/${g.cols[j]}">${signatureMotions[k].label}<small>${signatureMotions[k].amount}</small></div>`).join('');
    plates.forEach(([key,name],p)=>{
      const row=2+2*p;
      cells+=`<div class="pv-sig-plate" style="grid-area:${row}/1">${name}</div>`;
      g.motions.forEach((k,j)=>{
        const m=signatureMotions[k],delta=results[k][key].delta_nH;
        const said=delta.map((v,i)=>`c${i+1} ${signed(v)}`).join(', ');
        cells+=`<button type="button" class="pv-ring" data-motion="${k}" style="grid-area:${row}/${g.cols[j]}" aria-pressed="false" title="${name}, ${m.text} ${m.amount}: ${said} nH" aria-label="Set the pose to ${m.text} ${m.amount}. ${name} plate readings in nanohenries: ${said}.">${ringSvg(delta,model.coils)}</button>`;
        const blind=k>=4 && delta.slice(0,6).every(v=>wholeNH(v)===0);
        if(blind)cells+=`<div class="pv-sig-note" data-kind="blind" style="grid-area:${row+1}/${g.cols[j]}">blind</div>`;
      });
      for(const [a,b,col] of g.pairs){
        const r=relation(results[a][key].delta_nH,results[b][key].delta_nH);
        cells+=`<div class="pv-sig-mark" data-relation="${r}" style="grid-area:${row}/${col}" title="${note[r]||'distinct'}">${mark[r]}</div>`;
        if(note[r])cells+=`<div class="pv-sig-note" style="grid-area:${row+1}/${col-1}/${row+2}/${col+2}">${note[r]}</div>`;
      }
    });
    return `<div class="pv-sig-grid" data-group="${g.name}">${cells}</div>`;
  }).join('');
  return `<h3 id="pv-sig-title">Coil signatures of six small motions</h3>
    <p class="pv-sig-lede">Each ring shows ${coilName(0)} to ${coilName(5)} around ${coilName(6)} as seen in the top view above, colored by the sign of Δ<i>L</i>. Rings marked = are aliased and =− aliased with opposite signs. Select a ring to set that pose.</p>
    <div class="pv-sig-groups">${grids}</div>`;
}

function install(root,model) {
  const limits=axes.map((axis,i)=>({...axis,min:model.ranges[i][0],max:model.ranges[i][1]}));
  root.innerHTML=markup(limits);
  const pose={...rest},camera={...initialCamera};
  let mode="current",pending=0,dirty=true,restFields;
  const controls=limits.map(a=>({...a,input:root.querySelector('#pv-'+a.key),value:root.querySelector(`[data-value="${a.key}"]`)}));
  const spirals=model.coils.map(([x,y])=>coilPoints(x,y));
  const scenes=shapes.map(({key})=>{
    const el=root.querySelector(`[data-shape="${key}"]`);
    return {key,el,canvas:el.querySelector('canvas'),readings:[...el.querySelectorAll('[data-reading]')],outline:model.plates[key].outline,
      boardTop:ringPoints(12.1,0),boardLow:ringPoints(12.1,-.8),coils:spirals,centers:model.coils,texture:null};
  });
  const peakLabel=root.querySelector('[data-maximum]'),excitation=root.querySelector('[data-excitation]');
  function frame(){
    pending=0;
    if(dirty){
      const results=evaluatePose(model,pose,mode==='bare'?-1:'ring');
      const change=mode==='change';
      if(change && !restFields){
        const atRest=axes.every(({key})=>pose[key]===rest[key]);
        const ref=atRest?results:evaluatePose(model,rest,'ring');
        restFields=Object.fromEntries(shapes.map(({key})=>[key,ref[key].currents.map(p=>Math.hypot(p[2],p[3]))]));
      }
      let maxColor=0;
      for(const scene of scenes){
        scene.values=results[scene.key].currents.map((p,k)=>{
          const magnitude=Math.hypot(p[2],p[3]);
          const value=change?magnitude-restFields[scene.key][k]:magnitude;
          maxColor=Math.max(maxColor,Math.abs(value));return value;
        });
      }
      for(const scene of scenes){
        const r=results[scene.key];
        scene.delta=r.delta_nH;
        scene.texture=mode==='bare'?null:currentTexture(r.currents,r.streamfunction,scene.outline,model.fieldStep_mm,scene.values,maxColor,change);
        scene.readings.forEach((reading,i)=>{reading.textContent=signed(r.delta_nH[i]);});
      }
      root.querySelector('.pv-legend').style.display=mode==='bare'?'none':'flex';
      root.querySelector('[data-field-name]').textContent=change?'Change in eddy current Δ|K|':'Eddy current |K|';
      root.querySelector('.pv-scale').style.background=change ? (maxColor?'linear-gradient(90deg,'+changeStops.join(',')+')':'#fff') : '';
      root.querySelector('[data-minimum]').textContent=change && maxColor?'−'+formatted(maxColor/1000,2):'0';
      peakLabel.textContent=(change && maxColor?'+':'')+formatted(maxColor/1000,2)+' kA/m';
      const scaleNote=change?'Red shows an increase in |K| and blue a decrease at matching points on the plate. Both maps share a symmetric logarithmic scale, linear within ±0.05 kA/m.':
        mode==='current'?`Neighboring contours differ by ${contourInterval.toFixed(1)} A on both plates at every pose. Closer contours indicate stronger current. Color shows |K| on a shared square-root scale at this pose.`:'';
      const source=mode==='bare'?'':`${coilName(0)} to ${coilName(5)} each carry 1 A in phase for the eddy-current map. `;
      excitation.innerHTML=`${source}Each bead shows its own coil’s Δ<i>L</i> from the level pose at <i>z</i> = 1.5 mm. ${scaleNote}`;
      dirty=false;
    }
    for(const scene of scenes) drawScene(scene.canvas,scene,pose,camera,mode!=='bare');
  }
  function schedule(physics=false){dirty ||= physics;if(!pending) pending=requestAnimationFrame(frame);}
  function synchronizeInputs(){
    for(const c of controls){
      const n=formatted(pose[c.key],2)+(c.unit==='mm'?' mm':'°');
      c.input.value=pose[c.key];c.value.textContent=n;c.input.setAttribute('aria-valuetext',n);
    }
  }
  for(const c of controls)c.input.addEventListener('input',()=>{
    stopDemo();clearRing();
    pose[c.key]=Number(c.input.value);
    synchronizeInputs();schedule(true);
  });
  function zoom(factor){camera.zoom=Math.max(.65,Math.min(2.5,camera.zoom*factor));schedule();}
  function orbit(dx,dy){camera.azimuth+=dx;camera.elevation=Math.max(-Math.PI/2,Math.min(Math.PI/2,camera.elevation+dy));schedule();}
  root.querySelector('[data-field]').addEventListener('change',e=>{mode=e.target.value;schedule(true);});
  root.querySelector('[data-action=pose]').addEventListener('click',()=>{stopDemo();clearRing();Object.assign(pose,rest);synchronizeInputs();schedule(true);});
  root.querySelector('[data-action=view]').addEventListener('click',()=>{Object.assign(camera,initialCamera);schedule();});
  root.querySelector('[data-action=in]').addEventListener('click',()=>zoom(1.22));
  root.querySelector('[data-action=out]').addEventListener('click',()=>zoom(1/1.22));
  for(const scene of scenes){
    const c=scene.canvas,pointers=new Map();
    c.addEventListener('pointerdown',e=>{
      if(e.pointerType==='mouse' && e.button!==0) return;
      c.setPointerCapture(e.pointerId);pointers.set(e.pointerId,[e.clientX,e.clientY]);
    });
    c.addEventListener('pointermove',e=>{
      const prev=pointers.get(e.pointerId);
      if(!prev)return;
      const next=[e.clientX,e.clientY];
      if(pointers.size===1) orbit((next[0]-prev[0])*.009,(next[1]-prev[1])*.009);
      else if(pointers.size===2){
        const other=[...pointers].find(([id])=>id!==e.pointerId)[1];
        const a=Math.hypot(prev[0]-other[0],prev[1]-other[1]),b=Math.hypot(next[0]-other[0],next[1]-other[1]);
        if(a>1 && b>1)zoom(b/a);
      }
      pointers.set(e.pointerId,next);
    });
    for(const type of ['pointerup','pointercancel','lostpointercapture'])c.addEventListener(type,e=>pointers.delete(e.pointerId));
    // Plain scrolling keeps scrolling the page. Pinch on a trackpad arrives as a Control-wheel event.
    c.addEventListener('wheel',e=>{if(!e.ctrlKey && !e.metaKey)return;e.preventDefault();zoom(Math.exp(Math.max(-1,Math.min(1,-e.deltaY*.01))));},{passive:false});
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
  // Aliasing demos: match the hexagon readings of a 0.2 mm shift with a rotation, then move
  // both plates between the two. The hexagonal plate's readings hold while the three-blade plate's change.
  const hexReadings=p=>evaluatePose(model,{...rest,...p},-1).hexagon.delta_nH;
  const bladeReadings=p=>evaluatePose(model,{...rest,...p},-1).blade.delta_nH;
  const peak=a=>Math.max(...a.slice(0,6).map(Math.abs));
  for(const d of Object.values(demos)){
    if(d.kind==='alias'){
      const a=hexReadings({[d.lin]:.2}),b=hexReadings({[d.ang]:1});
      let ab=0,bb=0;for(let i=0;i<6;i++){ab+=a[i]*b[i];bb+=b[i]*b[i];}
      let angle=ab/bb,shift=.2;
      const limit=.95*model.ranges[axes.findIndex(x=>x.key===d.ang)][1];
      if(Math.abs(angle)>limit){shift*=limit/Math.abs(angle);angle=Math.sign(angle)*limit;}
      d.from={[d.lin]:shift};d.to={[d.ang]:angle};
      d.note=`${symbol[d.lin]} = ${formatted(shift,2)} mm and ${symbol[d.ang]} = ${formatted(angle,1)}° give the hexagonal plate the same readings, so it cannot tell them apart. The three-blade plate’s readings change.`;
    }else{
      d.from={rz:-2};d.to={rz:2};
      d.note=`From ${symbol.rz} = −2° to +2°, no coil under the hexagonal plate changes by more than ${formatted(peak(hexReadings({rz:2})),1)} nH, so the motion is blind. Under the three-blade plate the readings swing by ±${Math.round(peak(bladeReadings({rz:2})))} nH.`;
    }
  }
  const statusLine=root.querySelector('[data-demo-status]');
  const idle='Press one to move both plates back and forth and compare their readings.';
  statusLine.textContent=idle;
  const chips=[...root.querySelectorAll('[data-demo]')];
  let demo=null;
  function setChip(key,on){
    const chip=chips.find(c=>c.dataset.demo===key);
    chip.setAttribute('aria-pressed',on?'true':'false');
    chip.querySelector('path').setAttribute('d',on?'M2 1h3v10H2z M7 1h3v10H7z':'M2 1l9 5-9 5z');
  }
  function stopDemo(){
    if(!demo)return;
    cancelAnimationFrame(demo.raf);setChip(demo.key,false);demo=null;statusLine.textContent=idle;
  }
  function runDemo(key){
    const again=demo && demo.key===key;
    stopDemo();clearRing();
    if(again)return;
    const d=demos[key],start=performance.now(),current={key,raf:0};
    demo=current;setChip(key,true);statusLine.innerHTML=d.note;
    const step=now=>{
      if(demo!==current)return;
      const s=(1-Math.cos(2*Math.PI*(now-start)/5200))/2;
      Object.assign(pose,rest);
      for(const [k,v] of Object.entries(d.from))pose[k]+=v*(1-s);
      for(const [k,v] of Object.entries(d.to))pose[k]+=v*s;
      synchronizeInputs();schedule(true);
      current.raf=requestAnimationFrame(step);
    };
    current.raf=requestAnimationFrame(step);
  }
  chips.forEach(chip=>chip.addEventListener('click',()=>runDemo(chip.dataset.demo)));
  const signatures=root.querySelector('[data-signatures]');
  signatures.innerHTML=signatureMarkup(model);
  function clearRing(){signatures.querySelectorAll('.pv-ring[aria-pressed=true]').forEach(b=>b.setAttribute('aria-pressed','false'));}
  signatures.querySelectorAll('.pv-ring').forEach(button=>button.addEventListener('click',()=>{
    stopDemo();clearRing();
    Object.assign(pose,rest,signatureMotions[Number(button.dataset.motion)].pose);
    synchronizeInputs();schedule(true);
    signatures.querySelectorAll(`.pv-ring[data-motion="${button.dataset.motion}"]`).forEach(b=>b.setAttribute('aria-pressed','true'));
  }));
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stopDemo();});
  const ro=new ResizeObserver(()=>schedule());
  for(const s of scenes)ro.observe(s.canvas);
  synchronizeInputs();schedule(true);
}

const root=document.getElementById('pose-demo');
if(root){
  root.textContent='The 3D plate comparison loads as you scroll to it.';
  let started=false;
  const start=async()=>{
    if(started)return;
    started=true;
    root.textContent='Loading the 3D plate comparison…';
    try{install(root,await loadPoseModel());root.dataset.state='ready';}
    catch(error){console.error(error);root.textContent='The 3D model could not be loaded. Reload the page to try again.';}
  };
  if('IntersectionObserver' in window){
    const watch=new IntersectionObserver(entries=>{
      if(entries.some(e=>e.isIntersecting)){watch.disconnect();start();}
    },{rootMargin:'400px 0px'});
    watch.observe(root);
  }else start();
}
