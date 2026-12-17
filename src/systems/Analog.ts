import * as THREE from 'three';

/**
 * Analog-horror post process: the scene is rendered to an off-screen buffer, then shown
 * through a worn VHS tape — chroma bleed, scanlines, tape wobble, tracking noise, grain,
 * vignette and signal tears. `glitch` (0..1) drives interference: the monster's presence
 * and jumpscares push it up.
 */
export class Analog {
  enabled = true;
  /** Persistent interference level (e.g. monster nearby). */
  interference = 0;
  /** Short spikes; decays on its own. */
  private spike = 0;
  private rt: THREE.WebGLRenderTarget;
  private quad: THREE.Mesh;
  private qScene = new THREE.Scene();
  private qCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private mat: THREE.ShaderMaterial;
  private t = 0;

  constructor(private renderer: THREE.WebGLRenderer, samples: number) {
    this.rt = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, samples, depthBuffer: true });
    this.mat = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: this.rt.texture }, uTime: { value: 0 }, uGlitch: { value: 0 }, uRes: { value: new THREE.Vector2(2, 2) },
        uSeed: { value: 0 }, uFlash: { value: 0 },
      },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: FRAG,
      depthTest: false, depthWrite: false,
    });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat);
    this.quad.frustumCulled = false;
    this.qScene.add(this.quad);
  }

  /** A violent burst of interference (jumpscares, hits). */
  kick(amount: number, flash = 0) {
    this.spike = Math.max(this.spike, amount);
    this.mat.uniforms.uFlash.value = Math.max(this.mat.uniforms.uFlash.value, flash);
  }

  setSize(w: number, h: number) {
    this.rt.setSize(w, h); this.mat.uniforms.uRes.value.set(w, h);
  }

  render(scene: THREE.Scene, cam: THREE.Camera, dt: number) {
    if (!this.enabled) { this.renderer.setRenderTarget(null); this.renderer.render(scene, cam); return; }
    this.t += dt;
    this.spike = Math.max(0, this.spike - dt * 2.6);
    const u = this.mat.uniforms;
    u.uFlash.value = Math.max(0, u.uFlash.value - dt * 5);
    u.uTime.value = this.t;
    u.uGlitch.value = Math.min(1, this.interference + this.spike);
    // tape "frames" change at ~24 fps so noise reads as analog, not digital shimmer
    u.uSeed.value = Math.floor(this.t * 24) % 997;
    const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    if (size.x !== this.rt.width || size.y !== this.rt.height) this.setSize(size.x, size.y);
    this.renderer.setRenderTarget(this.rt);
    this.renderer.render(scene, cam);
    this.renderer.setRenderTarget(null);
    this.renderer.render(this.qScene, this.qCam);
  }
}

const FRAG = /* glsl */ `
uniform sampler2D tDiffuse; uniform float uTime; uniform float uGlitch; uniform vec2 uRes; uniform float uSeed; uniform float uFlash;
varying vec2 vUv;
float h1(float n){ return fract(sin(n) * 43758.5453); }
float h2(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float vnoise(float x){ float i = floor(x), f = fract(x); return mix(h1(i), h1(i + 1.0), f * f * (3.0 - 2.0 * f)); }
void main(){
  vec2 uv = vUv;
  float g = uGlitch;
  // tape wobble: whole lines slide sideways a little, a lot when the signal is disturbed
  float line = floor(uv.y * uRes.y / 2.0);
  float wob = (vnoise(uv.y * 6.0 + uTime * 1.3) - 0.5) * 0.0018;
  // rolling tracking band near the bottom of the frame
  float band = fract(uTime * 0.07 + 0.35);
  // the tracking band drifts in and out instead of always being there
  float bandOn = 0.25 + 0.75 * smoothstep(0.55, 0.8, vnoise(uTime * 0.15)) + g;
  float inBand = smoothstep(0.018, 0.0, abs(uv.y - band)) * min(1.0, bandOn);
  wob += inBand * (h2(vec2(line, uSeed)) - 0.5) * 0.012;
  // signal tears: random horizontal slices jump sideways
  float tear = step(1.0 - 0.05 * g - 0.002, h2(vec2(floor(uv.y * 40.0), uSeed)));
  wob += tear * (h2(vec2(uSeed, floor(uv.y * 40.0))) - 0.5) * (0.04 + 0.2 * g);
  wob += (h2(vec2(line, uSeed + 3.0)) - 0.5) * 0.004 * g;
  uv.x += wob;
  // chroma bleed: VHS colour is smeared sideways and misregistered, stronger toward the edges
  vec2 c = uv - 0.5;
  float ca = 0.0016 + dot(c, c) * 0.006 + g * 0.006;
  vec3 col;
  col.r = texture2D(tDiffuse, uv + vec2(ca, 0.0)).r;
  col.g = texture2D(tDiffuse, uv).g;
  col.b = texture2D(tDiffuse, uv - vec2(ca * 1.4, 0.0)).b;
  // soft horizontal smear (low tape bandwidth)
  vec2 px = vec2(1.0 / uRes.x, 0.0);
  vec3 smear = texture2D(tDiffuse, uv - px * 2.5).rgb + texture2D(tDiffuse, uv + px * 2.5).rgb;
  col = mix(col, (col + smear) / 3.0, 0.45);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  vec3 o = gl_FragColor.rgb;
  // worn tape colour: lifted blacks, slightly sick green/cyan cast, reduced saturation
  float l = dot(o, vec3(0.299, 0.587, 0.114));
  o = mix(vec3(l), o, 0.72);
  o = o * vec3(0.96, 1.02, 0.97) + vec3(0.018, 0.022, 0.026);
  // scanlines
  float sl = 0.5 + 0.5 * sin(vUv.y * uRes.y * 3.14159 * 0.5);
  o *= 0.9 + 0.1 * sl;
  // grain + tracking snow
  float n = h2(vUv * uRes + uSeed * 17.0);
  o += (n - 0.5) * (0.07 + 0.12 * g);
  o += inBand * step(0.9, h2(vec2(vUv.x * 300.0, line + uSeed))) * 0.18;
  float snow = step(1.0 - 0.08 * smoothstep(0.45, 1.0, g), h2(vec2(vUv.x * 160.0 + uSeed, line)));
  o = mix(o, vec3(n), snow * 0.8);
  // vignette + edge darkening of the tube
  float v = smoothstep(0.95, 0.25, length(c * vec2(1.0, 1.15)));
  o *= 0.35 + 0.65 * v;
  // flash frames (inverted / blown-out) during jumpscares
  o = mix(o, vec3(1.0) - o * vec3(0.2, 1.0, 1.0), clamp(uFlash, 0.0, 1.0));
  gl_FragColor = vec4(clamp(o, 0.0, 1.0), 1.0);
}`;
