const player = document.getElementById('trial-player');
const camera = document.getElementById('trial-camera');
const plot = document.getElementById('trial-plot');

if (player && camera && plot) {
  // Both clips use the same source frames and start at zero. Let each video
  // decode at its native frame rate; the camera controls both timelines.
  let plotFailed = false;
  let playbackStarted = !camera.paused;
  camera.autoplay = false;
  const expand = player.querySelector('.expand-plot');
  const graph = player.querySelector('.graph-mat');
  if (expand && graph?.requestFullscreen && document.fullscreenEnabled) {
    expand.hidden = false;
    expand.addEventListener('click', () => graph.requestFullscreen().catch(() => {}));
  } else if (expand && plot.webkitEnterFullscreen) {
    expand.hidden = false;
    expand.addEventListener('click', () => plot.webkitEnterFullscreen());
  }

  function align(exact = false) {
    if (plotFailed || plot.readyState < 1 || (plot.seeking && !exact)) return;
    const target = Math.min(camera.currentTime, plot.duration);
    const drift = target - plot.currentTime;
    const rate = camera.playbackRate;
    if (Math.abs(drift) > (exact ? 0.001 : 0.18)) {
      plot.currentTime = target;
      plot.playbackRate = rate;
    } else {
      // Small clock differences need a gentle rate adjustment, not a seek.
      const correction = !exact && Math.abs(drift) > 1 / 30
        ? Math.sign(drift) * 0.04 : 0;
      plot.playbackRate = rate * (1 + correction);
    }
  }

  function followCamera() {
    align(true);
    if (!plotFailed && !camera.paused && !camera.seeking && !camera.ended) {
      const playback = plot.play();
      if (playback) playback.catch(() => {});
    }
  }

  function pausePlot() {
    plot.pause();
    align(true);
  }

  function showGif() {
    if (plotFailed) return;
    plotFailed = true;
    const image = player.querySelector('.trial-gif') || new Image();
    image.className = 'trial-gif';
    image.alt ||= 'Animated force and moment traces from the gripper test';
    image.src = image.dataset.src || image.getAttribute('src') || 'assets/gripper-test.gif';
    image.hidden = false;
    plot.replaceWith(image);
    if (expand && !(graph?.requestFullscreen && document.fullscreenEnabled)) expand.hidden = true;
  }

  camera.addEventListener('play', () => {
    playbackStarted = true;
    followCamera();
  });
  for (const event of ['playing', 'seeked', 'ratechange']) {
    camera.addEventListener(event, followCamera);
  }
  for (const event of ['seeking', 'pause', 'waiting', 'ended']) {
    camera.addEventListener(event, pausePlot);
  }
  camera.addEventListener('timeupdate', () => align());
  plot.addEventListener('loadedmetadata', followCamera);
  plot.addEventListener('error', showGif);
  if (plot.error || !plot.canPlayType('video/mp4')) showGif();
  if (playbackStarted) followCamera();

  function startOnFirstView() {
    if (playbackStarted) return;
    // Browsers that restrict autoplay still expose the camera's native controls.
    const playback = camera.play();
    if (playback) playback.catch(() => {});
  }

  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) {
        observer.disconnect();
        startOnFirstView();
      }
    });
    observer.observe(player);
  } else {
    startOnFirstView();
  }
}
