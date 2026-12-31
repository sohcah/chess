import * as THREE from "three";

const COUNT = 420;

interface Shard {
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  spin: THREE.Vector3;
  turn: THREE.Euler;
  size: number;
  life: number;
}

/** Solid chunks that tumble, bounce on the board and drop off its edge. */
export class Debris {
  readonly mesh: THREE.InstancedMesh;
  private shards: Shard[] = Array.from({ length: COUNT }, () => ({
    position: new THREE.Vector3(),
    velocity: new THREE.Vector3(),
    spin: new THREE.Vector3(),
    turn: new THREE.Euler(),
    size: 0,
    life: 0,
  }));
  private next = 0;

  constructor() {
    const material = new THREE.MeshStandardMaterial({ roughness: 0.25, metalness: 0.35, flatShading: true });
    this.mesh = new THREE.InstancedMesh(new THREE.TetrahedronGeometry(1), material, COUNT);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = true;
    const white = new THREE.Color("#fff");
    for (let i = 0; i < COUNT; i++) {
      this.mesh.setMatrixAt(i, HIDDEN);
      this.mesh.setColorAt(i, white);
    }
  }

  /** Breaks a shape, given points on its surface, into chunks flying along `push`. */
  smash(samples: Float32Array, at: THREE.Vector3, push: THREE.Vector3, color: THREE.Color, count: number) {
    for (let i = 0; i < count; i++) {
      const shard = this.shards[this.next]!;
      const s = Math.floor(Math.random() * (samples.length / 3)) * 3;
      shard.position.set(samples[s]!, samples[s + 1]!, samples[s + 2]!);
      shard.velocity
        .set(shard.position.x * 6, 1.5 + Math.random() * 4, shard.position.z * 6)
        .addScaledVector(push, 0.35 + Math.random() * 0.8);
      shard.position.add(at);
      shard.spin.randomDirection().multiplyScalar(4 + Math.random() * 14);
      shard.size = 0.035 + Math.random() ** 2 * 0.13;
      shard.life = 2.2 + Math.random() * 1.6;
      this.mesh.setColorAt(this.next, color);
      this.next = (this.next + 1) % COUNT;
    }
    this.mesh.instanceColor!.needsUpdate = true;
  }

  update(dt: number) {
    this.shards.forEach((shard, i) => {
      if (shard.life <= 0) return;
      shard.life -= dt;
      const { position, velocity, spin, turn } = shard;
      velocity.y -= 11 * dt;
      position.addScaledVector(velocity, dt);
      const onBoard = Math.abs(position.x) < 4 && Math.abs(position.z) < 4;
      if (onBoard && position.y < shard.size * 0.5 && position.y > -0.4 && velocity.y < 0) {
        position.y = shard.size * 0.5;
        velocity.set(velocity.x * 0.7, -velocity.y * 0.42, velocity.z * 0.7);
        spin.multiplyScalar(0.6);
      }
      turn.set(turn.x + spin.x * dt, turn.y + spin.y * dt, turn.z + spin.z * dt);
      if (shard.life <= 0) this.mesh.setMatrixAt(i, HIDDEN);
      else {
        scale.setScalar(shard.size * Math.min(1, shard.life * 2));
        this.mesh.setMatrixAt(i, matrix.compose(position, quaternion.setFromEuler(turn), scale));
      }
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
const HIDDEN = new THREE.Matrix4().makeScale(0, 0, 0);
const matrix = new THREE.Matrix4();
const quaternion = new THREE.Quaternion();
const scale = new THREE.Vector3();
