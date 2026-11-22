// EddyTac Fig. 2(d), lateral sweep at z = 1.5 mm. Values are the positive
// inductance removed by the plate, from edge_x in tradeoff_sweeps_rect.csv
// (femm_simulation/ladder_umi/L1_edge_normal_sensor, commit 81cdab836ae5).
// The paper plots L(x) - L(0) = loss(0) - loss(x). Its line segments join
// 0.5-mm simulation increments. The conductor lies to the right of its edge.
const losses = [
  459.64, 453.67, 442.06, 420.54, 384.22, 330.46, 261.83, 186.90, 117.34,
  62.99, 27.98, 10.06, 3.23, 1.50, 1.19, 0.97, 0.68,
];
const minX = -4;
const maxX = 4;
const sampleStep = 0.5;
const deltaL = losses.map(loss => losses[8] - loss);

function inductanceAt(x) {
  const index = (x - minX) / sampleStep;
  const left = Math.min(Math.floor(index), deltaL.length - 2);
  return deltaL[left] + (index - left) * (deltaL[left + 1] - deltaL[left]);
}

function signed(value, digits) {
  const magnitude = Math.abs(value).toFixed(digits);
  const sign = Number(magnitude) === 0 ? "" : value < 0 ? "−" : "+";
  return sign + magnitude;
}

function winding() {
  const points = [];
  // Schematic top winding. The modeled coil has 11 turns per layer and a
  // 2.85-mm outer radius, shown here at 22 SVG units per millimeter.
  const center = [156, 95];
  for (let i = 0; i <= 770; i++) {
    const fraction = i / 770;
    const angle = fraction * 11 * 2 * Math.PI;
    const radius = 14 + fraction * (2.85 * 22 - 14);
    points.push(`${(center[0] + radius * Math.cos(angle)).toFixed(2)},${(center[1] + radius * Math.sin(angle)).toFixed(2)}`);
  }
  return points.join(" ");
}

const graphX = x => 49 + (x + 4) / 8 * 247;
const graphY = value => 18 + (150 - value) / 550 * 138;

function mount(root) {
  const curve = deltaL.map((value, i) =>
    `${graphX(minX + i * sampleStep)},${graphY(value)}`).join(" ");
  const yGrid = [-400, -200, 0, 100].map(value => `
    <line x1="49" x2="296" y1="${graphY(value)}" y2="${graphY(value)}"
      class="${value === 0 ? "ep-baseline" : "ep-gridline"}"/>
    <text x="41" y="${graphY(value) + 4}" text-anchor="end">${signed(value, 0)}</text>`).join("");
  const ticks = [-4, -2, 0, 2, 4].map(value => `
    <path d="M ${graphX(value)},156 v4" class="ep-gridline"/>
    <text x="${graphX(value)}" y="176" text-anchor="middle">${signed(value, 0)}</text>`).join("");

  root.innerHTML = `
    <style>
      #principle-demo {--ep-paper:#f7f6f2;--ep-ink:#191d20;--ep-copper:#b65436;--ep-muted:#555954;--ep-hair:#d6d6ce;
        color:var(--ep-ink);background:var(--ep-paper);font-family:inherit;min-width:0}
      #principle-demo *{box-sizing:border-box}
      #principle-demo .ep-views{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:clamp(16px,4vw,60px)}
      #principle-demo .ep-panel{min-width:0}
      #principle-demo .ep-title{margin:0 0 6px;
        font-family:inherit;font-weight:600;line-height:1.3;font-size:clamp(.95rem,1.35vw,1.08rem)}
      #principle-demo .ep-view{display:block;width:100%;height:auto;overflow:visible}
      #principle-demo .ep-view text{font:12px system-ui,sans-serif;fill:var(--ep-muted)}
      #principle-demo .ep-gridline{stroke:var(--ep-hair);stroke-width:1}
      #principle-demo .ep-baseline{stroke:#838781;stroke-width:1;stroke-dasharray:4 4}
      #principle-demo .ep-readout{font-variant-numeric:tabular-nums;color:var(--ep-copper);white-space:nowrap}
      #principle-demo .ep-heading{display:flex;justify-content:space-between;gap:10px;align-items:baseline}
      #principle-demo .ep-controls{display:grid;grid-template-columns:auto minmax(0,1fr);align-items:end;
        gap:clamp(14px,2.5vw,28px);border-top:1px solid var(--ep-hair);padding-top:16px;margin-top:7px}
      #principle-demo .ep-motion{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:42px;
        min-width:95px;background:var(--ep-ink);color:white;border:1px solid var(--ep-ink);padding:8px 15px;
        border-radius:4px;font:inherit;font-size:.88rem;font-weight:600;cursor:pointer}
      #principle-demo .ep-motion:hover{background:#374044}
      #principle-demo .ep-motion svg{width:12px;height:12px;fill:currentColor;flex:none}
      #principle-demo .ep-range-wrap{display:block;min-width:0}
      #principle-demo .ep-range-label{display:flex;align-items:baseline;justify-content:space-between;gap:8px;
        color:var(--ep-ink);font-size:.86rem;line-height:1.4;font-weight:550}
      #principle-demo .ep-range{display:block;width:100%;height:24px;margin:2px 0 0;
        accent-color:var(--ep-copper);cursor:pointer}
      #principle-demo .ep-motion:focus-visible,#principle-demo .ep-range:focus-visible{
        outline:2px solid var(--ep-copper);outline-offset:4px}
      #principle-demo .ep-note{margin:12px 0 0;color:var(--ep-muted);font-size:.8rem;line-height:1.5}
      @media(max-width:640px){#principle-demo .ep-views{grid-template-columns:minmax(0,1fr);gap:15px}
        #principle-demo .ep-view{max-width:390px;margin-inline:auto}
        #principle-demo .ep-controls{margin-top:4px}}
    </style>
    <div class="ep-views">
      <div class="ep-panel">
        <div class="ep-heading"><p class="ep-title">Plate over coil</p></div>
        <svg class="ep-view" viewBox="0 0 320 202" role="img" aria-labelledby="ep-diagram-title ep-diagram-desc">
          <title id="ep-diagram-title">Top view of the coil and moving plate</title>
          <desc id="ep-diagram-desc">The conductor extends to the right of its straight edge. Moving the edge right uncovers the coil.</desc>
          <defs><clipPath id="ep-window"><rect x="13" y="11" width="291" height="158"/></clipPath>
            <pattern id="ep-grain" width="9" height="9" patternUnits="userSpaceOnUse">
              <path d="M0,9 L9,0" stroke="#aa6246" stroke-width=".5" opacity=".23"/>
            </pattern>
          </defs>
          <g clip-path="url(#ep-window)">
            <circle cx="156" cy="95" r="72" fill="#e2e5dd" stroke="#abb1a8" stroke-width="1.1"/>
            <polyline points="${winding()}" fill="none" stroke="#936d37" stroke-width="2.1" stroke-linecap="round"/>
            <g id="ep-plate">
              <rect y="-4" width="340" height="198" fill="#d48a67" fill-opacity=".58"/>
              <rect y="-4" width="340" height="198" fill="url(#ep-grain)"/>
              <path d="M0,-4 V194" fill="none" stroke="#b65436" stroke-width="1.5"/>
            </g>
            <path d="M156,15 V167" class="ep-baseline"/>
            <circle cx="156" cy="95" r="2" fill="#303730"/>
            <text x="290" y="37" text-anchor="end" style="fill:#663622">Plate</text>
          </g>
          <path d="M74,176 h16 l24,-36" fill="none" stroke="#777d73" stroke-width=".9"/>
          <text x="69" y="180" text-anchor="end">Coil</text>
          <text x="156" y="183" text-anchor="middle">x = 0</text>
        </svg>
      </div>
      <div class="ep-panel">
        <div class="ep-heading"><p class="ep-title">Inductance change</p><span id="ep-delta" class="ep-readout" aria-hidden="true"></span></div>
        <svg class="ep-view" viewBox="0 0 320 202" role="img" aria-labelledby="ep-chart-title ep-chart-desc">
          <title id="ep-chart-title">Simulated inductance change versus edge position</title>
          <desc id="ep-chart-desc">The curve rises from minus 342 nanohenries at minus 4 millimeters to plus 117 nanohenries at plus 4 millimeters and passes through zero at the coil center. A dot follows the selected position.</desc>
          <text x="49" y="12">ΔL (nH)</text>${yGrid}${ticks}
          <text x="172.5" y="198" text-anchor="middle">Edge position, x (mm)</text>
          <polyline fill="none" stroke="#b65436" stroke-width="2.8" stroke-linejoin="round" points="${curve}"/>
          <line id="ep-guide" class="ep-baseline" y2="156"/>
          <circle id="ep-marker" r="5.3" fill="#b65436" stroke="#f7f6f2" stroke-width="2"/>
        </svg>
      </div>
    </div>
    <div class="ep-controls">
      <button class="ep-motion" type="button"><svg viewBox="0 0 12 12" aria-hidden="true"><path/></svg><span>Play</span></button>
      <label class="ep-range-wrap" for="ep-position">
        <span class="ep-range-label">Edge position <span class="ep-readout" id="ep-value" aria-hidden="true"></span></span>
        <input class="ep-range" id="ep-position" type="range" min="-4" max="4" step=".01" value="0"
          aria-label="Edge position" aria-describedby="ep-note">
      </label>
    </div>
    <p id="ep-note" class="ep-note">Simulation from Fig. 2d at a fixed gap of 1.5 mm. ΔL is the change from the inductance with the edge centered on the coil.</p>`;

  const get = selector => root.querySelector(selector);
  const slider = get("#ep-position");
  const plate = get("#ep-plate");
  const guide = get("#ep-guide");
  const marker = get("#ep-marker");
  const valueText = get("#ep-value");
  const deltaText = get("#ep-delta");
  const button = get(".ep-motion");
  const buttonText = get(".ep-motion span");
  const icon = get(".ep-motion path");
  let frame = 0;
  let previousTime = null;
  let phase = 0;

  function draw(x) {
    const dL = inductanceAt(x);
    const px = graphX(x);
    const py = graphY(dL);
    plate.setAttribute("transform", `translate(${156 + 22 * x},0)`);
    guide.setAttribute("x1", px);
    guide.setAttribute("x2", px);
    guide.setAttribute("y1", py);
    marker.setAttribute("cx", px);
    marker.setAttribute("cy", py);
    valueText.textContent = `${signed(x, 2)} mm`;
    deltaText.textContent = `${signed(dL, 1)} nH`;
    slider.value = x;
    slider.setAttribute("aria-valuetext", `${signed(x, 2)} millimeters; inductance change ${signed(dL, 1)} nanohenries`);
  }

  function setButton(playing) {
    buttonText.textContent = playing ? "Pause" : "Play";
    button.setAttribute("aria-label", playing ? "Pause plate motion" : "Play plate motion");
    icon.setAttribute("d", playing ? "M2 1h3v10H2z M7 1h3v10H7z" : "M2 1l9 5-9 5z");
  }

  function stop() {
    cancelAnimationFrame(frame);
    frame = 0;
    previousTime = null;
    setButton(false);
  }

  function advance(time) {
    if (previousTime !== null) phase += (time - previousTime) * 2 * Math.PI / 10000;
    previousTime = time;
    draw(maxX * Math.sin(phase));
    frame = requestAnimationFrame(advance);
  }

  slider.addEventListener("input", () => {
    stop();
    const x = Number(slider.value);
    phase = Math.asin(x / maxX);
    draw(x);
  });
  button.addEventListener("click", () => {
    if (frame) {
      stop();
    } else {
      setButton(true);
      frame = requestAnimationFrame(advance);
    }
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) stop();
  });
  // Begin at rest. Animation runs only after an explicit user action.
  draw(0);
  setButton(false);
}

const host = document.getElementById("principle-demo");
if (host) mount(host);
