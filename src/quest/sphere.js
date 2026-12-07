// Puts the picture around the viewer. One fullscreen triangle per eye: the
// fragment shader turns each pixel into the direction it looks in and finds
// that direction in the picture, so there is no sphere mesh, nothing to
// tessellate, and every projection is a few lines of maths.
//
// Directions: y is up and −z ahead. Longitude 0 is straight ahead, positive to
// the right; the picture's rows run from the top down, as video frames do.

export const MODES = ['sphere', 'mirror', 'dome', 'screen'];
export const SCREEN_WIDTH = 1.9; // radians the screen spans, about 110°

// what "auto" picks for a picture of this shape: a 2:1 picture is made for the sphere
export const autoMode = (aspect) => (aspect > 1.9 && aspect < 2.1 ? 'sphere' : 'mirror');

const VS = `#version 300 es
in vec2 a_pos;
out vec2 v_ndc;
void main() { v_ndc = a_pos; gl_Position = vec4(a_pos, 0.0, 1.0); }`;

const FS = `#version 300 es
precision highp float;
in vec2 v_ndc;
out vec4 o;
uniform sampler2D u_tex;
uniform mat4 u_inv;     // clip space → world directions (the view's rotation only)
uniform int u_mode;     // 0 sphere, 1 mirrored sphere, 2 dome, 3 screen
uniform float u_yaw;    // turns the picture around you
uniform float u_aspect; // picture width / height
uniform float u_ready;  // 0 while there is no picture yet
const float PI = 3.14159265359;
const float SCREEN = ${SCREEN_WIDTH.toFixed(4)};

void main() {
  vec4 p = u_inv * vec4(v_ndc, -1.0, 1.0);
  vec3 d = normalize(p.xyz / p.w);
  float lon = mod(atan(d.x, -d.z) + u_yaw + PI, 2.0 * PI) - PI;
  float lat = asin(clamp(d.y, -1.0, 1.0));
  float row = 0.5 - lat / PI;
  vec3 c = vec3(0.0);
  if (u_mode == 0) {
    // equirectangular: the whole picture once around, top to bottom pole to pole
    c = texture(u_tex, vec2(0.5 + lon / (2.0 * PI), row)).rgb;
  } else if (u_mode == 1) {
    // the picture across the front half, its mirror image behind: no seam, whatever the patch
    float s = lon / PI + 0.5;
    c = texture(u_tex, vec2(1.0 - abs(1.0 - mod(s, 2.0)), row)).rgb;
  } else if (u_mode == 2) {
    // 180°: the front half only, fading out at its edges
    float u = 0.5 + lon / PI;
    float edge = smoothstep(0.0, 0.015, u) * (1.0 - smoothstep(0.985, 1.0, u));
    c = texture(u_tex, vec2(clamp(u, 0.0, 1.0), row)).rgb * edge;
  } else {
    // a big curved screen ahead, in the picture's own shape
    float h = SCREEN / u_aspect;
    float y = d.y / max(length(d.xz), 1e-4);
    vec2 uv = vec2(0.5 + lon / SCREEN, 0.5 - y / h);
    if (all(greaterThanEqual(uv, vec2(0.0))) && all(lessThanEqual(uv, vec2(1.0)))) c = texture(u_tex, uv).rgb;
    else c = vec3(0.015) * (1.0 - abs(d.y));
  }
  o = vec4(c * u_ready, 1.0);
}`;

function compile(gl, type, src) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
  return s;
}

export function createSphere(gl) {
  const prog = gl.createProgram();
  gl.attachShader(prog, compile(gl, gl.VERTEX_SHADER, VS));
  gl.attachShader(prog, compile(gl, gl.FRAGMENT_SHADER, FS));
  gl.bindAttribLocation(prog, 0, 'a_pos');
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
  const U = {};
  for (const n of ['u_tex', 'u_inv', 'u_mode', 'u_yaw', 'u_aspect', 'u_ready']) U[n] = gl.getUniformLocation(prog, n);

  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);

  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

  return {
    // the video's current frame, as it is (top row first)
    upload(video) {
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video);
    },
    // inv: inverse(projection × view rotation) of one eye; the viewport is already set
    draw(inv, { mode, yaw = 0, aspect = 2, ready = true }) {
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.BLEND);
      gl.useProgram(prog);
      gl.bindVertexArray(vao);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.uniform1i(U.u_tex, 0);
      gl.uniformMatrix4fv(U.u_inv, false, inv);
      gl.uniform1i(U.u_mode, Math.max(0, MODES.indexOf(mode)));
      gl.uniform1f(U.u_yaw, yaw);
      gl.uniform1f(U.u_aspect, aspect);
      gl.uniform1f(U.u_ready, ready ? 1 : 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindVertexArray(null);
    },
  };
}

// ── 4×4 matrices, column-major like WebGL and WebXR ─────
export function multiply(a, b) {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      let s = 0;
      for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k];
      o[c * 4 + r] = s;
    }
  }
  return o;
}

export function invert(m) {
  const [a00, a01, a02, a03, a10, a11, a12, a13, a20, a21, a22, a23, a30, a31, a32, a33] = m;
  const b00 = a00 * a11 - a01 * a10, b01 = a00 * a12 - a02 * a10, b02 = a00 * a13 - a03 * a10;
  const b03 = a01 * a12 - a02 * a11, b04 = a01 * a13 - a03 * a11, b05 = a02 * a13 - a03 * a12;
  const b06 = a20 * a31 - a21 * a30, b07 = a20 * a32 - a22 * a30, b08 = a20 * a33 - a23 * a30;
  const b09 = a21 * a32 - a22 * a31, b10 = a21 * a33 - a23 * a31, b11 = a22 * a33 - a23 * a32;
  const det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
  if (!det) return null;
  const k = 1 / det;
  return new Float32Array([
    (a11 * b11 - a12 * b10 + a13 * b09) * k, (a02 * b10 - a01 * b11 - a03 * b09) * k,
    (a31 * b05 - a32 * b04 + a33 * b03) * k, (a22 * b04 - a21 * b05 - a23 * b03) * k,
    (a12 * b08 - a10 * b11 - a13 * b07) * k, (a00 * b11 - a02 * b08 + a03 * b07) * k,
    (a32 * b02 - a30 * b05 - a33 * b01) * k, (a20 * b05 - a22 * b02 + a23 * b01) * k,
    (a10 * b10 - a11 * b08 + a13 * b06) * k, (a01 * b08 - a00 * b10 - a03 * b06) * k,
    (a30 * b04 - a31 * b02 + a33 * b00) * k, (a21 * b02 - a20 * b04 - a23 * b00) * k,
    (a11 * b07 - a10 * b09 - a12 * b06) * k, (a00 * b09 - a01 * b07 + a02 * b06) * k,
    (a31 * b01 - a30 * b03 - a32 * b00) * k, (a20 * b03 - a21 * b01 + a22 * b00) * k,
  ]);
}

export function perspective(fovY, aspect, near = 0.1, far = 100) {
  const f = 1 / Math.tan(fovY / 2), nf = 1 / (near - far);
  return new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) * nf, -1, 0, 0, 2 * far * near * nf, 0]);
}

// world → eye for a camera turned yaw to the right and pitch up (radians)
export function lookView(yaw, pitch) {
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
  // the camera's axes in the world: right, up, back; the view matrix is their transpose
  const right = [cy, 0, sy], up = [-sy * sp, cp, cy * sp], back = [-sy * cp, -sp, cy * cp];
  return new Float32Array([right[0], up[0], back[0], 0, right[1], up[1], back[1], 0, right[2], up[2], back[2], 0, 0, 0, 0, 1]);
}

// a view matrix without its translation: the picture is infinitely far away
export function rotationOnly(view) {
  const m = Float32Array.from(view);
  m[12] = m[13] = m[14] = 0;
  return m;
}

// which way a WebXR orientation (a quaternion) looks, as a yaw like lookView's
export function headingOf({ x, y, z, w }) {
  // the rotated −z axis
  const fx = -2 * (x * z + w * y), fz = -(1 - 2 * (x * x + y * y));
  return Math.atan2(fx, -fz);
}
