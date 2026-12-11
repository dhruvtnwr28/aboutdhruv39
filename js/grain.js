/* Film-grain overlay: a separate tiny WebGL canvas, multiply-blended over the page and
   refreshed about once a second so the grain shimmers without costing anything.
   The noise recipe is adapted from sen-3d-resume (MIT, (c) 2026 Sen Zheng):
   https://github.com/dayinji/sen-3d-resume/blob/main/web/src/ui/NoiseOverlay.tsx */

const FRAG = `
precision highp float;
uniform float uTime;
uniform vec2 uRes;
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
float noise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  float a = hash(i), b = hash(i + vec2(1., 0.)), c = hash(i + vec2(0., 1.)), d = hash(i + vec2(1., 1.));
  vec2 u = f * f * (3. - 2. * f);
  return mix(a, b, u.x) + (c - a) * u.y * (1. - u.x) + (d - b) * u.x * u.y;
}
void main(){
  vec2 px = gl_FragCoord.xy;
  float t = uTime;
  float mask = noise(px / uRes.y * 30. + 1000. * hash(vec2(t * .1))) * .2;
  mask = smoothstep(.005, .03, mask);
  float b = noise(px / uRes.y * 30. + 1000. * hash(vec2(t * .1))) * .2;
  b += noise(px / uRes.y * 60. + 1000. * hash(vec2(t * .2))) * .5;
  b = smoothstep(.1, .12, clamp(b, 0., 1.));
  vec3 col = mix(vec3(.2, .4, .45), vec3(1., 1.4, 1.3), b);
  col += vec3(mask);
  col *= hash(px / uRes.y * 200. + 1000. * hash(vec2(t * .3))) * 4.;
  gl_FragColor = vec4(clamp(col, 0., 1.), 1.);
}`;

export function startGrain(canvas) {
  const gl = canvas.getContext('webgl', { alpha: true, antialias: false, premultipliedAlpha: true });
  if (!gl) return;
  const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); return o; };
  const p = gl.createProgram();
  gl.attachShader(p, sh(gl.VERTEX_SHADER, 'attribute vec2 a; void main(){ gl_Position = vec4(a, 0., 1.); }'));
  gl.attachShader(p, sh(gl.FRAGMENT_SHADER, FRAG));
  gl.linkProgram(p); gl.useProgram(p);
  const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(p, 'a'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const uT = gl.getUniformLocation(p, 'uTime'), uR = gl.getUniformLocation(p, 'uRes');
  const draw = () => {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    const w = Math.round(innerWidth * dpr), h = Math.round(innerHeight * dpr);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; gl.viewport(0, 0, w, h); }
    gl.uniform1f(uT, (performance.now() / 1000) % 10000);
    gl.uniform2f(uR, w, h);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
  draw();
  setInterval(draw, 1000);
  addEventListener('resize', draw);
}
