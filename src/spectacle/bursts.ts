import * as THREE from "three";

const vertexShader = /* glsl */ `
attribute vec3 aVelocity;
attribute vec3 aColor;
attribute vec4 aLife; // start, seconds, size, kind (0 flies out, 1 gathers in, 2 gathers, holds, then scatters)
uniform float uTime, uSize;
varying vec4 vColor;
void main() {
  float age = uTime - aLife.x;
  float p = age / aLife.y;
  if (p < 0.0 || p >= 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; return; }
  vec3 at = position;
  float bright;
  if (aLife.w > 1.5) {
    float q = 1.0 - smoothstep(0.0, 0.3, p);
    float e = smoothstep(0.66, 1.0, p);
    vec3 v = aVelocity * q;
    v.xz = mat2(cos(q * 4.0), -sin(q * 4.0), sin(q * 4.0), cos(q * 4.0)) * v.xz;
    at += v + aVelocity.zxy * e * e * 1.3 + 0.012 * sin(uTime * 5.0 + position.yzx * 30.0);
    bright = smoothstep(0.0, 0.2, p) * (1.0 - e);
  } else if (aLife.w > 0.5) {
    float q = 1.0 - p;
    float a = q * q * 5.0;
    vec3 v = aVelocity * q * q;
    v.xz = mat2(cos(a), -sin(a), sin(a), cos(a)) * v.xz;
    at += v;
    bright = smoothstep(0.0, 0.3, p) * (1.0 - smoothstep(0.85, 1.0, p));
  } else {
    at += aVelocity * (1.0 - exp(-2.4 * age)) / 2.4;
    at += 0.25 * sin(at.yzx * 2.3 + uTime * 1.7) * p;
    at.y -= 0.9 * age * age * step(0.0, aLife.w + 0.5);
    bright = pow(1.0 - p, 1.4);
  }
  vec4 view = modelViewMatrix * vec4(at, 1.0);
  gl_Position = projectionMatrix * view;
  gl_PointSize = uSize * aLife.z * (0.4 + 0.6 * bright) / -view.z;
  vColor = vec4(aColor, bright);
}
`;
const fragmentShader = /* glsl */ `
varying vec4 vColor;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float a = (pow(max(0.0, 1.0 - d), 2.0) + 0.6 * smoothstep(0.35, 0.0, d)) * vColor.a;
  if (a < 0.003) discard;
  gl_FragColor = vec4(vColor.rgb * a, a);
}
`;

const CAPACITY = 40_000;

/** Short-lived particles. The GPU moves them; the CPU only writes each one once. */
export class Bursts {
  readonly points: THREE.Points;
  private uniforms = { uTime: { value: 0 }, uSize: { value: 1 } };
  private geometry = new THREE.BufferGeometry();
  private position = new THREE.BufferAttribute(new Float32Array(CAPACITY * 3), 3);
  private velocity = new THREE.BufferAttribute(new Float32Array(CAPACITY * 3), 3);
  private color = new THREE.BufferAttribute(new Float32Array(CAPACITY * 3), 3);
  private life = new THREE.BufferAttribute(new Float32Array(CAPACITY * 4).fill(-10), 4);
  private next = 0;
  private dirty: [number, number][] = [];

  constructor() {
    this.geometry.setAttribute("position", this.position);
    this.geometry.setAttribute("aVelocity", this.velocity);
    this.geometry.setAttribute("aColor", this.color);
    this.geometry.setAttribute("aLife", this.life);
    this.points = new THREE.Points(
      this.geometry,
      new THREE.ShaderMaterial({
        vertexShader,
        fragmentShader,
        uniforms: this.uniforms,
        transparent: true,
        depthWrite: false,
        blending: THREE.CustomBlending,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneFactor,
      }),
    );
    this.points.frustumCulled = false;
  }

  /** Calls `each` per particle to fill in where it starts, how it moves and its colour. */
  spawn(
    count: number,
    options: { seconds: number; size: number; gather?: boolean; hold?: boolean; delay?: number },
    each: (i: number, position: THREE.Vector3, velocity: THREE.Vector3, color: THREE.Color) => void,
  ) {
    const start = this.next;
    for (let i = 0; i < count; i++) {
      each(i, p, v, c);
      const at = this.next;
      this.next = (this.next + 1) % CAPACITY;
      this.position.setXYZ(at, p.x, p.y, p.z);
      this.velocity.setXYZ(at, v.x, v.y, v.z);
      this.color.setXYZ(at, c.r, c.g, c.b);
      this.life.setXYZW(
        at,
        this.uniforms.uTime.value + (options.delay ?? 0),
        options.seconds * (options.hold ? 1 : 0.5 + Math.random() * 0.5),
        options.size * (options.hold ? 0.8 + Math.random() * 0.4 : 0.5 + Math.random()),
        options.hold ? 2 : options.gather ? 1 : 0,
      );
    }
    if (start + count <= CAPACITY) this.dirty.push([start, count]);
    else this.dirty.push([start, CAPACITY - start], [0, start + count - CAPACITY]);
  }

  /** A ball of sparks. */
  explode(at: THREE.Vector3, colors: THREE.Color[], count: number, speed: number, seconds = 1.6, size = 1, delay = 0) {
    this.spawn(count, { seconds, size, delay }, (_, position, velocity, color) => {
      position.copy(at);
      velocity.randomDirection().multiplyScalar(speed * (0.3 + Math.random() * 0.9));
      color.copy(colors[Math.floor(Math.random() * colors.length)]!);
    });
  }

  update(time: number, pixels: number) {
    this.uniforms.uTime.value = time;
    this.uniforms.uSize.value = pixels * 0.12;
    for (const attribute of [this.position, this.velocity, this.color, this.life]) {
      attribute.clearUpdateRanges();
      for (const [start, count] of this.dirty) attribute.addUpdateRange(start * attribute.itemSize, count * attribute.itemSize);
      if (this.dirty.length) attribute.needsUpdate = true;
    }
    this.dirty = [];
  }
}
const p = new THREE.Vector3();
const v = new THREE.Vector3();
const c = new THREE.Color();
