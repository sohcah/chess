import * as THREE from "three";
import { MeshSurfaceSampler } from "three/examples/jsm/math/MeshSurfaceSampler.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

export type Role = "p" | "n" | "b" | "r" | "q" | "k";
export const ROLES: Role[] = ["p", "n", "b", "r", "q", "k"];

const lathe = (profile: [number, number][]) =>
  new THREE.LatheGeometry(
    [new THREE.Vector2(0, 0), ...profile.map(([r, y]) => new THREE.Vector2(r, y)), new THREE.Vector2(0, profile.at(-1)![1])],
    40,
  );

const foot = (r: number): [number, number][] => [
  [r, 0],
  [r, 0.07],
  [r * 0.95, 0.11],
  [r * 0.8, 0.13],
  [r * 0.82, 0.17],
  [r * 0.7, 0.22],
];

const at = (geometry: THREE.BufferGeometry, x: number, y: number, z: number) => geometry.translate(x, y, z);

function ring(count: number, radius: number, y: number, make: () => THREE.BufferGeometry) {
  return Array.from({ length: count }, (_, i) => {
    const a = (i / count) * Math.PI * 2;
    return at(make().rotateY(-a), Math.cos(a) * radius, y, Math.sin(a) * radius);
  });
}

function knightHead() {
  const shape = new THREE.Shape();
  shape.moveTo(-0.2, 0.18);
  shape.bezierCurveTo(-0.3, 0.45, -0.26, 0.8, -0.06, 0.94);
  shape.lineTo(-0.02, 1.08);
  shape.lineTo(0.06, 0.94);
  shape.bezierCurveTo(0.16, 0.88, 0.22, 0.76, 0.34, 0.64);
  shape.bezierCurveTo(0.38, 0.58, 0.34, 0.5, 0.27, 0.5);
  shape.bezierCurveTo(0.2, 0.55, 0.12, 0.58, 0.05, 0.56);
  shape.bezierCurveTo(0.12, 0.45, 0.22, 0.35, 0.2, 0.18);
  shape.closePath();
  const head = new THREE.ExtrudeGeometry(shape, {
    depth: 0.12,
    bevelEnabled: true,
    bevelThickness: 0.07,
    bevelSize: 0.035,
    bevelSegments: 4,
    curveSegments: 14,
  });
  return head.translate(0, 0, -0.06);
}

function parts(role: Role): THREE.BufferGeometry[] {
  switch (role) {
    case "p":
      return [
        lathe([...foot(0.29), [0.13, 0.32], [0.1, 0.46], [0.18, 0.5], [0.18, 0.53], [0.08, 0.56]]),
        at(new THREE.SphereGeometry(0.165, 28, 20), 0, 0.68, 0),
      ];
    case "r":
      return [
        lathe([...foot(0.33), [0.21, 0.32], [0.18, 0.62], [0.26, 0.7], [0.27, 0.82], [0.17, 0.82], [0.17, 0.76]]),
        ...ring(6, 0.22, 0.87, () => new THREE.BoxGeometry(0.1, 0.13, 0.13)),
      ];
    case "n":
      return [lathe(foot(0.33)), knightHead()];
    case "b":
      return [
        lathe([
          ...foot(0.32),
          [0.15, 0.36],
          [0.1, 0.66],
          [0.2, 0.7],
          [0.2, 0.73],
          [0.1, 0.76],
          [0.18, 0.86],
          [0.17, 0.95],
          [0.1, 1.06],
          [0.03, 1.13],
        ]),
        at(new THREE.SphereGeometry(0.055, 16, 12), 0, 1.16, 0),
      ];
    case "q":
      return [
        lathe([
          ...foot(0.35),
          [0.17, 0.4],
          [0.12, 0.78],
          [0.22, 0.83],
          [0.22, 0.86],
          [0.13, 0.9],
          [0.24, 1.12],
          [0.2, 1.12],
          [0.12, 1.06],
        ]),
        ...ring(8, 0.225, 1.14, () => new THREE.SphereGeometry(0.042, 12, 8)),
        at(new THREE.SphereGeometry(0.085, 16, 12), 0, 1.15, 0),
      ];
    case "k":
      return [
        lathe([
          ...foot(0.36),
          [0.19, 0.4],
          [0.14, 0.82],
          [0.24, 0.87],
          [0.24, 0.9],
          [0.14, 0.94],
          [0.22, 1.14],
          [0.18, 1.2],
          [0.06, 1.23],
        ]),
        at(new THREE.BoxGeometry(0.06, 0.26, 0.06), 0, 1.36, 0),
        at(new THREE.BoxGeometry(0.19, 0.06, 0.06), 0, 1.38, 0),
      ];
  }
}

export function pieceGeometry(role: Role) {
  const merged = mergeGeometries(
    parts(role).map((part) => {
      const flat = part.index ? part.toNonIndexed() : part;
      flat.deleteAttribute("uv");
      return flat;
    }),
  );
  merged.computeBoundingSphere();
  return merged;
}

/** Points spread evenly over a shape, for building it out of particles. */
export function scatter(geometry: THREE.BufferGeometry, count: number) {
  const sampler = new MeshSurfaceSampler(new THREE.Mesh(geometry)).build();
  const points = new Float32Array(count * 3);
  const p = new THREE.Vector3();
  for (let i = 0; i < count; i++) {
    sampler.sample(p);
    p.toArray(points, i * 3);
  }
  return points;
}

const PATTERN = /* glsl */ `
varying vec3 vShape;
uniform vec3 uRim, uVein;
uniform float uPulse, uFlow, uStyleMix;
uniform int uStyleFrom, uStyleTo;
float hash3(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float noise3(vec3 x) {
  vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash3(i), hash3(i + vec3(1,0,0)), f.x), mix(hash3(i + vec3(0,1,0)), hash3(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(hash3(i + vec3(0,0,1)), hash3(i + vec3(1,0,1)), f.x), mix(hash3(i + vec3(0,1,1)), hash3(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float veins(int style, vec3 p) {
  if (style == 1) return pow(0.5 + 0.5 * sin(p.y * 26.0 - uFlow * 3.0 + noise3(p * 6.0) * 9.0), 6.0); // glowing tides
  if (style == 2) return smoothstep(0.09, 0.0, abs(noise3(p * 7.0 + vec3(0.0, -uFlow * 0.35, 0.0)) - 0.5)) * 1.5; // lava cracks
  if (style == 3) return smoothstep(0.8, 1.0, sin(p.y * 44.0)) * (0.5 + 0.5 * sin(atan(p.z, p.x) * 12.0 + uFlow)); // gold inlay
  if (style == 4) { vec3 q = p * 9.0; return smoothstep(0.86, 1.0, max(max(sin(q.x + q.y), sin(q.y * 1.3 - q.z)), sin(q.z * 1.2 + q.x))) * 0.8; } // ice facets
  if (style == 5) return pow(noise3(p * 4.0 + uFlow * 0.3), 2.0) * 1.1; // drifting gas
  return step(0.93, hash3(floor(p * 34.0))) * (0.5 + 0.5 * sin(uFlow * 3.0 + p.y * 40.0)) * 2.0; // stars
}
`;

/** Glossy, with an edge glow that keeps both colours readable against any world. */
export function pieceMaterial(white: boolean) {
  const uniforms = {
    uRim: { value: new THREE.Color("#ffffff") },
    uVein: { value: new THREE.Color("#ffffff") },
    uPulse: { value: 0 },
    uFlow: { value: 0 },
    uStyleFrom: { value: 0 },
    uStyleTo: { value: 0 },
    uStyleMix: { value: 1 },
  };
  const material = new THREE.MeshStandardMaterial({
    color: white ? "#d6d1de" : "#0d0b16",
    roughness: white ? 0.28 : 0.22,
    metalness: white ? 0.05 : 0.55,
  });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vShape;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvShape = position;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${PATTERN}`)
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
        float edge = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), ${white ? "3.0" : "2.0"});
        // The new world's pattern climbs up the piece, behind a bright line.
        float climb = uStyleMix * 1.8 - 0.2;
        float vein = veins(vShape.y < climb ? uStyleTo : uStyleFrom, vShape);
        float line = smoothstep(0.09, 0.0, abs(vShape.y - climb)) * step(uStyleMix, 0.999);
        ${white ? "diffuseColor.rgb = mix(diffuseColor.rgb, uVein, saturate(vein) * 0.4);" : ""}
        totalEmissiveRadiance += uRim * edge * (${white ? "0.35" : "1.1"} + uPulse) + uVein * vein * (${white ? "0.1" : "0.55"} + uPulse * 0.5) + uVein * line * 1.6;`,
      );
  };
  return { material, uniforms };
}
