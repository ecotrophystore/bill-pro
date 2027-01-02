// Real 3D people for the agent office: Quaternius "Universal Base Characters"
// (CC0) with moves from the "Universal Animation Library" (CC0), both trimmed
// into /public/agents3d. The free bodies come undressed, so clothes are painted
// on in the shader from each vertex's height: shirt, trousers, shoes.
import React, { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';

const URL_M = '/agents3d/person-male.glb';
const URL_F = '/agents3d/person-female.glb';
const URL_MOVES = '/agents3d/office-moves.glb';
useGLTF.preload(URL_M, false, true);
useGLTF.preload(URL_F, false, true);
useGLTF.preload(URL_MOVES, false, true);

/** World height of a standing person, to match the desks (desk top at 0.44). */
export const PERSON_HEIGHT = 1.2;
/** The model already faces -z (towards its desk). */
const FACING = 0;
const reduce = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export type Move = 'Sitting_Idle_Loop' | 'Sitting_Talking_Loop' | 'Walk_Loop' | 'Idle_Loop' | 'Sitting_Exit' | 'Sitting_Enter';
export interface Outfit { shirt: string; trousers: string; shoes: string }

// ---------- clothes, painted by body region ----------
function paintClothes(scene: THREE.Object3D) {
  scene.traverse((o) => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) (o as THREE.SkinnedMesh).skeleton.pose(); });
  scene.updateMatrixWorld(true);
  const box = new THREE.Box3();
  scene.traverse((o) => { if ((o as THREE.Mesh).isMesh && /Body/i.test(o.name)) box.expandByObject(o); });
  const h = box.max.y - box.min.y, cx = (box.max.x + box.min.x) / 2, y0 = box.min.y;
  scene.traverse((o) => {
    const m = o as THREE.SkinnedMesh;
    if (!m.isMesh || !/Body/i.test(m.name) || m.geometry.getAttribute('cloth')) return;
    const pos = m.geometry.getAttribute('position');
    const cloth = new Float32Array(pos.count);
    const v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i); m.applyBoneTransform(i, v); v.applyMatrix4(m.matrixWorld);
      const t = (v.y - y0) / h, ax = Math.abs(v.x - cx) / h;
      let id = 0; // skin
      if (t < 0.045) id = 3; // shoes
      else if (t < 0.53) id = ax < 0.2 ? 2 : 0; // trousers
      else if (ax > 0.09 && ax < 0.37 && t < 0.87) id = 1; // long sleeves (arms are out in the rest pose), hands stay bare
      else if (t < 0.815 && ax <= 0.09) id = 1; // shirt body
      cloth[i] = id;
    }
    m.geometry.setAttribute('cloth', new THREE.BufferAttribute(cloth, 1));
  });
  return h;
}

/** One clothed material per body and outfit; all share one shader program. */
const clothCache = new Map<string, { mat: THREE.MeshStandardMaterial; u: Record<'uShirt' | 'uTrousers' | 'uShoes', { value: THREE.Color }> }>();
function clothedMaterial(base: THREE.MeshStandardMaterial, o: Outfit) {
  const key = `${base.uuid}|${o.shirt}|${o.trousers}|${o.shoes}`;
  const hit = clothCache.get(key); if (hit) return hit;
  const mat = base.clone();
  mat.roughness = 0.75;
  mat.metalness = 0;
  mat.vertexColors = false;
  const lin = (c: string) => new THREE.Color(c);
  const u = { uShirt: { value: lin(o.shirt) }, uTrousers: { value: lin(o.trousers) }, uShoes: { value: lin(o.shoes) } };
  mat.userData.cloth = u;
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float cloth;\nvarying float vCloth;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCloth = cloth;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uShirt; uniform vec3 uTrousers; uniform vec3 uShoes;\nvarying float vCloth;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        float cS = 1.0 - clamp(abs(vCloth - 1.0), 0.0, 1.0);
        float cT = 1.0 - clamp(abs(vCloth - 2.0), 0.0, 1.0);
        float cF = 1.0 - clamp(abs(vCloth - 3.0), 0.0, 1.0);
        vec3 cloth = uShirt * cS + uTrousers * cT + uShoes * cF;
        diffuseColor.rgb = mix(diffuseColor.rgb, cloth, clamp(cS + cT + cF, 0.0, 1.0));`);
  };
  mat.customProgramCacheKey = () => 'agent-cloth';
  const entry = { mat, u };
  clothCache.set(key, entry);
  return entry;
}

// ---------- the kit: two bodies and the moves ----------
export function usePeopleKit() {
  const m = useGLTF(URL_M, false, true);
  const f = useGLTF(URL_F, false, true);
  const moves = useGLTF(URL_MOVES, false, true);
  return useMemo(() => {
    const hm = paintClothes(m.scene), hf = paintClothes(f.scene);
    const clips = new Map(moves.animations.map((a) => [a.name, a]));
    return { bodies: [{ scene: m.scene, scale: PERSON_HEIGHT / hm }, { scene: f.scene, scale: (PERSON_HEIGHT * 0.95) / hf }], clips };
  }, [m.scene, f.scene, moves.animations]);
}
type Kit = ReturnType<typeof usePeopleKit>;

function useDressedClone(kit: Kit, body: 0 | 1, outfit: Outfit) {
  return useMemo(() => {
    const src = kit.bodies[body];
    const obj = cloneSkinned(src.scene);
    obj.traverse((o) => {
      const mesh = o as THREE.SkinnedMesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = true;
      mesh.frustumCulled = false;
      const std = mesh.material as THREE.MeshStandardMaterial;
      if (std.isMeshStandardMaterial && !/Body/i.test(mesh.name) && (std.metalness > 0 || std.vertexColors)) {
        const fixed = std.clone(); fixed.metalness = 0; fixed.vertexColors = false; mesh.material = fixed;
      }
      if (/Body/i.test(mesh.name)) mesh.material = clothedMaterial(mesh.material as THREE.MeshStandardMaterial, outfit).mat;
    });
    return { obj, scale: src.scale };
  }, [kit, body, outfit]);
}

/** Plays one move at a time with a short cross-fade. */
function useMoves(root: THREE.Object3D, kit: Kit, move: Move, offset: number, speed = 1) {
  const mixer = useMemo(() => new THREE.AnimationMixer(root), [root]);
  const current = useRef<THREE.AnimationAction | null>(null);
  useEffect(() => {
    const clip = kit.clips.get(move); if (!clip) return;
    const next = mixer.clipAction(clip);
    const once = move === 'Sitting_Exit' || move === 'Sitting_Enter';
    next.reset();
    next.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, once ? 1 : Infinity);
    next.clampWhenFinished = once;
    if (!current.current) next.time = offset % clip.duration;
    if (current.current) next.fadeIn(0.25);
    next.play();
    if (current.current && current.current !== next) current.current.fadeOut(0.25);
    current.current = next;
  }, [mixer, kit, move, offset]);
  useEffect(() => { if (current.current) current.current.timeScale = speed; }, [speed, move]);
  useEffect(() => () => { mixer.stopAllAction(); }, [mixer]);
  useFrame((_, dt) => { if (!reduce || move !== 'Walk_Loop') mixer.update(Math.min(dt, 0.05)); });
  return mixer;
}

/** A person sitting at a desk chair, facing the desk. */
export function SeatedPerson({ kit, body, outfit, working, offset, visible = true }: {
  kit: Kit; body: 0 | 1; outfit: Outfit; working: boolean; offset: number; visible?: boolean;
}) {
  const { obj, scale } = useDressedClone(kit, body, outfit);
  useMoves(obj, kit, working ? 'Sitting_Talking_Loop' : 'Sitting_Idle_Loop', offset);
  return <primitive object={obj} scale={scale} rotation={[0, FACING, 0]} visible={visible} />;
}

// ---------- someone walking work over to the next desk ----------
export interface Trip {
  id: string;
  fromAgent: string;
  body: 0 | 1;
  outfit: Outfit;
  path: THREE.Vector3[];
  start: number;
}
const T_STAND = 1.0, T_GIVE = 0.7, T_SIT = 1.3, NATURAL = 0.72; // world units per second at timeScale 1

export function tripTimes(path: THREE.Vector3[]) {
  let L = 0; for (let i = 1; i < path.length; i++) L += path[i].distanceTo(path[i - 1]);
  const speed = Math.max(NATURAL * 1.3, L / 5);
  const walk = L / speed;
  return { L, speed, walk, total: T_STAND + walk + T_GIVE + walk + T_SIT, outDone: T_STAND + walk };
}

function along(path: THREE.Vector3[], s: number, out: THREE.Vector3) {
  for (let i = 1; i < path.length; i++) {
    const d = path[i].distanceTo(path[i - 1]);
    if (s <= d || i === path.length - 1) { out.copy(path[i - 1]).lerp(path[i], d ? Math.min(1, s / d) : 1); return i; }
    s -= d;
  }
  out.copy(path[path.length - 1]); return path.length - 1;
}

export function Walker({ kit, trip, groundAt, children, onDone }: {
  kit: Kit; trip: Trip; groundAt: (x: number, z: number) => number; children?: React.ReactNode; onDone: (id: string) => void;
}) {
  const { obj, scale } = useDressedClone(kit, trip.body, trip.outfit);
  const group = useRef<THREE.Group>(null);
  const carry = useRef<THREE.Group>(null);
  const times = useMemo(() => tripTimes(trip.path), [trip.path]);
  const [move, setMove] = React.useState<Move>('Sitting_Exit');
  useMoves(obj, kit, move, 0, move === 'Walk_Loop' ? Math.min(2.4, times.speed / NATURAL) : 1);
  const p = useMemo(() => new THREE.Vector3(), []);
  const q = useMemo(() => new THREE.Vector3(), []);
  const done = useRef(false);
  useFrame(() => {
    const g = group.current; if (!g) return;
    const t = (performance.now() - trip.start) / 1000;
    const { walk, speed, L } = times;
    let want: Move; let s: number; let back = false;
    if (t < T_STAND) { want = 'Sitting_Exit'; s = 0; }
    else if (t < T_STAND + walk) { want = 'Walk_Loop'; s = (t - T_STAND) * speed; }
    else if (t < T_STAND + walk + T_GIVE) { want = 'Idle_Loop'; s = L; }
    else if (t < T_STAND + walk * 2 + T_GIVE) { want = 'Walk_Loop'; s = L - (t - T_STAND - walk - T_GIVE) * speed; back = true; }
    else if (t < times.total) { want = 'Sitting_Enter'; s = 0; }
    else { if (!done.current) { done.current = true; onDone(trip.id); } return; }
    if (want !== move) setMove(want);
    along(trip.path, s, p);
    g.position.set(p.x, THREE.MathUtils.lerp(g.position.y, groundAt(p.x, p.z), 0.2), p.z);
    if (want === 'Walk_Loop') {
      along(trip.path, back ? Math.max(0, s - 0.05) : Math.min(L, s + 0.05), q);
      const yaw = Math.atan2(q.x - p.x, q.z - p.z);
      g.rotation.y = yaw;
    } else if (want !== 'Idle_Loop') g.rotation.y = Math.PI; // at the chair, facing own desk (at the handover, keep facing the way they walked)
    if (carry.current) carry.current.visible = !back && t < T_STAND + walk + T_GIVE * 0.6 && t > T_STAND * 0.8;
  });
  return (
    <group ref={group} position={trip.path[0].toArray()}>
      <primitive object={obj} scale={scale} rotation={[0, Math.PI, 0]} />
      <group ref={carry} position={[0, PERSON_HEIGHT * 0.52, 0.22]}>{children}</group>
    </group>
  );
}
