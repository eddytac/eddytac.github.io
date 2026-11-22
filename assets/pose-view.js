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

// Common ceilings for the two matched translation/tilt sweeps, in A/m.
const pairCurrentCeiling = 25000;
const pairChangeCeiling = 5000;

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
  const name=`italic 600 ${size}px system-ui,sans-serif`, index=`600 ${(size*.82).toFixed(1)}px system-ui,sans-serif`;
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
  const radius=w<205?16:21;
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
    drawCoilLabel(ctx,i,x,y-radius*.49,radius<20?10.5:12);
    ctx.font='650 '+(radius<20?12:14)+'px system-ui,sans-serif';ctx.fillStyle='#111';
    ctx.fillText(signed(scene.delta[i]),x,y+radius*.28,diameter-4);
  }
}

function drawHexMotion(ctx,key,mapped,width,height) {
  // Schematic arrows use the same plate coordinates and projection as the model.
  // Keep their printed strokes and labels legible across screen sizes and zooms.
  const center=mapped(0,0,.32);
  const sx=mapped(1,0,.32),sy=mapped(0,1,.32);
  const pxPerMm=Math.max(Math.hypot(sx[0]-center[0],sx[1]-center[1]),
                         Math.hypot(sy[0]-center[0],sy[1]-center[1]));
  const reach=Math.min(7.7,.29*Math.min(width,height)/pxPerMm);
  const point=(x,y,z=0)=>mapped(x*reach,y*reach,.32+z*reach);
  const translation='#873b21',rotation='#343e77',halo='#fffdf7';
  ctx.save();
  function stroke(points,color,dash=[]) {
    trace(ctx,points);ctx.setLineDash(dash);
    ctx.strokeStyle=halo;ctx.lineWidth=4.7;ctx.stroke();
    ctx.strokeStyle=color;ctx.lineWidth=2.2;ctx.stroke();ctx.setLineDash([]);
  }
  function tip(end,prior,color) {
    const a=Math.atan2(end[1]-prior[1],end[0]-prior[0]);
    const wing=s=>[end[0]-8*Math.cos(a+s*.52),end[1]-8*Math.sin(a+s*.52)];
    stroke([wing(1),end,wing(-1)],color);
  }
  function label(p,text,color,sub='') {
    ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.font='bold italic 16px system-ui,sans-serif';
    const w=ctx.measureText(text).width;
    const x=Math.max(18,Math.min(width-18,p[0])),y=Math.max(12,Math.min(height-12,p[1]));
    ctx.lineWidth=4;ctx.strokeStyle=halo;ctx.fillStyle=color;
    ctx.strokeText(text,x-(sub?3:0),y);ctx.fillText(text,x-(sub?3:0),y);
    if(sub){
      ctx.font='bold italic 12px system-ui,sans-serif';
      ctx.strokeText(sub,x+w/2+1,y+5);ctx.fillText(sub,x+w/2+1,y+5);
    }
  }
  if(key==='tz'){
    // Opposing arrowheads follow the projected plate rim through the ±yaw sweep.
    const arc=Array.from({length:45},(_,i)=>{
      const a=(-50+i*220/44)*radians;
      return point(.85*Math.cos(a),.85*Math.sin(a));
    });
    stroke(arc,rotation);tip(arc[0],arc[2],rotation);tip(arc.at(-1),arc.at(-3),rotation);
    const mid=arc[22];
    label([mid[0],mid[1]-13],'θ',rotation,'z');
  }else{
    // In both demos the positive translation side moves downward for the paired tilt.
    const alongX=key==='xty';
    const local=(along,across,z=0)=>alongX?point(along,across,z):point(across,along,z);
    const sign=alongX?1:-1;
    const start=local(0,-sign*.46),end=local(.90,-sign*.46);
    const axisStart=local(0,-sign*.97),axisEnd=local(0,sign*.97);
    stroke([axisStart,axisEnd],rotation,[5,4]);
    if(Math.hypot(axisEnd[0]-axisStart[0],axisEnd[1]-axisStart[1])>8)tip(axisEnd,center,rotation);
    label([axisEnd[0],axisEnd[1]-12],alongX?'+θ':'−θ',rotation,alongX?'y':'x');
    stroke([start,end],translation);
    if(Math.hypot(end[0]-start[0],end[1]-start[1])>6)tip(end,start,translation);
    label(local(.55,-sign*.76),alongX?'+x':'+y',translation);
    // A rotation in the board plane has a signed vertical displacement on either side.
    // The +z/−z labels also express that sign in a top view, where z arrows are foreshortened.
    for(const side of [-1,1]){
      const base=local(side*.80,sign*.26),head=local(side*.80,sign*.26,-side*.36);
      const normalLabel=side<0?'+z':'−z';
      if(Math.hypot(head[0]-base[0],head[1]-base[1])>5){
        stroke([base,head],rotation);tip(head,base,rotation);
        label([head[0]+side*13,head[1]],normalLabel,rotation);
      }else{
        // Dot/cross gives the normal direction even when its arrow points into the screen.
        const topVisible=(sx[0]-center[0])*(sy[1]-center[1])-(sx[1]-center[1])*(sy[0]-center[0])<0;
        const outOfScreen=(side<0)===topVisible;
        label(head,(outOfScreen?'⊙ ':'⊗ ')+normalLabel,rotation);
      }
    }
  }
  ctx.restore();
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
  if(scene.key==='hexagon' && scene.motionKey)drawHexMotion(ctx,scene.motionKey,mapped,w,h);
  drawReadings(ctx,scene,project,w,h);
  const origin=project([0,0,0]),start=[w<200?18:25,w<200?26:34],ls=Math.min(18,Math.min(w,h)*.10);
  ctx.font='13px system-ui,sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';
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
#pose-demo .pv-input label{font-size:1rem;font-weight:640;display:flex;align-items:center;justify-content:space-between}
#pose-demo .pv-limits{display:flex;justify-content:space-between;font-size:.875rem;color:#56615a;line-height:1.25;font-variant-numeric:tabular-nums}
#pose-demo .pv-input output{font-size:1rem;color:#8b412c;font-variant-numeric:tabular-nums}
#pose-demo input[type=range]{display:block;min-width:0;width:100%;margin:4px 0 0;height:24px;accent-color:#a24c31;cursor:pointer}
#pose-demo button{font:inherit;cursor:pointer;color:var(--pv-ink)}
#pose-demo :is(button,input,canvas):focus-visible{outline:2px solid var(--pv-copper);outline-offset:2px}
#pose-demo .pv-toolbar{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:17px 0;border-block:1px solid var(--pv-border);padding:10px 0}
#pose-demo .pv-actions{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
#pose-demo .pv-toolbar button{background:transparent;border:1px solid #b7bdb2;border-radius:3px;padding:5px 9px;min-height:38px;font-size:.9375rem}
#pose-demo .pv-toolbar button[data-action=pose]{border-color:#25372c;background:#25372c;color:#fff;font-weight:650}
#pose-demo .pv-toolbar select{font:inherit;font-size:.9375rem;min-width:0;max-width:100%;min-height:38px;padding:4px 7px;border:1px solid #b7bdb2;background:#faf9f5;border-radius:3px;color:#202723}
#pose-demo .pv-toolbar label{font-size:.9375rem;min-width:0;max-width:100%;display:flex;align-items:center;gap:5px;margin-right:auto;cursor:pointer}
#pose-demo .pv-scenes{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:clamp(8px,2vw,22px)}
#pose-demo .pv-scene{margin:0;min-width:0}
#pose-demo .pv-title{margin:0;font-family:inherit;font-size:clamp(1rem,1.5vw,1.125rem);line-height:1.25;font-weight:650;letter-spacing:normal}
#pose-demo .pv-coil-difference{margin:.4rem 0;color:#25372c;font-size:1rem;font-variant-numeric:tabular-nums}
#pose-demo canvas{display:block;width:100%;height:auto;aspect-ratio:1.27;touch-action:none;cursor:grab;border-bottom:1px solid var(--pv-border)}
#pose-demo canvas:active{cursor:grabbing}
#pose-demo .pv-a11y{position:absolute;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
#pose-demo .pv-key{display:flex;flex-wrap:wrap;align-items:center;gap:5px 16px;margin:12px 0 0;color:#374038;font-size:.9375rem}
#pose-demo .pv-key span{display:inline-flex;align-items:center;gap:5px}
#pose-demo .pv-key b{display:inline-grid;place-items:center;width:18px;height:18px;border:1px solid #4c5750;border-radius:50%;color:#202723;font-size:14px;line-height:1}
#pose-demo .pv-legend{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:14px;font-size:.9375rem}
#pose-demo .pv-legend [data-minimum],#pose-demo .pv-legend [data-maximum]{white-space:nowrap}
#pose-demo .pv-scale{height:8px;width:clamp(75px,12vw,148px);background:linear-gradient(90deg,#ead3b6,#b5c4a3,#61a39b,#217688,#13496a,#102849);border-radius:2px}
#pose-demo .pv-note{font-size:.9375rem;color:#4d5951;margin:9px 0 0;line-height:1.45}
#pose-demo sub{font-size:.72em;line-height:0}
#pose-demo .pv-sym{font-size:1.0625rem}
#pose-demo .pv-alias{margin:.6rem 0 0;container-type:inline-size}
#pose-demo .pv-alias-title{margin:0 0 .4rem;font-size:1rem;font-weight:600;color:#25372c}
#pose-demo .pv-chips{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:5px}
#pose-demo .pv-chip{display:grid;justify-items:center;align-content:center;gap:2px;min-width:0;padding:6px 2px;border:1px solid #9aa39a;border-radius:5px;background:#f6f6ef;line-height:1.2}
#pose-demo .pv-chip-sym{font-size:1.125rem;font-weight:650;white-space:nowrap}
#pose-demo .pv-chip-ring{width:52px;height:52px;display:block}
#pose-demo .pv-chip-ring svg{width:100%;height:100%;display:block}
#pose-demo .pv-chip-action{display:inline-flex;align-items:center;gap:5px;font-size:.875rem;font-weight:600}
#pose-demo .pv-chip-action svg{width:10px;height:10px;fill:currentColor}
@container (max-width:248px){
 #pose-demo .pv-chips{grid-template-columns:1fr}
 #pose-demo .pv-chip{grid-template-columns:42px 1fr auto;align-items:center;gap:5px;padding:2px 7px}
 #pose-demo .pv-chip-ring{grid-column:1;grid-row:1;width:42px;height:42px}
 #pose-demo .pv-chip-sym{grid-column:2;grid-row:1;justify-self:start}
}
#pose-demo .pv-chip:hover{border-color:#25372c}
#pose-demo .pv-chip[data-selected=true]{background:#e7eee4;border-color:#34553f;box-shadow:inset 0 0 0 1px #34553f}
#pose-demo .pv-alias-status:empty{display:none}
#pose-demo .pv-alias-status{margin:.4rem 0 0;font-size:.9375rem;color:#4d5951;line-height:1.45}
#pose-demo .pv-sig{margin-top:28px;padding-top:18px;border-top:1px solid var(--pv-border)}
#pose-demo .pv-sig h3{margin:0;font-family:inherit;font-size:1.17rem;font-weight:650;letter-spacing:normal}
#pose-demo .pv-sig-lede{margin:4px 0 14px;font-size:.9375rem;color:#4d5951;max-width:84ch;line-height:1.45}
#pose-demo .pv-sig{--ring:76px;--mark:1.6em}
#pose-demo .pv-sig-groups{display:flex;flex-wrap:wrap;align-items:start;gap:16px 24px}
#pose-demo .pv-sig-grid{display:grid;align-items:center;gap:3px 4px;grid-template-rows:auto var(--ring) 1rem var(--ring);grid-template-columns:max-content var(--ring) var(--mark) var(--ring)}
#pose-demo .pv-sig-head{text-align:center;font-size:1.0625rem;line-height:1.2;padding-bottom:3px}
#pose-demo .pv-sig-head small{display:block;font-size:.875rem;color:#56615a}
#pose-demo .pv-sig-plate{font-size:.9375rem;font-weight:650;padding-right:8px;line-height:1.2}
#pose-demo .pv-ring{display:block;width:var(--ring);height:var(--ring);margin:auto;padding:2px;border:1px solid transparent;border-radius:8px;background:transparent}
#pose-demo .pv-ring:hover{border-color:#c9cdc4;background:#fff}
#pose-demo .pv-ring[aria-pressed=true]{border-color:#25372c;background:#fff}
#pose-demo .pv-ring svg{display:block;width:100%;height:auto}
#pose-demo :is(.pv-ring,.pv-chip-ring) svg circle{stroke:#262b28;stroke-width:.45}
#pose-demo :is(.pv-ring,.pv-chip-ring) svg .pv-ring-line{fill:none;stroke:#b4b4b4;stroke-width:.8}
#pose-demo :is(.pv-ring,.pv-chip-ring) svg text{font:600 6.6px system-ui,sans-serif;fill:#333;text-anchor:middle;dominant-baseline:central}
#pose-demo .pv-sig-mark{text-align:center;font-size:1.1rem;font-weight:650;color:#25372c;white-space:nowrap}
#pose-demo .pv-sig-blind{color:#56615a;font-size:.875rem;text-align:center}
#pose-demo .pv-sig-mark[data-relation=distinct]{color:#8a948c;font-weight:500}
@media(min-width:830px){
 #pose-demo .pv-sig-grid+.pv-sig-grid{grid-template-columns:0 var(--ring) var(--mark) var(--ring)}
 #pose-demo .pv-sig-grid+.pv-sig-grid .pv-sig-plate{display:none}
}
@media(max-width:829px){
 #pose-demo .pv-sig-groups{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,260px),1fr));gap:16px}
 #pose-demo .pv-sig{--ring:clamp(58px,12vw,72px);--mark:1.5em}
 #pose-demo .pv-sig-grid{grid-template-columns:minmax(76px,max-content) var(--ring) var(--mark) var(--ring)}
}
@media(max-width:700px){
 #pose-demo .pv-inputs{grid-template-columns:repeat(2,minmax(0,1fr));gap:10px 16px}
 #pose-demo .pv-scenes{gap:10px}
 #pose-demo .pv-title{min-height:2.5em}
 #pose-demo .pv-legend strong{flex-basis:100%}
 #pose-demo canvas{aspect-ratio:.99;min-height:185px}
}
@media(max-width:480px){
 #pose-demo .pv-scenes{grid-template-columns:1fr;gap:16px}
 #pose-demo .pv-title{min-height:0}
 #pose-demo canvas{aspect-ratio:1.55;min-height:195px}
}

</style>`;

function markup(limits) {
  const endpoint=(value,unit)=>String(value).replace('-','−')+(unit==='mm'?' mm':'°');
  const inputs=limits.map(a=>`<div class="pv-input"><label for="pv-${a.key}"><span class="pv-sym">${a.key==='z'?a.label+' gap':a.label}</span><output for="pv-${a.key}" data-value="${a.key}"></output></label>
    <input type="range" id="pv-${a.key}" min="${a.min}" max="${a.max}" step="${a.step}" value="${rest[a.key]}">
    <div class="pv-limits" aria-hidden="true"><span>${endpoint(a.min,a.unit)}</span><span>${endpoint(a.max,a.unit)}</span></div></div>`).join('');
  const chips=Object.entries(demos).map(([key,d])=>`<button type="button" class="pv-chip" data-demo="${key}" data-kind="${d.kind}" aria-pressed="false">
    <span class="pv-chip-sym">${d.label}</span><span class="pv-chip-ring" aria-hidden="true"></span>
    <span class="pv-chip-action"><svg viewBox="0 0 12 12" aria-hidden="true" focusable="false"><path d="M2 1l9 5-9 5z"/></svg>${d.tag}</span></button>`).join('');
  const hexControls=`<div class="pv-alias" role="group" aria-labelledby="pv-alias-title">
    <p class="pv-alias-title" id="pv-alias-title">Outer-coil response near rest</p>
    <div class="pv-chips">${chips}</div>
    <p class="pv-alias-status" data-demo-status aria-live="polite" hidden></p></div>`;
  const figures=shapes.map(shape=>`<figure class="pv-scene" data-shape="${shape.key}">
    <h3 class="pv-title">${shape.name}</h3>
    <canvas role="img" tabindex="0" aria-label="${shape.name} and coil array. Drag to orbit or use the arrow keys. Use plus or minus to zoom." aria-describedby="pv-readings-${shape.key}"></canvas>
    <p class="pv-coil-difference" data-coil-difference hidden>Coil difference <strong></strong> nH RMS · c₁–c₆</p>
    <div class="pv-a11y" id="pv-readings-${shape.key}">Coil inductance changes in nanohenries.
      ${Array.from({length:7},(_,i)=>`<span>Coil ${i+1}, <span data-reading>0</span>. </span>`).join('')}
    </div>
    ${shape.key==='hexagon'?hexControls:''}
  </figure>`).join('');
  return style+`<div class="pv-inputs">${inputs}</div>
    <div class="pv-toolbar"><label>Show <select data-field><option value="current">Eddy current |K|</option><option value="pair" hidden disabled>Current change from first pose |ΔK|</option><option value="change">Change from rest Δ|K|</option><option value="bare">Conductive plate only</option></select></label>
      <div class="pv-actions"><button type="button" data-action="pose">Reset pose</button><button type="button" data-action="view">Reset view</button>
      <button type="button" data-action="out" aria-label="Zoom out">−</button><button type="button" data-action="in" aria-label="Zoom in">+</button></div>
    </div>
    <div class="pv-scenes">${figures}</div>
    <p class="pv-key"><strong>Individual coil Δ<i>L</i> (nH) from rest at 1.5 mm</strong><span><b aria-hidden="true" style="background:${beadColors.negative}">−</b>Decrease</span><span><b aria-hidden="true" style="background:${beadColors.positive}">+</b>Increase</span><span><b aria-hidden="true" style="background:${beadColors.neutral}">0</b>Under 1 nH in magnitude</span></p>
    <div class="pv-legend"><strong data-field-name>Eddy current |K|</strong><span data-minimum>0</span><span class="pv-scale" aria-hidden="true"></span><span data-maximum></span></div>
    <p class="pv-note" data-excitation></p>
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
  const grids=[[0,1],[2,3],[4,5]].map(([a,b])=>{
    let cells=[a,b].map((k,j)=>`<div class="pv-sig-head" style="grid-area:1/${2+2*j}">${signatureMotions[k].label}<small>${signatureMotions[k].amount}</small></div>`).join('');
    plates.forEach(([key,name],p)=>{
      const row=2+2*p;
      cells+=`<div class="pv-sig-plate" style="grid-area:${row}/1">${name}</div>`;
      [a,b].forEach((k,j)=>{
        const m=signatureMotions[k],delta=results[k][key].delta_nH;
        const said=delta.map((v,i)=>`c${i+1} ${signed(v)}`).join(', ');
        cells+=`<button type="button" class="pv-ring" data-motion="${k}" style="grid-area:${row}/${2+2*j}" aria-pressed="false" title="${name}, ${m.text} ${m.amount}: ${said} nH" aria-label="Set the pose to ${m.text} ${m.amount}. ${name} plate readings in nanohenries: ${said}.">${ringSvg(delta,model.coils)}</button>`;
        if(k===5 && delta.slice(0,6).every(v=>wholeNH(v)===0)){
          cells+=`<div class="pv-sig-blind" style="grid-area:${row+1}/4">Blind</div>`;
        }
      });
      if(a<4){
        const r=relation(results[a][key].delta_nH,results[b][key].delta_nH);
        cells+=`<div class="pv-sig-mark" data-relation="${r}" style="grid-area:${row}/3" aria-label="${note[r]||'distinct'}">${mark[r]}</div>`;
      }
    });
    return `<div class="pv-sig-grid">${cells}</div>`;
  }).join('');
  return `<h3 id="pv-sig-title">Coil signatures for six motions</h3>
    <p class="pv-sig-lede">Outer coils ${coilName(0)}–${coilName(5)}, center ${coilName(6)}. Matching (=), opposite (=−) or distinct (≠) outer-coil signatures.</p>
    <div class="pv-sig-groups">${grids}</div>`;
}

function install(root,model) {
  const limits=axes.map((axis,i)=>({...axis,min:model.ranges[i][0],max:model.ranges[i][1]}));
  root.innerHTML=markup(limits);
  const pose={...rest},camera={...initialCamera};
  let mode="current",pending=0,dirty=true,restFields,comparison=null;
  const fieldSelect=root.querySelector('[data-field]');
  const pairOption=fieldSelect.querySelector('[value="pair"]');
  const controls=limits.map(a=>({...a,input:root.querySelector('#pv-'+a.key),value:root.querySelector(`[data-value="${a.key}"]`)}));
  const spirals=model.coils.map(([x,y])=>coilPoints(x,y));
  const scenes=shapes.map(({key})=>{
    const el=root.querySelector(`[data-shape="${key}"]`);
    return {key,el,canvas:el.querySelector('canvas'),readings:[...el.querySelectorAll('[data-reading]')],difference:el.querySelector('[data-coil-difference]'),outline:model.plates[key].outline,
      boardTop:ringPoints(12.1,0),boardLow:ringPoints(12.1,-.8),coils:spirals,centers:model.coils,texture:null};
  });
  const peakLabel=root.querySelector('[data-maximum]'),excitation=root.querySelector('[data-excitation]');
  function frame(){
    pending=0;
    if(dirty){
      const results=evaluatePose(model,pose,mode==='bare'?-1:'ring');
      const change=mode==='change';
      const pairField=mode==='pair';
      if(change && !restFields){
        const atRest=axes.every(({key})=>pose[key]===rest[key]);
        const ref=atRest?results:evaluatePose(model,rest,'ring');
        restFields=Object.fromEntries(shapes.map(({key})=>[key,ref[key].currents.map(p=>Math.hypot(p[2],p[3]))]));
      }
      let maxColor=0;
      for(const scene of scenes){
        const first=comparison?.fields[scene.key];
        scene.values=results[scene.key].currents.map((p,k)=>{
          if(pairField){
            const a=first.currents[k];
            return Math.hypot(p[2]-a[2],p[3]-a[3]);
          }
          const magnitude=Math.hypot(p[2],p[3]);
          const value=change?magnitude-restFields[scene.key][k]:magnitude;
          maxColor=Math.max(maxColor,Math.abs(value));return value;
        });
      }
      if(comparison)maxColor=mode==='current'?pairCurrentCeiling:pairChangeCeiling;
      for(const scene of scenes){
        const r=results[scene.key];
        const first=comparison?.fields[scene.key];
        const stream=r.streamfunction;
        if(pairField){
          // Each evaluation owns its grid. In plate coordinates, Δψ traces the vector difference ΔK.
          const base=first.streamfunction.values;
          for(let i=0;i<stream.values.length;i++)stream.values[i]-=base[i];
        }
        scene.delta=r.delta_nH;
        scene.texture=mode==='bare'?null:currentTexture(r.currents,stream,scene.outline,model.fieldStep_mm,scene.values,maxColor,change);
        scene.readings.forEach((reading,i)=>{reading.textContent=signed(r.delta_nH[i]);});
        scene.difference.hidden=!first;
        if(first){
          const squared=r.delta_nH.slice(0,6).reduce((sum,v,i)=>sum+(v-first.delta_nH[i])**2,0);
          scene.difference.querySelector('strong').textContent=formatted(Math.sqrt(squared/6),1);
        }
      }
      root.querySelector('.pv-legend').style.display=mode==='bare'?'none':'flex';
      root.querySelector('[data-field-name]').textContent=pairField?'Current change |ΔK|':change?'Change from rest Δ|K|':'Eddy current |K|';
      root.querySelector('.pv-scale').style.background=change ? (maxColor?'linear-gradient(90deg,'+changeStops.join(',')+')':'#fff') : '';
      root.querySelector('[data-minimum]').textContent=change && maxColor?'−'+formatted(maxColor/1000,2):'0';
      peakLabel.textContent=(change && maxColor?'+':'')+formatted(maxColor/1000,2)+' kA/m';
      const levels=`Contours ${contourInterval.toFixed(1)} A apart`;
      const scaleNote=change?'Red = stronger, blue = weaker · symmetric log scale, linear within ±0.05 kA/m.':
        pairField?`${levels} in the change from the first pose, at matching points on each plate.`:`${levels}.`;
      excitation.hidden=mode==='bare';
      if(!excitation.hidden)excitation.innerHTML=`${coilName(0)}–${coilName(5)} driven in phase at 1 A each. ${scaleNote}`;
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
    leaveDemo();clearRing();
    pose[c.key]=Number(c.input.value);
    synchronizeInputs();schedule(true);
  });
  function zoom(factor){camera.zoom=Math.max(.65,Math.min(2.5,camera.zoom*factor));schedule();}
  function orbit(dx,dy){camera.azimuth+=dx;camera.elevation=Math.max(-Math.PI/2,Math.min(Math.PI/2,camera.elevation+dy));schedule();}
  fieldSelect.addEventListener('change',e=>{mode=e.target.value;schedule(true);});
  root.querySelector('[data-action=pose]').addEventListener('click',()=>{leaveDemo();clearRing();Object.assign(pose,rest);synchronizeInputs();schedule(true);});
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
  for(const [key,d] of Object.entries(demos)){
    if(d.kind==='alias'){
      const a=hexReadings({[d.lin]:.2}),b=hexReadings({[d.ang]:1});
      let ab=0,bb=0;for(let i=0;i<6;i++){ab+=a[i]*b[i];bb+=b[i]*b[i];}
      let angle=ab/bb,shift=.2;
      const limit=.95*model.ranges[axes.findIndex(x=>x.key===d.ang)][1];
      if(Math.abs(angle)>limit){shift*=limit/Math.abs(angle);angle=Math.sign(angle)*limit;}
      d.from={[d.lin]:shift};d.to={[d.ang]:angle};
      d.note=`First pose ${symbol[d.lin]} = ${formatted(shift,2)} mm · second pose ${symbol[d.ang]} = ${formatted(angle,2)}°. Coil differences are relative to the first pose.`;
    }else{
      d.from={rz:-2};d.to={rz:2};
      d.note=`Yaw ±2° · peak coil change at +2° from rest is ${formatted(peak(hexReadings({rz:2})),1)} nH for the hexagon and ${formatted(peak(bladeReadings({rz:2})),1)} nH for the three-blade plate.`;
    }
    const signs=hexReadings(d.kind==='alias'?d.from:d.to);
    root.querySelector(`[data-demo="${key}"] .pv-chip-ring`).innerHTML=ringSvg(signs,model.coils.slice(0,6));
  }
  const statusLine=root.querySelector('[data-demo-status]');
  statusLine.hidden=true;
  const chips=[...root.querySelectorAll('[data-demo]')];
  const hexScene=scenes.find(scene=>scene.key==='hexagon');
  let demo=null;
  function setChip(key,on){
    const chip=chips.find(c=>c.dataset.demo===key);
    chip.setAttribute('aria-pressed',on?'true':'false');
    chip.querySelector('.pv-chip-action path').setAttribute('d',on?'M2 1h3v10H2z M7 1h3v10H7z':'M2 1l9 5-9 5z');
  }
  function stopDemo(){
    if(!demo)return;
    cancelAnimationFrame(demo.raf);setChip(demo.key,false);demo=null;
  }
  function leaveDemo(){
    stopDemo();
    if(hexScene.motionKey){
      const selected=chips.find(chip=>chip.dataset.demo===hexScene.motionKey);
      delete selected.dataset.selected;
      selected.removeAttribute('aria-current');
      hexScene.motionKey=null;
    }
    if(comparison && mode==='pair')fieldSelect.value=mode=comparison.previousMode;
    comparison=null;
    pairOption.hidden=pairOption.disabled=true;
    statusLine.hidden=true;
  }
  function runDemo(key){
    if(demo?.key===key){stopDemo();return;}
    leaveDemo();clearRing();
    const d=demos[key],start=performance.now(),current={key,raf:0};
    if(d.kind==='alias'){
      comparison={fields:evaluatePose(model,{...rest,...d.from},'ring'),previousMode:mode};
      pairOption.hidden=pairOption.disabled=false;
      fieldSelect.value=mode='pair';
    }
    hexScene.motionKey=key;
    const selected=chips.find(chip=>chip.dataset.demo===key);
    selected.dataset.selected='true';
    selected.setAttribute('aria-current','true');
    demo=current;setChip(key,true);statusLine.hidden=false;statusLine.innerHTML=d.note;
    const step=now=>{
      if(demo!==current)return;
      const s=(1-Math.cos(2*Math.PI*(now-start)/5200))/2;
      Object.assign(pose,rest);
      for(const [k,v] of Object.entries(d.from))pose[k]+=v*(1-s);
      for(const [k,v] of Object.entries(d.to))pose[k]+=v*s;
      synchronizeInputs();schedule(true);
      current.raf=requestAnimationFrame(step);
    };
    step(start);
  }
  chips.forEach(chip=>chip.addEventListener('click',()=>runDemo(chip.dataset.demo)));
  const signatures=root.querySelector('[data-signatures]');
  signatures.innerHTML=signatureMarkup(model);
  function clearRing(){signatures.querySelectorAll('.pv-ring[aria-pressed=true]').forEach(b=>b.setAttribute('aria-pressed','false'));}
  signatures.querySelectorAll('.pv-ring').forEach(button=>button.addEventListener('click',()=>{
    leaveDemo();clearRing();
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
