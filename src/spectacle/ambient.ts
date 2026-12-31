import * as THREE from "three";
import { scatter } from "./pieces";
import type { World } from "./worlds";

const vertexShader = /* glsl */ `
attribute vec4 aSeed;
attribute vec3 aKing;
attribute vec3 aKnight;
uniform float uTime, uBeat, uEnergy, uMix, uSize, uBurst, uSwallow;
uniform int uFrom, uTo;
uniform vec3 uGlowA, uGlowB;
varying vec3 vColor;
varying float vAlpha;

const float TAU = 6.2831853;
mat2 turn(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }

// w is brightness.
vec4 galaxy(vec4 s, float t) {
  float r = 3.0 + 34.0 * pow(s.x, 0.7);
  float a = floor(s.y * 4.0) / 4.0 * TAU + r * 0.2 + (s.z - 0.5) * (0.5 + 5.0 / r) - t * 0.05;
  float y = -8.0 + (s.w - 0.5) * 7.0 * exp(-r * 0.09);
  return vec4(cos(a) * r, y, sin(a) * r, 0.6 + 1.2 * exp(-r * 0.12));
}

// Bends a creature's own length around a circle so it swims about the board.
vec3 orbit(float along, float side, float y, float radius, float a) {
  float b = a - along / radius;
  return vec3(cos(b) * (radius + side), y, sin(b) * (radius + side));
}

vec4 ocean(vec4 s, float t) {
  if (s.w < 0.5) {
    // Two whales, on opposite sides.
    float which = step(0.25, s.w);
    float size = which > 0.5 ? 0.7 : 1.0;
    float u = s.x, v = s.y * TAU;
    float r = 1.75 * pow(sin(3.14159 * pow(u, 0.62)), 0.75) + 0.05;
    float side = cos(v) * r, y = sin(v) * r * 0.85, along = u * 12.0;
    if (s.z < 0.14) {
      // Tail flukes.
      float span = (s.y - 0.5) * 2.0;
      along = 11.2 + abs(span) * 1.6 + s.x * 1.0 * (1.0 - abs(span) * 0.7);
      side = span * 2.5; y = 0.12 * sin(s.x * 9.0); u = 1.0;
    } else if (s.z < 0.24) {
      // Pectoral fins.
      float span = (s.y - 0.5) * 2.0;
      side = sign(span) * (1.2 + abs(span) * 2.7);
      along = 3.6 + abs(span) * 1.7 + s.x * 0.9 * (1.1 - abs(span));
      y = -0.6 - abs(span) * (0.5 + 0.7 * sin(t * 0.9)); u = 0.25;
    }
    y += sin(u * 3.4 - t * 1.3) * (0.25 + u * u * 1.5);
    vec3 p = orbit(along * size, side * size, y * size - 3.4 - which * 2.0 + sin(t * 0.3 + which * 2.0),
      which > 0.5 ? 12.5 : 9.5, t * 0.13 + which * 3.4);
    return vec4(p, 1.25);
  }
  if (s.w < 0.62) {
    float rise = fract(s.y + t * (0.02 + s.z * 0.04));
    vec2 q = (s.xz - 0.5) * 34.0 + vec2(sin(t + s.w * 90.0), cos(t * 0.8 + s.w * 70.0)) * 0.4;
    return vec4(q.x, -12.0 + rise * 20.0, q.y, 1.4 * sin(rise * 3.14159));
  }
  vec2 q = (vec2(s.x, s.y) - 0.5) * 64.0;
  float w = sin(q.x * 0.35 + t * 0.7) + sin(q.y * 0.42 - t * 0.55) + sin((q.x + q.y) * 0.24 + t * 0.4);
  return vec4(q.x, -11.0 + w * 0.85, q.y, 0.25 + 0.35 * max(0.0, w));
}

vec4 fire(vec4 s, float t) {
  if (s.w < 0.45) {
    // A dragon, coiled around the board.
    float u = s.x, v = s.y * TAU, L = 40.0;
    float r = 0.95 * smoothstep(0.0, 0.05, u) * pow(1.0 - u, 0.6) + 0.06;
    if (u < 0.05) r = 0.55 + 0.75 * sin(u / 0.05 * 3.14159);
    float side = cos(v) * r, y = sin(v) * r;
    if (s.z < 0.16) { y = r + s.y * 0.75 * abs(sin(u * 95.0)); side *= 0.1; }
    if (s.z > 0.9) {
      // Wings.
      float span = (s.y - 0.5) * 2.0;
      side = span * 5.2;
      y = 0.6 + abs(span) * (1.2 + 1.9 * sin(t * 2.2)) - s.x * 0.3;
      u = 0.13 + s.x * 0.09 * (1.2 - abs(span)) + abs(span) * 0.03;
    }
    y += sin(u * 19.0 - t * 1.5) * 1.35 - 3.0;
    return vec4(orbit(u * L, side + sin(u * 11.0 - t) * 0.9, y, 10.0, t * 0.26), 1.3);
  }
  float rise = fract(s.y + t * (0.03 + s.z * 0.09));
  float r = 3.0 + s.x * 21.0 + rise * 3.0;
  float a = s.w * 60.0 + rise * 2.6 + t * 0.06;
  return vec4(cos(a) * r, -15.0 + rise * 24.0, sin(a) * r, 1.6 * (1.0 - rise) * smoothstep(0.0, 0.1, rise));
}

vec3 statue(vec3 p, float which, float scale, float t) {
  p.xz = turn(t * 0.22 * (which - 0.5) * 2.0) * p.xz;
  return p * scale + vec3((which - 0.5) * 21.0, -10.5 + sin(t * 0.5 + which * 3.0) * 0.4, -5.5);
}

vec4 dunes(vec4 s, float t) {
  if (s.w < 0.5) {
    vec3 p = aKing;
    // Sand streaming off the crown.
    float loose = step(0.86, s.z) * fract(s.x + t * 0.12);
    p += vec3(loose * 1.0, loose * 0.35 + sin(loose * 9.0) * 0.05, loose * 0.25 * (s.y - 0.5));
    return vec4(statue(p, step(0.25, s.w), 7.6, t), 0.6 * (1.0 - loose));
  }
  if (s.w < 0.58) {
    float rise = fract(s.y + t * 0.03);
    return vec4((s.x - 0.5) * 38.0 + sin(t * 0.4 + s.w * 200.0) * 2.0, -10.0 + rise * 17.0, (s.z - 0.5) * 38.0, 1.5 * sin(rise * 3.14159));
  }
  vec2 q = (vec2(s.x, s.y) - 0.5) * 68.0;
  q.x = mod(q.x + t * 0.8 + 34.0, 68.0) - 34.0;
  float w = sin(q.x * 0.2 + sin(q.y * 0.16) * 2.0) * 1.6 + sin(q.y * 0.33 + q.x * 0.1) * 0.7;
  return vec4(q.x, -11.5 + w, q.y, 0.35 + 0.25 * w);
}

vec4 ice(vec4 s, float t) {
  if (s.w < 0.62) {
    // A six-armed snowflake, with smaller branches off each arm.
    float layer = floor(s.w / 0.62 * 3.0);
    float arm = floor(s.x * 6.0) / 6.0 * TAU;
    float r = pow(s.y, 0.75);
    float knot = floor(s.z * 7.0) / 7.0;
    float branch = fract(s.z * 7.0) * 2.0 - 1.0;
    vec2 q = vec2(r, 0.0);
    if (fract(s.x * 6.0) > 0.3) {
      float len = 0.34 * (1.15 - knot) * r;
      q = vec2(knot + 0.12 + abs(branch) / max(abs(branch), 0.001) * len * 0.5, sign(branch) * len * 0.866);
    }
    float size = 17.0 - layer * 4.5;
    q = turn(arm + t * (0.05 + layer * 0.05) * (mod(layer, 2.0) < 0.5 ? 1.0 : -1.0)) * q * size;
    return vec4(q.x, -9.0 + layer * 2.2 + sin(t * 0.6 + layer) * 0.4, q.y, 1.15);
  }
  float fall = fract(s.y - t * (0.015 + s.z * 0.03));
  return vec4((s.x - 0.5) * 46.0 + sin(t * 0.5 + s.z * 40.0), -13.0 + fall * 23.0, (fract(s.z * 13.0) - 0.5) * 46.0 + cos(t * 0.4 + s.x * 40.0), 1.2 * sin(fall * 3.14159));
}

vec4 nebula(vec4 s, float t) {
  if (s.w < 0.5) return vec4(statue(aKnight, step(0.25, s.w), 9.2, t), 0.75);
  if (s.w < 0.82) {
    // Tilted rings.
    float k = floor(s.x * 5.0);
    float a = s.y * TAU + t * (0.12 + k * 0.03);
    float r = 9.0 + k * 3.4 + (s.z - 0.5) * 1.5;
    vec3 p = vec3(cos(a) * r, sin(a * 3.0 + t) * 0.35, sin(a) * r);
    p.xy = turn(0.22 * sin(k * 2.1 + t * 0.1)) * p.xy;
    p.yz = turn(0.22 * cos(k * 1.7 + t * 0.08)) * p.yz;
    return vec4(p + vec3(0.0, -9.0, 0.0), 0.75);
  }
  vec3 p = (s.xyz - 0.5) * vec3(56.0, 26.0, 56.0);
  p += 1.8 * sin(p.yzx * 0.35 + t * 0.25);
  return vec4(p - vec3(0.0, 9.0, 0.0), 0.8);
}

vec4 shape(int which, vec4 s, float t) {
  if (which == 1) return ocean(s, t);
  if (which == 2) return fire(s, t);
  if (which == 3) return dunes(s, t);
  if (which == 4) return ice(s, t);
  if (which == 5) return nebula(s, t);
  return galaxy(s, t);
}

void main() {
  // Particles leave for the next world at slightly different moments.
  float m = smoothstep(0.0, 1.0, clamp(uMix * 1.6 - aSeed.z * 0.6, 0.0, 1.0));
  vec4 p = shape(uTo, aSeed, uTime);
  float mid = sin(m * 3.14159);
  if (m < 1.0) {
    vec4 q = shape(uFrom, aSeed, uTime);
    p = mix(q, p, m);
    p.xz = turn(mid * 1.7) * p.xz * (1.0 + mid * 0.35);
    p.y += mid * (aSeed.x - 0.7) * 7.0;
  }
  if (uSwallow > 0.0) {
    // Everything winds down into the black hole.
    float r = length(p.xz);
    float pull = uSwallow * (0.35 + 0.5 * fract(aSeed.x * 9.0 + uTime * 0.12));
    p.xz = turn(uSwallow * (uTime * 0.5 + 9.0 / (r + 2.0))) * p.xz * (1.0 - pull);
    p.y = mix(p.y, -7.5 + (aSeed.y - 0.5) * 1.6, uSwallow * 0.92);
  }
  float dist = length(p.xz);
  // Right moves send a wave out through the whole world.
  float wave = exp(-pow((dist - uBurst * 34.0) * 0.35, 2.0)) * (1.0 - uBurst);
  p.y += wave * 1.6;
  vec4 view = modelViewMatrix * vec4(p.xyz, 1.0);
  gl_Position = projectionMatrix * view;
  float twinkle = 0.7 + 0.3 * sin(uTime * (1.0 + aSeed.y * 3.0) + aSeed.x * 80.0);
  gl_PointSize = uSize * (0.55 + aSeed.z * 0.9 + uBeat * 0.25 + wave) / -view.z;
  vColor = mix(uGlowA, uGlowB, smoothstep(0.2, 0.8, fract(aSeed.x * 7.0 + aSeed.y * 3.0)));
  vAlpha = p.w * twinkle * (0.34 + uEnergy * 0.24 + uBeat * 0.12 + wave * 0.35) * smoothstep(75.0, 35.0, -view.z);
  // Changing worlds shouldn't dazzle, and nothing should fill the view as it passes.
  vAlpha *= (1.0 - 0.93 * mid) * smoothstep(7.0, 15.0, -view.z);
  // Leave the space around the board itself clear.
  vAlpha *= 1.0 - smoothstep(-1.6, 0.3, p.y) * smoothstep(9.5, 6.5, dist);
}
`;

const fragmentShader = /* glsl */ `
varying vec3 vColor;
varying float vAlpha;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float a = pow(max(0.0, 1.0 - d), 1.8) * vAlpha;
  if (a < 0.003) discard;
  gl_FragColor = vec4(vColor * a, a);
}
`;

const skyShader = /* glsl */ `
uniform vec3 uDeep, uMiddle, uHigh;
uniform float uTime, uBeat, uEnergy, uLean;
varying vec3 vDir;
float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float noise(vec3 x) {
  vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float fbm(vec3 p) { float v = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { v += a * noise(p); p = p * 2.03 + 7.1; a *= 0.5; } return v; }
void main() {
  vec3 d = normalize(vDir);
  float warp = fbm(d * 2.2 + uTime * 0.025);
  float cloud = fbm(d * 3.0 + warp * 2.2 - uTime * 0.018);
  vec3 c = mix(uDeep, uMiddle, smoothstep(0.25, 0.75, cloud));
  c = mix(c, uHigh, pow(smoothstep(0.45, 0.95, cloud), 2.0) * (0.5 + 0.35 * uEnergy + 0.2 * uBeat));
  // The sky leans towards whoever is ahead.
  c *= 0.75 + uLean * 0.35;
  gl_FragColor = vec4(c, 1.0);
}
`;

const additive = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor } as const;

/** The world around the board: a cloudy sky and one big shape-shifting particle system. */
export class Ambient {
  readonly group = new THREE.Group();
  private from = 0;
  private uniforms = {
    uTime: { value: 0 },
    uBeat: { value: 0 },
    uEnergy: { value: 0 },
    uLean: { value: 0.5 },
    uMix: { value: 1 },
    uBurst: { value: 1 },
    uSwallow: { value: 0 },
    uSize: { value: 1 },
    uFrom: { value: 0 },
    uTo: { value: 0 },
    uGlowA: { value: new THREE.Color() },
    uGlowB: { value: new THREE.Color() },
    uDeep: { value: new THREE.Color() },
    uMiddle: { value: new THREE.Color() },
    uHigh: { value: new THREE.Color() },
  };
  private geometry = new THREE.BufferGeometry();
  private targets: [THREE.Color, string][] = [];
  private count: number;

  constructor(world: World, king: THREE.BufferGeometry, knight: THREE.BufferGeometry, count: number) {
    this.count = count;
    const seeds = Float32Array.from({ length: count * 4 }, Math.random);
    this.geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    this.geometry.setAttribute("aSeed", new THREE.BufferAttribute(seeds, 4));
    this.geometry.setAttribute("aKing", new THREE.BufferAttribute(scatter(king, count), 3));
    this.geometry.setAttribute("aKnight", new THREE.BufferAttribute(scatter(knight, count), 3));
    const points = new THREE.Points(
      this.geometry,
      new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms: this.uniforms, ...additive }),
    );
    points.frustumCulled = false;

    const sky = new THREE.Mesh(
      new THREE.SphereGeometry(90, 32, 24),
      new THREE.ShaderMaterial({
        vertexShader: `varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: skyShader,
        uniforms: this.uniforms,
        side: THREE.BackSide,
        depthWrite: false,
      }),
    );
    sky.renderOrder = -1;
    this.group.add(sky, points);
    this.setWorld(world);
    for (const [color, target] of this.targets) color.set(target);
    this.uniforms.uFrom.value = world.formation;
    this.uniforms.uMix.value = 1;
  }

  setWorld(world: World) {
    const u = this.uniforms;
    this.targets = [
      [u.uGlowA.value, world.glow[0]],
      [u.uGlowB.value, world.glow[1]],
      [u.uDeep.value, world.sky[0]],
      [u.uMiddle.value, world.sky[1]],
      [u.uHigh.value, world.sky[2]],
    ];
    if (world.formation === u.uTo.value) return;
    u.uFrom.value = this.from = u.uTo.value;
    u.uTo.value = world.formation;
    u.uMix.value = 0;
  }

  wave() {
    this.uniforms.uBurst.value = 0;
  }

  swallow(amount: number) {
    this.uniforms.uSwallow.value = amount;
  }

  thin(share: number) {
    this.geometry.setDrawRange(0, Math.floor(this.count * share));
  }

  update(dt: number, beat: number, energy: number, whiteShare: number, pixels: number) {
    const u = this.uniforms;
    u.uTime.value += dt * (1 + energy * 0.5);
    u.uBeat.value = beat;
    u.uEnergy.value = energy;
    u.uLean.value += (whiteShare - u.uLean.value) * Math.min(1, dt * 2);
    u.uMix.value = Math.min(1, u.uMix.value + dt / 3.2);
    u.uBurst.value = Math.min(1, u.uBurst.value + dt / 1.8);
    u.uSize.value = pixels * 0.17;
    for (const [color, target] of this.targets) color.lerp(scratch.set(target), Math.min(1, dt * 1.6));
  }
}
const scratch = new THREE.Color();
