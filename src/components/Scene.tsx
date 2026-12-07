import { Grid, Html, OrbitControls } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { type ComponentRef, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { STATUS_COLOR, STATUS_LABEL, useFleet } from "../store/fleetStore.ts";
import { CHARGER } from "../sim/simulator.ts";
import { isStale, live } from "../store/live.ts";
import { RobotArm } from "./RobotArm.tsx";

/**
 * 3D 관제 화면.
 * - 로봇 차체는 InstancedMesh 하나로 그린다(로봇 수가 늘어도 draw call 1회).
 * - 위치 · 관절은 React 렌더가 아니라 useFrame 안에서 live 데이터를 읽어 직접 반영한다.
 */
export function Scene() {
  return (
    <Canvas
      shadows
      camera={{ position: [10, 9, 12], fov: 45 }}
      dpr={[1, 2]}
      fallback={<div className="scene-fallback">이 브라우저는 WebGL 을 지원하지 않습니다</div>}
    >
      <color attach="background" args={["#0b1120"]} />
      <hemisphereLight args={["#cbd5e1", "#0f172a", 0.6]} />
      <directionalLight
        position={[8, 14, 6]}
        intensity={1.4}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-16}
        shadow-camera-right={16}
        shadow-camera-top={12}
        shadow-camera-bottom={-12}
      />
      <Floor />
      <Fleet />
      <FollowSelected />
    </Canvas>
  );
}

function Floor() {
  return (
    <group>
      <mesh rotation-x={-Math.PI / 2} receiveShadow>
        <planeGeometry args={[30, 20]} />
        <meshStandardMaterial color="#111827" />
      </mesh>
      <Grid
        position={[0, 0.005, 0]}
        args={[30, 20]}
        cellSize={1}
        cellColor="#1e293b"
        sectionSize={5}
        sectionColor="#334155"
        fadeDistance={45}
        infiniteGrid={false}
      />
      {/* 충전소 */}
      <mesh position={[CHARGER.x, 0.01, CHARGER.z + 3.25]} rotation-x={-Math.PI / 2}>
        <planeGeometry args={[1.6, 8.4]} />
        <meshBasicMaterial color="#0ea5e9" transparent opacity={0.18} />
      </mesh>
      <Html position={[CHARGER.x, 0.05, CHARGER.z - 1.4]} center className="floor-label">
        충전소
      </Html>
    </group>
  );
}

const tmpObj = new THREE.Object3D();
const tmpColor = new THREE.Color();

function Fleet() {
  const ids = useFleet((s) => s.robots.map((r) => r.id).join(","));
  const idList = useMemo(() => (ids ? ids.split(",") : []), [ids]);
  const select = useFleet((s) => s.select);
  const chassis = useRef<THREE.InstancedMesh>(null);
  // 화면용 보간 위치(프레임 사이를 부드럽게)
  const smooth = useRef(new Map<string, { x: number; z: number; heading: number }>());

  useFrame((_, delta) => {
    const mesh = chassis.current;
    if (!mesh) return;
    const now = performance.now();
    const k = 1 - Math.exp(-delta * 12);
    idList.forEach((id, i) => {
      const r = live.latest.get(id);
      if (!r) return;
      const s = smooth.current.get(id) ?? { x: r.x, z: r.z, heading: r.heading };
      s.x += (r.x - s.x) * k;
      s.z += (r.z - s.z) * k;
      s.heading += shortestAngle(s.heading, r.heading) * k;
      smooth.current.set(id, s);

      tmpObj.position.set(s.x, 0.22, s.z);
      tmpObj.rotation.set(0, s.heading, 0);
      tmpObj.updateMatrix();
      mesh.setMatrixAt(i, tmpObj.matrix);
      const status = isStale(id, now) ? "offline" : r.status;
      mesh.setColorAt(i, tmpColor.set(STATUS_COLOR[status]));
    });
    mesh.count = idList.length;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  });

  return (
    <group>
      <instancedMesh
        ref={chassis}
        args={[undefined, undefined, 64]}
        // 인스턴스들이 바닥 전체에 흩어져 있는데 경계 구는 원점 기준 상자 하나라,
        // 카메라가 옮겨 가면 통째로 화면 밖으로 판정돼 사라진다 → 컬링을 끈다(최대 64대라 비용 미미)
        frustumCulled={false}
        castShadow
        onClick={(e) => {
          e.stopPropagation();
          if (e.instanceId !== undefined && idList[e.instanceId]) select(idList[e.instanceId]);
        }}
      >
        <boxGeometry args={[0.9, 0.44, 0.7]} />
        <meshStandardMaterial roughness={0.6} />
      </instancedMesh>
      {idList.map((id) => (
        <RobotArm key={id} id={id} smooth={smooth} />
      ))}
      <SelectedMarker smooth={smooth} />
    </group>
  );
}

function SelectedMarker({ smooth }: { smooth: React.RefObject<Map<string, { x: number; z: number; heading: number }>> }) {
  const selectedId = useFleet((s) => s.selectedId);
  const summary = useFleet((s) => s.robots.find((r) => r.id === s.selectedId));
  const group = useRef<THREE.Group>(null);

  useFrame(({ clock }) => {
    const g = group.current;
    const s = selectedId ? smooth.current?.get(selectedId) : undefined;
    if (!g || !s) return;
    g.position.set(s.x, 0.02, s.z);
    g.scale.setScalar(1 + Math.sin(clock.elapsedTime * 4) * 0.05);
  });

  if (!selectedId || !summary) return null;
  return (
    <group ref={group}>
      <mesh rotation-x={-Math.PI / 2}>
        <ringGeometry args={[0.75, 0.85, 48]} />
        <meshBasicMaterial color="#e2e8f0" />
      </mesh>
      <Html position={[0, 2.3, 0]} center className="robot-label">
        <strong>{summary.id}</strong>
        <span style={{ color: STATUS_COLOR[summary.status] }}>{STATUS_LABEL[summary.status]}</span>
      </Html>
    </group>
  );
}

/** 선택한 로봇 쪽으로 카메라 시점(target)을 부드럽게 옮긴다. 사용자가 돌린 각도는 유지. */
function FollowSelected() {
  const selectedId = useFleet((s) => s.selectedId);
  const controls = useRef<ComponentRef<typeof OrbitControls>>(null);
  const camera = useThree((s) => s.camera);
  const goal = useRef(new THREE.Vector3());

  useLayoutEffect(() => {
    controls.current?.target.set(0, 0, 0);
  }, []);

  useFrame((_, delta) => {
    const c = controls.current;
    const r = selectedId ? live.latest.get(selectedId) : undefined;
    if (!c || !r) return;
    goal.current.set(r.x, 0.8, r.z);
    const before = c.target.clone();
    c.target.lerp(goal.current, 1 - Math.exp(-delta * 2.5));
    camera.position.add(c.target.clone().sub(before));
    c.update();
  });

  return <OrbitControls ref={controls} makeDefault maxPolarAngle={Math.PI / 2.1} minDistance={3} maxDistance={40} />;
}

function shortestAngle(from: number, to: number) {
  return Math.atan2(Math.sin(to - from), Math.cos(to - from));
}
