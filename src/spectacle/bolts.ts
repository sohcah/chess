import * as THREE from "three";

interface Bolt {
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  color: THREE.Color;
  age: number;
  seconds: number;
}

/** Lightning and lasers: bright lines that flash and fade. */
export class Bolts {
  readonly group = new THREE.Group();
  private bolts: Bolt[] = [];

  /** A jagged line, with a few forks. */
  lightning(from: THREE.Vector3, to: THREE.Vector3, color: THREE.Color, width = 0.03, seconds = 0.45) {
    const spread = from.distanceTo(to) * 0.07;
    const points = jag(from, to, spread, 14);
    this.add(points, width, color, seconds);
    for (let i = 0; i < 3; i++) {
      const root = points[2 + Math.floor(Math.random() * (points.length - 4))]!;
      const tip = root.clone().add(new THREE.Vector3().randomDirection().multiplyScalar(spread * 4));
      this.add(jag(root, tip, spread * 0.5, 6), width * 0.5, color, seconds * 0.7);
    }
  }

  laser(from: THREE.Vector3, to: THREE.Vector3, color: THREE.Color, seconds = 0.6) {
    this.add([from, to], 0.022, new THREE.Color("#fff").multiplyScalar(0.7), seconds * 0.8);
    this.add([from, to], 0.075, color.clone().multiplyScalar(0.3), seconds);
  }

  update(dt: number) {
    this.bolts = this.bolts.filter((bolt) => {
      bolt.age += dt;
      const p = bolt.age / bolt.seconds;
      if (p >= 1) {
        this.group.remove(bolt.mesh);
        bolt.mesh.geometry.dispose();
        bolt.mesh.material.dispose();
        return false;
      }
      bolt.mesh.material.color.copy(bolt.color).multiplyScalar((1 - p) ** 2 * 2.2);
      return true;
    });
  }

  private add(points: THREE.Vector3[], width: number, color: THREE.Color, seconds: number) {
    const curve = new THREE.CurvePath<THREE.Vector3>();
    for (let i = 1; i < points.length; i++) curve.add(new THREE.LineCurve3(points[i - 1]!, points[i]!));
    const mesh = new THREE.Mesh(
      new THREE.TubeGeometry(curve, Math.max(1, (points.length - 1) * 2), width, 6),
      new THREE.MeshBasicMaterial({ color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    this.group.add(mesh);
    this.bolts.push({ mesh, color: color.clone(), age: 0, seconds });
  }
}

function jag(from: THREE.Vector3, to: THREE.Vector3, spread: number, count: number) {
  return Array.from({ length: count + 1 }, (_, i) => {
    const p = from.clone().lerp(to, i / count);
    if (i && i < count) p.add(new THREE.Vector3().randomDirection().multiplyScalar(spread * Math.random()));
    return p;
  });
}
