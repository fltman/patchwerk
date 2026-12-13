# Patchwerk

[![Support me on Patreon](https://img.shields.io/badge/Patreon-Support%20my%20work-FF424D?style=flat&logo=patreon&logoColor=white)](https://www.patreon.com/AndersBjarby)

A modular visual synth for music. Drop in a track, patch nodes together with
cables, and every shader on screen moves with the kick, the bass line and the
bar — like a wall of Eurorack, except the modules make pictures.

![Patchwerk: the Acid tunnel example patch](docs/screenshot.png)

```bash
npm start          # → http://localhost:8270
```

No build step, no dependencies at runtime: plain ES modules + WebGL2 + Web Audio.
Chrome/Edge/Arc recommended.

## Using it

- **A track goes in.** Drop an audio file anywhere (or *Load track*). It is
  analysed once, up front: tempo, a tracked beat grid, bar phase, kick / snare /
  hat onsets, five frequency bands, slow energy, a log spectrum. Without a file
  you get a built-in acid techno loop. The last track is remembered.
- **Or Soundwerk goes in.** With [Soundwerk](https://github.com/fltman/soundwerk) running on
  the same machine, press **◉ Live** here and **⇢ Patchwerk** there, and the pictures
  follow the wall live, with no track and nothing to analyse: Soundwerk sends its Clock, its
  drum hits and the shape of its DJ set, and its sound for the bands and scopes. Every node and
  the DJ work as they do with a track. Patchwerk stays silent, since Soundwerk plays the sound,
  so ● REC records the picture without it. AI-DJ (port 8460) sends the same way, and **◉ Live**
  follows whichever of the two is sending.
- **Or the room goes in.** Press **🎙 Input** to listen to a mic, a line in or a USB audio
  interface, and pick which one in the list beside it. The same list has **Sound of a tab or the
  screen…**: share a tab (Spotify, YouTube, a DJ app in the browser) or the whole screen and tick
  *Share audio*, and Patchwerk listens to that. Beside the list, pick which channels of a
  multichannel interface to listen to (*Ch 3+4* for the mixer's send on inputs 3 and 4), and turn a
  quiet line in up with the gain slider. Unless a MIDI clock is coming in (see below), nothing tells Patchwerk the tempo here, so
  it finds the tempo and the beat by ear. It settles within a few seconds of steady drums and keeps
  the tempo through quiet passages. A mic can't tell which beat is the first of the bar, so click the
  BPM on the one. Bands, drums, scopes and the DJ work as they do with a track. The sound isn't played
  back, because a mic near the speakers would howl, but ● REC records it with the picture. The browser
  asks once for permission to use the microphone.
- **Sync.** The slider under the picture moves the picture against the sound, from −500 to +500 ms.
  Turn it up when the picture comes late (a projector, a TV, a capture card or Syphon/NDI further
  on), down when the sound does (a big PA, Bluetooth speakers). The browser's own output latency is
  taken care of already; this is for what it can't know. With a track everything moves, both ways.
  With a live source the beat grid moves both ways too, but a kick can't be shown before it is
  heard, so turned up the hits stay where they are. Arrow keys step 1 ms; double-click for 0. It is
  kept between visits.
- **MIDI controllers.** Press **🎛 MIDI**, then **right-click any slider or dropdown** and move a
  knob, a fader or a pad on a Launch Control XL, an APC, a keyboard or anything else that speaks MIDI.
  From then on that control moves it, across the slider's whole range. A pad holds a slider at its
  top while pressed (a flash, a strobe) and steps a dropdown to its next option. One control may move
  several sliders; right-click a mapped slider to forget it. Mappings are saved with the patch, and
  sliders pinned on a folded group can be mapped too, so a plugin can have its own knobs. Every MIDI
  input is listened to at once, on every channel, so the templates of a Launch Control XL are banks
  of their own. For cables, the **MIDI CC** and **MIDI Notes** modules put a control or a range of
  keys and pads out as signals (gate, velocity, pitch, and a hit that decays); right-click one of
  their sliders and move the control they should follow.
- **A Launch Control XL lights up.** With one plugged in (mk1 or mk2), the knobs and buttons that
  do something light: a knob green, brighter the higher its slider, or amber on a dropdown; a button
  green on a slider and amber on a dropdown, at full while held. The pads a MIDI Notes module follows
  light amber. While a slider waits to learn, everything still free blinks. Out of the box the lights
  reach the template on screen (factory templates 1–8); **Light every template** in the MIDI panel
  asks the browser for SysEx and then lights every template in the background. The lights go out
  when the page closes. The Launch Control XL 3 speaks another protocol and is not lit.
- **MIDI clock.** When a DAW, a drum machine or a DJ mixer sends a MIDI clock, 🎙 Input takes the
  tempo and the beat from it instead of finding them by ear, and a Start puts the bar in place. Pick
  **MIDI clock only** in the input list to follow the clock with no sound at all: the beat, the bar,
  the Clock module and the DJ all run on it.
- **Patch.** Double-click the grid or press <kbd>Tab</kbd> to add a node. Drag
  from a jack to a jack. Green cables carry images, orange cables carry
  control signals (0..1) into any slider — or into a dropdown, so a Sequencer can
  switch modes on the bar. A patched slider grows a *mod depth* slider: how far
  the cable pushes it from where you set it.
- **Unplug** by dragging a cable off its input, double-clicking it, or ⌥-clicking it.
- **✦ AI** (⌘K): describe what you want — "a neon tunnel that rushes on the bass and
  flashes on the kick" — and the patch assistant builds it, looks at the result,
  and fixes what's off. Ask for changes the same way. Each AI edit is one ⌘Z.
  Runs Claude Sonnet 5.5 through OpenRouter: `OPENROUTER_API_KEY` must be set
  where you run `npm start` (the key stays on the server; it listens on
  127.0.0.1 only). Override the model with `PATCHWERK_MODEL`.
- **◉ DJ:** let a decision model perform the patch live, on the beat. The assistant
  builds the rig first; see [Live DJ](#live-dj).
- **Moving letters:** **Text FX** moves a title letter by letter: Wave, Bounce, Pop, Typewriter,
  Scramble, Shake, Drop in, Assemble, Burst, Rock, Spread, Flip and Zoom in. Patch a kick into *Hit*
  and Bounce, Pop, Burst, Flip and Spread go off on it, one letter after the next (with nothing in
  *Hit* they follow the beat). Typewriter, Scramble, Drop in, Assemble and Zoom in reveal the text as
  *Progress* goes from 0 to 1: patch the Clock's bar ramp into it. *Look* draws any font as an 8 or 16
  pixel chunky font, and *Color 2* runs across the letters.
- **The oldschool demo:** **Scroller** is the demoscene scroller, with the letters on one sine
  (*Sine*), each letter on its own (*DYCP*), bent along the screen (*DYSP*), bouncing or stretching;
  in copper, rainbow or chrome letters, with a drop shadow and a mirror underneath. **Raster Bars**
  swing copper bars with the ones behind darker, **Interference** lays rings, lines, spokes or squares
  from moving centres over each other for moiré (hard, as XOR, or soft), and **Twister** turns a lit
  square column down the screen. **Plasma** becomes an Amiga plasma with *Cycle* (the palette
  turning round), *Colours* (a few hard ones) and *Pixels*, and the palettes now include C64 and
  Amiga. **Kefrens Bars** draws one bar a raster line over the last without clearing, for the
  curtain of columns. **Sprites** runs a chain of balls along sine paths (DYSP, Lissajous, circle,
  wave, bounce, spiral), each a step behind the last; with *Trails* and the Glow look they are
  shadebobs. **Plotter** is the dot plotter: a cloud of up to 4096 dots as a sphere, torus, cube,
  lattice, spiral, waving flag, a tunnel flying at you or a knot, turning in 3D, shaded by depth and
  morphing from one shape to another on *Morph*; as lit beads with few dots, vector balls. The
  example **Oldschool demo** shows them all in 32 scenes of four bars.
- **Particles:** Swarm, Flow Field, Dissolve, Morph, Galaxy and Bursts simulate up to
  262,000 particles on the GPU and draw them as glowing sprites, lit beads or flat dots,
  with trails and a camera (spin, tilt, zoom). Dissolve rebuilds any picture out of
  particles and blows it away as smoke, shrapnel, a vortex, wind or dust; Morph pulls beads
  into a sphere, cube, torus, knot, spiral or sheet (put a Sequencer on *Shape*). Bursts
  and Lightning fire on every hit of whatever you patch into *Fire* / *Strike*.
- **Groups and plugins:** select some nodes and press <kbd>⌘G</kbd>. They fold into one
  box whose jacks are the cables that cross it. **▸** opens it; **★** on any slider puts
  that slider on the folded box; double-click the title to rename it; **⤓** saves it as a
  plugin, which then sits under *My plugins* in the add menu, ready to drop into any patch.
  <kbd>⇧⌘G</kbd> takes a group apart. Plugins live in this browser: **Save plugins** downloads
  them all as one file, **Load plugins** (or *Open*, or dropping the file) adds the ones in a file.
- **Previews:** **◉** in a node's title bar (or on a folded group) shows its live picture
  on the box. They are off until you ask, because each one costs GPU time; *All previews*
  under the output turns them all on. Shaders compile in the background, so adding a node
  or switching to a new scene doesn't freeze the picture.
- **GLSL tab:** read the shader of any node, *Fork* it into a live-editable GLSL
  node, or write your own — `uniform float p_amount; // 0 1 0.5` in the code
  becomes a patchable slider.
- **Output:** fullscreen (double-click the preview) or ● REC to record video
  with sound. Patches save to the browser automatically; *Save / Open* for files.
- **Light a room:** the *Lights* modules patch like any other. **DMX Pixels** sits in the
  picture chain and lights a grid of fixtures with the colours under each one; **DMX Out**
  gives you eight channels to drive with cables. The DJ can move them like any knob. **✺ Lights**
  shows the lamps and all 512 channels with nothing plugged in, and **Connect USB…** sends them
  to an Enttec DMX USB Pro, an Open DMX cable or a copy of either, in Chrome or Edge.
- **Send it to other apps:** tick **Syphon** (macOS), **Spout** (Windows) or
  **NDI** under the preview, and the picture shows up as a source called
  *Patchwerk* in Resolume, MadMapper, TouchDesigner, OBS, VDMX and the like. NDI
  also reaches other machines on the network. It runs at the chosen resolution, up
  to 60 fps. See [Syphon, Spout and NDI](#syphon-spout-and-ndi).
- **Wear it:** tick **Quest** and open the address it shows in the browser of a Meta Quest
  (or another WebXR headset) on the same network. The picture goes around you as 360° video,
  with the sound if you want it. See [Meta Quest](#meta-quest-360-video).

<kbd>Space</kbd> play · <kbd>⌫</kbd> delete · <kbd>⌘D</kbd> duplicate ·
<kbd>⌘Z</kbd>/<kbd>⇧⌘Z</kbd> undo/redo · <kbd>⌘G</kbd>/<kbd>⇧⌘G</kbd> group/ungroup · <kbd>F</kbd> frame all · scroll pans,
pinch / ⌘-scroll zooms.

## The rack

| | |
|---|---|
| **Audio** | Track (14 outputs: level, five bands, kick, snare, hat, beat, downbeat, beat/bar phase, energy) · Band (any frequency range) · Clock (1/16 … 4-bar ramps) |
| **MIDI** | MIDI CC (a knob, fader, pitch bend or pressure) · MIDI Notes (gate, velocity, pitch, hit) |
| **Control** | Number · LFO (free or beat-synced) · Wander · Sequencer · Random (S&H) · Envelope · Smooth · Math · Map Range · Gate |
| **Generators** | Solid · Noise · Gradient · Plasma (also as an Amiga plasma) · Voronoi · Stripes · Checker · Truchet · Polygon · Rings · Tunnel · Metaballs · 3D Shape · Lasers · Starfield · Sparks · Sun · Grid Floor · Scanner · Spectrum · Scope · Spectrogram · Ridges · Julia · Aurora · Lightning · Text |
| **Text and oldschool** | Text FX (13 letter-by-letter effects) · Scroller (straight, sine, DYCP, DYSP, bounce, stretch) · Raster Bars · Kefrens Bars · Interference (moiré) · Twister · Sprites (DYSP, shadebobs) · Plotter (dot clouds, vector balls) |
| **Particles** | Swarm · Flow Field · Dissolve · Morph · Galaxy · Bursts |
| **Effects** | Transform · Feedback · Flow · Datamosh · Kaleidoscope · Mirror · Tile · Polar · Wave Warp · Swirl · Lens · Displace · Blur · Bloom · Zoom Blur · RGB Split · Color Adjust · Gradient Map · Posterize · Invert · Threshold · Pixelate · Halftone · Edges · Glitch · CRT · VHS · Grain · Vignette · Strobe · Slices · Pixel Sort |
| **Mix** | Blend · Crossfade · Mask · Key · Switch · Merge · Video Wall |
| **Code** | GLSL (your own shader) |

## How it works

- `src/audio/` — offline analysis (`analysis.js`, in a worker), a reader that
  answers "what is the music doing at time t" (`features.js`), the transport and
  the demo track. Everything is a function of track time, so scrubbing is exact.
  `live.js` is the same reader fed live from Soundwerk, through `server/live.mjs`, or from
  `input.js` (an audio input, a shared tab, or a MIDI clock).
- `src/midi/` — Web MIDI in: `midi.js` keeps what the controllers send and reads the MIDI
  clock, `learn.js` says what a mapped control does to a slider. `src/ui/midi.js` is the panel and
  MIDI learn.
- `src/graph/` — the patch model (topological order, no cycles, snapshot undo,
  groups), the DOM/SVG editor, groups in the editor (`groups.js`), the add-node menu.
  Groups are only a way of showing nodes, so the engine never sees them; `src/ui/plugins.js`
  keeps the saved ones.
- `src/engine/` — one fullscreen fragment pass per image node into its own
  float framebuffer; control nodes run in JS first. Feedback nodes ping-pong.
  `particles.js` runs particle nodes: a simulation pass over a float texture of
  particles, then one point sprite per particle.
  `tap.js` reads the output back for Syphon / Spout / NDI (`server/outputs.mjs`).
- `src/quest/` is the headset's page, served by `server/quest.mjs`; `src/ui/quest.js`
  sends it the picture over WebRTC.
- `src/dj/` is the live DJ: `rig.js` checks a rig, `choose.js` turns it into
  questions and answers into moves, `dj.js` runs the loop on the beat grid.
- `src/nodes/` — the node library. **`src/nodes/CONTRACT.md` is the contract**
  for writing nodes (uniform naming, premultiplied alpha, integrated speeds).

## Live DJ

The assistant prepares the set and a decision model performs it. Decision models
are fast but can only pick from options you list, so the two do different jobs:

1. **The assistant builds a rig.** Click **◉ DJ → Build rig…**, add what kind of set
   you want, and press Enter. It patches several looks into one mixer, keeps effects
   ready at zero, writes the moves in plain language, then auditions every move and
   fixes what looks wrong. The example patch **DJ rig** is ready to play as it is.
2. **The DJ plays it.** Press **Start**. On each downbeat it asks the model about the
   groups that are due, telling it about the music and the picture, and the answer
   lands on the next downbeat.

Moves only change knobs and cables on modules that are already there, so nothing
compiles during a set and the DJ can't break the patch. The rig is saved with the
patch, and a set adds one undo step when you press Stop.

- **Code decides when, the model decides what.** Each group of moves has its own
  pace, counted from the start of the section, and can also change when a new section
  starts. The model rates the moves; the choice is drawn from those odds, so the
  same moment doesn't always get the same answer, and a move that has been on for a
  long time slowly loses out.
- **It can see ahead.** The track is analysed in advance, so the model is told a
  drop is two bars away. The picture is measured from the output: brightness,
  saturation and motion, never an image.
- **On a live input it listens instead.** Nothing can see ahead in music that is being
  played, so the DJ reads no sections and no plan. It hears each beat against the same
  beat in the bars before, and about two beats after the music changes it asks the
  groups marked `on_section`. The answer lands on the next beat and the move takes half a
  bar at most, so the picture turns within about a bar. The model is told what has just
  happened: the section as it sounds, whether the kick left, the energy against the last
  couple of minutes. It trusts the sound over the hit counts, so a muted kick counts as
  gone as long as the low end falls with it. Pace counts from the last change it heard.
- **Daring is yours to ride.** The knob sets how far the DJ strays from the model's
  favourite. In the middle it plays the odds as they are. Left, the favourite nearly always
  wins and moves are held twice as long. Right, long shots come up and it decides twice as
  often. It works during a set and on tracks too.
- **Nothing depends on the network.** A late or failed answer means no change that
  bar, and the picture carries on. After four failures in a row it asks every 8 bars.
  A wrong key or no credit stops the DJ and says so.
- **Code catches a blank picture.** If the output stays black or white for two bars
  while the music plays, every group goes back to its first move.
- **The pads are yours too.** Click one to play it on the next downbeat, ahead of the
  model. With the DJ stopped it plays at once. The bar under a pad shows the model's
  odds, and the panel shows the answer time and what the set has cost.

Measured on an M-series Mac with the 12-module example rig at 1280 × 720: 60 fps,
every move within 0.05 beats of the downbeat, and answers in about 0.45 s, which
leaves plenty of room in a bar. A set costs about a cent an hour on
`~typesafe/jev-latest` (Jev), and building a rig about 8 cents. Set
`PATCHWERK_DJ_MODEL` to try another [decision model](https://openrouter.ai/docs/guides/community/jev);
keep a choice to 26 moves or fewer, because some models refuse more.

Sections are found from how the music changes, and named from energy and whether
the kick plays. Treat the names as hints: they are checked against tracks with a
known arrangement, not against human labels.

## Syphon, Spout and NDI

A web page can't publish video to other apps, so the page reads every finished
frame back from the GPU (asynchronously, already flipped and in BGRA) and streams
it over a WebSocket to the local server, which hands it on:

| | Platform | How |
|---|---|---|
| **Syphon** | macOS | [`@napolab/texture-bridge`](https://github.com/naporin0624/electron-texture-bridge), which bundles Syphon.framework |
| **Spout** | Windows (64-bit) | Spout's own `SpoutLibrary.dll` (2.007.018, in `vendor/spout/`) through [koffi](https://koffi.dev) |
| **NDI** | macOS, Windows, Linux | [`grandi`](https://github.com/tux-tn/grandi), which bundles the NDI runtime |

These are optional dependencies: `npm install` pulls in what your platform
supports, and the server prints which outputs it offers when it starts. Only
pages served by Patchwerk itself may open the stream.

Measured on an Apple M5 Mac with Syphon and NDI both on: Patchwerk keeps
drawing at 60 fps with the example patches at 1280 × 720 and 1920 × 1080, the
readback costs 2–3 ms of main-thread time per frame, and both receivers get
60 fps. `npm run outputs` checks size, orientation, colour and frame rate end to
end. It reads Syphon through Syphon's own OpenGL client (`test/syphon-probe.m`)
and NDI through an NDI receiver.

Notes:
- While an output is on, Patchwerk keeps drawing when its tab is hidden or its window is
  covered: Chrome stops animation frames there, so a worker's clock takes over.
- **Spout has not been run yet:** there was no Windows machine to test on. The
  DLL calls were checked against the DLL's own code (see `vendor/spout/README.md`).
  It needs the Microsoft Visual C++ Redistributable (x64). If it fails, the server
  prints why and the switch turns itself off.
- NDI® is a registered trademark of Vizrt NDI AB — [ndi.video](https://ndi.video).

## Meta Quest (360° video)

1. Tick **Quest** under the preview. Patchwerk shows an address like
   `https://192.168.1.23:8271/k7f2`.
2. In the headset, open the Browser and type it in. The first time it warns that the
   connection is not private: choose *Advanced → Proceed*. WebXR only runs over https,
   so Patchwerk made its own certificate, and the headset remembers it.
3. The picture appears in a window you can drag to look around in. Press **Enter VR**.
   Inside, press the trigger to bring whatever you are looking at to the front.

Choose the view in Patchwerk, under the address. The headset follows.

| View | |
|---|---|
| **Auto** | 360° for a 2:1 picture, 360° mirrored for anything else |
| **360°** | the whole picture once around you, equirectangular. Pick *2048 × 1024 · 360°* or *3840 × 1920 · 360°* |
| **360° mirrored** | the picture ahead and its mirror image behind, so there is no seam whatever the patch |
| **180° dome** | the picture over the half of the world in front of you |
| **Screen** | a big curved screen ahead, in the picture's own shape |

The patches are drawn flat, so in 360° their left and right edges meet behind you and
the top and bottom pinch at the poles. *360° mirrored* hides the seam. A GLSL node made
for the sphere can call `sphereDir(uv)`, which gives the direction each pixel is seen in.

How it works: the page sends the output canvas and the track over WebRTC straight to the
headset, as H.264, which a Mac and a Quest both encode and decode in hardware. The server
only introduces the two. While Quest is on, a second server listens on the network
(port 8271, or `PATCHWERK_QUEST_PORT`). It is https only and serves nothing but the
viewer, behind the code. Patchwerk itself stays on 127.0.0.1. The certificate and the
code are kept in `~/.patchwerk` (`PATCHWERK_QUEST_DIR`), so the address stays the same.
Up to four headsets can watch at once.

Notes:
- The stream fits itself to the Wi-Fi: it keeps 60 fps and lowers the resolution until
  it has found the bandwidth, then climbs back to full size. Measured on an M-series Mac,
  sending to a tab on the same machine through its network address with the *Acid tunnel*
  patch: 2048 × 1024 at 60 fps within seconds, and 3840 × 1920 at 60 fps and 44 Mbit/s
  after about 40 s. A Quest wants 5 GHz Wi-Fi, and Wi-Fi 6 for 4K, close to the router.
- The headset's sound is off until you press **Sound on**, because Patchwerk's own speakers
  may be in the same room. It remembers your choice.
- The picture keeps moving when the Patchwerk tab is hidden, for instance when you open the
  headset page as another tab next to it to try it on the Mac.
- **Not yet tried in a real headset.** `npm run quest` runs it end to end in Chrome with a
  stand-in for WebXR (two eyes, a turning head, the trigger). If the headset's browser
  offers no *Enter VR*, make sure the address starts with `https://`.

## Tests

```bash
npm test                # analysis calibrated against tracks with known beats, graph model
npm run check:shaders   # compile + render every shader node (NaN / negative / black checks)
npm run smoke           # boot the app headless and play the demo
npm run interact        # drive the editor with a real mouse
npm run presets         # screenshot every example patch → test/out/
npm run perf            # frame cost per example on the real GPU
npm run outputs         # Syphon + NDI end to end on the real GPU (macOS, Google Chrome)
npm run dj              # the live DJ on the real GPU, with forced lateness and failures
npm run live        # Soundwerk and Patchwerk together in real Chrome, muted
npm run midi            # MIDI learn, the MIDI modules, a MIDI clock and the audio inputs, with a stand-in controller
npm run quest           # the Quest output end to end in real Chrome: stream, projections, a stand-in for VR
npm run dj-live         # the real decision model plays the example rig (a fraction of a cent)
npm run dj-build        # the assistant builds a rig, the DJ plays it (about 8 cents)
npm run ai-live         # the assistant against the real model (spends a few cents)
```

## Making videos

The app has a frame-exact capture mode (`?capture`), so a video's visuals react
to exactly the music under them:

```bash
node tools/bars.mjs song.mp3                       # bar start times + energy, to cut on the one
node tools/record-chat.mjs chat.json "prompt" …    # record a real assistant session for replay
node tools/capture.mjs shots.json                  # render shots → mp4 clips (format in the file header)
```

## License

MIT © 2026 Anders Bjarby
