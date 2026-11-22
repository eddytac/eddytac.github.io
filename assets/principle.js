// Interactive finite-plate comparison. Both bodies move rigidly over fixed coils.
// Each grid uses its own rest pose, L(x,z) - L(0,1.5 mm), in nanohenries.
// Orthographic isometric projection, in SVG units per physical millimeter.
// The copper surface of the PCB is z=0; "gap" is the plate's underside.
const scale = 12;
const isoX = scale / Math.sqrt(2);
const isoY = scale / Math.sqrt(6);
const isoZ = scale * Math.sqrt(2 / 3);
const origin = [136, 91];
const plateThickness = 0.3;

function project(x, y, z = 0) {
  return [isoX * (x - y), -isoY * (x + y) - isoZ * z];
}

function polygon(corners) {
  return corners.map(point => project(...point).map(v => v.toFixed(3)).join(",")).join(" ");
}

function number(value, digits = 1, signed = false) {
  const magnitude = Math.abs(value).toFixed(digits);
  const sign = Number(magnitude) && value < 0 ? "−" : signed && Number(magnitude) ? "+" : "";
  return sign + magnitude;
}

function coilWinding() {
  // Filaments from the PEC source: 11 turn centers per layer, r=0.8…2.8 mm.
  // Render each 0.10 mm track in the plane before applying the shared camera.
  const turns = Array.from({length: 11}, (_, i) =>
    `<circle r="${(0.8 + i * 0.2).toFixed(2)}"/>`).join("");
  const plane = `matrix(${isoX} ${-isoY} ${-isoX} ${-isoY} 0 0)`;
  return [0.7825, 0.5475, 0.2535, 0.0175].map((depth, i) =>
    `<g transform="translate(0 ${isoZ * depth})">
       <g data-winding-layer transform="${plane}" fill="none" stroke="${i === 3 ? "#75401d" : "#bea987"}"
          stroke-width="0.1">${turns}</g>
     </g>`).join("");
}

function schematic(kind, winding) {
  const edge = kind === "edge";
  const x0 = edge ? 0 : -6.3, x1 = 6.3, y0 = -4.5, y1 = 4.5;
  const top = [[x0,y0],[x1,y0],[x1,y1],[x0,y1]].map(([x,y]) => [x,y,plateThickness]);
  const front = [[x0,y0,0],[x1,y0,0],top[1],top[0]];
  const left = [[x0,y1,0],[x0,y0,0],top[0],top[3]];
  return `<svg class="ep-drawing" viewBox="0 0 272 172" role="img"
      aria-label="${edge ? "The straight edge starts over the fixed coil center" : "The conductive plate starts centered over the fixed coil"}. Plate, winding and gap share one isometric scale.">
    <g transform="translate(${origin.join(" ")})">
      ${winding}
      <g data-plate stroke="#8b5237" stroke-width=".85" stroke-linejoin="round">
        <polygon points="${polygon(front)}" fill="#bd7b54"/>
        <polygon points="${polygon(left)}" fill="#a86948"/>
        <polygon points="${polygon(top)}" fill="#dc9e74" fill-opacity=".57"/>

      </g>
      <path data-center-guide fill="none" stroke="#474f49" stroke-width="1" stroke-dasharray="2 2"/>
      <circle r="1.65" fill="#474f49"/>
    </g>
  </svg>`;
}

function chart(horizontalLabel) {
  return `<div class="ep-chart">
    <svg role="img" aria-label="Simulated inductance change in nanohenries versus ${horizontalLabel}">
      <g data-guides></g>
      <polyline data-curve fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>
      <line data-cursor stroke="#778078" stroke-dasharray="2 2"/>
      <circle data-dot r="3.5" fill="currentColor" stroke="white" stroke-width="1.2"/>
    </svg>
  </div>`;
}

function configuration(kind, heading, winding) {
  const size = kind === "full" ? "12.6 × 9 mm" : "6.3 × 9 mm";
  return `<article class="ep-config ep-${kind}" data-config="${kind}">
    <header class="ep-card-head"><div><h3>${heading}</h3><span class="ep-size">Plate · ${size}</span></div>
      <div class="ep-reading">ΔL <strong data-reading>0.0 nH</strong></div></header>
    ${schematic(kind, winding)}
    <div class="ep-charts">${chart("gap z in millimeters")}${chart("lateral travel x in millimeters")}</div>
  </article>`;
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

function drawChart(svg, axis, values, position, value, domain, isGap) {
  const [lo, hi] = domain;
  const [width, height] = svg.viewBox.baseVal.width ? [svg.viewBox.baseVal.width, svg.viewBox.baseVal.height] : [220, 115];
  const narrow = width < 170;
  const left = narrow ? 30 : 51, right = width - 10;
  const top = narrow ? 22 : 10, bottom = height - 33;
  const xMin = axis[0], xMax = axis[axis.length - 1];
  const px = x => left + (x - xMin) / (xMax - xMin) * (right - left);
  const py = y => bottom - (y - lo) / (hi - lo) * (bottom - top);
  const key = [width,height,lo,hi].join(",");
  if (svg.dataset.grid !== key) {
    const yTicks = [lo, hi];
    if (lo < 0 && hi > 0 && Math.min(py(0)-top, bottom-py(0)) > 12) yTicks.push(0);
    const xTicks = isGap ? [xMin,xMax] : [xMin,0,xMax];
    const yTitle = narrow ? 'x="0" y="11"' :
      `transform="translate(10,${(top+bottom)/2}) rotate(-90)" text-anchor="middle"`;
    svg.querySelector("[data-guides]").innerHTML =
      yTicks.map(y => `<path d="M${left-3},${py(y)} H${right}" fill="none" stroke="#d0d4cb"/>
        <text x="${left-4}" y="${py(y)+3}" text-anchor="end">${number(y,0)}</text>`).join("") +
      `<path d="M${left},${top} V${bottom} H${right}" stroke="#7e857b" fill="none"/>
       <text class="ep-axis-title" ${yTitle}>ΔL (nH)</text>
       <text class="ep-axis-title" x="${(left+right)/2}" y="${height-2}" text-anchor="middle">${isGap ? "Gap z (mm)" : "Travel x (mm)"}</text>` +
      xTicks.map(x => `<path d="M${px(x)},${bottom} v3" stroke="#7e857b"/>
        <text x="${px(x)}" y="${bottom+14}" text-anchor="middle">${number(x,isGap ? 1 : 0)}</text>`).join("");
    svg.dataset.grid = key;
  }
  svg.querySelector("[data-curve]").setAttribute("points",axis.map((x,i) => `${px(x)},${py(values[i])}`).join(" "));
  const cursor = svg.querySelector("[data-cursor]");
  cursor.setAttribute("x1",px(position)); cursor.setAttribute("x2",px(position));
  cursor.setAttribute("y1",py(value)); cursor.setAttribute("y2",bottom);
  const dot = svg.querySelector("[data-dot]");
  dot.setAttribute("cx",px(position)); dot.setAttribute("cy",py(value));
}

function mount(root, data) {
  const {x_mm:xAxis, z_mm:zAxis, full_nH:fullGrid, edge_nH:edgeGrid} = data;
  const winding = coilWinding();
  root.innerHTML = `<div class="ep-controls">
    ${control("gap","Vertical gap",1.5,zAxis[0],zAxis.at(-1))}
    ${control("lateral","Lateral travel",0,xAxis[0],xAxis.at(-1))}
    <button type="button" class="ep-reset">Reset position</button>
    </div><div class="ep-pair">
    ${configuration("full","Full coverage",winding)}
    ${configuration("edge","Edge over coil",winding)}</div>
    <p class="ep-note">ΔL is relative to the 1.5 mm rest gap and zero lateral travel. The curves share scales across both cards.</p>`;
  const qs = selector => root.querySelector(selector);
  const positions = {gap:1.5,lateral:0};
  const controls = {};
  const panels = [...root.querySelectorAll("[data-config]")].map(el => ({
    el, plate:el.querySelector("[data-plate]"), center:el.querySelector("[data-center-guide]"),
    readout:el.querySelector("[data-reading]"),
    charts:[...el.querySelectorAll(".ep-chart svg")],
  }));

  function draw() {
    const x = positions.lateral, z = positions.gap;
    const xi = interval(xAxis,x), zi = interval(zAxis,z);
    const responses = [slices(fullGrid,xi,zi), slices(edgeGrid,xi,zi)];
    const gapDomain = limits(responses[0].gap,responses[1].gap);
    const lateralDomain = limits(responses[0].lateral,responses[1].lateral);
    const [dx, dy] = project(x, 0, z);
    panels.forEach(({plate,center,readout,charts},i) => {
      const {gap,lateral,value} = responses[i];
      plate.setAttribute("transform",`translate(${dx},${dy})`);
      // This guide is fixed over the coil. Draw it only while metal is overhead.
      const left = x + (i === 0 ? -6.3 : 0);
      center.setAttribute("d", left <= 0 && x + 6.3 >= 0 ? `M0,0 V${-isoZ*z}` : "");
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
  const resizePlots = new ResizeObserver(entries => {
    for (const {target, contentRect} of entries) {
      target.setAttribute("viewBox", `0 0 ${contentRect.width} ${contentRect.height}`);
    }
    draw();
  });
  panels.forEach(({charts}) => charts.forEach(chart => resizePlots.observe(chart)));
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
