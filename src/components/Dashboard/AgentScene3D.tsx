// The 3D office behind the agent workspace (three.js). One lit island per team,
// a desk, chair and small figure per agent, and each department's own
// equipment. Tap a department to fly in; tap a figure to see its work.
// Loaded lazily, only when the workspace is on screen.
import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { ContactShadows, Html, OrbitControls, RoundedBox } from '@react-three/drei';
import * as THREE from 'three';
import type { OrbitControls as OrbitImpl } from 'three-stdlib';
import type { AgentCard } from '../../utils/agentRegistry';
import { SeatedPerson, Walker, tripTimes, usePeopleKit, type Outfit, type Trip } from './agentPeople';
import { ISLANDS, PROP_ZONE, type AgentTask, type Island, type IslandId, type Seat } from '../../utils/agentWorkspace';

const STATUS_COLOR: Record<AgentTask['status'], string> = {
  queued: '#9FB3B1', working: '#5FD3C6', waiting_person: '#F5B547', stuck: '#F07A6A', done: '#8FB98A',
};
/** Shirt colours per team; trousers and shoes stay office-neutral. */
const TEAM_SHIRTS: Record<IslandId, string[]> = {
  sales: ['#F3F1EC', '#BFD9E8', '#2F6B66'],
  marketing: ['#E9B8C9', '#F3F1EC', '#7A4E67'],
  leaders: ['#1F2A44', '#2B2F3A', '#F3F1EC'],
  design: ['#F2D08A', '#F3F1EC', '#C98A4B'],
  production: ['#4A6A86', '#5B6B73', '#3E5568'],
  purchase: ['#C7C19A', '#F3F1EC', '#6A6540'],
  accounts: ['#DDE7DF', '#F3F1EC', '#44684C'],
  hr: ['#CDBFE0', '#F3F1EC', '#64527A'],
};
const TROUSERS = ['#2A2F36', '#3A3F46', '#4B4238', '#23262B'];
function outfitFor(team: IslandId, idx: number, lead: boolean): Outfit {
  const shirts = TEAM_SHIRTS[team];
  return { shirt: lead ? '#1F2A44' : shirts[idx % shirts.length], trousers: TROUSERS[(idx * 7) % TROUSERS.length], shoes: '#1A1614' };
}
const bodyFor = (idx: number): 0 | 1 => ((idx * 5 + 3) % 7 < 3 ? 1 : 0);

const SLAB_H = 0.5;
const reduce = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const BOUNDS = (() => {
  const x0 = Math.min(...ISLANDS.map((i) => i.x)), x1 = Math.max(...ISLANDS.map((i) => i.x + i.w));
  const z0 = Math.min(...ISLANDS.map((i) => i.y)), z1 = Math.max(...ISLANDS.map((i) => i.y + i.d));
  return { cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, span: Math.max(x1 - x0, z1 - z0) };
})();
const HOME_TARGET = new THREE.Vector3(BOUNDS.cx, 0, BOUNDS.cz);
const HOME_OFFSET = new THREE.Vector3(BOUNDS.span * 0.9, BOUNDS.span * 1.0, BOUNDS.span * 0.9);

/** Which equipment lights up when which agent holds the work. */
const STATION_AGENTS: Record<string, string[]> = {
  laser: ['production-machine-scheduler', 'production-cut-file-checker', 'production-material-calculator'],
  cnc: ['production-batch-grouper', 'production-remake-maker', 'production-machine-care', 'production-stock-checker'],
  printer: ['production-job-card-maker', 'production-photo-catcher', 'production-stage-tracker'],
  pack: ['production-qc-checklist', 'production-packing-list', 'production-dispatch-drafter', 'production-delivery-confirmer'],
  easel: ['design-concept-agent', 'design-layout-drafter', 'design-proof-maker', 'design-artwork-pre-flight'],
  camera: ['marketing-photo-reel-brief', 'marketing-idea-agent', 'marketing-tamil-caption-writer', 'marketing-english-caption-writer', 'marketing-review-requester'],
  rack: ['purchase-po-drafter', 'purchase-goods-received-checker', 'purchase-need-finder'],
  safe: ['accounts-payment-matcher', 'accounts-receivables-chaser', 'accounts-invoice-drafter'],
  board: ['sales-quote-drafter', 'sales-order-handover', 'sales-won-lost-recorder', 'sales-price-calculator'],
  notice: ['hr-leave-triage', 'hr-salary-sheet-drafter', 'hr-access-request-checker'],
  brief: ['chief', 'revenue-manager', 'operations-manager', 'backoffice-manager'],
};

function useCompact() {
  const q = '(max-width: 640px)';
  const [c, setC] = React.useState(() => typeof window !== 'undefined' && window.matchMedia(q).matches);
  useEffect(() => { const m = window.matchMedia(q); const f = () => setC(m.matches); m.addEventListener('change', f); return () => m.removeEventListener('change', f); }, []);
  return c;
}
const LabelsOn = React.createContext(true);

// ---------- small building blocks ----------
function Box({ p, s, c, e, ei = 0, cast = true }: { p: [number, number, number]; s: [number, number, number]; c: string; e?: string; ei?: number; r?: number; cast?: boolean }) {
  return (
    <mesh position={p} castShadow={cast} receiveShadow>
      <boxGeometry args={s} />
      <meshStandardMaterial color={c} roughness={0.72} metalness={0.05} emissive={e ?? '#000000'} emissiveIntensity={ei} />
    </mesh>
  );
}

function Glow({ on, color, children }: { on: boolean; color: string; children?: React.ReactNode }) {
  const ref = useRef<THREE.PointLight>(null);
  useFrame(({ clock }) => { if (ref.current) ref.current.intensity = on ? 2.2 + (reduce ? 0 : Math.sin(clock.elapsedTime * 4) * 0.6) : 0; });
  return <>{children}<pointLight ref={ref} color={color} distance={3} decay={2} position={[0, 0.9, 0]} /></>;
}

// ---------- island ----------
function IslandSlab({ isl, focused, onPick }: { isl: Island; focused: boolean; onPick: () => void }) {
  return (
    <group position={[isl.x + isl.w / 2, -SLAB_H / 2, isl.y + isl.d / 2]}
      onClick={(e) => { e.stopPropagation(); onPick(); }}
      onPointerOver={() => { document.body.style.cursor = 'pointer'; }} onPointerOut={() => { document.body.style.cursor = ''; }}>
      <RoundedBox args={[isl.w, SLAB_H, isl.d]} radius={0.18} smoothness={3} receiveShadow castShadow>
        <meshStandardMaterial color={isl.tint} roughness={0.85} emissive="#5FD3C6" emissiveIntensity={focused ? 0.18 : 0} />
      </RoundedBox>
      {/* floor mat for the department's equipment corner */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[isl.w / 2 - PROP_ZONE / 2 - 0.1, SLAB_H / 2 + 0.005, 0]} receiveShadow>
        <planeGeometry args={[PROP_ZONE - 0.3, isl.d - 0.5]} />
        <meshStandardMaterial color={isl.edge} roughness={0.95} transparent opacity={0.55} />
      </mesh>
    </group>
  );
}

// ---------- one agent: desk, device, chair, figure ----------
function AgentDesk({ seat, card, task, idx, picked, onPick }: {
  seat: Seat; card: AgentCard; task?: AgentTask; idx: number; picked: boolean; onPick: (id: string) => void;
}) {
  const active = !!task;
  const screenColor = task ? STATUS_COLOR[task.status] : card.enabled ? '#CFEDEA' : '#9FB7B5';
  const team = seat.island;
  return (
    <group position={[seat.x, 0, seat.y]}
      onClick={(e) => { e.stopPropagation(); onPick(card.id); }}
      onPointerOver={(e) => { e.stopPropagation(); document.body.style.cursor = 'pointer'; }} onPointerOut={() => { document.body.style.cursor = ''; }}>
      {/* desk or workbench */}
      {team === 'production' ? (
        <>
          <Box p={[0, 0.42, -0.1]} s={[1.3, 0.08, 0.6]} c="#8C959A" r={0.02} />
          <Box p={[0, 0.2, -0.1]} s={[1.2, 0.36, 0.5]} c="#5E676C" r={0.02} />
          {/* a trophy on the bench */}
          <Box p={[0.3, 0.52, -0.15]} s={[0.16, 0.1, 0.16]} c="#3A3A3A" r={0.02} />
          <mesh position={[0.3, 0.66, -0.15]} castShadow><cylinderGeometry args={[0.08, 0.04, 0.18, 14]} /><meshStandardMaterial color="#E7B84A" metalness={0.7} roughness={0.3} /></mesh>
          <Box p={[-0.3, 0.48, -0.2]} s={[0.35, 0.02, 0.25]} c="#BFE4F2" r={0.005} />
        </>
      ) : (
        <>
          <Box p={[0, 0.44, -0.1]} s={[1.25, 0.06, 0.62]} c="#F0DFC3" r={0.03} />
          <Box p={[-0.55, 0.21, -0.1]} s={[0.05, 0.42, 0.5]} c="#3A302B" r={0.01} />
          <Box p={[0.55, 0.21, -0.1]} s={[0.05, 0.42, 0.5]} c="#3A302B" r={0.01} />
          {team === 'design' ? (
            <group position={[0, 0.5, -0.15]} rotation={[-0.9, 0, 0]}>
              <Box p={[0, 0, 0]} s={[0.7, 0.45, 0.03]} c="#2B2F33" r={0.02} />
              <mesh position={[0, 0, 0.017]}><planeGeometry args={[0.62, 0.38]} /><meshStandardMaterial color={screenColor} emissive={screenColor} emissiveIntensity={active ? 1.1 : 0.35} /></mesh>
            </group>
          ) : (
            <group position={[0, 0.47, -0.3]}>
              <Box p={[0, 0.02, 0]} s={[0.22, 0.03, 0.14]} c="#2B2F33" r={0.01} />
              <Box p={[0, 0.12, 0]} s={[0.04, 0.18, 0.04]} c="#2B2F33" r={0.01} />
              <Box p={[0, 0.34, 0]} s={[0.72, 0.42, 0.04]} c="#1E2326" r={0.02} />
              <mesh position={[0, 0.34, 0.022]}><planeGeometry args={[0.64, 0.34]} /><meshStandardMaterial color={screenColor} emissive={screenColor} emissiveIntensity={active ? 1.2 : 0.4} /></mesh>
            </group>
          )}
          {team === 'accounts' && <Box p={[0.42, 0.49, 0]} s={[0.16, 0.03, 0.2]} c="#DADADA" r={0.01} />}
          {team === 'hr' && (<group position={[0.45, 0.47, -0.2]}><mesh castShadow><cylinderGeometry args={[0.06, 0.05, 0.1, 10]} /><meshStandardMaterial color="#C9714B" /></mesh><mesh position={[0, 0.12, 0]} castShadow><sphereGeometry args={[0.1, 10, 8]} /><meshStandardMaterial color="#5E9E5A" /></mesh></group>)}
          {team === 'marketing' && <Box p={[0.44, 0.52, -0.05]} s={[0.16, 0.1, 0.1]} c="#222" r={0.02} />}
          {(team === 'sales' || team === 'purchase') && <Box p={[-0.42, 0.49, 0.05]} s={[0.18, 0.04, 0.26]} c={team === 'sales' ? '#2B2F33' : '#C49A6C'} r={0.01} />}
        </>
      )}
      {/* chair */}
      <Box p={[0, 0.3, 0.55]} s={[0.46, 0.06, 0.44]} c="#3C4A4C" r={0.03} />
      <Box p={[0, 0.45, 0.82]} s={[0.4, 0.22, 0.05]} c="#3C4A4C" r={0.02} />
      <mesh position={[0, 0.15, 0.55]} castShadow><cylinderGeometry args={[0.03, 0.03, 0.3, 8]} /><meshStandardMaterial color="#222" /></mesh>
      {picked && <mesh position={[0, 0.02, 0.5]} rotation={[-Math.PI / 2, 0, 0]}><ringGeometry args={[0.38, 0.46, 32]} /><meshBasicMaterial color="#5FD3C6" /></mesh>}
      {active && <pointLight color={screenColor} intensity={1.6} distance={1.8} decay={2} position={[0, 0.9, -0.1]} />}
      {task && (task.status === 'waiting_person' || task.status === 'stuck') && <Warning color={STATUS_COLOR[task.status]} />}
    </group>
  );
}

function Warning({ color }: { color: string }) {
  const ref = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    if (!ref.current) return;
    ref.current.position.y = 1.9 + (reduce ? 0 : Math.sin(clock.elapsedTime * 3) * 0.08);
    ref.current.rotation.y = reduce ? 0 : clock.elapsedTime * 0.8;
  });
  return (
    <group ref={ref} position={[0, 1.9, 0]}>
      <mesh rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.32, 0.32, 0.07, 3]} /><meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.9} /></mesh>
      <mesh position={[0, 0.02, 0.045]}><boxGeometry args={[0.05, 0.2, 0.02]} /><meshStandardMaterial color="#1B1F20" /></mesh>
      <mesh position={[0, -0.14, 0.045]}><boxGeometry args={[0.05, 0.05, 0.02]} /><meshStandardMaterial color="#1B1F20" /></mesh>
      <pointLight color={color} intensity={2} distance={2.5} />
    </group>
  );
}

// ---------- each department's equipment ----------
function Props({ isl, hot }: { isl: Island; hot: (station: string) => boolean }) {
  const x = isl.x + isl.w - PROP_ZONE / 2 - 0.1;
  const z0 = isl.y + 0.9;
  const step = (isl.d - 1.6) / 3;
  const at = (i: number): [number, number, number] => [x, 0, z0 + i * step];
  switch (isl.id) {
    case 'production':
      return (
        <>
          <group position={at(0)}><Glow on={hot('laser')} color="#FF5A3C">
            <Box p={[0, 0.45, 0]} s={[2.0, 0.9, 1.1]} c="#E9ECEE" r={0.06} />
            <Box p={[0, 0.93, 0.05]} s={[1.8, 0.08, 0.9]} c="#C44A2E" e="#FF5A3C" ei={hot('laser') ? 0.9 : 0.15} r={0.03} />
            <Box p={[0.75, 0.6, 0.56]} s={[0.3, 0.3, 0.02]} c="#22282B" e="#5FD3C6" ei={0.4} r={0.01} />
            <Label text="Laser" />
          </Glow></group>
          <group position={at(1)}><Glow on={hot('cnc')} color="#5FD3C6">
            <Box p={[0, 0.35, 0]} s={[2.0, 0.7, 1.2]} c="#3E4A50" r={0.05} />
            <Box p={[0, 0.72, 0]} s={[1.9, 0.04, 1.1]} c="#C9A46C" r={0.01} />
            <Box p={[0, 1.05, 0]} s={[2.0, 0.08, 0.12]} c="#F2B531" r={0.02} />
            <Box p={[0.2, 0.88, 0]} s={[0.18, 0.3, 0.18]} c="#2B2F33" r={0.03} />
            <Label text="CNC" />
          </Glow></group>
          <group position={at(2)}><Glow on={hot('printer')} color="#7FB2FF">
            <Box p={[0, 0.4, 0]} s={[1.6, 0.8, 0.9]} c="#F4F4F2" r={0.08} />
            <Box p={[0, 0.82, -0.1]} s={[1.2, 0.06, 0.5]} c="#2B2F33" e="#7FB2FF" ei={hot('printer') ? 0.8 : 0.1} r={0.02} />
            <Box p={[-0.6, 0.6, 0.46]} s={[0.25, 0.18, 0.02]} c="#22282B" e="#7FB2FF" ei={0.4} r={0.01} />
            <Label text="UV printer" />
          </Glow></group>
          <group position={at(3)}><Glow on={hot('pack')} color="#F5B547">
            <Box p={[0, 0.35, 0]} s={[1.8, 0.08, 0.9]} c="#C9A46C" r={0.02} />
            {[-0.5, 0, 0.5].map((dx, i) => <Box key={i} p={[dx, 0.55 + (i % 2) * 0.05, 0]} s={[0.4, 0.32 + (i % 2) * 0.1, 0.4]} c="#B58A5A" r={0.02} />)}
            <Label text="QC & packing" />
          </Glow></group>
        </>
      );
    case 'design':
      return (
        <>
          <group position={at(0.5)}><Glow on={hot('easel')} color="#F5B547">
            <Box p={[0, 0.9, 0]} s={[1.2, 0.9, 0.05]} c="#FBF7F1" r={0.02} />
            <mesh position={[0, 0.95, 0.03]}><torusGeometry args={[0.22, 0.03, 8, 24, Math.PI]} /><meshStandardMaterial color="#E7B84A" /></mesh>
            <Box p={[0, 0.7, 0.03]} s={[0.08, 0.3, 0.02]} c="#E7B84A" r={0.01} />
            <Box p={[-0.4, 0.4, 0.2]} s={[0.05, 0.8, 0.05]} c="#6B4A2A" r={0.01} />
            <Box p={[0.4, 0.4, 0.2]} s={[0.05, 0.8, 0.05]} c="#6B4A2A" r={0.01} />
            <Label text="Concept board" />
          </Glow></group>
          <group position={at(2.2)}>
            {['#E8A5A0', '#8FC3BD', '#E9C58F', '#B7A6D6', '#2F6B66'].map((c, i) => <Box key={c} p={[-0.6 + i * 0.3, 0.35, 0]} s={[0.24, 0.7, 0.3]} c={c} r={0.03} />)}
            <Label text="Materials" />
          </group>
        </>
      );
    case 'marketing':
      return (
        <>
          <group position={at(0.6)}><Glow on={hot('camera')} color="#FFFFFF">
            {[[-0.25, 0.2], [0.25, 0.2], [0, -0.25]].map(([dx, dz], i) => <mesh key={i} position={[dx * 0.6, 0.45, dz * 0.6]} rotation={[dz * 0.3, 0, -dx * 0.3]} castShadow><cylinderGeometry args={[0.02, 0.02, 0.95, 6]} /><meshStandardMaterial color="#222" /></mesh>)}
            <Box p={[0, 0.98, 0]} s={[0.36, 0.24, 0.22]} c="#1E1E1E" r={0.04} />
            <mesh position={[0, 0.98, 0.15]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.08, 0.09, 0.14, 16]} /><meshStandardMaterial color="#111" metalness={0.5} /></mesh>
            <Label text="Studio" />
          </Glow></group>
          <group position={at(1.9)}>
            <Box p={[0, 1.1, 0]} s={[0.7, 0.7, 0.2]} c="#FFFFFF" e="#FFFFFF" ei={hot('camera') ? 0.9 : 0.3} r={0.05} />
            <mesh position={[0, 0.5, 0]} castShadow><cylinderGeometry args={[0.02, 0.02, 1, 6]} /><meshStandardMaterial color="#222" /></mesh>
          </group>
          <group position={at(3)}><Box p={[0, 0.7, 0]} s={[1.4, 1.0, 0.06]} c="#F3E9DD" r={0.02} /><Box p={[0, 0.75, 0.04]} s={[1.1, 0.6, 0.01]} c="#7A4E67" r={0.01} /></group>
        </>
      );
    case 'sales':
      return (
        <>
          <group position={at(0.6)}><Glow on={hot('board')} color="#5FD3C6">
            <Box p={[0, 0.9, 0]} s={[1.8, 1.1, 0.06]} c="#1E2326" r={0.03} />
            {[0.25, 0.4, 0.55, 0.8].map((h, i) => <Box key={i} p={[-0.6 + i * 0.4, 0.42 + h / 2, 0.04]} s={[0.22, h, 0.02]} c="#5FD3C6" e="#5FD3C6" ei={0.6} r={0.01} />)}
            <Box p={[0, 0.2, 0]} s={[0.08, 0.4, 0.08]} c="#333" r={0.01} />
            <Label text="Deals" />
          </Glow></group>
          <group position={at(2.4)}>
            <mesh position={[0, 0.45, 0]} castShadow><cylinderGeometry args={[0.2, 0.22, 0.9, 16]} /><meshStandardMaterial color="#F4F4F2" /></mesh>
            <mesh position={[0, 1.05, 0]} castShadow><cylinderGeometry args={[0.16, 0.16, 0.35, 16]} /><meshStandardMaterial color="#8EC9E8" transparent opacity={0.8} /></mesh>
          </group>
        </>
      );
    case 'purchase':
      return (
        <group position={at(1)}><Glow on={hot('rack')} color="#F5B547">
          {[0.02, 0.6, 1.2].map((y) => <Box key={y} p={[0, y + 0.02, 0]} s={[1.9, 0.05, 0.7]} c="#8C959A" r={0.01} />)}
          {[-0.9, 0.9].map((dx) => <Box key={dx} p={[dx, 0.75, 0]} s={[0.06, 1.5, 0.7]} c="#5E676C" r={0.01} />)}
          {[0, 1, 2].flatMap((row) => [-0.55, 0, 0.55].map((dx, i) => <Box key={`${row}-${i}`} p={[dx, 0.24 + row * 0.6, 0]} s={[0.42, 0.36, 0.5]} c={(row + i) % 2 ? '#B58A5A' : '#C9A46C'} r={0.02} />))}
          <Label text="Stock" />
        </Glow></group>
      );
    case 'accounts':
      return (
        <>
          <group position={at(0.4)}><Glow on={hot('safe')} color="#8FB98A">
            <Box p={[0, 0.5, 0]} s={[0.9, 1.0, 0.8]} c="#4A5357" r={0.06} />
            <mesh position={[0, 0.55, 0.41]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.13, 0.13, 0.04, 20]} /><meshStandardMaterial color="#D9C27A" metalness={0.7} roughness={0.3} /></mesh>
            <Label text="Cash & bank" />
          </Glow></group>
          <group position={at(2)}>
            <Box p={[0, 0.55, 0]} s={[0.7, 1.1, 0.6]} c="#8C959A" r={0.03} />
            {[0.3, 0.65, 1.0].map((y) => <Box key={y} p={[0, y, 0.31]} s={[0.5, 0.2, 0.02]} c="#6E777C" r={0.01} />)}
          </group>
        </>
      );
    case 'hr':
      return (
        <>
          <group position={at(0.4)}><Glow on={hot('notice')} color="#F5B547">
            <Box p={[0, 0.95, 0]} s={[1.5, 0.9, 0.05]} c="#B7875A" r={0.02} />
            {['#F5E27A', '#F3B3C0', '#A9D9F0', '#C7E8A9', '#F5E27A'].map((c, i) => <Box key={i} p={[-0.5 + (i % 3) * 0.5, 1.1 - Math.floor(i / 3) * 0.35, 0.04]} s={[0.3, 0.24, 0.01]} c={c} r={0.005} />)}
            <Box p={[0, 0.25, 0]} s={[0.08, 0.5, 0.08]} c="#333" r={0.01} />
            <Label text="People" />
          </Glow></group>
          {[1.8, 2.8].map((i) => (
            <group key={i} position={at(i)}>
              <mesh position={[0, 0.2, 0]} castShadow><cylinderGeometry args={[0.2, 0.16, 0.4, 16]} /><meshStandardMaterial color="#C9714B" /></mesh>
              <mesh position={[0, 0.7, 0]} castShadow><sphereGeometry args={[0.38, 14, 12]} /><meshStandardMaterial color="#4E8C4A" roughness={0.9} /></mesh>
            </group>
          ))}
        </>
      );
    case 'leaders':
      return (
        <group position={at(1)}><Glow on={hot('brief')} color="#5FD3C6">
          <Box p={[0, 1.0, -0.3]} s={[1.9, 1.0, 0.06]} c="#1E2326" r={0.03} />
          <Box p={[0, 1.0, -0.26]} s={[1.75, 0.85, 0.01]} c="#0F2A2A" e="#5FD3C6" ei={hot('brief') ? 0.7 : 0.25} r={0.01} />
          <mesh position={[0, 0.4, 0.6]} castShadow receiveShadow><cylinderGeometry args={[0.55, 0.55, 0.06, 28]} /><meshStandardMaterial color="#F0DFC3" /></mesh>
          <mesh position={[0, 0.2, 0.6]} castShadow><cylinderGeometry args={[0.06, 0.1, 0.4, 10]} /><meshStandardMaterial color="#3A302B" /></mesh>
          <Label text="Morning brief" />
        </Glow></group>
      );
    default:
      return null;
  }
}

function Label({ text }: { text: string }) {
  const on = React.useContext(LabelsOn);
  return (
    <Html position={[0, 1.75, 0]} center zIndexRange={[8, 0]} style={{ pointerEvents: 'none', display: on ? undefined : 'none' }}>
      <div className="whitespace-nowrap rounded-btn border border-white/15 bg-night-raised px-2 py-0.5 text-xs font-bold uppercase tracking-wide text-signal-wait shadow-card" style={{ fontSize: 10 }}>{text}</div>
    </Html>
  );
}

function Pill({ at, text, active, visible = true }: { at: [number, number, number]; text: string; active: boolean; visible?: boolean }) {
  return (
    <Html position={at} center zIndexRange={[12, 0]} style={{ pointerEvents: 'none', display: visible ? undefined : 'none' }}>
      <div className={`whitespace-nowrap rounded-btn px-2 py-0.5 font-bold uppercase tracking-wide shadow-card ${active ? 'bg-surface text-ink' : 'border border-white/15 bg-night-raised text-night-text'}`} style={{ fontSize: active ? 11 : 9.5 }}>{text}</div>
    </Html>
  );
}

// ---------- the job box ----------
function JobBox({ label }: { label?: string }) {
  return (
    <group>
      <Box p={[0, 0, 0]} s={[0.3, 0.24, 0.3]} c="#F5B547" e="#F5B547" ei={0.35} r={0.04} />
      <Box p={[0, 0.001, 0]} s={[0.32, 0.05, 0.08]} c="#8A5300" r={0.01} cast={false} />
      <pointLight color="#F5B547" intensity={2.2} distance={2} />
      {label && (
        <Html position={[0, 0.4, 0]} center style={{ pointerEvents: 'none' }}>
          <div className="rounded-btn bg-signal-wait px-2 py-0.5 text-xs font-bold text-ink shadow-card">{label}</div>
        </Html>
      )}
    </group>
  );
}

const groundAt = (x: number, z: number) => (ISLANDS.some((i) => x > i.x + 0.1 && x < i.x + i.w - 0.1 && z > i.y + 0.1 && z < i.y + i.d - 0.1) ? 0 : -SLAB_H);
function walkPath(a: Seat, b: Seat) {
  const V = (x: number, z: number) => new THREE.Vector3(x, 0, z);
  const aisle = a.y + 1.15, lane = b.x + 1.05;
  return [V(a.x, a.y + 0.5), V(a.x, aisle), V(lane, aisle), V(lane, b.y + 0.2), V(b.x + 0.72, b.y + 0.2)];
}

/** Everyone in the office: seated at their desks, plus whoever is walking work over. */
function People({ seats, byId, taskAt, lead, leadSeat }: {
  seats: Seat[]; byId: Map<string, AgentCard>; taskAt: Map<string, AgentTask>; lead?: AgentTask; leadSeat?: Seat;
}) {
  const kit = usePeopleKit();
  const [trips, setTrips] = useState<Trip[]>([]);
  const [carrying, setCarrying] = useState(false);
  const prev = useRef<Seat | null>(null);
  const idxOf = useMemo(() => new Map(seats.map((s, i) => [s.agentId, i])), [seats]);
  useEffect(() => {
    const from = prev.current; prev.current = leadSeat ?? null;
    if (!from || !leadSeat || from.agentId === leadSeat.agentId || reduce) { setCarrying(false); return; }
    const i = idxOf.get(from.agentId) ?? 0, c = byId.get(from.agentId);
    const trip: Trip = {
      id: `${from.agentId}-${leadSeat.agentId}-${performance.now()}`, fromAgent: from.agentId, body: bodyFor(i),
      outfit: outfitFor(from.island, i, !!c && c.level !== 'worker'), path: walkPath(from, leadSeat), start: performance.now(),
    };
    setTrips((t) => [...t.filter((x) => x.fromAgent !== from.agentId), trip]);
    setCarrying(true);
    const t = setTimeout(() => setCarrying(false), tripTimes(trip.path).outDone * 1000);
    return () => clearTimeout(t);
  }, [leadSeat, idxOf, byId]);
  const away = useMemo(() => new Set(trips.map((t) => t.fromAgent)), [trips]);
  const finish = useCallback((id: string) => setTrips((t) => t.filter((x) => x.id !== id)), []);
  return (
    <>
      {seats.map((s, i) => {
        const c = byId.get(s.agentId); if (!c) return null;
        return (
          <group key={s.agentId} position={[s.x, 0, s.y + 0.5]}>
            <SeatedPerson kit={kit} body={bodyFor(i)} outfit={outfitFor(s.island, i, c.level !== 'worker')} working={taskAt.has(s.agentId)} offset={i * 0.37} visible={!away.has(s.agentId)} />
          </group>
        );
      })}
      {trips.map((t) => (
        <Walker key={t.id} kit={kit} trip={t} groundAt={groundAt} onDone={finish}>
          {carrying && t === trips[trips.length - 1] ? <JobBox /> : null}
        </Walker>
      ))}
      {leadSeat && !carrying && <group position={[leadSeat.x + 0.38, 0.6, leadSeat.y - 0.05]}><JobBox label={lead?.ref} /></group>}
    </>
  );
}

// ---------- camera: home view, or fly into one department ----------
function CameraRig({ focus }: { focus: IslandId | null }) {
  const { camera, controls, size } = useThree() as unknown as { camera: THREE.PerspectiveCamera; controls: OrbitImpl | null; size: { width: number; height: number } };
  const back = Math.min(2.2, Math.max(1, 1.6 / (size.width / size.height)));
  const flying = useRef(true);
  const goal = useRef({ pos: HOME_TARGET.clone().add(HOME_OFFSET), target: HOME_TARGET.clone() });
  useEffect(() => {
    const isl = focus ? ISLANDS.find((i) => i.id === focus) : null;
    if (isl) {
      const t = new THREE.Vector3(isl.x + isl.w / 2, 0, isl.y + isl.d / 2);
      const span = Math.max(isl.w, isl.d);
      goal.current = { target: t, pos: t.clone().add(new THREE.Vector3(span * 0.8, span * 1.05, span * 1.0).multiplyScalar(back)) };
    } else {
      goal.current = { target: HOME_TARGET.clone(), pos: HOME_TARGET.clone().add(HOME_OFFSET.clone().multiplyScalar(back)) };
    }
    flying.current = true;
  }, [focus, back]);
  useEffect(() => {
    if (!controls) return;
    const stop = () => { flying.current = false; };
    controls.addEventListener('start', stop);
    return () => controls.removeEventListener('start', stop);
  }, [controls]);
  useFrame((_, dt) => {
    if (!flying.current || !controls) return;
    const k = reduce ? 1 : 1 - Math.exp(-dt * 3.2);
    camera.position.lerp(goal.current.pos, k);
    controls.target.lerp(goal.current.target, k);
    controls.update();
    if (camera.position.distanceTo(goal.current.pos) < 0.02) flying.current = false;
  });
  return null;
}

export interface SceneProps {
  cards: AgentCard[];
  seats: Seat[];
  taskAt: Map<string, AgentTask>;
  lead?: AgentTask;
  picked: string | null;
  focus: IslandId | null;
  onPickAgent: (id: string | null) => void;
  onFocus: (id: IslandId | null) => void;
}

export default function AgentScene3D({ cards, seats, taskAt, lead, picked, focus, onPickAgent, onFocus }: SceneProps) {
  const byId = useMemo(() => new Map(cards.map((c) => [c.id, c])), [cards]);
  const seatOf = useMemo(() => new Map(seats.map((s) => [s.agentId, s])), [seats]);
  const leadSeat = lead ? seatOf.get(lead.agentId) : undefined;
  const busy = useMemo(() => new Set(Array.from(taskAt.keys())), [taskAt]);
  const compact = useCompact();
  const labelsOn = !compact || !!focus;
  const hot = (station: string) => (STATION_AGENTS[station] ?? []).some((id) => busy.has(id));

  return (
    <Canvas shadows dpr={[1, 1.5]} camera={{ fov: 32, near: 0.5, far: 400, position: HOME_TARGET.clone().add(HOME_OFFSET).toArray() }}
      onPointerMissed={() => { onPickAgent(null); onFocus(null); }} gl={{ antialias: true }}
      onCreated={(st) => { if (import.meta.env.DEV) (window as unknown as { __aw: unknown }).__aw = st; }}>
      <color attach="background" args={['#141C1D']} />
      <fog attach="fog" args={['#141C1D', BOUNDS.span * 1.6, BOUNDS.span * 3.2]} />
      <hemisphereLight args={['#FFF4E2', '#1B2426', 0.75]} />
      <ambientLight intensity={0.25} />
      <directionalLight position={[BOUNDS.cx + 18, 34, BOUNDS.cz + 10]} intensity={1.9} color="#FFF1DC" castShadow
        shadow-mapSize={[2048, 2048]} shadow-bias={-0.0004}
        shadow-camera-left={-BOUNDS.span * 0.8} shadow-camera-right={BOUNDS.span * 0.8} shadow-camera-top={BOUNDS.span * 0.8} shadow-camera-bottom={-BOUNDS.span * 0.8}
        shadow-camera-far={120} target-position={[BOUNDS.cx, 0, BOUNDS.cz]} />
      <directionalLight position={[BOUNDS.cx - 20, 14, BOUNDS.cz - 20]} intensity={0.35} color="#9FC7FF" />

      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[BOUNDS.cx, -SLAB_H - 0.01, BOUNDS.cz]} receiveShadow>
        <planeGeometry args={[BOUNDS.span * 4, BOUNDS.span * 4]} />
        <meshStandardMaterial color="#182123" roughness={1} />
      </mesh>
      <ContactShadows position={[BOUNDS.cx, -SLAB_H, BOUNDS.cz]} scale={BOUNDS.span * 1.6} blur={2.5} opacity={0.55} far={6} resolution={512} frames={1} />

      <LabelsOn.Provider value={labelsOn}>
      {ISLANDS.map((isl) => (
        <group key={isl.id}>
          <IslandSlab isl={isl} focused={focus === isl.id} onPick={() => onFocus(focus === isl.id ? null : isl.id)} />
          <Props isl={isl} hot={hot} />
        </group>
      ))}
      </LabelsOn.Provider>

      {seats.map((s, i) => {
        const c = byId.get(s.agentId); if (!c) return null;
        return <AgentDesk key={s.agentId} seat={s} card={c} idx={i} task={taskAt.get(s.agentId)} picked={picked === s.agentId}
          onPick={(id) => onPickAgent(picked === id ? null : id)} />;
      })}

      {/* heads and chief: always mounted, shown when labels are on */}
      {seats.map((s) => {
        const c = byId.get(s.agentId); if (!c || (c.level !== 'head' && c.level !== 'chief')) return null;
        return <Pill key={`p-${s.agentId}`} at={[s.x, 1.55, s.y + 0.3]} text={c.name.replace(' agent', '').replace(' head', ' · head')} active={false} visible={labelsOn && !taskAt.has(s.agentId) && picked !== s.agentId} />;
      })}
      {/* one moving pill for whoever holds the work, one for the picked agent */}
      {leadSeat && lead && (
        <Pill at={[leadSeat.x, lead.status === 'waiting_person' || lead.status === 'stuck' ? 2.55 : 1.55, leadSeat.y + 0.3]}
          text={(byId.get(lead.agentId)?.name ?? lead.agentId).replace(' agent', '')} active />
      )}
      {(() => {
        const ps = picked ? seatOf.get(picked) : undefined; const pc = picked ? byId.get(picked) : undefined;
        return <Pill at={ps ? [ps.x, 1.55, ps.y + 0.3] : [0, -50, 0]} text={pc?.name.replace(' agent', '') ?? ''} active={false} visible={!!ps && picked !== lead?.agentId} />;
      })()}

      <Suspense fallback={null}>
        <People seats={seats} byId={byId} taskAt={taskAt} lead={lead} leadSeat={leadSeat} />
      </Suspense>

      <OrbitControls makeDefault enableDamping dampingFactor={0.08} enablePan={false}
        minDistance={6} maxDistance={BOUNDS.span * 1.9} minPolarAngle={0.35} maxPolarAngle={1.2} />
      <CameraRig focus={focus} />
    </Canvas>
  );
}
