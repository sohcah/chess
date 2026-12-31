import { Chess } from "chess.js";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { whiteShare } from "../EvaluationBar";
import { ENDED, type GameState } from "../game";
import { Ambient } from "./ambient";
import { Bolts } from "./bolts";
import { Bursts } from "./bursts";
import { changesBetween, placementOf, type Placement } from "./changes";
import { Debris } from "./debris";
import { Music } from "./music";
import { pieceGeometry, pieceMaterial, ROLES, scatter, type Role } from "./pieces";
import { BlackHole, Hyperspace, Skyline } from "./surroundings";
import { VOID, worldFor, type World } from "./worlds";

interface Piece {
  code: string;
  role: Role;
  white: boolean;
  square: string;
  mesh: THREE.Mesh;
  /** Facing, before any wobble. */
  turn: number;
  scale: number;
  flight: { from: THREE.Vector3; to: string; t: number; seconds: number; height: number; land?: () => void } | null;
}

interface Ripple {
  x: number;
  z: number;
  start: number;
  strength: number;
  color: THREE.Color;
}

const ORIGIN = new THREE.Vector3();
const GOLD = new THREE.Color("#ffcf5a");
const RED = new THREE.Color("#ff2a3d");
const GREEN = new THREE.Color("#4dffa0");
const DEEP_GREEN = new THREE.Color("#0c9a58");
const WHITE = new THREE.Color("#ffffff");
const DRAG_HEIGHT = 0.55;
/** Right moves in a row that open the Zone. */
export const ZONE_AT = 5;

const squareName = (file: number, rank: number) => "abcdefgh"[file]! + (rank + 1);
const fileOf = (square: string) => square.charCodeAt(0) - 97;
const rankOf = (square: string) => Number(square[1]) - 1;
const place = (square: string, y = 0) => new THREE.Vector3(fileOf(square) - 3.5, y, 3.5 - rankOf(square));

const finish = {
  uniforms: {
    tDiffuse: { value: null },
    uAberration: { value: 0 },
    uHurt: { value: 0 },
    uFlash: { value: 0 },
    uFlashColor: { value: new THREE.Color() },
    uRipple: { value: new THREE.Vector4(0.5, 0.5, 9, 0) }, // centre, radius, strength
    uAspect: { value: 1 },
    uRays: { value: 0 },
    uRaysFrom: { value: new THREE.Vector2(0.5, 0.5) },
    uTime: { value: 0 },
  },
  vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uAberration, uHurt, uFlash, uAspect, uTime;
    uniform vec3 uFlashColor;
    uniform vec4 uRipple;
    uniform float uRays;
    uniform vec2 uRaysFrom;
    varying vec2 vUv;
    vec2 hash2(vec2 p) { return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453); }
    void main() {
      vec2 uv = vUv;
      float crack = 0.0;
      if (uHurt > 0.04) {
        // A mistake cracks the screen like glass, and it heals.
        vec2 q = uv * vec2(uAspect, 1.0) * 6.0, cell = floor(q), best = vec2(0.0);
        float d1 = 9.0, d2 = 9.0;
        for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
          vec2 c = cell + vec2(float(x), float(y));
          float d = length(c + hash2(c) - q);
          if (d < d1) { d2 = d1; d1 = d; best = c; } else d2 = min(d2, d);
        }
        uv += (hash2(best + 3.0) - 0.5) * 0.05 * uHurt * uHurt;
        crack = smoothstep(0.045, 0.0, d2 - d1) * uHurt * uHurt;
      }
      vec2 away = (uv - uRipple.xy) * vec2(uAspect, 1.0);
      float d = length(away);
      float ring = exp(-pow((d - uRipple.z) * 14.0, 2.0)) * uRipple.w;
      uv -= normalize(away + 1e-5) * ring * 0.03 / vec2(uAspect, 1.0);
      uv.x += uHurt * 0.006 * sin(uv.y * 60.0 + uTime * 30.0) * step(0.5, fract(uv.y * 9.0 + uTime * 3.0));
      vec2 split = (uv - 0.5) * (uAberration + ring * 0.012 + uHurt * 0.012);
      vec3 c = vec3(texture2D(tDiffuse, uv + split).r, texture2D(tDiffuse, uv).g, texture2D(tDiffuse, uv - split).b);
      if (uRays > 0.01) {
        vec2 ray = (uRaysFrom - uv) / 12.0 * 0.55;
        vec2 at = uv;
        vec3 light = vec3(0.0);
        float fade = 1.0;
        for (int i = 0; i < 12; i++) {
          at += ray;
          light += max(texture2D(tDiffuse, at).rgb - 0.6, 0.0) * fade;
          fade *= 0.9;
        }
        c += light * uRays * 0.16;
      }
      c += crack * vec3(1.0, 0.75, 0.75) * 0.7;
      float grey = dot(c, vec3(0.3, 0.59, 0.11));
      c = mix(c, vec3(grey * 1.15, grey * 0.35, grey * 0.4), uHurt * 0.65);
      c += uFlashColor * uFlash * (0.25 + 0.75 * smoothstep(0.9, 0.1, d));
      c *= 1.0 - 0.45 * smoothstep(0.45, 0.95, length(vUv - 0.5));
      gl_FragColor = vec4(c, 1.0);
    }`,
};

export interface SceneOptions {
  /** The part of the page the board should fill. It also takes the pointer. */
  slot: HTMLElement;
  /** Where to put the full-page canvas. */
  stage: HTMLElement;
  onMove: (move: string) => void;
  /** Called as the run of right moves grows or breaks. */
  onStreak: (streak: number) => void;
  sound: boolean;
  /** For people who have asked their device for less motion. */
  calm: boolean;
}

export class SpectacleScene {
  private renderer: THREE.WebGLRenderer;
  private composer: EffectComposer;
  private bloom: UnrealBloomPass;
  private finish = new ShaderPass(finish);
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(34, 1, 0.5, 220);
  private environment: THREE.Texture;
  private ambient: Ambient;
  private bursts = new Bursts();
  private debris = new Debris();
  private bolts = new Bolts();
  private skyline = new Skyline();
  private hyperspace: Hyperspace;
  private hole = new BlackHole();
  private comets: { at: THREE.Vector3; velocity: THREE.Vector3; life: number; color: THREE.Color }[] = [];
  private nextWonder = 7;
  private music: Music;

  private tiles: THREE.InstancedMesh;
  private tileGlow = new THREE.InstancedBufferAttribute(new Float32Array(64 * 3), 3);
  private tileLift = new Float32Array(64);
  /** When each tile starts to turn over into the new world, or fall away. */
  private tileFlip = new Float32Array(64).fill(-99);
  private tileFall = new Float32Array(64).fill(Infinity);
  private tileHop = new Float32Array(64);
  private oldWorld: World = VOID;
  private labels: THREE.Mesh[] = [];
  private edge: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private lamps: [THREE.PointLight, THREE.PointLight];
  private geometries: Record<Role, THREE.BufferGeometry>;
  private samples: Record<Role, Float32Array>;
  private looks = { white: pieceMaterial(true), black: pieceMaterial(false) };
  private pieces = new Map<string, Piece>();
  private leaving = new Set<Piece>();
  private rings: { mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>; age: number; seconds: number; size: number }[] = [];
  private beam: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private arrow: THREE.Group | null = null;
  private ripples: Ripple[] = [];

  private state: GameState | null = null;
  private placement: Placement = new Map();
  private legal = new Map<string, Set<string>>();
  private world: World = VOID;
  private streak = 0;
  private zone = 0;
  /** Slow motion: 1 is normal speed. */
  private pace = 1;
  private slowFor = 0;
  private focus = new THREE.Vector3();
  private focusOn = 0;
  private energy = 0;
  private shake = 0;
  private hurt = 0;
  private flash = 0;
  private punch = 0;
  private screenRipple = 1;
  private weightless = 0;
  /** The opening family last spelled out, and how far the lights are down for it. */
  private written = "";
  private dim = 0;
  private dimUntil = 0;
  private celebrating = 0;
  private nextFirework = 0;
  private intro = 0;

  private selected: string | null = null;
  private hovered: string | null = null;
  private drag: { piece: Piece; at: THREE.Vector3; wasSelected: boolean } | null = null;
  private pointer = new THREE.Vector2();
  private ray = new THREE.Raycaster();

  private near = 0;
  private yaw = 0;
  private distance = 18;
  private aim = new THREE.Vector2();
  private fitted = "";
  private time = 0;
  private last = performance.now();
  private frame = 0;
  private slowness = 0;
  private quality: number;
  private abort = new AbortController();

  constructor(private options: SceneOptions) {
    const { stage, slot } = options;
    const small = Math.min(innerWidth, innerHeight) < 600;
    this.quality = Math.min(devicePixelRatio, small ? 1.5 : 1.75);
    this.renderer = new THREE.WebGLRenderer({ powerPreference: "high-performance", antialias: false });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.setPixelRatio(this.quality);
    stage.append(this.renderer.domElement);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();
    this.scene.environment = this.environment;
    this.scene.environmentIntensity = 0.42;

    this.geometries = Object.fromEntries(ROLES.map((r) => [r, pieceGeometry(r)])) as Record<Role, THREE.BufferGeometry>;
    this.samples = Object.fromEntries(ROLES.map((r) => [r, scatter(this.geometries[r], 700)])) as Record<Role, Float32Array>;
    this.ambient = new Ambient(this.world, this.geometries.k, this.geometries.n, small ? 26_000 : 70_000);
    this.hyperspace = new Hyperspace(small ? 160 : 420);
    this.scene.add(this.ambient.group, this.bursts.points, this.debris.mesh, this.bolts.group);
    this.scene.add(this.skyline.mesh, this.hyperspace.mesh, this.hole.group);

    const sun = new THREE.DirectionalLight("#fff4e6", 1.7);
    sun.position.set(-5, 11, 5);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.radius = 4;
    sun.shadow.normalBias = 0.03;
    Object.assign(sun.shadow.camera, { left: -6.5, right: 6.5, top: 6.5, bottom: -6.5, near: 1, far: 28 });
    this.scene.add(sun);
    this.lamps = [new THREE.PointLight("#fff", 60, 30), new THREE.PointLight("#fff", 60, 30)];
    this.scene.add(...this.lamps);

    this.tiles = this.makeTiles();
    this.edge = new THREE.Mesh(this.makeEdge(), new THREE.MeshBasicMaterial({ color: "#fff" }));
    this.scene.add(this.tiles, this.edge);
    this.makeLabels();
    this.beam = this.makeBeam();
    this.scene.add(this.beam);
    for (let i = 0; i < 10; i++) {
      const mesh = new THREE.Mesh(
        new THREE.RingGeometry(0.9, 1, 72).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
      );
      mesh.visible = false;
      this.scene.add(mesh);
      this.rings.push({ mesh, age: 1, seconds: 1, size: 1 });
    }

    const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: small ? 2 : 4 });
    this.composer = new EffectComposer(this.renderer, target);
    this.bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.7, 0.6, 1);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    this.composer.addPass(this.finish);

    this.music = new Music(this.world, options.sound);

    const listen = { signal: this.abort.signal };
    slot.addEventListener("pointerdown", this.onDown, listen);
    slot.addEventListener("pointermove", this.onMove, listen);
    slot.addEventListener("pointerup", this.onUp, listen);
    slot.addEventListener("pointercancel", this.cancelDrag, listen);
    slot.addEventListener("contextmenu", (e) => e.preventDefault(), listen);
    this.resize();
    addEventListener("resize", this.resize, listen);
    this.frame = requestAnimationFrame(this.tick);
    if (import.meta.env.DEV) Object.assign(window, { spectacle: this });
  }

  /** Where a square is on the page, for driving the board in browser tests. */
  pageAt(square: string) {
    const p = place(square).project(this.camera);
    return [((p.x + 1) / 2) * innerWidth, ((1 - p.y) / 2) * innerHeight] as const;
  }

  setSound(on: boolean) {
    this.music.setOn(on);
  }

  dispose() {
    cancelAnimationFrame(this.frame);
    this.abort.abort();
    this.music.dispose();
    this.clearArrow();
    this.scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh || o instanceof THREE.Points)) return;
      o.geometry.dispose();
      for (const m of [o.material].flat() as THREE.Material[]) {
        if (m instanceof THREE.MeshBasicMaterial) m.map?.dispose();
        m.dispose();
      }
    });
    for (const role of ROLES) this.geometries[role].dispose();
    this.environment.dispose();
    this.composer.renderTarget1.dispose();
    this.composer.renderTarget2.dispose();
    for (const pass of this.composer.passes) pass.dispose();
    this.composer.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }

  // ---- What happened in the game -------------------------------------------

  update(state: GameState) {
    const before = this.state;
    this.state = state;
    this.yaw = state.side === "black" ? Math.PI : 0;

    if (before?.fen !== state.fen) this.arrange(state, before === null);
    const canMove = state.phase === "you";
    this.legal.clear();
    if (canMove) {
      for (const m of new Chess(state.fen).moves({ verbose: true })) {
        let to = this.legal.get(m.from);
        if (!to) this.legal.set(m.from, (to = new Set()));
        to.add(m.to);
      }
    } else {
      this.cancelDrag();
      this.selected = null;
    }

    if (!before) {
      this.orientLabels();
      const reached = state.reached.at(-1);
      if (reached) {
        this.enter(worldFor(reached.eco));
        this.written = reached.name.split(":")[0]!;
      }
      this.streak = state.score;
      this.options.onStreak(this.streak);
      this.energy = this.targetEnergy();
      this.music.setZone(this.streak >= ZONE_AT);
      return;
    }
    if (state.lives < before.lives) this.onWrong(state);
    const mineIsOdd = state.side === "white";
    if (state.history.length > before.history.length) {
      const played = state.history.length - before.history.length;
      const mine = Array.from({ length: played }, (_, i) => before.history.length + i).some((ply) => (ply % 2 === 0) === mineIsOdd);
      if (mine) this.onRight(state);
    }
    if (state.reached.length > before.reached.length) this.onOpening(state);
    if (state.target?.complete && !before.target?.complete) this.celebrate(5);
    if (state.phase === "over" && before.phase !== "over") this.onOver(state);
    if (state.answer !== before.answer) {
      this.clearArrow();
      if (state.answer) this.showArrow(state.answer);
    }
    this.music.setEnergy(this.targetEnergy());
  }

  private targetEnergy() {
    return Math.min(1, this.streak / 9);
  }

  private onRight(state: GameState) {
    this.streak++;
    this.options.onStreak(this.streak);
    if (this.streak === ZONE_AT) this.openZone();
    const at = state.lastMove ? place(this.mySquare(state), 0.3) : new THREE.Vector3();
    const size = 1 + Math.min(3, this.streak * 0.25);
    this.ripple(at, 0.13 + size * 0.05, this.glow(0));
    this.ring(at, 5 + size * 2.5, 1.3, this.glow(0));
    this.ring(at, 3 + size, 0.9, this.glow(1));
    this.bursts.explode(at, [this.glow(0), this.glow(1), WHITE], Math.floor(260 * size), 3.5 + size, 2, 1.1);
    this.ambient.wave();
    this.kickScreen(at, 0.5 + size * 0.15);
    this.punch = Math.min(1, 0.35 + size * 0.1);
    this.music.right(this.streak);
  }

  /** Where the user's latest move ended, even if the opponent has already replied. */
  private mySquare(state: GameState) {
    return this.lastMine ?? state.lastMove!.slice(2, 4);
  }
  private lastMine: string | null = null;

  private onWrong(state: GameState) {
    this.streak = 0;
    this.options.onStreak(0);
    this.music.setZone(false);
    this.hurt = 1;
    this.shake = 1;
    const at = place(state.wrongMove?.slice(2, 4) ?? "e4", 0.2);
    this.ripple(at, 0.42, RED);
    this.ring(at, 9, 1.1, RED);
    this.bursts.explode(at, [RED, new THREE.Color("#ff7a5c"), new THREE.Color("#7a0010")], 900, 6, 1.8, 1.2);
    this.kickScreen(at, 1);
    this.music.wrong();
  }

  private openZone() {
    this.music.setZone(true);
    this.setFlash(this.glow(0), 0.16);
    this.kickScreen(new THREE.Vector3(), 1.4);
    this.beam.userData.age = 0;
    for (let i = 0; i < 3; i++) this.ring(new THREE.Vector3(), 14 + i * 7, 1.4 + i * 0.4, this.glow(i % 2 ? 1 : 0));
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const edge = new THREE.Vector3(Math.cos(a) * 5.6, 0, Math.sin(a) * 5.6);
      this.bolts.lightning(edge, edge.clone().multiplyScalar(1.7).setY(9), this.glow(i % 2 ? 1 : 0), 0.04, 0.9);
    }
  }

  private onOpening(state: GameState) {
    const opening = state.reached.at(-1)!;
    const next = worldFor(opening.eco);
    const changed = next !== this.world;
    this.enter(next, this.lastMine);
    const family = opening.name.split(":")[0]!;
    if (!this.options.calm && family !== this.written) this.write(family);
    this.written = family;
    const colors = [new THREE.Color(next.glow[0]), new THREE.Color(next.glow[1]), WHITE];
    // Sparks climb out of the edges of the board.
    this.bursts.spawn(changed ? 2200 : 900, { seconds: 2.8, size: 1.1 }, (_, position, velocity, color) => {
      const along = (Math.random() - 0.5) * 8.6;
      const side = Math.random() < 0.5 ? -4.3 : 4.3;
      position.set(Math.random() < 0.5 ? along : side, 0, 0);
      position.z = Math.abs(position.x) === 4.3 ? along : side;
      velocity.set(position.x * 0.12, 3 + Math.random() * 7, position.z * 0.12);
      color.copy(colors[Math.floor(Math.random() * 3)]!);
    });
    this.beam.userData.age = 0;
    this.ring(new THREE.Vector3(), changed ? 22 : 12, 2, colors[0]!);
    this.setFlash(colors[0]!, changed ? 0.06 : 0.03);
    this.music.arrive(changed);
  }

  private onOver(state: GameState) {
    if (state.result?.includes("you won")) {
      this.celebrate(14);
      return;
    }
    if (state.result === ENDED) return;
    this.weightless = 1;
    this.setFlash(RED, 0.25);
    for (let i = 0; i < 4; i++) this.ring(new THREE.Vector3(0, 0.1, 0), 10 + i * 5, 1.6 + i * 0.5, RED);
    this.bursts.spawn(2600, { seconds: 4, size: 1.2 }, (_, position, velocity, color) => {
      position.set((Math.random() - 0.5) * 8, 0, (Math.random() - 0.5) * 8);
      velocity.set(position.x * 0.5, 2 + Math.random() * 6, position.z * 0.5);
      color.copy(Math.random() < 0.6 ? RED : this.glow(0));
    });
    this.music.collapse();
    this.music.setZone(false);
    if (this.options.calm) return;
    this.hole.begin();
    // Squares nobody needs any more drop into it; the answer stays standing.
    const keep = new Set([...this.placement.keys(), ...[state.answer, state.wrongMove].flatMap((m) => (m ? [m.slice(0, 2), m.slice(2, 4)] : []))]);
    for (let i = 0; i < 64; i++) {
      if (!keep.has(squareName(i % 8, i >> 3))) this.tileFall[i] = this.time + 0.9 + Math.random() * 3.2;
    }
  }

  private celebrate(seconds: number) {
    this.celebrating = this.time + seconds;
    this.nextFirework = this.time;
  }

  private enter(world: World, from: string | null = null) {
    if (world !== this.world) {
      this.oldWorld = this.world;
      const start = place(from ?? "e4");
      for (let i = 0; i < 64; i++) {
        this.tileFlip[i] = this.options.calm ? -99 : this.time + 0.1 + Math.hypot((i % 8) - 3.5 - start.x, 3.5 - (i >> 3) - start.z) * 0.1;
      }
      for (const { uniforms } of [this.looks.white, this.looks.black]) {
        uniforms.uStyleFrom.value = this.world.formation;
        uniforms.uStyleTo.value = world.formation;
        uniforms.uStyleMix.value = 0;
      }
    }
    this.world = world;
    this.ambient.setWorld(world);
    this.music.setWorld(world);
  }

  private glow(i: 0 | 1) {
    return new THREE.Color(this.world.glow[i]);
  }

  // ---- Pieces --------------------------------------------------------------

  private arrange(state: GameState, opening: boolean) {
    const next = placementOf(state.fen);
    const { moved, gone, added } = changesBetween(this.placement, next);
    this.placement = next;

    const victims = new Map<string, Piece>();
    for (const { square, takenOn } of gone) {
      const piece = this.pieces.get(square);
      if (!piece) continue;
      this.pieces.delete(square);
      this.leaving.add(piece);
      if (takenOn) victims.set(takenOn, piece);
      else this.shatter(piece, new THREE.Vector3(0, 2, 0));
    }
    const travellers = moved.map((m) => ({ ...m, piece: this.pieces.get(m.from) }));
    for (const { from } of travellers) this.pieces.delete(from);
    for (const { to, piece } of travellers) {
      if (!piece) continue;
      const from = piece.mesh.position.clone();
      this.pieces.set(to, piece);
      const mine = piece.white === (state.side === "white");
      if (mine) this.lastMine = to;
      const castling = piece.role === "r" && travellers.length > 1;
      if (!state.wrongMove && !castling) this.signature(piece.role, place(piece.square), place(to));
      const far = from.distanceTo(place(to));
      const dragged = this.drag?.piece === piece || from.y > 0.3;
      if (this.drag?.piece === piece) this.drag = null;
      piece.flight = {
        from,
        to,
        t: 0,
        seconds: dragged ? 0.16 : 0.34 + far * 0.035,
        height: dragged ? 0 : piece.role === "n" ? 1.7 : 0.35 + far * 0.07,
        land: () => this.land(piece, victims.get(to), from, mine),
      };
      piece.square = to;
    }
    added.forEach(({ square, piece: code }, i) => {
      const piece = this.makePiece(code, square);
      const at = place(square);
      const delay = opening ? 0.15 + (fileOf(square) + (code === code.toUpperCase() ? 0 : 4)) * 0.07 : i * 0.05;
      piece.scale = -delay * 2.2;
      const samples = this.samples[piece.role];
      const cos = Math.cos(piece.turn);
      const sin = Math.sin(piece.turn);
      this.bursts.spawn(opening ? 260 : 600, { seconds: 1.5, size: 0.75, gather: true, delay }, (_, position, velocity, color) => {
        const s = Math.floor(Math.random() * (samples.length / 3)) * 3;
        position.set(samples[s]! * cos + samples[s + 2]! * sin, samples[s + 1]!, samples[s + 2]! * cos - samples[s]! * sin).add(at);
        velocity.randomDirection().multiplyScalar(2 + Math.random() * 6);
        velocity.y = Math.abs(velocity.y) + 1;
        color.copy(piece.white ? WHITE : this.glow(0)).lerp(this.glow(1), Math.random() * 0.7);
      });
    });
  }

  private makePiece(code: string, square: string): Piece {
    const role = code.toLowerCase() as Role;
    const white = code !== role;
    const mesh = new THREE.Mesh(this.geometries[role], white ? this.looks.white.material : this.looks.black.material);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.position.copy(place(square));
    // Knights show their profile, turned a little towards the enemy.
    const turn = role === "n" ? (white ? 0.45 : Math.PI + 0.45) : 0;
    const piece: Piece = { code, role, white, square, mesh, turn, scale: 0, flight: null };
    mesh.userData.piece = piece;
    this.pieces.set(square, piece);
    this.scene.add(mesh);
    return piece;
  }

  private land(piece: Piece, victim: Piece | undefined, from: THREE.Vector3, mine: boolean) {
    const at = place(piece.square);
    const color = this.glow(mine ? 0 : 1);
    const heavy = { p: 0.7, n: 1, b: 1, r: 1.15, q: 1.35, k: 1.3 }[piece.role];
    this.ripple(at, 0.09 * heavy, color);
    this.ring(at, 1.6 * heavy, 0.6, color);
    this.bursts.spawn(Math.floor(130 * heavy), { seconds: 0.9, size: 0.7 }, (i, position, velocity, c) => {
      const a = i * 2.4;
      position.set(at.x + Math.cos(a) * 0.3, 0.05, at.z + Math.sin(a) * 0.3);
      velocity.set(Math.cos(a), 0.35 + Math.random(), Math.sin(a)).multiplyScalar(1.2 + Math.random() * 2);
      c.copy(color).lerp(WHITE, Math.random() * 0.5);
    });
    this.shake = Math.max(this.shake, 0.1 * heavy);
    this.music.move(fileOf(piece.square), rankOf(piece.square), mine);
    if (victim) {
      const push = at.clone().sub(from).setY(0).normalize().multiplyScalar(4.5).setY(2.5);
      this.shatter(victim, push);
      this.debris.smash(this.samples[victim.role], at, push, victim.white ? new THREE.Color("#d6d1de") : new THREE.Color("#241f38"), 70);
      if (!this.options.calm) {
        this.slowFor = 0.75;
        this.focus.copy(at);
        this.focusOn = 1;
        this.music.hush(1);
      }
      for (let i = 0; i < 5; i++) {
        const out = new THREE.Vector3().randomDirection().multiplyScalar(2.6);
        this.bolts.lightning(at.clone().setY(0.4), out.setY(Math.abs(out.y)).add(at), color, 0.022, 0.35);
      }
      this.ripple(at, 0.34, color);
      this.ring(at, 7, 1, victim.white ? WHITE : color);
      this.shake = Math.max(this.shake, 0.55);
      this.kickScreen(at, 0.9);
      this.punch = 0.8;
      this.music.capture();
    }
  }

  /** The piece bursts into particles that start out in its own shape. */
  private shatter(piece: Piece, push: THREE.Vector3) {
    this.leaving.delete(piece);
    this.scene.remove(piece.mesh);
    const samples = this.samples[piece.role];
    const base = piece.mesh.position;
    const color = piece.white ? WHITE : this.glow(0);
    this.bursts.spawn(1500, { seconds: 2.6, size: 0.95 }, (_, position, velocity, c) => {
      const s = Math.floor(Math.random() * (samples.length / 3)) * 3;
      position.set(samples[s]!, samples[s + 1]!, samples[s + 2]!);
      velocity.copy(position).setY(position.y - 0.5).multiplyScalar(4 + Math.random() * 6);
      velocity.addScaledVector(push, 0.3 + Math.random());
      position.add(base);
      c.copy(color).lerp(this.glow(1), Math.random() * 0.6);
    });
  }

  /** Every kind of piece crosses the board in its own style. */
  private signature(role: Role, from: THREE.Vector3, to: THREE.Vector3) {
    const a = this.glow(0);
    const b = this.glow(1);
    const low = from.clone().setY(0.35);
    const high = to.clone().setY(0.35);
    const steps = Math.round(Math.max(Math.abs(to.x - from.x), Math.abs(to.z - from.z)));
    this.music.signature(role);
    if (role === "q") {
      this.bolts.laser(low, high, a);
      this.ring(from, 3.5, 0.8, b);
      this.ring(to, 5, 1, a);
      this.bursts.spawn(steps * 90, { seconds: 1.5, size: 0.7 }, (_, position, velocity, color) => {
        position.lerpVectors(low, high, Math.random());
        velocity.randomDirection().multiplyScalar(1.6);
        color.copy(a).lerp(WHITE, Math.random());
      });
    } else if (role === "b") {
      for (let i = 0; i < 3; i++) this.bolts.lightning(low, high, i ? b : a, 0.03 - i * 0.006, 0.4 + i * 0.12);
    } else if (role === "r") {
      // The squares it crosses heave up one after another.
      for (let i = 0; i <= steps; i++) {
        const at = from.clone().lerp(to, steps ? i / steps : 0);
        this.ripple(at, 0.2, i % 2 ? b : a, i * 0.06);
        this.bursts.explode(at.setY(0.1), [a, b], 50, 2.4, 1, 0.7, i * 0.06);
      }
      this.shake = Math.max(this.shake, 0.4);
    } else if (role === "n") {
      const middle = from.clone().lerp(to, 0.5).setY(2);
      this.bursts.spawn(420, { seconds: 1.4, size: 0.8 }, (i, position, velocity, color) => {
        // A rainbow of an arc, the way it jumped.
        const t = i / 420;
        position.lerpVectors(from, middle, t).lerp(high.clone().lerpVectors(middle, to, t), t);
        velocity.randomDirection().multiplyScalar(0.5);
        color.setHSL(t * 0.85, 0.9, 0.6);
      });
      this.ripple(to, 0.3, a, 0.35);
    } else if (role === "k") {
      this.bursts.spawn(360, { seconds: 2, size: 0.8 }, (i, position, velocity, color) => {
        const angle = (i / 360) * Math.PI * 2;
        position.set(to.x + Math.cos(angle) * 0.5, 1.5 + Math.max(0, Math.sin(angle * 5)) * 0.4, to.z + Math.sin(angle) * 0.5);
        velocity.set(Math.cos(angle) * 0.4, 0.5, Math.sin(angle) * 0.4);
        color.copy(GOLD);
      });
    }
  }

  // ---- One-off effects -----------------------------------------------------

  private ripple(at: THREE.Vector3, strength: number, color: THREE.Color, delay = 0) {
    this.ripples.push({ x: at.x, z: at.z, start: this.time + delay, strength: this.options.calm ? strength * 0.3 : strength, color });
    if (this.ripples.length > 30) this.ripples.shift();
  }

  private ring(at: THREE.Vector3, size: number, seconds: number, color: THREE.Color) {
    const ring = this.rings.reduce((a, b) => (a.age / a.seconds > b.age / b.seconds ? a : b));
    ring.age = 0;
    ring.seconds = seconds;
    ring.size = size;
    ring.mesh.position.set(at.x, 0.14, at.z);
    ring.mesh.material.color.copy(color);
    ring.mesh.visible = true;
  }

  /** Spells something out in particles, above the board and facing the camera. */
  private write(text: string) {
    const words = text.split(" ");
    let lines = [text];
    if (text.length > 13 && words.length > 1) {
      const breaks = words.slice(1).map((_, i) => [words.slice(0, i + 1).join(" "), words.slice(i + 1).join(" ")]);
      lines = breaks.sort((x, y) => Math.max(...x.map((l) => l.length)) - Math.max(...y.map((l) => l.length)))[0]!;
    }
    const canvas = document.createElement("canvas");
    canvas.width = 900;
    canvas.height = 130 * lines.length;
    const pen = canvas.getContext("2d", { willReadFrequently: true })!;
    pen.font = "600 104px system-ui, sans-serif";
    pen.textAlign = "center";
    pen.textBaseline = "middle";
    lines.forEach((line, i) => pen.fillText(line, 450, 65 + i * 130, 880));
    const { data } = pen.getImageData(0, 0, canvas.width, canvas.height);
    const inked: number[] = [];
    for (let i = 3; i < data.length; i += 4 * 3) if (data[i]! > 140) inked.push(i >> 2);
    if (!inked.length) return;

    this.dimUntil = this.time + 2.3;
    const tilt = 0.93;
    const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    const up = new THREE.Vector3(-Math.sin(this.yaw) * Math.sin(tilt), Math.cos(tilt), -Math.cos(this.yaw) * Math.sin(tilt));
    const a = this.glow(0).lerp(WHITE, 0.25);
    const b = this.glow(1).lerp(WHITE, 0.25);
    this.bursts.spawn(this.quality < 1 ? 4500 : 8500, { seconds: 3.3, size: 0.27, hold: true }, (_, position, velocity, color) => {
      const pixel = inked[Math.floor(Math.random() * inked.length)]!;
      const x = (pixel % canvas.width) - 450;
      const y = canvas.height / 2 - Math.floor(pixel / canvas.width);
      position
        .set(0, 2.4, 0)
        .addScaledVector(right, x * 0.0082)
        .addScaledVector(up, y * 0.0082);
      velocity.randomDirection().multiplyScalar(3 + Math.random() * 6);
      color.lerpColors(a, b, x / 900 + 0.5).multiplyScalar(0.8);
    });
  }

  private setFlash(color: THREE.Color, amount: number) {
    this.flash = this.options.calm ? amount * 0.2 : amount;
    (this.finish.uniforms.uFlashColor!.value as THREE.Color).copy(color);
  }

  /** Bends the picture outwards from a point on the board. */
  private kickScreen(at: THREE.Vector3, strength: number) {
    if (this.options.calm) return;
    const p = at.clone().project(this.camera);
    (this.finish.uniforms.uRipple!.value as THREE.Vector4).set(p.x / 2 + 0.5, p.y / 2 + 0.5, 0, strength);
    this.screenRipple = 0;
  }

  private showArrow(uci: string) {
    const from = place(uci.slice(0, 2), 0.35);
    const to = place(uci.slice(2, 4), 0.25);
    const middle = from.clone().lerp(to, 0.5).setY(1.5 + from.distanceTo(to) * 0.12);
    const curve = new THREE.QuadraticBezierCurve3(from, middle, to);
    const material = new THREE.MeshBasicMaterial({ color: GREEN.clone().multiplyScalar(1.5), depthTest: false, transparent: true });
    const group = new THREE.Group();
    const line = new THREE.Mesh(new THREE.TubeGeometry(curve, 40, 0.05, 10), material);
    const head = new THREE.Mesh(new THREE.ConeGeometry(0.19, 0.42, 20), material);
    head.position.copy(to);
    head.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), curve.getTangent(1).normalize());
    group.add(line, head);
    group.renderOrder = line.renderOrder = head.renderOrder = 5;
    group.userData.curve = curve;
    this.arrow = group;
    this.scene.add(group);
  }

  private clearArrow() {
    if (!this.arrow) return;
    this.scene.remove(this.arrow);
    for (const child of this.arrow.children as THREE.Mesh<THREE.BufferGeometry, THREE.Material>[]) {
      child.geometry.dispose();
      child.material.dispose();
    }
    this.arrow = null;
  }

  // ---- The board -----------------------------------------------------------

  private makeTiles() {
    const geometry = new THREE.BoxGeometry(0.965, 0.3, 0.965).translate(0, -0.15, 0);
    geometry.setAttribute("aGlow", this.tileGlow);
    const material = new THREE.MeshStandardMaterial({ roughness: 0.5, metalness: 0.15 });
    material.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nattribute vec3 aGlow;\nvarying vec3 vGlow;\nvarying vec3 vTile;")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nvGlow = aGlow;\nvTile = position;");
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vGlow;\nvarying vec3 vTile;")
        .replace(
          "#include <emissivemap_fragment>",
          `#include <emissivemap_fragment>
          float rim = smoothstep(0.3, 0.485, max(abs(vTile.x), abs(vTile.z)));
          totalEmissiveRadiance += vGlow * (0.35 + 1.5 * rim * rim);`,
        );
    };
    const tiles = new THREE.InstancedMesh(geometry, material, 64);
    tiles.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.tileGlow.setUsage(THREE.DynamicDrawUsage);
    tiles.receiveShadow = true;
    tiles.frustumCulled = false;
    for (let i = 0; i < 64; i++) tiles.setColorAt(i, WHITE);
    return tiles;
  }

  private makeEdge() {
    const outer = 4.16;
    const inner = 4.1;
    const shape = new THREE.Shape([
      new THREE.Vector2(-outer, -outer),
      new THREE.Vector2(outer, -outer),
      new THREE.Vector2(outer, outer),
      new THREE.Vector2(-outer, outer),
    ]);
    shape.holes.push(
      new THREE.Path([
        new THREE.Vector2(-inner, -inner),
        new THREE.Vector2(-inner, inner),
        new THREE.Vector2(inner, inner),
        new THREE.Vector2(inner, -inner),
      ]),
    );
    return new THREE.ExtrudeGeometry(shape, { depth: 0.06, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, -0.12, 0);
  }

  private makeLabels() {
    for (let i = 0; i < 16; i++) {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 64;
      const pen = canvas.getContext("2d")!;
      pen.font = "600 44px system-ui, sans-serif";
      pen.textAlign = "center";
      pen.textBaseline = "middle";
      pen.fillStyle = "#fff";
      pen.fillText(i < 8 ? "abcdefgh"[i]! : String(i - 7), 32, 34);
      const label = new THREE.Mesh(
        new THREE.PlaneGeometry(0.42, 0.42).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(canvas), transparent: true, depthWrite: false, opacity: 0.85 }),
      );
      this.labels.push(label);
      this.scene.add(label);
    }
  }

  private orientLabels() {
    const flip = this.yaw ? -1 : 1;
    this.labels.forEach((label, i) => {
      if (i < 8) label.position.set(i - 3.5, 0, 4.45 * flip);
      else label.position.set(-4.45 * flip, 0, 3.5 - (i - 8));
      label.rotation.y = this.yaw;
    });
  }

  private makeBeam() {
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(4.6, 4.2, 26, 48, 1, true).translate(0, 13, 0),
      new THREE.ShaderMaterial({
        uniforms: { uColor: { value: new THREE.Color() }, uPower: { value: 0 }, uTime: { value: 0 } },
        vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: `uniform vec3 uColor; uniform float uPower, uTime; varying vec2 vUv;
          void main() {
            float streaks = 0.5 + 0.5 * sin(vUv.x * 190.0 + sin(vUv.x * 40.0 + uTime) * 4.0);
            float a = pow(1.0 - vUv.y, 6.0) * uPower * 0.3 * (0.15 + 0.85 * streaks * streaks);
            gl_FragColor = vec4(uColor * a, a);
          }`,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      }),
    );
    beam.userData.age = 9;
    return beam;
  }

  // ---- Pointer -------------------------------------------------------------

  private aimAt(e: PointerEvent) {
    this.pointer.set((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2);
    this.ray.setFromCamera(this.pointer, this.camera);
  }

  private pointOn(height: number) {
    return this.ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -height), new THREE.Vector3());
  }

  private squareAt(point: THREE.Vector3 | null) {
    if (!point) return null;
    const file = Math.floor(point.x + 4);
    const rank = Math.floor(4 - point.z);
    return file >= 0 && file < 8 && rank >= 0 && rank < 8 ? squareName(file, rank) : null;
  }

  /** The square being pointed at, counting the pieces that stand up in front of it. */
  private pick(playable: (square: string) => boolean) {
    const floor = this.squareAt(this.pointOn(0));
    const [hit] = this.ray.intersectObjects([...this.pieces.values()].map((p) => p.mesh), false);
    const standing = (hit?.object.userData.piece as Piece | undefined)?.square;
    // A tall piece can cover the square behind it, so prefer whichever one can be played.
    return [standing, floor].find((s) => s && playable(s)) ?? floor ?? standing ?? null;
  }

  private onDown = (e: PointerEvent) => {
    if (e.button !== 0 || !this.legal.size) return;
    this.aimAt(e);
    const { selected } = this;
    const targets = selected ? this.legal.get(selected) : undefined;
    const square = this.pick((s) => this.legal.has(s) || !!targets?.has(s));
    if (!square) {
      this.selected = null;
      return;
    }
    if (selected && targets?.has(square)) {
      this.submit(selected, square);
      return;
    }
    const piece = this.pieces.get(square);
    if (!piece || !this.legal.has(square)) {
      this.selected = null;
      return;
    }
    e.preventDefault();
    this.options.slot.setPointerCapture(e.pointerId);
    this.selected = square;
    this.drag = { piece, at: this.pointOn(0) ?? place(square), wasSelected: selected === square };
    this.music.lift(fileOf(square), rankOf(square));
    this.ripple(place(square), 0.04, GOLD);
  };

  private onMove = (e: PointerEvent) => {
    this.aimAt(e);
    if (this.drag) {
      const at = this.pointOn(0);
      if (at) this.drag.at.copy(at);
    }
    const targets = this.selected ? this.legal.get(this.selected) : undefined;
    const square = this.drag ? this.dropSquare() : this.pick((s) => this.legal.has(s) || !!targets?.has(s));
    if (square !== this.hovered) {
      this.hovered = square;
      if (square && targets?.has(square)) this.music.hover(fileOf(square), rankOf(square));
    }
    const over = square && (this.legal.has(square) || targets?.has(square));
    this.options.slot.style.cursor = this.drag ? "grabbing" : over ? "pointer" : "";
  };

  /** Goes by the pointer on the board itself; the held piece floats above it. */
  private dropSquare() {
    return this.squareAt(this.pointOn(0));
  }

  private onUp = (e: PointerEvent) => {
    if (!this.drag) return;
    this.aimAt(e);
    const { piece, wasSelected } = this.drag;
    const square = this.dropSquare();
    if (square && this.legal.get(piece.square)?.has(square)) {
      this.submit(piece.square, square);
      return;
    }
    // Let go on its own square: a click, which leaves it selected for the next one.
    if (square !== piece.square || wasSelected) this.selected = null;
    this.cancelDrag();
  };

  private cancelDrag = () => {
    if (!this.drag) return;
    const { piece } = this.drag;
    this.drag = null;
    piece.flight = { from: piece.mesh.position.clone(), to: piece.square, t: 0, seconds: 0.2, height: 0 };
  };

  private submit(from: string, to: string) {
    this.selected = null;
    this.options.onMove(from + to);
    // Still held means the move was refused, or is waiting for a promotion.
    this.cancelDrag();
  }

  // ---- Every frame ---------------------------------------------------------

  private resize = () => {
    this.renderer.setPixelRatio(this.quality);
    this.renderer.setSize(innerWidth, innerHeight);
    this.composer.setPixelRatio(this.quality);
    this.composer.setSize(innerWidth, innerHeight);
    this.camera.aspect = innerWidth / innerHeight;
    this.finish.uniforms.uAspect!.value = this.camera.aspect;
    this.fitted = "";
  };

  /** Finds the camera distance and offset that make the board fill its slot. */
  private fit() {
    const slot = this.options.slot.getBoundingClientRect();
    const key = [innerWidth, innerHeight, slot.width, slot.height, slot.left, slot.top].map(Math.round).join();
    if (key === this.fitted) return;
    this.fitted = key;
    const corners = [-4.55, 4.55].flatMap((x) => [
      new THREE.Vector3(x, 0, 4.7),
      new THREE.Vector3(x, 0, -4.4),
      new THREE.Vector3(x * 0.88, 1.35, -3.5),
    ]);
    this.camera.clearViewOffset();
    const box = new THREE.Box2();
    const p = new THREE.Vector3();
    let near = 8;
    let far = 80;
    for (let i = 0; i < 24; i++) {
      this.distance = (near + far) / 2;
      this.stand(0, 0, 0);
      box.makeEmpty();
      for (const corner of corners) {
        p.copy(corner).project(this.camera);
        box.expandByPoint(new THREE.Vector2((p.x * innerWidth) / 2, (-p.y * innerHeight) / 2));
      }
      const fits = box.max.x - box.min.x < slot.width && box.max.y - box.min.y < slot.height;
      if (fits) far = this.distance;
      else near = this.distance;
    }
    const middle = box.getCenter(new THREE.Vector2());
    this.aim.set(
      innerWidth / 2 + middle.x - (slot.left + slot.width / 2),
      innerHeight / 2 + middle.y - (slot.top + slot.height / 2),
    );
  }

  /** Puts the camera in place on White's side; the yaw is added on top. */
  private stand(swing: number, rise: number, pull: number, yaw = 0, look = ORIGIN) {
    const tilt = 0.93 + rise;
    const d = this.distance * (1 + pull);
    const flat = Math.cos(tilt) * d;
    const angle = yaw + swing;
    this.camera.position.set(Math.sin(angle) * flat, Math.sin(tilt) * d, Math.cos(angle) * flat);
    this.camera.position.add(look);
    this.camera.lookAt(look);
    this.camera.updateMatrixWorld();
    this.camera.updateProjectionMatrix();
  }

  private tick = (now: number) => {
    this.frame = requestAnimationFrame(this.tick);
    const elapsed = (now - this.last) / 1000;
    this.last = now;
    const real = Math.min(0.05, Math.max(0.001, elapsed));
    this.slowFor = Math.max(0, this.slowFor - real);
    this.pace += ((this.slowFor > 0 ? 0.2 : 1) - this.pace) * Math.min(1, real * (this.slowFor > 0 ? 18 : 5));
    const dt = real * this.pace;
    this.time += dt;
    this.adapt(elapsed);
    const beat = this.music.beat();
    const zoneTarget = this.streak >= ZONE_AT && this.state?.phase !== "over" ? 1 : 0;
    this.zone += (zoneTarget - this.zone) * Math.min(1, real * (zoneTarget ? 1.6 : 4));
    this.energy += (this.targetEnergy() - this.energy) * Math.min(1, dt * 1.5);

    this.moveCamera(real, beat);
    this.moveTiles(dt, beat);
    this.movePieces(dt);
    this.moveEffects(dt, beat);

    const pixels = (innerHeight * this.quality) / Math.tan((this.camera.fov * Math.PI) / 360) / 2;
    this.ambient.group.rotation.y = this.yaw;
    this.ambient.update(dt, beat, this.energy, whiteShare(this.state?.evaluation ?? 0) / 100, pixels);
    this.bursts.update(this.time, pixels);
    this.composer.render(dt);
  };

  /** Drops resolution, then particles, on machines that can't keep up. */
  private adapt(elapsed: number) {
    if (elapsed > 0.5 || this.time < 3) return;
    this.slowness += (elapsed - this.slowness) * 0.03;
    if (this.slowness < 1 / 38 || this.quality <= 0.8) return;
    this.quality = Math.max(0.8, this.quality * 0.8);
    this.ambient.thin(this.quality < 1.1 ? 0.45 : 0.75);
    this.slowness = 0;
    this.resize();
  }

  private moveCamera(dt: number, beat: number) {
    this.fit();
    if (this.slowFor <= 0) this.focusOn = 0;
    this.near += (this.focusOn - this.near) * Math.min(1, dt * (this.focusOn ? 7 : 3));
    const { calm } = this.options;
    this.intro = Math.min(1, this.intro + dt / (calm ? 0.01 : 2.4));
    const arrive = (1 - this.intro) ** 3;
    this.punch *= Math.exp(-dt * 4);
    this.shake *= Math.exp(-dt * 5);
    const sway = calm ? 0 : 1;
    this.stand(
      arrive * 1.5 + sway * (Math.sin(this.time * 0.17) * (0.03 + this.zone * 0.035) + this.pointer.x * 0.025 + this.near * 0.16),
      -arrive * 0.6 + sway * (Math.sin(this.time * 0.23) * 0.015 + this.pointer.y * 0.012),
      arrive * 0.9 - sway * (this.punch * 0.035 + this.near * 0.27 + beat * this.energy * 0.008),
      this.yaw,
      tempLook.copy(this.focus).multiplyScalar(this.near * 0.5),
    );
    const jolt = calm ? 0 : this.shake * this.shake * 26;
    this.camera.setViewOffset(
      innerWidth,
      innerHeight,
      this.aim.x + Math.sin(this.time * 71) * jolt,
      this.aim.y + Math.sin(this.time * 83 + 1) * jolt,
      innerWidth,
      innerHeight,
    );
  }

  private moveTiles(dt: number, beat: number) {
    const { state } = this;
    if (!state) return;
    const targets = this.selected ? this.legal.get(this.selected) : undefined;
    const last = state.lastMove ? [state.lastMove.slice(0, 2), state.lastMove.slice(2, 4)] : [];
    const wrong = state.wrongMove ? [state.wrongMove.slice(0, 2), state.wrongMove.slice(2, 4)] : [];
    const answer = state.answer ? [state.answer.slice(0, 2), state.answer.slice(2, 4)] : [];
    const checked = this.checkedKing(state.fen);
    const light = tint.a.set(this.world.tiles.light);
    const dark = tint.b.set(this.world.tiles.dark);
    const oldLight = tint.e.set(this.oldWorld.tiles.light);
    const oldDark = tint.f.set(this.oldWorld.tiles.dark);
    const glowA = tint.c.set(this.world.glow[0]);
    const throb = 0.5 + 0.5 * Math.sin(this.time * 5);
    this.dim += ((this.time < this.dimUntil ? 1 : 0) - this.dim) * Math.min(1, dt * 5);
    this.ripples = this.ripples.filter((r) => this.time - r.start < 2.4);

    for (let i = 0; i < 64; i++) {
      const file = i % 8;
      const rank = i >> 3;
      const square = squareName(file, rank);
      const x = file - 3.5;
      const z = 3.5 - rank;
      const isLight = (file + rank) % 2 === 1;
      glow.copy(glowA).multiplyScalar(0.05 + beat * 0.07 * (0.4 + this.energy));
      // A slow swell that grows with the streak.
      let y = this.options.calm ? 0 : Math.sin(this.time * 1.4 + x * 0.6 + z * 0.8) * 0.025 * this.energy;
      for (const r of this.ripples) {
        const age = this.time - r.start;
        const d = Math.hypot(x - r.x, z - r.z);
        const front = age * 7.5 - d;
        if (front < 0) continue;
        const force = Math.exp(-front * 0.75) * Math.exp(-d * 0.16);
        y -= Math.sin(front * 2.1) * r.strength * force;
        glow.addScaled(r.color, force * r.strength * 5);
      }
      const flip = THREE.MathUtils.clamp((this.time - this.tileFlip[i]!) / 0.55, 0, 1);
      this.tileHop[i] = Math.sin(flip * Math.PI) * 0.72;
      if (flip > 0 && flip < 1) glow.addScaled(glowA, 0.45);
      const base = tint.d.copy(flip > 0.5 ? (isLight ? light : dark) : isLight ? oldLight : oldDark);
      // In the Zone the board turns into a light show, in time with the music.
      if (this.zone > 0.01) {
        const wave = Math.sin(Math.hypot(x, z) * 1.5 - this.time * 5) ** 8;
        glow.addScaled(glowA, this.zone * (wave * 0.26 + beat * 0.06));
      }
      if (last.includes(square)) base.lerp(GOLD, 0.45);
      if (square === this.selected) base.lerp(GOLD, 0.8);
      if (targets?.has(square)) base.lerp(DEEP_GREEN, 0.85);
      if (answer.includes(square)) base.lerp(DEEP_GREEN, 0.7);
      if (wrong.includes(square) || square === checked) base.lerp(RED, 0.7);
      if (last.includes(square)) glow.addScaled(GOLD, 0.25);
      if (wrong.includes(square)) glow.addScaled(RED, 0.75 + throb * 0.5);
      if (answer.includes(square)) glow.addScaled(GREEN, 0.6 + throb * 0.6);
      if (square === checked) glow.addScaled(RED, 0.6 + throb);
      if (square === this.selected) glow.addScaled(GOLD, 0.6);
      if (targets?.has(square)) {
        glow.addScaled(GREEN, square === this.hovered ? 1.7 : 0.42 + throb * 0.25);
        y += square === this.hovered ? 0.1 : 0.03;
      }
      if (this.weightless) y += Math.sin(this.time * 0.9 + i * 1.7) * 0.07 * this.weightless;
      this.tileLift[i]! += (y - this.tileLift[i]!) * Math.min(1, dt * 22);
      const falling = this.time - this.tileFall[i]!;
      if (falling > 2.2) matrix.makeScale(0, 0, 0);
      else {
        // Turns about its own middle, which sits just under the surface.
        spin.set(flip * Math.PI, 0, 0);
        let height = this.tileLift[i]! + this.tileHop[i]! * 0.35;
        const shrink = falling > 0 ? 1 - falling / 2.2 : 1;
        if (falling > 0) {
          height -= falling * falling * 3.2;
          spin.set(falling * (1 + (i % 5) * 0.4), falling * (i % 3), falling * (1.5 - (i % 4)));
        }
        matrix
          .makeTranslation(x * shrink, height - 0.15, z * shrink)
          .multiply(matrixTurn.makeRotationFromEuler(spin))
          .scale(tempScale.setScalar(shrink))
          .multiply(tileMiddle);
      }
      this.tiles.setMatrixAt(i, matrix);
      base.multiplyScalar(1 - this.dim * 0.85);
      glow.multiplyScalar(1 - this.dim * 0.7);
      this.tiles.setColorAt(i, base);
      this.tileGlow.setXYZ(i, glow.r, glow.g, glow.b);
    }
    this.tiles.instanceMatrix.needsUpdate = true;
    this.tiles.instanceColor!.needsUpdate = true;
    this.tileGlow.needsUpdate = true;

    // Little lights hover over the squares a piece can go to.
    if (targets && Math.random() < dt * 40) {
      const list = [...targets];
      const at = place(list[Math.floor(Math.random() * list.length)]!, 0.1);
      this.bursts.spawn(3, { seconds: 1.3, size: 0.6 }, (_, position, velocity, color) => {
        position.set(at.x + (Math.random() - 0.5) * 0.7, 0.1, at.z + (Math.random() - 0.5) * 0.7);
        velocity.set(0, 1.4 + Math.random(), 0);
        color.copy(GREEN);
      });
    }
  }

  private checkedFen = "";
  private checkedSquare: string | null = null;
  private checkedKing(fen: string) {
    if (fen !== this.checkedFen) {
      this.checkedFen = fen;
      const chess = new Chess(fen);
      const king = chess.turn() === "w" ? "K" : "k";
      this.checkedSquare = chess.inCheck() ? ([...this.placement].find(([, p]) => p === king)?.[0] ?? null) : null;
    }
    return this.checkedSquare;
  }

  private liftAt(square: string) {
    const i = rankOf(square) * 8 + fileOf(square);
    return this.tileLift[i]! + this.tileHop[i]!;
  }

  private movePieces(dt: number) {
    for (const piece of this.pieces.values()) {
      const { mesh } = piece;
      piece.scale = Math.min(1, piece.scale + dt * 2.2);
      const s = Math.max(0, piece.scale);
      // Overshoots a little as it forms.
      mesh.scale.setScalar(Math.max(0.0001, 1 + 2.2 * (s - 1) ** 3 + 1.2 * (s - 1) ** 2));
      mesh.visible = s > 0;
      let tiltX = 0;
      let tiltZ = 0;

      if (this.drag?.piece === piece) {
        const { at } = this.drag;
        const dx = at.x - mesh.position.x;
        const dz = at.z - mesh.position.z;
        mesh.position.x += dx * Math.min(1, dt * 22);
        mesh.position.z += dz * Math.min(1, dt * 22);
        mesh.position.y += (DRAG_HEIGHT - mesh.position.y) * Math.min(1, dt * 14);
        tiltX = THREE.MathUtils.clamp(dz * 0.6, -0.5, 0.5);
        tiltZ = THREE.MathUtils.clamp(-dx * 0.6, -0.5, 0.5);
        this.trail(mesh.position, dt * 90, GOLD);
      } else if (piece.flight) {
        const f = piece.flight;
        f.t = Math.min(1, f.t + dt / f.seconds);
        const ease = f.t * f.t * (3 - 2 * f.t);
        const to = place(f.to, this.liftAt(f.to));
        mesh.position.lerpVectors(f.from, to, ease);
        mesh.position.y += Math.sin(ease * Math.PI) * f.height;
        tiltX = Math.sin(ease * Math.PI) * (to.z - f.from.z) * 0.05;
        tiltZ = -Math.sin(ease * Math.PI) * (to.x - f.from.x) * 0.05;
        if (f.height) this.trail(mesh.position, dt * 260, piece.white ? WHITE : this.glow(0));
        if (f.t === 1) {
          piece.flight = null;
          f.land?.();
        }
      } else {
        const at = place(piece.square, this.liftAt(piece.square));
        if (piece.square === this.selected) at.y += 0.12 + Math.sin(this.time * 4) * 0.03;
        if (this.weightless) {
          const n = fileOf(piece.square) * 3.1 + rankOf(piece.square) * 1.7;
          at.y += (0.45 + Math.sin(this.time * 0.7 + n) * 0.3) * this.weightless;
          tiltX = Math.sin(this.time * 0.5 + n) * 0.35;
          tiltZ = Math.cos(this.time * 0.43 + n * 2) * 0.35;
        }
        mesh.position.lerp(at, Math.min(1, dt * (this.weightless ? 1.6 : 18)));
      }
      mesh.rotation.set(
        THREE.MathUtils.damp(mesh.rotation.x, tiltX, 9, dt),
        piece.turn,
        THREE.MathUtils.damp(mesh.rotation.z, tiltZ, 9, dt),
        "XZY",
      );
    }
  }

  /** Something passes by every so often: storms over the fire, comets elsewhere. */
  private wonders(dt: number) {
    this.comets = this.comets.filter((comet) => {
      comet.life -= dt;
      comet.at.addScaledVector(comet.velocity, dt);
      this.bursts.spawn(7, { seconds: 1.8, size: 1.3 }, (_, position, velocity, color) => {
        position.copy(comet.at).addScaledVector(comet.velocity, -Math.random() * dt);
        velocity.copy(comet.velocity).multiplyScalar(0.12).add(tempAt.randomDirection().multiplyScalar(0.7));
        color.copy(comet.color).lerp(WHITE, Math.random() * 0.6).multiplyScalar(0.6);
      });
      return comet.life > 0;
    });
    if (this.options.calm || this.time < this.nextWonder) return;
    this.nextWonder = this.time + (2.5 + Math.random() * 6) * (this.zone > 0.5 ? 0.35 : 1);
    const angle = Math.random() * Math.PI * 2;
    if (this.world.formation === 2) {
      const at = new THREE.Vector3(Math.cos(angle) * 15, 7, Math.sin(angle) * 15);
      this.bolts.lightning(at, new THREE.Vector3(at.x * 0.85, -11, at.z * 0.85), this.glow(Math.random() < 0.5 ? 0 : 1), 0.07, 0.6);
      this.music.thunder();
    } else {
      const from = new THREE.Vector3(Math.cos(angle) * 26, -1 - Math.random() * 6, Math.sin(angle) * 26);
      const bend = new THREE.Vector3((Math.random() - 0.5) * 22, -7, (Math.random() - 0.5) * 22);
      this.comets.push({ at: from, velocity: bend.sub(from).multiplyScalar(0.62), life: 3, color: this.glow(Math.random() < 0.5 ? 0 : 1) });
    }
  }

  private trail(at: THREE.Vector3, amount: number, color: THREE.Color) {
    const count = Math.floor(amount) + (Math.random() < amount % 1 ? 1 : 0);
    if (!count) return;
    this.bursts.spawn(count, { seconds: 1, size: 0.6 }, (_, position, velocity, c) => {
      position.set(at.x + (Math.random() - 0.5) * 0.35, at.y + Math.random() * 0.7, at.z + (Math.random() - 0.5) * 0.35);
      velocity.randomDirection().multiplyScalar(0.5);
      c.copy(color).lerp(this.glow(1), Math.random());
    });
  }

  private moveEffects(dt: number, beat: number) {
    const [a, b] = [tint.c.set(this.world.glow[0]), tint.d.set(this.world.glow[1])];
    const slow = Math.min(1, dt * 2);
    this.lamps.forEach((lamp, i) => {
      const angle = this.time * 0.35 + i * Math.PI;
      lamp.position.set(Math.cos(angle) * 8, 4.5, Math.sin(angle) * 8);
      lamp.color.lerp(i ? b : a, slow);
      lamp.intensity = 34 + beat * 18 + this.energy * 26;
    });
    const [white, black] = [this.looks.white.uniforms, this.looks.black.uniforms];
    white.uRim.value.lerp(b, slow);
    black.uRim.value.lerp(a, slow);
    white.uPulse.value = beat * 0.15 * this.energy;
    black.uPulse.value = 0.2 + beat * 0.35 + this.zone * 0.25;
    for (const look of [white, black]) {
      look.uVein.value.lerp(a, slow);
      look.uFlow.value += dt * (1 + this.energy);
      look.uStyleMix.value = Math.min(1, look.uStyleMix.value + dt / 1.8);
    }

    this.debris.update(dt);
    this.bolts.update(dt);
    this.skyline.update(dt, this.music.listen(), a, b, 0.4 + this.energy * 0.6, this.time);
    this.hyperspace.update(dt, this.zone, a, b);
    this.ambient.swallow(this.hole.update(dt, a));
    this.wonders(dt);
    this.edge.material.color.copy(a).multiplyScalar(0.9 + beat * 0.7 + this.energy * 0.6);

    for (const ring of this.rings) {
      if (!ring.mesh.visible) continue;
      ring.age += dt;
      const p = ring.age / ring.seconds;
      if (p >= 1) ring.mesh.visible = false;
      const grown = 1 - (1 - p) ** 3;
      ring.mesh.scale.setScalar(Math.max(0.01, grown * ring.size));
      ring.mesh.material.opacity = ((1 - p) ** 2 * 0.8) / (1 + ring.size * 0.09);
    }

    const beam = this.beam.userData as { age: number };
    beam.age += dt;
    const { uColor, uPower, uTime } = this.beam.material.uniforms as Record<string, THREE.IUniform>;
    (uColor!.value as THREE.Color).copy(a);
    uTime!.value = this.time;
    uPower!.value = Math.max(0, 1 - beam.age / 2.6) * Math.min(1, beam.age * 6) * (this.options.calm ? 0.4 : 1);
    this.beam.visible = beam.age < 2.6;

    if (this.arrow) {
      const curve = this.arrow.userData.curve as THREE.QuadraticBezierCurve3;
      this.trail(curve.getPoint((this.time * 0.9) % 1).add(new THREE.Vector3(0, -0.35, 0)), dt * 160, GREEN);
    }

    if (this.time < this.celebrating && this.time >= this.nextFirework) {
      this.nextFirework = this.time + 0.22 + Math.random() * 0.3;
      const at = new THREE.Vector3((Math.random() - 0.5) * 13, 1.5 + Math.random() * 3.5, (Math.random() - 0.5) * 10 - 2);
      const hue = new THREE.Color().setHSL(Math.random(), 0.95, 0.62);
      this.bursts.explode(at, [hue, WHITE, this.glow(0)], 650, 7, 2.2, 1.15);
      this.music.boom();
    }

    const u = this.finish.uniforms;
    this.hurt *= Math.exp(-dt * 1.7);
    this.flash *= Math.exp(-dt * 3);
    this.screenRipple = Math.min(1, this.screenRipple + dt * 1.1);
    const ripple = u.uRipple!.value as THREE.Vector4;
    ripple.z = this.screenRipple * 1.6;
    ripple.w *= Math.exp(-dt * 2.2);
    u.uHurt!.value = this.options.calm ? this.hurt * 0.4 : this.hurt;
    u.uFlash!.value = this.flash;
    u.uAberration!.value = this.options.calm ? 0 : 0.0025 + this.punch * 0.008;
    u.uTime!.value = this.time;
    u.uRays!.value = this.options.calm || this.quality < 1 ? 0 : (0.12 + this.zone * 0.45) * (1 - this.dim * 0.7);
    const heart = tempAt.set(0, 0, 0).project(this.camera);
    (u.uRaysFrom!.value as THREE.Vector2).set(heart.x / 2 + 0.5, heart.y / 2 + 0.5);
    this.bloom.strength = 0.42 + this.energy * 0.16 + beat * 0.06 + this.punch * 0.12;
  }
}

const matrix = new THREE.Matrix4();
const matrixTurn = new THREE.Matrix4();
const tileMiddle = new THREE.Matrix4().makeTranslation(0, 0.15, 0);
const spin = new THREE.Euler();
const tempScale = new THREE.Vector3();
const tempLook = new THREE.Vector3();
const tempAt = new THREE.Vector3();
const [ta, tb, tc, td, te, tf] = Array.from({ length: 6 }, () => new THREE.Color()) as THREE.Color[];
const tint = { a: ta!, b: tb!, c: tc!, d: td!, e: te!, f: tf! };

class Glow extends THREE.Color {
  addScaled(color: THREE.Color, amount: number) {
    this.r += color.r * amount;
    this.g += color.g * amount;
    this.b += color.b * amount;
  }
}
const glow = new Glow();
