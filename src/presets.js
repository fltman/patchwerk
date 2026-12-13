// Example patches. Each is a graph JSON; links are [from, fromPort, to, toPort].
// The first one is what a fresh visitor sees.
const N = (id, type, x, y, params = {}, depth = {}) => ({ id, type, x, y, params, depth });
const patch = (nodes, links) => ({
  version: 1,
  nodes,
  links: links.map(([from, fromPort, to, toPort], i) => ({ id: `l${500 + i}`, from, fromPort, to, toPort })),
});
const C = (i) => 40 + i * 280; // column x

// A node that sits in a group (see Graph: groups are only how nodes are shown).
const G = (group, ...args) => ({ ...N(...args), group });

// ── The grand showreel ──────────────────────────────────────────────────────
// Sixteen scenes of four bars, each a small composition folded into a group with
// its best knobs pinned to the box. Within a scene, node indexes refer to the
// scene's own nodes; 'T' is the Track and 'P' the scene's progress (a ramp 0→1
// over its four bars). The scene's last node is its picture.
const SHOWREEL = [
  {
    title: 'Metamorph',
    nodes: [
      ['sequencer', { clock: 3, steps: 4, s1: 0.05, s2: 0.38, s3: 0.55, s4: 0.22 }],
      ['wander', { speed: 0.15 }],
      ['gradient', { mode: 1, colorA: '#3a0814', colorB: '#000000' }],
      ['morph', { style: 1, snap: 6, ripple: 0.2, wobble: 0.15, spin: 0.15, tilt: 0.35 }, { ripple: 0.6, scatter: 0.12, wobble: 0.4, twist: 0.25 }],
      ['blend', { mode: 0 }],
      ['rgb-split', { amount: 0.002 }, { amount: 0.12 }],
    ],
    links: [[0, 'out', 3, 'shape'], ['T', 'bass', 3, 'ripple'], ['T', 'kick', 3, 'scatter'], ['T', 'hat', 3, 'wobble'], [1, 'out', 3, 'twist'],
      [2, 'out', 4, 'base'], [3, 'out', 4, 'top'], [4, 'out', 5, 'src'], ['T', 'kick', 5, 'amount']],
    pins: [[3, 'radius'], [3, 'style'], [3, 'colorA']],
  },
  {
    title: 'Neon tunnel',
    nodes: [
      ['tunnel', { texture: 0, shape: 2, speed: 1, twist: 0.6, glow: 0.5, colorA: '#00e5ff', colorB: '#ff2bd6' }, { speed: 0.15, glow: 0.5 }],
      ['wander', { speed: 0.2 }],
      ['swirl', { twist: 0, radius: 0.8 }, { twist: 0.08 }],
      ['zoom-blur', { strength: 0.08 }, { strength: 0.5 }],
    ],
    links: [['T', 'energy', 0, 'speed'], ['T', 'bass', 0, 'glow'], [1, 'out', 2, 'twist'], [0, 'out', 2, 'src'], [2, 'out', 3, 'src'], ['T', 'kick', 3, 'strength']],
    pins: [[0, 'shape'], [0, 'texture'], [0, 'colorA']],
  },
  {
    title: 'Blown-apart word',
    nodes: [
      ['starfield', { speed: 0.15, density: 0.5, streak: 0 }],
      ['text', { text: 'PATCHWERK', size: 1.2, color: '#ffd166', glow: 0.3 }],
      ['envelope', { attack: 0.02, decay: 1.4, curve: 2 }, { trigger: 1 }],
      ['random', {}, { trigger: 1 }],
      ['dissolve', { mode: 1, order: 2, force: 1.2, snap: 6, style: 1, relief: 0.4 }, { scatter: 1 }],
      ['blend', { mode: 1 }],
    ],
    links: [['T', 'downbeat', 2, 'trigger'], ['T', 'downbeat', 3, 'trigger'], [1, 'out', 4, 'src'], [2, 'out', 4, 'scatter'], [3, 'out', 4, 'mode'],
      [0, 'out', 5, 'base'], [4, 'out', 5, 'top']],
    pins: [[1, 'text'], [4, 'order'], [1, 'color']],
  },
  {
    title: 'Crystal mandala',
    nodes: [
      ['voronoi', { mode: 1, scale: 5, speed: 0.3, width: 0.03, glow: 0.6 }, { width: 0.15 }],
      ['kaleidoscope', { segments: 8, spin: 0.1 }, { zoom: 0.08 }],
      ['gradient-map', { preset: 4, cycle: 0.15 }],
    ],
    links: [['T', 'bass', 0, 'width'], [0, 'out', 1, 'src'], ['T', 'bass', 1, 'zoom'], [1, 'out', 2, 'src']],
    pins: [[1, 'segments'], [0, 'mode'], [2, 'preset']],
  },
  {
    title: 'Galaxy',
    nodes: [
      ['wander', { speed: 0.1 }],
      ['galaxy', { arms: 4, twist: 2, tilt: 0.8, zoom: 1.5, bright: 1.6, core: 0.6 }, { pulse: 0.6, tilt: 0.12, zoom: 0.15 }],
      ['rgb-split', { mode: 1, amount: 0.002 }, { amount: 0.1 }],
    ],
    links: [[0, 'out', 1, 'tilt'], ['T', 'bass', 1, 'pulse'], ['P', 'out', 1, 'zoom'], [1, 'out', 2, 'src'], ['T', 'kick', 2, 'amount']],
    pins: [[1, 'arms'], [1, 'colorA'], [1, 'style']],
  },
  {
    title: 'Circle of sound',
    nodes: [
      ['ridges', { lines: 30, height: 0.3, color: '#7df9ff' }],
      ['spectrum-bars', { mode: 2, bars: 96, radius: 0.22, gain: 1.4, colorA: '#ff2bd6', colorB: '#ffd166' }],
      ['scope', { mode: 2, radius: 0.2, color: '#ffffff', glow: 0.7 }],
      ['merge', { gainA: 0.5, mode: 0 }],
      ['crt', { curve: 0.25, scan: 0.4 }],
    ],
    links: [[0, 'out', 3, 'a'], [1, 'out', 3, 'b'], [2, 'out', 3, 'c'], [3, 'out', 4, 'src']],
    pins: [[1, 'bars'], [0, 'lines'], [4, 'curve']],
  },
  {
    title: 'Lightning storm',
    nodes: [
      ['aurora', { glow: 1 }, { glow: 0.3 }],
      ['lightning', { rate: 0, bolts: 3, hold: 0.3 }],
      ['merge', { mode: 0 }],
      ['strobe', { mode: 3, amount: 0 }, { amount: 0.35 }],
    ],
    links: [['T', 'energy', 0, 'glow'], ['T', 'kick', 1, 'strike'], [0, 'out', 2, 'a'], [1, 'out', 2, 'b'], [2, 'out', 3, 'src'], ['T', 'kick', 3, 'amount']],
    pins: [[1, 'bolts'], [1, 'jag'], [0, 'colorA']],
  },
  {
    title: 'Iridescent glitch',
    nodes: [
      ['shape-3d', { shape: 2, size: 0.7, irid: 0.9 }, { displace: 0.6, size: 0.15 }],
      ['glitch', { amount: 0, rate: 8 }, { amount: 0.6 }],
      ['vhs', { amount: 0.5 }],
    ],
    links: [['T', 'bass', 0, 'displace'], ['T', 'kick', 0, 'size'], [0, 'out', 1, 'src'], ['T', 'snare', 1, 'amount'], [1, 'out', 2, 'src']],
    pins: [[0, 'shape'], [0, 'color'], [2, 'amount']],
  },
  {
    title: 'Swarm mandala',
    nodes: [
      ['swarm', { attractors: 4, pull: 1.4, swirl: 0.8, bright: 1.1, trail: 0.8, colorA: '#00e5ff', colorB: '#ff2bd6' }, { pull: 0.25, swirl: 0.3 }],
      ['kaleidoscope', { segments: 6, spin: 0.05, amount: 0 }, { amount: 1 }],
    ],
    links: [['T', 'bass', 0, 'pull'], ['T', 'hat', 0, 'swirl'], [0, 'out', 1, 'src'], ['P', 'out', 1, 'amount']],
    pins: [[0, 'attractors'], [0, 'colorA'], [1, 'segments']],
  },
  {
    title: 'Moshed maze',
    nodes: [
      ['truchet', { mode: 2, scale: 10, glow: 0.5, flow: 1.5 }, { flow: 0.15 }],
      ['datamosh', { amount: 0.2, motion: 0.4 }, { amount: 0.6 }],
      ['posterize', { levels: 5, mode: 2 }],
    ],
    links: [['T', 'energy', 0, 'flow'], [0, 'out', 1, 'src'], ['T', 'kick', 1, 'amount'], [1, 'out', 2, 'src']],
    pins: [[0, 'mode'], [0, 'colorA'], [1, 'blocks']],
  },
  {
    title: 'Smoke ring',
    nodes: [
      ['flow-field', { emitter: 1, spread: 0.6, bright: 1.2, colorA: '#00e5ff', colorB: '#ff2bd6' }, { flow: 0.3, evolve: 0.3 }],
      ['feedback', { decay: 0.82, zoom: 1.01, rotate: 0.004, hue: 0.01, mode: 0 }],
    ],
    links: [['T', 'energy', 0, 'flow'], ['T', 'mid', 0, 'evolve'], [0, 'out', 1, 'src']],
    pins: [[0, 'emitter'], [0, 'scale'], [1, 'decay']],
  },
  {
    title: 'Pop-art lava',
    nodes: [
      ['metaballs', { count: 8, size: 0.1, goo: 0.7, colorA: '#ff4f7b', colorB: '#ffd166' }, { size: 0.3 }],
      ['halftone', { mode: 1, size: 12 }, { size: 0.15 }],
    ],
    links: [['T', 'bass', 0, 'size'], [0, 'out', 1, 'src'], ['T', 'kick', 1, 'size']],
    pins: [[0, 'count'], [1, 'mode'], [0, 'colorA']],
  },
  {
    title: 'Fireworks over the grid',
    nodes: [
      ['grid-floor', { horizon: 0.35, speed: 0.6, glow: 0.4 }],
      ['sun', { size: 0.14, y: 0.3, glow: 0.4 }],
      ['bursts', { petals: 6, auto: 0.3, power: 1.1, bright: 1.5, size: 1.3 }],
      ['merge', { gainA: 0.6, gainB: 0.6, mode: 0 }],
    ],
    links: [['T', 'kick', 2, 'hit'], [0, 'out', 3, 'a'], [1, 'out', 3, 'b'], [2, 'out', 3, 'c']],
    pins: [[2, 'petals'], [2, 'gravity'], [2, 'colorA']],
  },
  {
    title: 'Laser show',
    nodes: [
      ['lasers', { mode: 1, count: 16, sweep: 1 }, { glow: 0.5 }],
      ['sparks', { mode: 1, amount: 0.4 }, { amount: 0.5 }],
      ['merge', { mode: 0 }],
      ['mirror', { mode: 0 }],
    ],
    links: [['T', 'kick', 0, 'glow'], ['T', 'hat', 1, 'amount'], [0, 'out', 2, 'a'], [1, 'out', 2, 'b'], [2, 'out', 3, 'src']],
    pins: [[0, 'mode'], [0, 'count'], [0, 'colorA']],
  },
  {
    title: 'Melting plasma',
    nodes: [
      ['plasma', { palette: 4, scale: 4, contrast: 2, warp: 1 }],
      ['pixel-sort', { threshold: 0.9, length: 0.5 }, { threshold: -0.6, length: 0.4 }],
      ['slices', { mode: 1, amount: 0.05, slices: 40, gap: 0.2 }, { amount: 0.4 }],
    ],
    links: [[0, 'out', 1, 'src'], ['P', 'out', 1, 'threshold'], ['T', 'bass', 1, 'length'], [1, 'out', 2, 'src'], ['T', 'energy', 2, 'amount']],
    pins: [[0, 'palette'], [1, 'dir'], [2, 'mode']],
  },
  {
    title: 'Sound tunnel',
    nodes: [
      ['spectrogram', { direction: 0, palette: 2, gain: 1.5 }],
      ['polar', { mode: 1, twist: 0.3, spin: 0.1 }],
      ['lens', { amount: 0.3 }, { amount: 0.3 }],
      ['grain', { amount: 0.15 }],
    ],
    links: [[0, 'out', 1, 'src'], [1, 'out', 2, 'src'], ['T', 'bass', 2, 'amount'], [2, 'out', 3, 'src']],
    pins: [[0, 'palette'], [1, 'twist'], [1, 'repeat']],
  },
];

// ── The oldschool demo ──────────────────────────────────────────────────────
// Sixteen scenes of the demoscene modules (Scroller, Text FX, Raster Bars, Interference, Twister
// and Plasma in its Amiga clothes), built like the showreel above: 'T' is the Track, 'P' the
// scene's four-bar ramp.
const OLDSCHOOL = [
  {
    title: 'Copper scroller',
    nodes: [
      ['raster-bars', { count: 9, palette: 8, back: 0.35, amp: 0.3 }, { amp: 0.12 }],
      ['scroller', { mode: 2, colors: 3, mirror: 0.7, y: 0.25, size: 0.15 }],
      ['blend', { mode: 0 }],
      ['crt', { curve: 0.15, scan: 0.35 }],
    ],
    links: [['T', 'bass', 0, 'amp'], [0, 'out', 2, 'base'], [1, 'out', 2, 'top'], [2, 'out', 3, 'src']],
    pins: [[1, 'text'], [1, 'mode'], [0, 'palette']],
  },
  {
    title: 'Moiré rings',
    nodes: [
      ['interference', { density: 36, travel: 0.45 }, { density: 0.12 }],
      ['text-fx', { text: 'MOIRÉ', effect: 2, amount: 0.7, size: 1.3, color: '#ff2bd6', color2: '#00e5ff', glow: 0.2 }],
      ['blend', { mode: 5 }],
    ],
    links: [['T', 'bass', 0, 'density'], ['T', 'kick', 1, 'hit'], [0, 'out', 2, 'base'], [1, 'out', 2, 'top']],
    pins: [[0, 'mode'], [0, 'density'], [1, 'text']],
  },
  {
    title: 'Amiga plasma',
    nodes: [
      ['plasma', { palette: 8, colors: 14, pixels: 6, cycle: 0.4, speed: 0.3, scale: 3 }, { shift: 0.15 }],
      ['scroller', { mode: 3, colors: 2, look: 1, shadow: 0.9, y: -0.45, size: 0.13, amp: 0.08, freq: 0.7,
        text: 'AN AMIGA PLASMA: FOURTEEN COLOURS, CHUNKY PIXELS AND THE PALETTE TURNING ROUND ... ' }],
      ['blend', { mode: 0 }],
    ],
    links: [['T', 'bass', 0, 'shift'], [0, 'out', 2, 'base'], [1, 'out', 2, 'top']],
    pins: [[0, 'palette'], [0, 'pixels'], [1, 'text']],
  },
  {
    title: 'Twister',
    nodes: [
      ['starfield', { speed: 0.3, density: 0.6 }],
      ['twister', { palette: 8, twist: 1.4, width: 0.17 }, { twist: 0.25 }],
      ['merge', { mode: 0 }],
    ],
    links: [['T', 'bass', 1, 'twist'], [0, 'out', 2, 'a'], [1, 'out', 2, 'b']],
    pins: [[1, 'palette'], [1, 'twist'], [1, 'stripes']],
  },
  {
    title: 'Typewriter',
    nodes: [
      ['raster-bars', { dir: 1, palette: 7, count: 5, back: 0.6, amp: 0.4, thick: 0.08 }],
      ['text-fx', { text: 'HELLO\nDANCEFLOOR', effect: 3, progress: 0, font: 1, color: '#c8f4ff', color2: '#7869c4', glow: 0.5 }, { progress: 1 }],
      ['blend', { mode: 0 }],
      ['crt', { curve: 0.2, scan: 0.5 }],
    ],
    links: [['P', 'out', 1, 'progress'], [0, 'out', 2, 'base'], [1, 'out', 2, 'top'], [2, 'out', 3, 'src']],
    pins: [[1, 'text'], [1, 'font'], [0, 'palette']],
  },
  {
    title: 'Decode',
    nodes: [
      ['interference', { mode: 1, combine: 1, sharp: 0.3, density: 22, color: '#0f3a44', color2: '#000000' }],
      ['text-fx', { text: 'PATCHWERK', effect: 4, progress: 0, look: 2, color: '#7dffb0', color2: '#00e5ff', glow: 0.8 }, { progress: 1 }],
      ['blend', { mode: 0 }],
    ],
    links: [['P', 'out', 1, 'progress'], [0, 'out', 2, 'base'], [1, 'out', 2, 'top']],
    pins: [[1, 'text'], [1, 'look'], [0, 'mode']],
  },
  {
    title: 'Bounce over the grid',
    nodes: [
      ['grid-floor', { horizon: 0.42, speed: 0.8 }],
      ['sun', { size: 0.16, y: 0.2 }],
      ['text-fx', { text: 'OLDSCHOOL', effect: 1, amount: 0.9, y: 0.28, size: 0.85, color: '#ffd166', color2: '#ff2bd6' }],
      ['merge', { mode: 2 }],
    ],
    links: [['T', 'kick', 2, 'hit'], [0, 'out', 3, 'a'], [1, 'out', 3, 'b'], [2, 'out', 3, 'c']],
    pins: [[2, 'text'], [2, 'effect'], [0, 'color']],
  },
  {
    title: 'Two scrollers',
    nodes: [
      ['raster-bars', { count: 3, palette: 5, back: 0.6, thick: 0.12, amp: 0.2 }, { amp: 0.3 }],
      ['scroller', { mode: 5, colors: 1, look: 1, y: 0.25, size: 0.2, amp: 0.12, color: '#ff2bd6', color2: '#00e5ff', shadow: 0.8,
        text: 'STRETCH ... AND STRETCH ... THE LETTERS GROW ON A SINE OF THEIR OWN ... ' }],
      ['scroller', { mode: 0, colors: 0, font: 1, y: -0.82, size: 0.07, speed: 9, shadow: 0, glow: 0, color: '#ffffff',
        text: 'AND DOWN HERE THE SMALL ONE, WITH THE CREDITS NOBODY READS ... CODE BY PATCHWERK ... MUSIC BY WHATEVER IS PLAYING ... ' }],
      ['blend', { mode: 0 }],
      ['blend', { mode: 0 }],
    ],
    links: [['T', 'bass', 0, 'amp'], [0, 'out', 3, 'base'], [1, 'out', 3, 'top'], [3, 'out', 4, 'base'], [2, 'out', 4, 'top']],
    pins: [[1, 'text'], [2, 'text'], [1, 'mode']],
  },
  {
    title: 'Kaleido moiré',
    nodes: [
      ['interference', { mode: 2, sources: 1, density: 60, travel: 0.5 }],
      ['kaleidoscope', { segments: 6, spin: 0.05 }, { zoom: 0.1 }],
      ['gradient-map', { preset: 1, cycle: 0.2 }],
    ],
    links: [[0, 'out', 1, 'src'], ['T', 'bass', 1, 'zoom'], [1, 'out', 2, 'src']],
    pins: [[0, 'mode'], [1, 'segments'], [2, 'preset']],
  },
  {
    title: 'Flip',
    nodes: [
      ['starfield', { speed: 0.6, streak: 0.4 }],
      ['text-fx', { text: 'AMIGA', effect: 11, font: 2, size: 1.5, color: '#e8eeff', color2: '#3a86ff', glow: 0.5 }],
      ['merge', { mode: 2 }],
    ],
    links: [['T', 'kick', 1, 'hit'], [0, 'out', 2, 'a'], [1, 'out', 2, 'b']],
    pins: [[1, 'text'], [1, 'effect'], [1, 'font']],
  },
  {
    title: 'C64',
    nodes: [
      ['plasma', { palette: 7, colors: 8, pixels: 8, cycle: -0.3, speed: 0.25, warp: 1 }, { warp: 0.25 }],
      ['text-fx', { text: 'READY.', effect: 9, look: 1, font: 1, amount: 0.4, size: 1.2, color: '#a5a5ff', color2: '#ffffff', glow: 0 }],
      ['blend', { mode: 0 }],
      ['crt', { curve: 0.3, scan: 0.6 }],
    ],
    links: [['T', 'bass', 0, 'warp'], ['T', 'kick', 1, 'hit'], [0, 'out', 2, 'base'], [1, 'out', 2, 'top'], [2, 'out', 3, 'src']],
    pins: [[1, 'text'], [0, 'palette'], [0, 'pixels']],
  },
  {
    title: 'Wobbly logo',
    nodes: [
      ['raster-bars', { count: 12, amp: 0.45, thick: 0.03, palette: 0, back: 0 }],
      ['text-fx', { text: 'PATCHWERK', effect: 10, amount: 0.25, look: 1, size: 0.85, color: '#ffffff', color2: '#ffd166' }],
      ['wave-warp', { amount: 0.03, freq: 6, mode: 0 }],
      ['blend', { mode: 0 }],
    ],
    links: [['T', 'kick', 1, 'hit'], [1, 'out', 2, 'src'], [0, 'out', 3, 'base'], [2, 'out', 3, 'top']],
    pins: [[1, 'text'], [2, 'amount'], [0, 'count']],
  },
  {
    title: 'Greetings drop in',
    nodes: [
      ['raster-bars', { palette: 2, count: 8, back: 0.5 }],
      ['text-fx', { text: 'GREETINGS', effect: 6, progress: 0, stagger: 0.7, size: 1.2, color: '#ffffff', color2: '#ffd166' }, { progress: 1 }],
      ['blend', { mode: 0 }],
    ],
    links: [['P', 'out', 1, 'progress'], [0, 'out', 2, 'base'], [1, 'out', 2, 'top']],
    pins: [[1, 'text'], [1, 'effect'], [0, 'palette']],
  },
  {
    title: 'Squares XOR',
    nodes: [
      ['interference', { mode: 3, sources: 1, density: 30, color: '#00e5ff', color2: '#140022' }, { density: 0.1 }],
      ['strobe', { mode: 1, amount: 0 }, { amount: 0.5 }],
      ['crt', { curve: 0.1, scan: 0.3 }],
    ],
    links: [['T', 'bass', 0, 'density'], [0, 'out', 1, 'src'], ['T', 'kick', 1, 'amount'], [1, 'out', 2, 'src']],
    pins: [[0, 'mode'], [0, 'color'], [0, 'sources']],
  },
  {
    title: 'Credits',
    nodes: [
      ['gradient', { mode: 1, colorA: '#1b0b3a', colorB: '#000000' }],
      ['text-fx', { text: 'CODE  ART  MUSIC', effect: 12, progress: 0, stagger: 0.8, size: 0.9, color: '#ffffff', color2: '#00e5ff' }, { progress: 1 }],
      ['scroller', { mode: 1, colors: 2, y: -0.6, size: 0.1, amp: 0.04, shadow: 0.5, text: 'THANK YOU FOR WATCHING ... SEE YOU AT THE NEXT PARTY ... ' }],
      ['merge', { mode: 2 }],
    ],
    links: [['P', 'out', 1, 'progress'], [0, 'out', 3, 'a'], [1, 'out', 3, 'b'], [2, 'out', 3, 'c']],
    pins: [[1, 'text'], [2, 'text'], [1, 'effect']],
  },
  {
    title: 'Everything at once',
    nodes: [
      ['plasma', { palette: 8, colors: 10, pixels: 8, cycle: 0.5, speed: 0.4 }],
      ['raster-bars', { count: 6, back: 0, palette: 5, thick: 0.04 }, { amp: 0.1 }],
      ['twister', { palette: 3, width: 0.12, x: -0.6 }],
      ['scroller', { mode: 2, colors: 3, mirror: 0.6, y: 0.2, size: 0.14 }],
      ['blend', { mode: 0 }],
      ['blend', { mode: 0 }],
      ['blend', { mode: 0 }],
    ],
    links: [['T', 'bass', 1, 'amp'], [0, 'out', 4, 'base'], [1, 'out', 4, 'top'], [4, 'out', 5, 'base'], [2, 'out', 5, 'top'], [5, 'out', 6, 'base'], [3, 'out', 6, 'top']],
    pins: [[3, 'text'], [0, 'palette'], [3, 'mode']],
  },
];


// The second half: sprites, dots and Kefrens bars. Sprites is the DYSP and the shadebobs, Plotter
// the dot sphere, tunnel, flag and vector balls, and the rotozoomer is a Checker turned by Transform.
const OLDSCHOOL_2 = [
  {
    title: 'Sprite DYSP',
    nodes: [
      ['raster-bars', { count: 4, palette: 7, back: 0.7, amp: 0.4, thick: 0.03, shine: 0.3 }],
      ['sprites', { path: 0, count: 48, palette: 5, spread: 0.18 }, { width: 0.15 }],
      ['scroller', { mode: 1, colors: 3, y: -0.82, size: 0.08, amp: 0.03, shadow: 0.6,
        text: 'FORTY-EIGHT SPRITES ON A DYSP ... EACH ONE ITS OWN Y ... ' }],
      ['blend', { mode: 0 }],
      ['blend', { mode: 0 }],
    ],
    links: [['T', 'bass', 1, 'width'], [0, 'out', 3, 'base'], [1, 'out', 3, 'top'], [3, 'out', 4, 'base'], [2, 'out', 4, 'top']],
    pins: [[1, 'path'], [1, 'count'], [2, 'text']],
  },
  {
    title: 'Shadebobs',
    nodes: [
      ['sprites', { path: 1, count: 10, style: 0, trail: 0.96, palette: 2, fx: 3, fy: 2, size: 1.8, bright: 0.5, spread: 0.6, speed: 0.4 }, { size: 0.15 }],
      ['posterize', { levels: 8, mode: 0 }],
    ],
    links: [['T', 'bass', 0, 'size'], [0, 'out', 1, 'src']],
    pins: [[0, 'palette'], [0, 'trail'], [0, 'fx']],
  },
  {
    title: 'Dot sphere',
    nodes: [
      ['plotter', { shape: 0, dots: 1600, pulse: 0.4, palette: 6 }, { radius: 0.08 }],
      ['scroller', { mode: 0, colors: 2, y: -0.78, size: 0.1, shadow: 0.5, text: 'SIXTEEN HUNDRED DOTS AND NOT ONE POLYGON ... ' }],
      ['blend', { mode: 0 }],
    ],
    links: [['T', 'kick', 0, 'radius'], [0, 'out', 2, 'base'], [1, 'out', 2, 'top']],
    pins: [[0, 'shape'], [0, 'dots'], [1, 'text']],
  },
  {
    title: 'Dot morph',
    nodes: [
      ['plotter', { shape: 1, shape2: 2, dots: 2400, colorby: 2, palette: 8, size: 1.5, radius: 0.5 }, { morph: 1 }],
    ],
    links: [['P', 'out', 0, 'morph']],
    pins: [[0, 'shape'], [0, 'shape2'], [0, 'palette']],
  },
  {
    title: 'Kefrens',
    nodes: [
      ['kefrens', { palette: 8, top: 0.32 }, { amp: 0.2 }],
      ['text-fx', { text: 'KEFRENS BARS', effect: 0, amount: 0.6, y: 0.78, size: 0.7, look: 1, color: '#ffffff', color2: '#ffd166' }, { amount: 0.4 }],
      ['blend', { mode: 0 }],
    ],
    links: [['T', 'bass', 0, 'amp'], ['T', 'kick', 1, 'amount'], [0, 'out', 2, 'base'], [1, 'out', 2, 'top']],
    pins: [[0, 'palette'], [0, 'freq'], [1, 'text']],
  },
  {
    title: 'Dot tunnel',
    nodes: [
      ['plotter', { shape: 6, dots: 3200, palette: 0, flow: 1.2, rz: 0.3, trail: 0.4 }],
      ['text-fx', { text: 'WARP', effect: 2, amount: 0.8, size: 1.4, color: '#ffffff', color2: '#00e5ff', glow: 0.6 }],
      ['merge', { mode: 2 }],
    ],
    links: [['T', 'kick', 1, 'hit'], [0, 'out', 2, 'a'], [1, 'out', 2, 'b']],
    pins: [[0, 'flow'], [0, 'palette'], [1, 'text']],
  },
  {
    title: 'Dot flag',
    nodes: [
      ['plotter', { shape: 5, dots: 2400, colorby: 1, palette: 8, size: 1.4, shade: 0.5, bright: 1.6, radius: 0.45 }, { flow: 0.2 }],
      ['crt', { curve: 0.2, scan: 0.5 }],
    ],
    links: [['T', 'bass', 0, 'flow'], [0, 'out', 1, 'src']],
    pins: [[0, 'palette'], [0, 'flow'], [0, 'dots']],
  },
  {
    title: 'Vector balls',
    nodes: [
      ['starfield', { speed: 0.15, density: 0.3, streak: 0 }],
      ['plotter', { shape: 3, dots: 64, style: 1, size: 9, colorby: 2, palette: 5, radius: 0.75 }, { radius: 0.15 }],
      ['merge', { mode: 2 }],
    ],
    links: [['T', 'kick', 1, 'radius'], [0, 'out', 2, 'a'], [1, 'out', 2, 'b']],
    pins: [[1, 'shape'], [1, 'dots'], [1, 'palette']],
  },
  {
    title: 'Rotozoomer',
    nodes: [
      ['checker', { scale: 6, colorA: '#ffd166', colorB: '#3a0ca3' }],
      ['lfo', { rate: 0.125, sync: 1 }],
      ['transform', { zoom: 0.6, spin: 0.25, edge: 2 }, { zoom: 0.25 }],
      ['text-fx', { text: 'ROTOZOOM', effect: 9, amount: 0.5, size: 1.1, look: 1, color: '#ffffff', color2: '#ff2bd6' }],
      ['blend', { mode: 0 }],
    ],
    links: [[0, 'out', 2, 'src'], [1, 'out', 2, 'zoom'], ['T', 'kick', 3, 'hit'], [2, 'out', 4, 'base'], [3, 'out', 4, 'top']],
    pins: [[0, 'scale'], [2, 'spin'], [3, 'text']],
  },
  {
    title: 'Ball wave',
    nodes: [
      ['kefrens', { palette: 3, colors: 0.5, top: 0.55, amp: 0.5, width: 0.05 }, { amp: 0.3 }],
      ['sprites', { path: 3, count: 36, palette: 8, fx: 3, fy: 2, height: 0.35, depth: 0.5 }, { height: 0.25 }],
      ['blend', { mode: 0 }],
    ],
    links: [['T', 'kick', 0, 'amp'], ['T', 'bass', 1, 'height'], [0, 'out', 2, 'base'], [1, 'out', 2, 'top']],
    pins: [[1, 'path'], [1, 'count'], [1, 'palette']],
  },
  {
    title: 'Knot',
    nodes: [
      ['gradient', { mode: 1, colorA: '#2a0845', colorB: '#000000' }],
      ['plotter', { shape: 7, dots: 3600, style: 1, size: 1.6, colorby: 2, palette: 4, radius: 0.36, rx: 0.12, ry: 0.2, rz: 0.15 }, { radius: 0.08 }],
      ['merge', { mode: 2 }],
    ],
    links: [['T', 'bass', 1, 'radius'], [0, 'out', 2, 'a'], [1, 'out', 2, 'b']],
    pins: [[1, 'shape'], [1, 'palette'], [1, 'style']],
  },
  {
    title: 'Bouncing balls',
    nodes: [
      ['grid-floor', { horizon: 0.42, speed: 0.6 }],
      ['sun', { size: 0.14, y: 0.22 }],
      ['sprites', { path: 4, count: 24, palette: 0, fx: 1.5, fy: 3, spread: 0.3, height: 0.8 }, { size: 0.1 }],
      ['merge', { mode: 2 }],
    ],
    links: [['T', 'kick', 2, 'size'], [0, 'out', 3, 'a'], [1, 'out', 3, 'b'], [2, 'out', 3, 'c']],
    pins: [[2, 'count'], [2, 'fy'], [2, 'palette']],
  },
  {
    title: 'Sprite spiral',
    nodes: [
      ['sprites', { path: 5, count: 120, style: 0, trail: 0.6, palette: 3, size: 0.8 }, { size: 0.12 }],
      ['kaleidoscope', { segments: 6, spin: 0.05 }, { zoom: 0.08 }],
    ],
    links: [['T', 'kick', 0, 'size'], ['T', 'bass', 1, 'zoom'], [0, 'out', 1, 'src']],
    pins: [[0, 'count'], [0, 'palette'], [1, 'segments']],
  },
  {
    title: 'Kefrens scroller',
    nodes: [
      ['kefrens', { palette: 5, colors: 3, freq: 4, freq2: 9, top: 0.1 }, { amp: 0.2 }],
      ['scroller', { mode: 2, colors: 3, y: 0.0, size: 0.16, shadow: 0.9, mirror: 0,
        text: 'BARS BEHIND, LETTERS IN FRONT, THE WAY IT ALWAYS WAS ... ' }],
      ['blend', { mode: 0 }],
    ],
    links: [['T', 'bass', 0, 'amp'], [0, 'out', 2, 'base'], [1, 'out', 2, 'top']],
    pins: [[0, 'palette'], [1, 'text'], [1, 'mode']],
  },
  {
    title: 'Starball',
    nodes: [
      ['raster-bars', { count: 6, palette: 3, back: 0.15, amp: 0.45, thick: 0.02, shine: 0.3 }, { amp: 0.2 }],
      ['plotter', { shape: 0, dots: 500, style: 1, size: 2.6, colorby: 2, palette: 5, shade: 0.4, pulse: 0.5, radius: 0.38 }, { radius: 0.1 }],
      ['blend', { mode: 0 }],
    ],
    links: [['T', 'bass', 0, 'amp'], ['T', 'kick', 1, 'radius'], [0, 'out', 2, 'base'], [1, 'out', 2, 'top']],
    pins: [[1, 'dots'], [1, 'palette'], [1, 'pulse']],
  },
  {
    title: 'Finale',
    nodes: [
      ['kefrens', { palette: 8, top: 0.45, amp: 0.9 }],
      ['plotter', { shape: 0, shape2: 7, dots: 1800, colorby: 2, palette: 5, radius: 0.3 }, { morph: 1 }],
      ['sprites', { path: 2, count: 20, palette: 2, width: 0.9, height: 0.85 }],
      ['scroller', { mode: 3, colors: 2, y: 0.8, size: 0.11, amp: 0.06, text: 'THAT WAS THE OLDSCHOOL DEMO ... PRESS PLAY AGAIN ... ' }],
      ['blend', { mode: 0 }],
      ['blend', { mode: 0 }],
      ['blend', { mode: 0 }],
    ],
    links: [['P', 'out', 1, 'morph'], [0, 'out', 4, 'base'], [1, 'out', 4, 'top'], [4, 'out', 5, 'base'], [2, 'out', 5, 'top'], [5, 'out', 6, 'base'], [3, 'out', 6, 'top']],
    pins: [[3, 'text'], [1, 'shape2'], [0, 'palette']],
  },
];

// Lays the scenes out as four banks of four. The Clock's four-bar ramp, through
// a Gate, gives one pulse as each scene starts (on the bar line); it steps one
// Sequencer through the scenes of a bank, and a second Gate steps the bank
// Sequencer each time the first wraps round. When the track loops, the count
// goes on, so a short track still shows every scene over a few passes.
//
// More than sixteen scenes make sets of sixteen (four banks each), and a third Sequencer, stepped
// each time the bank Sequencer wraps round, picks the set.
function showreel(scenes) {
  const nodes = [], links = [], groups = [];
  const cols = Math.ceil(scenes.length / 4), sets = Math.ceil(cols / 4);
  const bankX = C(1) + Math.max(cols, 4) * 330;
  nodes.push(
    N('t', 'track', C(0), 40),
    N('c1', 'clock', C(0), 700),
    N('c2', 'gate', C(0), 960, { level: 0.5 }),
    N('c4', 'sequencer', C(0), 1120, { clock: 4, steps: 4, s1: 0, s2: 0.34, s3: 0.67, s4: 1 }),
    N('c6', 'gate', C(0), 1520, { level: 0.1 }),
    N('c5', 'sequencer', C(0), 1680, { clock: 4, steps: 4, s1: 0, s2: 0.34, s3: 0.67, s4: 1 }),
  );
  links.push(['c1', 'bar4', 'c2', 'in'], ['c2', 'inv', 'c4', 'trigger'], ['c4', 'index', 'c6', 'in'], ['c6', 'inv', 'c5', 'trigger']);
  const banks = ['a', 'b', 'c', 'd'];
  scenes.forEach((sc, k) => {
    const gid = `g${k + 1}`, col = Math.floor(k / 4), row = k % 4;
    const x = C(1) + col * 330, y = 40 + row * 430;
    const id = (i) => (i === 'T' ? 't' : `s${k + 1}n${i}`);
    sc.nodes.forEach(([type, params, depth], i) => nodes.push(G(gid, id(i), type, x + (i % 3) * 250, y + Math.floor(i / 3) * 330, params, depth)));
    for (const [from, fp, to, tp] of sc.links) links.push(from === 'P' ? ['c1', 'bar4', id(to), tp] : [id(from), fp, id(to), tp]);
    links.push([id(sc.nodes.length - 1), 'out', `b${col}`, banks[row]]);
    groups.push({ id: gid, title: sc.title, open: false, exposed: sc.pins.map(([i, param]) => ({ node: id(i), param })) });
  });
  const mid = (s) => (sets === 1 ? 'm' : `m${s}`);
  for (let b = 0; b < Math.max(cols, 4); b++) {
    nodes.push(N(`b${b}`, 'switch', bankX, 160 + b * 420, { count: 2 }, { index: 1 }));
    links.push(['c4', 'out', `b${b}`, 'index'], [`b${b}`, 'out', mid(Math.floor(b / 4)), banks[b % 4]]);
  }
  for (let s = 0; s < sets; s++) {
    nodes.push(N(mid(s), 'switch', bankX + 300, 700 + s * 1680, { count: 2 }, { index: 1 }));
    links.push(['c5', 'out', mid(s), 'index']);
  }
  let last = 'm', x = bankX + 600;
  if (sets > 1) {
    const steps = Object.fromEntries(Array.from({ length: sets }, (_, k) => [`s${k + 1}`, k ? k / 3 + 0.01 : 0]));
    nodes.push(
      N('c8', 'gate', C(0), 2080, { level: 0.1 }),
      N('c7', 'sequencer', C(0), 2240, { clock: 4, steps: sets, ...steps }),
      N('top', 'switch', x, 700, { count: sets - 2 }, { index: 1 }),
    );
    links.push(['c5', 'index', 'c8', 'in'], ['c8', 'inv', 'c7', 'trigger'], ['c7', 'out', 'top', 'index']);
    for (let s = 0; s < sets; s++) links.push([mid(s), 'out', 'top', banks[s]]);
    last = 'top';
    x += 300;
  }
  nodes.push(
    N('f1', 'bloom', x, 700, { intensity: 0.5, threshold: 0.5, radius: 0.5 }, { intensity: 0.4 }),
    N('f2', 'vignette', x + 300, 700),
    N('out', 'output', x + 600, 740),
  );
  links.push([last, 'out', 'f1', 'src'], ['t', 'energy', 'f1', 'intensity'], ['f1', 'out', 'f2', 'src'], ['f2', 'out', 'out', 'src']);
  return { ...patch(nodes, links), groups };
}

export const PRESETS = [
  {
    name: 'Acid tunnel',
    patch: patch(
      [
        N('n1', 'track', C(0), 40),
        N('n2', 'tunnel', C(1), 40, { texture: 1, shape: 2, speed: 0.7, twist: 0.6, density: 2.5, glow: 0.45, colorA: '#ff2a6d', colorB: '#05d9e8' }, { speed: 0.3, glow: 0.6 }),
        N('n3', 'sequencer', C(0), 520, { clock: 3, steps: 4, s1: 0.1, s2: 0.35, s3: 0.6, s4: 0.85 }),
        N('n4', 'rgb-split', C(2), 40, { amount: 0, mode: 1, style: 1 }, { amount: 0.5 }),
        N('n5', 'bloom', C(3), 40, { intensity: 1.1, threshold: 0.35, radius: 0.6 }, { intensity: 0.4 }),
        N('n6', 'output', C(4), 80),
      ],
      [
        ['n1', 'bass', 'n2', 'speed'],
        ['n1', 'kick', 'n2', 'glow'],
        ['n3', 'out', 'n2', 'shape'],
        ['n2', 'out', 'n4', 'src'],
        ['n1', 'kick', 'n4', 'amount'],
        ['n4', 'out', 'n5', 'src'],
        ['n1', 'energy', 'n5', 'intensity'],
        ['n5', 'out', 'n6', 'src'],
      ],
    ),
  },
  {
    name: 'Kaleido feedback',
    patch: patch(
      [
        N('n1', 'track', C(0), 40),
        N('n2', 'truchet', C(1), 40, { mode: 0, scale: 7, width: 0.1, speed: 0.15, dash: 0.4, flow: 1.2, glow: 0.6, colorA: '#05d9e8', colorB: '#ff2a6d' }, { flow: 0.3, width: 0.25 }),
        N('n3', 'kaleidoscope', C(2), 40, { segments: 1, spin: 0.12, zoom: 1.1, offset: 0.15 }, { zoom: 0.08, segments: 1 }),
        N('n4', 'feedback', C(3), 40, { decay: 0.8, zoom: 1.015, rotate: 0.01, hue: 0.006 }, { zoom: 0.3 }),
        N('n5', 'color-adjust', C(4), 40, { contrast: 1.15, saturation: 1.2, spin: 0.04 }),
        N('n6', 'output', C(5), 80),
        N('n7', 'sequencer', C(1), 520, { clock: 3, steps: 4, s1: 0.33, s2: 0.47, s3: 0.33, s4: 0.73 }, { }),
      ],
      [
        ['n1', 'mid', 'n2', 'flow'],
        ['n1', 'bass', 'n2', 'width'],
        ['n2', 'out', 'n3', 'src'],
        ['n1', 'bass', 'n3', 'zoom'],
        ['n7', 'out', 'n3', 'segments'],
        ['n3', 'out', 'n4', 'src'],
        ['n1', 'kick', 'n4', 'zoom'],
        ['n4', 'out', 'n5', 'src'],
        ['n5', 'out', 'n6', 'src'],
      ],
    ),
  },
  {
    name: 'Spectrum lasers',
    patch: patch(
      [
        N('n1', 'track', C(0), 40),
        N('n2', 'spectrum-bars', C(1), 40, { mode: 2, mirror: 1, bars: 64, radius: 0.16, height: 0.45, glow: 0.4 }, { radius: 0.15 }),
        N('n3', 'scope', C(1), 560, { mode: 2, radius: 0.12, glow: 0.6, color: '#ffe66d' }, { glow: 0.5 }),
        N('n4', 'lasers', C(2), 40, { mode: 2, count: 16, spread: 360, sweep: 0.4, y: 0.5, glow: 0.6, flicker: 0, colorA: '#00ff6a', colorB: '#7b2cff' }, { flicker: 1 }),
        N('n5', 'merge', C(3), 40, { mode: 1, gainC: 0.8 }),
        N('n6', 'feedback', C(4), 40, { decay: 0.82, zoom: 1.03, rotate: -0.008 }),
        N('n7', 'bloom', C(5), 40, { intensity: 1.3, threshold: 0.3 }),
        N('n8', 'output', C(6), 80),
      ],
      [
        ['n1', 'kick', 'n2', 'radius'],
        ['n1', 'snare', 'n3', 'glow'],
        ['n1', 'hat', 'n4', 'flicker'],
        ['n2', 'out', 'n5', 'a'],
        ['n3', 'out', 'n5', 'b'],
        ['n4', 'out', 'n5', 'c'],
        ['n5', 'out', 'n6', 'src'],
        ['n6', 'out', 'n7', 'src'],
        ['n7', 'out', 'n8', 'src'],
      ],
    ),
  },
  {
    name: 'Outrun',
    patch: patch(
      [
        N('n1', 'track', C(0), 40),
        N('n2', 'starfield', C(1), 40, { speed: 0.25, density: 0.35, streak: 0.12, size: 0.9 }, { speed: 0.06 }),
        N('n3', 'sun', C(1), 400, { size: 0.26, y: 0.6, slits: 9, glow: 0.7 }, { size: 0.12 }),
        N('n4', 'grid-floor', C(1), 820, { horizon: 0.42, speed: 0.6, density: 10, glow: 0.6 }, { speed: 0.25 }),
        N('n5', 'merge', C(2), 300, { mode: 1, gainA: 0.45 }),
        N('n6', 'text', C(2), 700, { text: 'PATCHWERK', font: 3, size: 0.42, y: 0.84, glow: 1.2, color: '#00e5ff' }, { glow: 0.3 }),
        N('n7', 'blend', C(3), 300, { mode: 2 }),
        N('n8', 'crt', C(4), 300, { curve: 0.25, scan: 0.45 }),
        N('n9', 'output', C(5), 340),
      ],
      [
        ['n1', 'energy', 'n2', 'speed'],
        ['n1', 'kick', 'n3', 'size'],
        ['n1', 'bass', 'n4', 'speed'],
        ['n2', 'out', 'n5', 'a'],
        ['n3', 'out', 'n5', 'b'],
        ['n4', 'out', 'n5', 'c'],
        ['n1', 'snare', 'n6', 'glow'],
        ['n5', 'out', 'n7', 'base'],
        ['n6', 'out', 'n7', 'top'],
        ['n7', 'out', 'n8', 'src'],
        ['n8', 'out', 'n9', 'src'],
      ],
    ),
  },
  {
    name: 'Ridges',
    patch: patch(
      [
        N('n1', 'track', C(0), 40),
        N('n2', 'ridges', C(1), 40, { lines: 34, height: 0.25, history: 0.7 }, { height: 0.2 }),
        N('n3', 'rgb-split', C(2), 40, { amount: 0.002, mode: 0 }, { amount: 0.25 }),
        N('n4', 'grain', C(3), 40, { amount: 0.18 }),
        N('n5', 'vignette', C(4), 40, { amount: 0.7 }),
        N('n6', 'output', C(5), 80),
      ],
      [
        ['n1', 'kick', 'n2', 'height'],
        ['n2', 'out', 'n3', 'src'],
        ['n1', 'hat', 'n3', 'amount'],
        ['n3', 'out', 'n4', 'src'],
        ['n4', 'out', 'n5', 'src'],
        ['n5', 'out', 'n6', 'src'],
      ],
    ),
  },
  {
    name: 'Glitch switcher',
    patch: patch(
      [
        N('n1', 'track', C(0), 40),
        N('n2', 'voronoi', C(1), 40, { mode: 1, scale: 6, glow: 0.5 }, { scale: 0.15 }),
        N('n3', 'gradient-map', C(2), 40, { preset: 1, cycle: 0 }),
        N('n4', 'truchet', C(1), 520, { mode: 1, scale: 10, dash: 0.5, flow: 1.5, glow: 0.5 }),
        N('n5', 'julia', C(1), 900, { palette: 0, zoom: 1.4, cycle: 0.3 }, { zoom: 0.1 }),
        N('n6', 'sequencer', C(0), 520, { clock: 2, steps: 8, s1: 0.1, s2: 0.1, s3: 0.4, s4: 0.1, s5: 0.4, s6: 0.7, s7: 0.4, s8: 0.7 }),
        N('n7', 'switch', C(3), 300, { mode: 0, count: 1 }, { index: 1 }),
        N('n8', 'glitch', C(4), 300, { amount: 0, rate: 10 }, { amount: 0.8 }),
        N('n9', 'strobe', C(5), 300, { amount: 0, mode: 3 }, { amount: 0.6 }),
        N('n10', 'output', C(6), 340),
      ],
      [
        ['n1', 'bass', 'n2', 'scale'],
        ['n2', 'out', 'n3', 'src'],
        ['n1', 'kick', 'n5', 'zoom'],
        ['n3', 'out', 'n7', 'a'],
        ['n4', 'out', 'n7', 'b'],
        ['n5', 'out', 'n7', 'c'],
        ['n6', 'out', 'n7', 'index'],
        ['n7', 'out', 'n8', 'src'],
        ['n1', 'snare', 'n8', 'amount'],
        ['n8', 'out', 'n9', 'src'],
        ['n1', 'downbeat', 'n9', 'amount'],
        ['n9', 'out', 'n10', 'src'],
      ],
    ),
  },
  {
    name: 'Gemstone',
    patch: patch(
      [
        N('n1', 'track', C(0), 40),
        N('n2', 'gradient', C(1), 40, { mode: 1, colorA: '#2a0a3d', colorB: '#05010a', repeat: 1 }),
        N('n3', 'shape-3d', C(1), 420, { shape: 3, size: 0.7, spinX: 0.25, spinY: 0.4, irid: 0.9, rim: 0.7, color: '#ffb000', rimColor: '#ff2a6d' }, { displace: 0.6, size: 0.1 }),
        N('n4', 'blend', C(2), 200, { mode: 0 }),
        N('n5', 'feedback', C(3), 200, { decay: 0.7, zoom: 1.01, rotate: 0, mode: 0 }),
        N('n6', 'bloom', C(4), 200, { intensity: 0.9, threshold: 0.55 }),
        N('n7', 'output', C(5), 240),
      ],
      [
        ['n1', 'bass', 'n3', 'displace'],
        ['n1', 'kick', 'n3', 'size'],
        ['n2', 'out', 'n4', 'base'],
        ['n3', 'out', 'n4', 'top'],
        ['n4', 'out', 'n5', 'src'],
        ['n5', 'out', 'n6', 'src'],
        ['n6', 'out', 'n7', 'src'],
      ],
    ),
  },
  {
    name: 'Kick-pumped noise',
    patch: patch(
      [
        N('n1', 'track', C(0), 80),
        N('n2', 'noise', C(1), 40, { scale: 2.2, speed: 0.15, warp: 1.2 }, { warp: 0.35, speed: 0.25 }),
        N('n3', 'gradient-map', C(2), 40, { preset: 1, cycle: 0.08 }),
        N('n4', 'feedback', C(3), 40, { decay: 0.86, zoom: 1.015, rotate: 0.006 }, { zoom: 0.25 }),
        N('n5', 'text', C(3), 480, { text: 'PATCHWERK', size: 0.8, glow: 0.8, color: '#ffffff' }, { size: 0.08 }),
        N('n6', 'blend', C(4), 200, { mode: 2, opacity: 0.9 }),
        N('n7', 'output', C(5), 240),
      ],
      [
        ['n1', 'bass', 'n2', 'warp'],
        ['n1', 'mid', 'n2', 'speed'],
        ['n2', 'out', 'n3', 'src'],
        ['n3', 'out', 'n4', 'src'],
        ['n1', 'kick', 'n4', 'zoom'],
        ['n1', 'kick', 'n5', 'size'],
        ['n4', 'out', 'n6', 'base'],
        ['n5', 'out', 'n6', 'top'],
        ['n6', 'out', 'n7', 'src'],
      ],
    ),
  },
  {
    name: 'DJ rig',
    patch: {
      ...patch(
        [
          N('n1', 'track', C(0), 40),
          N('n2', 'tunnel', C(1), 40, { texture: 1, shape: 2, speed: 0.7, twist: 0.6, density: 2.5, glow: 0.45, colorA: '#ff2a6d', colorB: '#05d9e8' }, { speed: 0.3, glow: 0.4 }),
          N('n3', 'truchet', C(1), 500, { mode: 0, scale: 7, width: 0.1, speed: 0.15, dash: 0.4, flow: 1.2, glow: 0.6, colorA: '#05d9e8', colorB: '#ff2a6d' }, { flow: 0.3 }),
          N('n4', 'kaleidoscope', C(2), 500, { segments: 6, spin: 0.12, zoom: 1.1, offset: 0.15 }, { zoom: 0.08 }),
          N('n5', 'plasma', C(1), 960, { scale: 2, speed: 0.15, warp: 1, bands: 1.2, contrast: 0.9, palette: 3 }, { warp: 0.4 }),
          N('n6', 'lasers', C(1), 1420, { mode: 2, count: 16, spread: 360, sweep: 0.5, y: 0.5, glow: 0.7, fade: 0.4, colorA: '#00ff6a', colorB: '#7b2cff' }, { glow: 0.4, sweep: 0.3 }),
          N('n7', 'merge', C(3), 500, { mode: 0, gainA: 1, gainB: 0, gainC: 0, gainD: 0 }),
          N('n8', 'feedback', C(4), 40, { decay: 0, zoom: 1.02, rotate: 0.006, mode: 0 }),
          N('n9', 'rgb-split', C(5), 40, { amount: 0, mode: 1, style: 1 }, { amount: 0 }),
          N('n10', 'glitch', C(6), 40, { amount: 0, rate: 8 }, { amount: 0 }),
          N('n11', 'bloom', C(7), 40, { intensity: 0.7, threshold: 0.4, radius: 0.6 }, { intensity: 0.3 }),
          N('n12', 'output', C(8), 80, { brightness: 1 }),
        ],
        [
          ['n1', 'bass', 'n2', 'speed'],
          ['n1', 'kick', 'n2', 'glow'],
          ['n1', 'mid', 'n3', 'flow'],
          ['n1', 'bass', 'n4', 'zoom'],
          ['n1', 'energy', 'n5', 'warp'],
          ['n1', 'kick', 'n6', 'glow'],
          ['n1', 'high', 'n6', 'sweep'],
          ['n2', 'out', 'n7', 'a'],
          ['n3', 'out', 'n4', 'src'],
          ['n4', 'out', 'n7', 'b'],
          ['n5', 'out', 'n7', 'c'],
          ['n6', 'out', 'n7', 'd'],
          ['n7', 'out', 'n8', 'src'],
          ['n8', 'out', 'n9', 'src'],
          ['n1', 'kick', 'n9', 'amount'],
          ['n9', 'out', 'n10', 'src'],
          ['n1', 'hat', 'n10', 'amount'],
          ['n10', 'out', 'n11', 'src'],
          ['n1', 'kick', 'n11', 'intensity'],
          ['n11', 'out', 'n12', 'src'],
        ],
      ),
      rig: {
        brief: 'Open slowly and save the lasers and the tunnel for the big moments. Calm in breakdowns, relentless in drops.',
        groups: [
          {
            name: 'look',
            question: 'Which look suits the next phrase?',
            every: 16,
            on_section: true,
            ordered: false,
            moves: [
              { name: 'kaleido', description: 'Woven cyan and pink kaleidoscope, hypnotic, medium energy. For grooves and steady passages.', glide: 2, ops: [{ op: 'set', id: 'n7', params: { gainA: 0, gainB: 1, gainC: 0, gainD: 0 }, depth: {} }] },
              { name: 'tunnel', description: 'A neon hexagon tunnel rushing forward on the bass. Fast and aggressive. For drops.', glide: 1, ops: [{ op: 'set', id: 'n7', params: { gainA: 1, gainB: 0, gainC: 0, gainD: 0 }, depth: {} }] },
              { name: 'smoke', description: 'Slow icy blue plasma, soft and nearly still. For breakdowns, intros and quiet passages.', glide: 4, ops: [{ op: 'set', id: 'n7', params: { gainA: 0, gainB: 0, gainC: 0.4, gainD: 0 }, depth: {} }] },
              { name: 'lasers', description: 'Green and violet laser beams spinning on black, flashing on the kick. Sparse and huge. For peaks.', glide: 1, ops: [{ op: 'set', id: 'n7', params: { gainA: 0, gainB: 0, gainC: 0, gainD: 1 }, depth: {} }] },
            ],
          },
          {
            name: 'texture',
            question: 'Which surface treatment suits the next bars?',
            every: 8,
            on_section: true,
            ordered: false,
            moves: [
              { name: 'clean', description: 'The picture as it is, sharp and clear. For calm passages and to give the eyes a rest.', glide: 1, ops: [{ op: 'set', id: 'n8', params: { decay: 0 }, depth: {} }, { op: 'set', id: 'n9', params: {}, depth: { amount: 0 } }, { op: 'set', id: 'n10', params: {}, depth: { amount: 0 } }] },
              { name: 'trails', description: 'Long dreamy echoes that smear everything into motion. For builds and breakdowns.', glide: 1, ops: [{ op: 'set', id: 'n8', params: { decay: 0.84 }, depth: {} }, { op: 'set', id: 'n9', params: {}, depth: { amount: 0 } }, { op: 'set', id: 'n10', params: {}, depth: { amount: 0 } }] },
              { name: 'split', description: 'Colour channels that tear apart on every kick. Punchy. For grooves and drops.', glide: 1, ops: [{ op: 'set', id: 'n8', params: { decay: 0 }, depth: {} }, { op: 'set', id: 'n9', params: {}, depth: { amount: 0.5 } }, { op: 'set', id: 'n10', params: {}, depth: { amount: 0 } }] },
              { name: 'glitch', description: 'Blocks of the picture jump and break on the hi-hats. Nervous and digital. For intense, busy moments.', glide: 1, ops: [{ op: 'set', id: 'n8', params: { decay: 0 }, depth: {} }, { op: 'set', id: 'n9', params: {}, depth: { amount: 0.2 } }, { op: 'set', id: 'n10', params: {}, depth: { amount: 0.8 } }] },
            ],
          },
          {
            name: 'intensity',
            question: 'How hard should the picture hit over the next bars?',
            every: 4,
            on_section: true,
            ordered: true,
            moves: [
              { name: 'low', description: 'Dim and restrained, barely any glow.', glide: 2, ops: [{ op: 'set', id: 'n11', params: { intensity: 0.3 }, depth: {} }, { op: 'set', id: 'n12', params: { brightness: 0.75 }, depth: {} }] },
              { name: 'medium', description: 'Balanced brightness and glow.', glide: 1, ops: [{ op: 'set', id: 'n11', params: { intensity: 0.7 }, depth: {} }, { op: 'set', id: 'n12', params: { brightness: 1 }, depth: {} }] },
              { name: 'high', description: 'Bright with a strong glow.', glide: 1, ops: [{ op: 'set', id: 'n11', params: { intensity: 1.2 }, depth: {} }, { op: 'set', id: 'n12', params: { brightness: 1.1 }, depth: {} }] },
              { name: 'peak', description: 'Everything at maximum, blinding.', glide: 0, ops: [{ op: 'set', id: 'n11', params: { intensity: 1.8 }, depth: {} }, { op: 'set', id: 'n12', params: { brightness: 1.2 }, depth: {} }] },
            ],
          },
          {
            name: 'pulse',
            question: 'Which part of the music should the glow pulse on?',
            every: 8,
            ordered: false,
            on_section: false,
            moves: [
              { name: 'kick', description: 'The glow slams on every kick drum. For four-on-the-floor passages.', glide: 0, ops: [{ op: 'connect', from: 'n1', from_port: 'kick', to: 'n11', to_port: 'intensity', mod_depth: 0.3 }] },
              { name: 'hats', description: 'The glow shimmers on the hi-hats. Light and quick. For busy top ends.', glide: 0, ops: [{ op: 'connect', from: 'n1', from_port: 'hat', to: 'n11', to_port: 'intensity', mod_depth: 0.3 }] },
              { name: 'swell', description: 'The glow swells slowly with the energy of the track. For builds and breakdowns.', glide: 0, ops: [{ op: 'connect', from: 'n1', from_port: 'energy', to: 'n11', to_port: 'intensity', mod_depth: 0.3 }] },
            ],
          },
        ],
      },
    },
  },
  { name: 'Grand showreel', patch: showreel(SHOWREEL) },
  { name: 'Oldschool demo', patch: showreel([...OLDSCHOOL, ...OLDSCHOOL_2]) },
  {
    // beads that become a new shape every bar and ripple with the bass
    name: 'Bead morph',
    patch: patch(
      [
        N('n1', 'track', C(0), 40),
        N('n2', 'sequencer', C(0), 560, { clock: 3, steps: 6, s1: 0.05, s2: 0.22, s3: 0.38, s4: 0.55, s5: 0.72, s6: 0.05 }),
        N('n3', 'morph', C(1), 40, { snap: 3.5, ripple: 0.3, spin: 0.12, tilt: 0.35 }, { ripple: 0.6, scatter: 0.06 }),
        N('n4', 'bloom', C(2), 40, { intensity: 0.6, threshold: 0.5, radius: 0.5 }, { intensity: 0.4 }),
        N('n5', 'vignette', C(3), 40),
        N('n6', 'output', C(4), 80),
      ],
      [
        ['n2', 'out', 'n3', 'shape'],
        ['n1', 'bass', 'n3', 'ripple'],
        ['n1', 'kick', 'n3', 'scatter'],
        ['n3', 'out', 'n4', 'src'],
        ['n1', 'energy', 'n4', 'intensity'],
        ['n4', 'out', 'n5', 'src'],
        ['n5', 'out', 'n6', 'src'],
      ],
    ),
  },
  {
    // northern lights behind, lightning on every kick, a galaxy turning in the middle
    name: 'Storm sky',
    patch: patch(
      [
        N('n1', 'track', C(0), 40),
        N('n2', 'aurora', C(1), 40, { glow: 1 }, { glow: 0.3 }),
        N('n3', 'galaxy', C(1), 520, { tilt: 1.1, bright: 0.7 }, { pulse: 0.5 }),
        N('n4', 'lightning', C(2), 520, { rate: 0, hold: 0.2, bolts: 2 }),
        N('n5', 'merge', C(3), 40, { mode: 0 }),
        N('n6', 'bloom', C(4), 40, { intensity: 0.8, threshold: 0.4 }),
        N('n7', 'output', C(5), 80),
      ],
      [
        ['n1', 'energy', 'n2', 'glow'],
        ['n1', 'bass', 'n3', 'pulse'],
        ['n1', 'kick', 'n4', 'strike'],
        ['n2', 'out', 'n5', 'a'],
        ['n3', 'out', 'n5', 'b'],
        ['n4', 'out', 'n5', 'c'],
        ['n5', 'out', 'n6', 'src'],
        ['n6', 'out', 'n7', 'src'],
      ],
    ),
  },
  {
    // the word is whole when the track is full, and blows away as smoke in the breakdowns
    name: 'Dissolving word',
    patch: patch(
      [
        N('n1', 'track', C(0), 40),
        N('n2', 'text', C(1), 40, { text: 'PATCHWERK', size: 1.2, glow: 0.2, color: '#ff4f7b' }),
        N('n3', 'dissolve', C(2), 40, { scatter: 1, mode: 0, order: 0, style: 1 }, { scatter: -1 }),
        N('n4', 'bloom', C(3), 40, { intensity: 0.5, threshold: 0.5 }),
        N('n5', 'output', C(4), 80),
      ],
      [
        ['n1', 'energy', 'n3', 'scatter'],
        ['n2', 'out', 'n3', 'src'],
        ['n3', 'out', 'n4', 'src'],
        ['n4', 'out', 'n5', 'src'],
      ],
    ),
  },
  {
    name: 'Empty rack',
    patch: patch([N('n1', 'track', 60, 80), N('n2', 'output', 900, 200)], []),
  },
];
