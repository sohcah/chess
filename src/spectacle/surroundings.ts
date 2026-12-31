import * as THREE from "three";

const BARS = 144;

/** A ring of towers around the board that dances to what's actually playing. */
export class Skyline {
  readonly mesh: THREE.InstancedMesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private heights = new Float32Array(BARS);
  private uniforms = { uA: { value: new THREE.Color() }, uB: { value: new THREE.Color() }, uPower: { value: 0 } };

  constructor() {
    const geometry = new THREE.BoxGeometry(0.34, 1, 0.34).translate(0, 0.5, 0);
    this.mesh = new THREE.InstancedMesh(
      geometry,
      new THREE.ShaderMaterial({
        uniforms: this.uniforms,
        vertexShader: `varying float vUp; varying float vTall;
          void main() { vUp = position.y; vTall = length(instanceMatrix[1].xyz);
            gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }`,
        fragmentShader: `uniform vec3 uA, uB; uniform float uPower; varying float vUp; varying float vTall;
          void main() {
            float floors = 0.45 + 0.55 * step(0.35, fract(vUp * vTall * 2.6));
            vec3 c = mix(uA, uB, vUp) * floors * (0.08 + pow(vUp, 3.0) * 0.9) * uPower;
            gl_FragColor = vec4(c, 1.0);
          }`,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
      BARS,
    );
    this.mesh.frustumCulled = false;
  }

  update(dt: number, spectrum: Uint8Array, a: THREE.Color, b: THREE.Color, power: number, time: number) {
    this.uniforms.uA.value.copy(a);
    this.uniforms.uB.value.copy(b);
    this.uniforms.uPower.value = power;
    for (let i = 0; i < BARS; i++) {
      // Mirrored, so bass meets bass at the front and back.
      const half = Math.abs(((i / BARS) * 4) % 2 - 1);
      const level = spectrum[Math.floor(2 + (1 - half) ** 1.6 * spectrum.length * 0.4)]! / 255;
      const target = 0.6 + level ** 1.7 * 11 * (0.45 + power);
      const h = this.heights[i]!;
      this.heights[i] = h + (target - h) * Math.min(1, dt * (target > h ? 22 : 5));
      const angle = (i / BARS) * Math.PI * 2 + time * 0.02;
      const radius = 14.5 + Math.sin(angle * 6) * 1.2;
      matrix.makeRotationY(-angle).scale(scale.set(1, this.heights[i]!, 1));
      matrix.setPosition(Math.cos(angle) * radius, -9.5, Math.sin(angle) * radius);
      this.mesh.setMatrixAt(i, matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

/** Streaks of light that rush past in the Zone. */
export class Hyperspace {
  readonly mesh: THREE.InstancedMesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private uniforms = {
    uA: { value: new THREE.Color() },
    uB: { value: new THREE.Color() },
    uZone: { value: 0 },
    uTravel: { value: 0 },
  };

  constructor(count: number) {
    const geometry = new THREE.BoxGeometry(0.045, 1, 0.045);
    const seeds = Float32Array.from({ length: count * 4 }, Math.random);
    geometry.setAttribute("aSeed", new THREE.InstancedBufferAttribute(seeds, 4));
    this.mesh = new THREE.InstancedMesh(
      geometry,
      new THREE.ShaderMaterial({
        uniforms: this.uniforms,
        vertexShader: `attribute vec4 aSeed; uniform float uZone, uTravel; varying float vEnd; varying float vMix; varying float vFade;
          void main() {
            float angle = aSeed.x * 6.2831853 + uTravel * 0.02;
            float radius = 7.5 + aSeed.y * 19.0;
            float along = fract(aSeed.z + uTravel * (0.02 + aSeed.w * 0.035));
            vec3 p = position;
            p.y = p.y * (1.0 + 7.0 * uZone * (0.4 + aSeed.w)) + mix(-26.0, 16.0, along);
            p.xz += vec2(cos(angle), sin(angle)) * radius;
            vEnd = position.y + 0.5; vMix = aSeed.w; vFade = sin(along * 3.14159) * uZone;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
          }`,
        fragmentShader: `uniform vec3 uA, uB; varying float vEnd; varying float vMix; varying float vFade;
          void main() { gl_FragColor = vec4(mix(uA, uB, vMix) * vEnd * vEnd * vFade * 1.3, 1.0); }`,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
      count,
    );
    this.mesh.frustumCulled = false;
  }

  update(dt: number, zone: number, a: THREE.Color, b: THREE.Color) {
    this.mesh.visible = zone > 0.01;
    this.uniforms.uZone.value = zone;
    this.uniforms.uTravel.value += dt * (4 + zone * 26);
    this.uniforms.uA.value.copy(a);
    this.uniforms.uB.value.copy(b);
  }
}

/** Waits under the board for anyone who runs out of lives. */
export class BlackHole {
  readonly group = new THREE.Group();
  private uniforms = { uTime: { value: 0 }, uPower: { value: 0 }, uA: { value: new THREE.Color() }, uB: { value: new THREE.Color() } };
  private open = 0;

  constructor() {
    const core = new THREE.Mesh(new THREE.SphereGeometry(2.3, 40, 28), new THREE.MeshBasicMaterial({ color: "#000" }));
    const disc = new THREE.Mesh(
      new THREE.RingGeometry(2.5, 11, 128, 1).rotateX(-Math.PI / 2),
      new THREE.ShaderMaterial({
        uniforms: this.uniforms,
        vertexShader: `varying vec2 vAt; void main() { vAt = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: `uniform float uTime, uPower; uniform vec3 uA, uB; varying vec2 vAt;
          void main() {
            float r = length(vAt), a = atan(vAt.y, vAt.x);
            float swirl = 0.5 + 0.5 * sin(a * 3.0 + 22.0 / r + uTime * 3.5);
            float fine = 0.5 + 0.5 * sin(a * 11.0 - r * 5.0 + 40.0 / r + uTime * 6.0);
            float heat = pow(smoothstep(11.0, 2.5, r), 2.2);
            vec3 c = mix(uA, uB, r / 11.0) * (0.35 + swirl * 0.8 + fine * 0.4) * heat;
            c += vec3(1.0, 0.85, 0.7) * smoothstep(3.1, 2.5, r) * 1.6;
            gl_FragColor = vec4(c * uPower, 1.0);
          }`,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      }),
    );
    disc.renderOrder = 1;
    this.group.add(core, disc);
    this.group.position.y = -7.5;
    this.group.rotation.z = 0.12;
    this.group.visible = false;
  }

  begin() {
    this.group.visible = true;
  }

  /** How far it has opened, from 0 to 1. */
  update(dt: number, a: THREE.Color) {
    if (!this.group.visible) return 0;
    this.open = Math.min(1, this.open + dt / 2.5);
    this.group.scale.setScalar(Math.max(0.001, 1 - (1 - this.open) ** 3));
    this.uniforms.uTime.value += dt;
    this.uniforms.uPower.value = this.open;
    this.uniforms.uA.value.copy(a);
    this.uniforms.uB.value.set("#ff2a3d");
    return this.open;
  }
}

const matrix = new THREE.Matrix4();
const scale = new THREE.Vector3();
