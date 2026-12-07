// A clock for a hidden tab. Chrome stops requestAnimationFrame when the tab is
// hidden, but not a worker's timer or the messages it sends, so main.js keeps
// drawing on these while a headset, Syphon or NDI is still watching.
let timer = null;
onmessage = (e) => {
  clearInterval(timer);
  timer = e.data ? setInterval(() => postMessage(0), 1000 / 60) : null;
};
