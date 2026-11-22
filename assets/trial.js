// The GIF and camera clip both start at the first frame of the trial.
const player = document.getElementById('trial-player');
const camera = document.getElementById('trial-camera');
const plot = document.getElementById('trial-plot');

function makePlotRenderer(reader, canvas) {
  const endTimes = [];
  let elapsed = 0;
  for (let i = 0; i < reader.numFrames(); i++) {
    const frame = reader.frameInfo(i);
    // Each plot frame updates the pixels of the preceding frame.
    if (frame.disposal > 1 || frame.delay <= 0) {
      throw new Error('Unexpected GIF disposal or frame duration');
    }
    elapsed += frame.delay * 10;
    endTimes.push(elapsed);
  }
  if (!endTimes.length) throw new Error('The plot has no frames');

  canvas.width = reader.width;
  canvas.height = reader.height;
  const context = canvas.getContext('2d');
  const pixels = context.createImageData(reader.width, reader.height);
  // Keep at most eight snapshots for scrubbing, instead of storing every frame.
  const interval = Math.ceil(endTimes.length / 8);
  const snapshots = new Map();
  let drawn = -1;

  return function render(seconds) {
    const time = seconds * 1000;
    const next = endTimes.findIndex(end => time < end);
    const target = next === -1 ? endTimes.length - 1 : next;
    if (target === drawn) return;

    if (target < drawn) {
      pixels.data.set(snapshots.get(0));
      drawn = 0;
    }
    const nearest = target - (target % interval);
    if (nearest > drawn && snapshots.has(nearest)) {
      pixels.data.set(snapshots.get(nearest));
      drawn = nearest;
    }
    while (drawn < target) {
      drawn++;
      reader.decodeAndBlitFrameRGBA(drawn, pixels.data);
      if (drawn % interval === 0 && !snapshots.has(drawn)) {
        snapshots.set(drawn, pixels.data.slice());
      }
    }
    context.putImageData(pixels, 0, 0);
  };
}

async function loadPlot() {
  try {
    const [response, { GifReader }] = await Promise.all([
      fetch(plot.dataset.gif),
      import('./gif-reader.js'),
    ]);
    if (!response.ok) throw new Error('The plot could not be loaded');
    const reader = new GifReader(new Uint8Array(await response.arrayBuffer()));
    const render = makePlotRenderer(reader, plot);
    let animation = 0;
    function sync() {
      render(camera.currentTime);
      cancelAnimationFrame(animation);
      if (!camera.paused && !camera.ended) animation = requestAnimationFrame(sync);
    }
    for (const event of ['play', 'pause', 'seeking', 'seeked', 'timeupdate', 'ended']) {
      camera.addEventListener(event, sync);
    }
    sync();
  } catch {
    const fallback = document.createElement('p');
    fallback.textContent = 'The synchronized plot could not load. Open the GIF to view the recording.';
    plot.replaceWith(fallback);
  }
}

if (player && camera && plot) {
  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) {
        observer.disconnect();
        loadPlot();
      }
    }, { rootMargin: '300px' });
    observer.observe(player);
  } else {
    loadPlot();
  }
}
