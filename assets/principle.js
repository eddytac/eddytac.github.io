// Interactive finite-plate comparison. Both bodies move rigidly over fixed coils.
// Each grid uses its own rest pose, L(x,z) - L(0,1.5 mm), in nanohenries.
const SVG_WIDTH = 300;
const COIL_X = 149;
const COIL_Y = 109;
const SCALE_X = 11.3;
const SCALE_Z = 25;
const PLATE_DEPTH_X = 16;
const PLATE_DEPTH_Y = 28;

function number(value, digits = 1, signed = false) {
  const magnitude = Math.abs(value).toFixed(digits);
  const sign = Number(magnitude) && value < 0 ? "−" : signed && Number(magnitude) ? "+" : "";
  return sign + magnitude;
}

function coilWinding() {
  const points = [];
  // Fewer drawn turns keep the schematic readable on phones. The modeled
  // coil has 11 turns per layer, with a 2.85-mm outer copper radius.
  for (let i = 0; i <= 360; i++) {
    const fraction = i / 360;
    const angle = fraction * 5 * 2 * Math.PI;
    const r = 0.8 + fraction * (2.85 - 0.8);
    const y = r * Math.sin(angle);
    points.push(`${(COIL_X + SCALE_X * r * Math.cos(angle) + y * PLATE_DEPTH_X / 4.5).toFixed(2)},${(COIL_Y + y * PLATE_DEPTH_Y / 4.5).toFixed(2)}`);
  }
  return points.join(" ");
}

function schematic(kind, winding) {
  const isEdge = kind === "edge";
  const left = isEdge ? 0 : -6.3 * SCALE_X;
  const right = 6.3 * SCALE_X;
  const a = left - PLATE_DEPTH_X, b = right - PLATE_DEPTH_X;
  const c = right + PLATE_DEPTH_X, d = left + PLATE_DEPTH_X;
  return `<svg class="ep-drawing" viewBox="0 0 ${SVG_WIDTH} 151" role="img" aria-label="${isEdge ? "Conductive plate edge initially above the center of a fixed coil" : "Conductive plate initially covering the entire fixed coil"}">
    <defs><linearGradient id="ep-metal-${kind}" x1="0" y1="1" x2="1" y2="0"><stop stop-color="#ca805e"/><stop offset=".5" stop-color="#e4b494"/><stop offset="1" stop-color="#c97c56"/></linearGradient></defs>
    <g transform="translate(${COIL_X} ${COIL_Y}) matrix(${SCALE_X} 0 ${PLATE_DEPTH_X/4.5} ${PLATE_DEPTH_Y/4.5} 0 0)">
      <circle cy=".56" r="3.5" fill="#bec3b9" stroke="#788476" stroke-width=".07"/>
      <circle r="3.5" fill="#e2e5dc" stroke="#97a08e" stroke-width=".08"/>
    </g>
    <polyline points="${winding}" fill="none" stroke="#8c6532" stroke-width="1.6" stroke-linecap="round"/>
    <g data-plate stroke-linejoin="round">
      <path d="M${a},-28 H${b} L${c},28 H${d} Z" fill="url(#ep-metal-${kind})" fill-opacity=".83" stroke="#88492f" stroke-width="1.25"/>
      <path d="M${d},28 H${c} v3.7 H${d} Z" fill="#ad6648" stroke="#88492f" stroke-width="1"/>
      <path d="M${a},-28 L${d},28 v3.7 L${a},-24.3 Z" fill="#a66042" stroke="#88492f" stroke-width="1"/>
      <path d="M${b-13},-21 h9 m-7,3 h5 M${d+7},22 h9" fill="none" stroke="#9b5e43" stroke-width=".85"/>
      ${isEdge ? `<path d="M${a},-25 L${d},31" fill="none" stroke="#713821" stroke-width="2.6"/><circle cx="0" cy="3" r="2.4" fill="#713821" stroke="#fff" stroke-width=".8"/>` : ""}
    </g>
    <path data-center-guide fill="none" stroke="#3b4c44" stroke-width="1" stroke-dasharray="2 2"/>
    <circle cx="${COIL_X}" cy="${COIL_Y}" r="2.6" fill="#27362e" stroke="#f7f6f2" stroke-width="1"/>
    <path d="M${COIL_X-2},${COIL_Y+3} l-15,25 h-12" fill="none" stroke="#68766c" stroke-width=".9"/>
    <text x="${COIL_X-33}" y="${COIL_Y+32}" text-anchor="end">Coil</text>
    ${isEdge ? '<path data-edge-leader fill="none" stroke="#713821" stroke-width="1"/><text x="28" y="25" fill="#713821">Sensing edge</text>' : ""}
  </svg>`;
}

function chart(label) {
  return `<div class="ep-chart">
    <div class="ep-chart-title">${label}</div>
    <svg viewBox="0 0 276 112" role="img" aria-label="${label}, simulated inductance change in nanohenries">
      <g data-guides></g>
      <polyline data-curve fill="none" stroke="currentColor" stroke-width="2.5" stroke-linejoin="round"/>
      <line data-cursor y2="83" stroke="#828984" stroke-dasharray="3 3"/>
      <circle data-dot r="4" fill="currentColor" stroke="#f7f6f2" stroke-width="1.6"/>
    </svg>
  </div>`;
}

function configuration(kind, heading, winding) {
  return `<div class="ep-config ep-${kind}" data-config="${kind}">
    <h3>${heading}</h3>
    ${schematic(kind, winding)}
    <div class="ep-reading"><span>ΔL</span> <strong data-reading>0.0 nH</strong></div>
    ${chart("Gap (mm)")}${chart("Lateral travel (mm)")}
  </div>`;
}

function control(id, label, value, min, max) {
  return `<div class="ep-control">
    <div class="ep-control-head"><label for="ep-${id}">${label}</label><span data-value="${id}"></span></div>
    <div class="ep-control-body">
      <button type="button" data-play="${id}" aria-label="Play ${label.toLowerCase()} motion" title="Play ${label.toLowerCase()} motion">
        <svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2 1l9 5-9 5z"/></svg>
      </button>
      <input id="ep-${id}" type="range" min="${min}" max="${max}" step=".01" value="${value}">
    </div>
  </div>`;
}

function interval(axis, value) {
  const last = axis.length - 1;
  const index = Math.min(last - 1, Math.max(0,
    Math.floor((value - axis[0]) / (axis[last] - axis[0]) * last)));
  return [index, (value - axis[index]) / (axis[index + 1] - axis[index])];
}

function interpolate(a, b, t) {
  return a + (b - a) * t;
}

function slices(grid, xi, zi) {
  const [i, tx] = xi, [j, tz] = zi;
  const lateral = grid[j].map((v, k) => interpolate(v, grid[j + 1][k], tz));
  const gap = grid.map(row => interpolate(row[i], row[i + 1], tx));
  return {lateral, gap, value:interpolate(lateral[i], lateral[i + 1], tx)};
}

function limits(a, b) {
  // Both configurations share each plot's scale. Include the rest baseline
  // so a small finite-plate effect is never inflated into a large response.
  const min = Math.min(0, ...a, ...b);
  const max = Math.max(0, ...a, ...b);
  const span = Math.max(100, max - min);
  const target = span / 4;
  const magnitude = 10 ** Math.floor(Math.log10(target));
  const step = [1,2,2.5,5,10].find(n => n * magnitude >= target) * magnitude;
  return [Math.floor(min / step) * step, Math.ceil(max / step) * step || (min === 0 ? step : 0)];
}

function tickLabel(value) {
  return Math.abs(value) < 1000 ? number(value,0) : number(value / 1000, Number.isInteger(value/1000) ? 0 : 1) + "k";
}

function drawChart(svg, axis, values, position, value, domain, isGap) {
  const [lo, hi] = domain;
  const xMin = axis[0], xMax = axis[axis.length - 1];
  const px = x => 50 + (x-xMin)/(xMax-xMin)*213;
  const py = y => 8 + (hi-y)/(hi-lo)*75;
  const gridKey = domain.join(",") + (isGap ? "z" : "x");
  if (svg.dataset.grid !== gridKey) {
    const yTicks = [lo,hi];
    if (lo<0 && hi>0 && Math.min(py(0)-8,83-py(0))>14) yTicks.push(0);
    const xTicks = isGap ? [xMin,xMax] : [xMin,0,xMax];
    svg.querySelector("[data-guides]").innerHTML = yTicks.map(y =>
      `<line x1="50" x2="263" y1="${py(y)}" y2="${py(y)}" stroke="${y === 0 ? "#929890" : "#d1d4cb"}" stroke-dasharray="${y === 0 ? "3 3" : "none"}"/><text class="ep-ytick" x="48" y="${py(y)+5}" text-anchor="end">${tickLabel(y)}</text>`
    ).join("") + xTicks.map(x => `<text x="${px(x)}" y="105" text-anchor="middle">${number(x,isGap ? 1 : 0)}</text>`).join("");
    svg.dataset.grid = gridKey;
  }
  svg.querySelector("[data-curve]").setAttribute("points", axis.map((x,i)=>`${px(x)},${py(values[i])}`).join(" "));
  const cursor = svg.querySelector("[data-cursor]");
  cursor.setAttribute("x1",px(position)); cursor.setAttribute("x2",px(position)); cursor.setAttribute("y1",py(value));
  const dot = svg.querySelector("[data-dot]");
  dot.setAttribute("cx",px(position)); dot.setAttribute("cy",py(value));
}

const styles = `<style>
  #principle-demo{--ep-ink:#191d20;--ep-copper:#a1482d;--ep-green:#446356;--ep-rule:#d2d4ca;color:var(--ep-ink);font-family:inherit}
  #principle-demo *{box-sizing:border-box}
  #principle-demo .ep-pair{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:clamp(12px,3vw,42px)}
  #principle-demo .ep-controls{row-gap:8px;padding-bottom:clamp(15px,2vw,24px);margin-bottom:clamp(15px,2vw,23px);border-bottom:1px solid var(--ep-rule)}
  #principle-demo .ep-control-head{display:flex;align-items:baseline;justify-content:space-between;gap:6px;font-size:.94rem;font-weight:600}
  #principle-demo [data-value]{font-size:.86rem;font-variant-numeric:tabular-nums;white-space:nowrap;color:var(--ep-copper)}
  #principle-demo .ep-control-body{display:flex;gap:10px;align-items:center;margin-top:7px}
  #principle-demo input{display:block;min-width:0;flex:1;height:28px;margin:0;accent-color:var(--ep-copper);cursor:pointer}
  #principle-demo button{display:grid;place-items:center;flex:none;width:33px;height:32px;padding:0;border:0;border-radius:4px;background:var(--ep-ink);color:white;cursor:pointer}
  #principle-demo button:hover{background:#424946}
  #principle-demo .ep-reset{grid-column:1/-1;justify-self:end;width:auto;padding:0 12px;background:transparent;color:var(--ep-ink);border:1px solid var(--ep-rule);font-size:.85rem}
  #principle-demo .ep-reset:hover{background:#f0f0ea}
  #principle-demo button svg{width:12px;height:12px;fill:currentColor}
  #principle-demo button:focus-visible,#principle-demo input:focus-visible{outline:2px solid var(--ep-copper);outline-offset:2px}
  #principle-demo .ep-config{min-width:0;--ep-line:var(--ep-green)}
  #principle-demo .ep-edge{--ep-line:var(--ep-copper)}
  #principle-demo .ep-config h3{border:0;padding:0;margin:0;letter-spacing:normal;font:inherit;font-weight:650;font-size:clamp(.95rem,1.5vw,1.15rem);color:var(--ep-ink)}
  #principle-demo .ep-drawing,#principle-demo .ep-chart svg{display:block;width:100%;height:auto}
  #principle-demo .ep-drawing text,#principle-demo .ep-chart text{font:12px system-ui,sans-serif;fill:#4d5550}
  #principle-demo .ep-reading{display:flex;justify-content:space-between;align-items:baseline;border-block:1px solid var(--ep-rule);padding:8px 0;color:var(--ep-line);font-size:.94rem;font-variant-numeric:tabular-nums}
  #principle-demo .ep-reading strong{font-weight:650}
  #principle-demo .ep-chart{margin-top:14px;color:var(--ep-line)}
  #principle-demo .ep-chart-title{font-size:.86rem;font-weight:600;color:var(--ep-ink)}
  #principle-demo .ep-note{margin:14px 0 0;color:#515952;font-size:.82rem;line-height:1.5}
  @media(max-width:680px){
    #principle-demo{padding-inline:clamp(6px,1.6vw,12px)}
    #principle-demo .ep-pair{gap:clamp(8px,2vw,13px)}
    #principle-demo .ep-control-head{display:grid;gap:2px;font-size:.86rem}
    #principle-demo .ep-control-body{gap:4px;margin-top:3px}
    #principle-demo .ep-control-body button{width:27px;height:29px}
    #principle-demo .ep-config h3{font-size:clamp(12px,3.2vw,16px)}
    #principle-demo .ep-drawing text{font-size:clamp(18px,5vw,22px)}
    #principle-demo .ep-chart text{font-size:clamp(18px,5.5vw,24px)}
    #principle-demo .ep-chart text.ep-ytick{font-size:clamp(16px,4.3vw,20px)}
    #principle-demo .ep-chart{margin-top:10px}
    #principle-demo .ep-reading,#principle-demo .ep-chart-title{font-size:clamp(12px,3.2vw,15px)}
  }
</style>`;

function mount(root, data) {
  const {x_mm:xAxis, z_mm:zAxis, full_nH:fullGrid, edge_nH:edgeGrid} = data;
  const winding = coilWinding();
  root.innerHTML = styles + `<div class="ep-controls ep-pair">
    ${control("gap","Vertical gap",1.5,zAxis[0],zAxis.at(-1))}
    ${control("lateral","Lateral travel",0,xAxis[0],xAxis.at(-1))}
    <button type="button" class="ep-reset">Reset position</button>
    </div><div class="ep-pair">
    ${configuration("full","Full coverage at rest",winding)}
    ${configuration("edge","Edge over coil at rest",winding)}</div>
    <p class="ep-note">Each graph shows the simulated change in inductance (ΔL, in nH) from the rest position, with a 1.5 mm gap and zero lateral travel. Each curve holds the other slider at its selected value.</p>`;
  const qs = selector => root.querySelector(selector);
  const positions = {gap:1.5,lateral:0};
  const controls = {};
  const panels = [...root.querySelectorAll("[data-config]")].map(el => ({
    el, plate:el.querySelector("[data-plate]"), center:el.querySelector("[data-center-guide]"),
    leader:el.querySelector("[data-edge-leader]"), readout:el.querySelector("[data-reading]"),
    charts:[...el.querySelectorAll(".ep-chart svg")],
  }));

  function draw() {
    const x = positions.lateral, z = positions.gap;
    const xi = interval(xAxis,x), zi = interval(zAxis,z);
    const responses = [slices(fullGrid,xi,zi), slices(edgeGrid,xi,zi)];
    const gapDomain = limits(responses[0].gap,responses[1].gap);
    const lateralDomain = limits(responses[0].lateral,responses[1].lateral);
    const dx = COIL_X + SCALE_X*x;
    const dy = COIL_Y - SCALE_Z*z - 3.7;
    panels.forEach(({plate,center,leader,readout,charts},i) => {
      const {gap,lateral,value} = responses[i];
      plate.setAttribute("transform",`translate(${dx},${dy})`);
      center.setAttribute("d",`M${COIL_X},${dy+3.7} V${COIL_Y}`);
      if (leader) leader.setAttribute("d",`M72,29 L${dx-8},${dy-11}`);
      readout.textContent = number(value,1,true) + " nH";
      drawChart(charts[0],zAxis,gap,z,value,gapDomain,true);
      drawChart(charts[1],xAxis,lateral,x,value,lateralDomain,false);
    });
    for (const [id,control] of Object.entries(controls)) {
      const value = number(positions[id],2,id==="lateral") + " mm";
      control.input.value = positions[id];
      control.input.setAttribute("aria-valuetext",value);
      control.value.textContent = value;
    }
  }

  let frame = 0;
  let lastTime;
  function toggle(control, playing) {
    control.playing = playing;
    const label = (playing ? "Pause " : "Play ") + control.label + " motion";
    control.button.setAttribute("aria-label",label);
    control.button.title = label;
    control.button.querySelector("path").setAttribute("d",playing ? "M2 1h3v10H2z M7 1h3v10H7z" : "M2 1l9 5-9 5z");
  }
  function advance(time) {
    const elapsed = lastTime === undefined ? 0 : time-lastTime;
    lastTime = time;
    for (const [id,c] of Object.entries(controls)) if (c.playing) {
      c.phase += elapsed*2*Math.PI/9000;
      positions[id] = (c.max+c.min)/2 + (c.max-c.min)/2*Math.sin(c.phase);
    }
    draw();
    if (Object.values(controls).some(c=>c.playing)) frame=requestAnimationFrame(advance);
    else {frame=0;lastTime=undefined;}
  }
  for (const id of ["gap","lateral"]) {
    const input = qs("#ep-"+id);
    const c = {input, value:qs(`[data-value="${id}"]`), button:qs(`[data-play="${id}"]`),
      min:Number(input.min),max:Number(input.max),label:input.labels[0].textContent.toLowerCase(),playing:false};
    controls[id]=c;
    input.addEventListener("input",()=>{
      toggle(c,false);
      positions[id]=Number(input.value);
      draw();
    });
    c.button.addEventListener("click",()=>{
      if (!c.playing) c.phase=Math.asin(Math.max(-1,Math.min(1,(2*positions[id]-c.min-c.max)/(c.max-c.min))));
      toggle(c,!c.playing);
      if (!frame && c.playing) frame=requestAnimationFrame(advance);
    });
  }
  function stopMotion() {
    Object.values(controls).forEach(c => toggle(c, false));
    cancelAnimationFrame(frame);
    frame = 0;
    lastTime = undefined;
  }
  qs(".ep-reset").addEventListener("click", () => {
    stopMotion();
    positions.gap = 1.5;
    positions.lateral = 0;
    draw();
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) stopMotion();
  });
  draw();
}

const host = document.getElementById("principle-demo");
if (host) {
  try {
    const response = await fetch(new URL("principle-data.json",import.meta.url));
    if (!response.ok) throw new Error("Response grid unavailable");
    mount(host,await response.json());
  } catch {
    host.textContent="The simulation data could not be loaded. Reload the page to try again.";
  }
}
