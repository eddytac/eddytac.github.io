// Interactive finite-plate comparison. Both bodies move rigidly over fixed coils.
// Each grid uses its own rest pose, L(x,z) - L(0,1.5 mm), in nanohenries.
// Both drawings share one orthographic camera, so dragging either one orbits both.
// The copper surface of the PCB is z=0, and the gap z is measured to the plate's underside.
const baseScale = 12;               // SVG units per millimeter at zoom 1
const origin = [136, 91];
const plateThickness = 0.3;
// Start in the isometric view (azimuth -135 deg, elevation asin(1/sqrt 3)).
const initialCamera = {azimuth: -3 * Math.PI / 4, elevation: Math.asin(1 / Math.sqrt(3)), zoom: 1};
// Filaments from the PEC source: 11 turn centers per layer, r=0.8…2.8 mm, 0.10 mm tracks.
// Layer centers lie this far below the copper surface, bottom layer first.
const turnRadii = Array.from({length: 11}, (_, i) => 0.8 + i * 0.2);
const layerDepths = [0.7825, 0.5475, 0.2535, 0.0175];
const unitCircle = Array.from({length: 73}, (_, i) => [Math.cos(i * Math.PI / 36), Math.sin(i * Math.PI / 36)]);

function viewOf(camera) {
  const ca = Math.cos(camera.azimuth), sa = Math.sin(camera.azimuth);
  const ce = Math.cos(camera.elevation), se = Math.sin(camera.elevation);
  const s = baseScale * camera.zoom;
  return {
    s, se,
    toward: [ca * ce, sa * ce, se],   // unit vector from the scene toward the viewer
    project: (x, y, z = 0) => [origin[0] + s * (-sa * x + ca * y), origin[1] + s * (se * (ca * x + sa * y) - ce * z)],
  };
}

function points(list) {
  return list.map(p => p[0].toFixed(2) + "," + p[1].toFixed(2)).join(" ");
}

function number(value, digits = 1, signed = false) {
  const magnitude = Math.abs(value).toFixed(digits);
  const sign = Number(magnitude) && value < 0 ? "−" : signed && Number(magnitude) ? "+" : "";
  return sign + magnitude;
}

function windings(view) {
  // Track strokes thin with foreshortening, like the printed copper, but stay visible edge-on.
  const width = (0.1 * view.s * Math.max(Math.abs(view.se), 0.3)).toFixed(3);
  const layers = view.se >= 0 ? layerDepths : [...layerDepths].reverse();
  return layers.map(depth => {
    const d = turnRadii.map(r =>
      "M" + points(unitCircle.map(([c, s]) => view.project(r * c, r * s, -depth))).replaceAll(" ", "L")).join("");
    return `<path d="${d}" fill="none" stroke="${depth < 0.1 ? "#75401d" : "#bea987"}" stroke-width="${width}"/>`;
  }).join("");
}

function plate(view, x0, x1, gap) {
  // A box drawn face by face. Only faces turned toward the viewer are drawn, so they never overlap.
  const y0 = -4.5, y1 = 4.5, z0 = gap, z1 = gap + plateThickness;
  const faces = [
    [[0, 0, 1], [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], 'fill="#dc9e74" fill-opacity=".57"'],
    [[0, 0, -1], [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]], 'fill="#c98b64"'],
    [[0, -1, 0], [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], 'fill="#bd7b54"'],
    [[0, 1, 0], [[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], 'fill="#bd7b54"'],
    [[-1, 0, 0], [[x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [x0, y0, z1]], 'fill="#a86948"'],
    [[1, 0, 0], [[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]], 'fill="#a86948"'],
  ];
  const facing = n => n[0] * view.toward[0] + n[1] * view.toward[1] + n[2] * view.toward[2] > 1e-6;
  return `<g stroke="#8b5237" stroke-width=".85" stroke-linejoin="round">${faces.filter(([n]) => facing(n))
    .map(([, corners, paint]) => `<polygon points="${points(corners.map(p => view.project(...p)))}" ${paint}/>`).join("")}</g>`;
}

function schematic(kind) {
  const edge = kind === "edge";
  return `<svg class="ep-drawing" viewBox="0 0 272 172" role="img" tabindex="0"
      aria-label="${edge ? "The straight edge starts over the fixed coil center" : "The conductive plate starts centered over the fixed coil"}. Plate, winding and gap share one scale. Drag or use the arrow keys to orbit both drawings. Pinch, use plus or minus, or hold Control while scrolling to zoom."><g data-scene></g></svg>`;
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

function configuration(kind, heading) {
  const size = kind === "full" ? "12.6 × 9 mm" : "6.3 × 9 mm";
  return `<article class="ep-config ep-${kind}" data-config="${kind}">
    <header class="ep-card-head"><div><h3>${heading}</h3><span class="ep-size">Plate · ${size}</span></div>
      <div class="ep-reading">Δ<i>L</i> <strong data-reading>0.0 nH</strong></div></header>
    ${schematic(kind)}
    <div class="ep-charts">${chart("gap z in millimeters")}${chart("lateral position x in millimeters")}</div>
  </article>`;
}

function control(id, html, text, value, min, max) {
  return `<div class="ep-control">
    <div class="ep-control-head"><label for="ep-${id}">${html}</label><span data-value="${id}"></span></div>
    <div class="ep-control-body">
      <button type="button" data-play="${id}" aria-label="Play ${text} motion" title="Play ${text} motion">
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
    // Axis names as in the paper's Fig. 2: ΔL (nH) against z (mm) or x (mm).
    svg.querySelector("[data-guides]").innerHTML =
      yTicks.map(y => `<path d="M${left-3},${py(y)} H${right}" fill="none" stroke="#d0d4cb"/>
        <text x="${left-4}" y="${py(y)+3}" text-anchor="end">${number(y,0)}</text>`).join("") +
      `<path d="M${left},${top} V${bottom} H${right}" stroke="#7e857b" fill="none"/>
       <text class="ep-axis-title" ${yTitle}>Δ<tspan font-style="italic">L</tspan> (nH)</text>
       <text class="ep-axis-title" x="${(left+right)/2}" y="${height-2}" text-anchor="middle"><tspan font-style="italic">${isGap ? "z" : "x"}</tspan> (mm)</text>` +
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
  root.innerHTML = `<div class="ep-controls">
    ${control("gap", "Gap <i>z</i>", "gap z", 1.5, zAxis[0], zAxis.at(-1))}
    ${control("lateral", "Lateral position <i>x</i>", "lateral position x", 0, xAxis[0], xAxis.at(-1))}
    <div class="ep-buttons"><button type="button" class="ep-reset" data-reset="pose">Reset position</button><button type="button" class="ep-reset" data-reset="view">Reset view</button>
      <button type="button" class="ep-reset ep-zoom" data-zoom="out" aria-label="Zoom out">−</button><button type="button" class="ep-reset ep-zoom" data-zoom="in" aria-label="Zoom in">+</button></div>
    </div><div class="ep-pair">
    ${configuration("full","Full coverage")}
    ${configuration("edge","Edge over coil")}</div>
    <p class="ep-note">Δ<i>L</i> is relative to the rest gap <i>z</i> = 1.5 mm at <i>x</i> = 0, and both cards share each plot’s scale. The values interpolate the thin-sheet PEC model of the paper’s Fig. 2 on a grid of 0.125 mm in <i>x</i> and 0.0625 mm in <i>z</i>. Drag either drawing to orbit both.</p>`;
  const qs = selector => root.querySelector(selector);
  const positions = {gap:1.5,lateral:0};
  const controls = {};
  const panels = [...root.querySelectorAll("[data-config]")].map(el => ({
    el, drawing:el.querySelector(".ep-drawing"), scene:el.querySelector("[data-scene]"),
    readout:el.querySelector("[data-reading]"),
    charts:[...el.querySelectorAll(".ep-chart svg")],
  }));
  const camera = {...initialCamera};
  let view = viewOf(camera), coil = windings(view);

  function draw() {
    const x = positions.lateral, z = positions.gap;
    const xi = interval(xAxis,x), zi = interval(zAxis,z);
    const responses = [slices(fullGrid,xi,zi), slices(edgeGrid,xi,zi)];
    const gapDomain = limits(responses[0].gap,responses[1].gap);
    const lateralDomain = limits(responses[0].lateral,responses[1].lateral);
    const center = view.project(0, 0, 0), under = view.project(0, 0, z);
    panels.forEach(({scene,readout,charts},i) => {
      const {gap,lateral,value} = responses[i];
      const left = x + (i === 0 ? -6.3 : 0), right = x + 6.3;
      const body = plate(view, left, right, z);
      // This guide is fixed over the coil. Draw it only while metal is overhead.
      const guide = left <= 0 && right >= 0 ?
        `<path d="M${points([center, under]).replace(" ", "L")}" fill="none" stroke="#474f49" stroke-width="1" stroke-dasharray="2 2"/>` : "";
      // Painter's order: the coil lies below the plate, so it is drawn first when seen from above.
      scene.innerHTML = (view.se >= 0 ? coil + body : body + coil) + guide +
        `<circle cx="${center[0].toFixed(2)}" cy="${center[1].toFixed(2)}" r="1.65" fill="#474f49"/>`;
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

  let queued = 0;
  function refreshView() {
    view = viewOf(camera);
    coil = windings(view);
    if (!queued) queued = requestAnimationFrame(() => { queued = 0; draw(); });
  }
  function orbit(dx, dy) {
    camera.azimuth += dx;
    camera.elevation = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, camera.elevation + dy));
    refreshView();
  }
  function zoom(factor) {
    camera.zoom = Math.max(.6, Math.min(3, camera.zoom * factor));
    refreshView();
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
  qs('[data-reset="pose"]').addEventListener("click", () => {
    stopMotion();
    positions.gap = 1.5;
    positions.lateral = 0;
    draw();
  });
  qs('[data-reset="view"]').addEventListener("click", () => {
    Object.assign(camera, initialCamera);
    refreshView();
  });
  qs('[data-zoom="in"]').addEventListener("click", () => zoom(1.2));
  qs('[data-zoom="out"]').addEventListener("click", () => zoom(1 / 1.2));
  // Either drawing orbits the shared camera. Plain scrolling keeps scrolling the page.
  panels.forEach(({drawing}) => {
    const pointers = new Map();
    drawing.addEventListener("pointerdown", e => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      drawing.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, [e.clientX, e.clientY]);
    });
    drawing.addEventListener("pointermove", e => {
      const prev = pointers.get(e.pointerId);
      if (!prev) return;
      const next = [e.clientX, e.clientY];
      if (pointers.size === 1) orbit((next[0] - prev[0]) * .009, (next[1] - prev[1]) * .009);
      else if (pointers.size === 2) {
        const other = [...pointers].find(([id]) => id !== e.pointerId)[1];
        const a = Math.hypot(prev[0] - other[0], prev[1] - other[1]);
        const b = Math.hypot(next[0] - other[0], next[1] - other[1]);
        if (a > 1 && b > 1) zoom(b / a);
      }
      pointers.set(e.pointerId, next);
    });
    for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) {
      drawing.addEventListener(type, e => pointers.delete(e.pointerId));
    }
    drawing.addEventListener("wheel", e => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      zoom(Math.exp(Math.max(-1, Math.min(1, -e.deltaY * .01))));
    }, {passive:false});
    drawing.addEventListener("keydown", e => {
      const moves = {ArrowLeft:[-.12, 0], ArrowRight:[.12, 0], ArrowUp:[0, .12], ArrowDown:[0, -.12]};
      if (moves[e.key]) orbit(...moves[e.key]);
      else if (e.key === "+" || e.key === "=") zoom(1.15);
      else if (e.key === "-") zoom(1 / 1.15);
      else return;
      e.preventDefault();
    });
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
