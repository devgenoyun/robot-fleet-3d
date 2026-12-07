import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useFleet } from "../store/fleetStore.ts";
import { isStale, live } from "../store/live.ts";

// 일반 6축 팔(실제 제품 모델이 아니라 박스 · 실린더로 만든 것).
// 관절마다 group 을 중첩하고, 회전 값은 useFrame 에서 live 데이터를 읽어 직접 넣는다.

const LINK = { column: 0.25, upper: 0.6, fore: 0.5, wrist: 0.14 };
const MOUNT_Y = 0.44;

interface Props {
  id: string;
  smooth: React.RefObject<Map<string, { x: number; z: number; heading: number }>>;
}

export function RobotArm({ id, smooth }: Props) {
  const root = useRef<THREE.Group>(null);
  const j = [
    useRef<THREE.Group>(null),
    useRef<THREE.Group>(null),
    useRef<THREE.Group>(null),
    useRef<THREE.Group>(null),
    useRef<THREE.Group>(null),
    useRef<THREE.Group>(null),
  ];
  // 로봇마다 재질 하나를 만들어 모든 링크가 공유한다(통신 단절 시 한 번에 반투명 처리)
  const material = useMemo(
    () => new THREE.MeshStandardMaterial({ color: "#cbd5e1", transparent: true, metalness: 0.3, roughness: 0.4 }),
    [],
  );
  useEffect(() => () => material.dispose(), [material]);
  // 재질 변경은 렌더 밖(useFrame)에서 메시 ref 를 통해 한다
  const column = useRef<THREE.Mesh>(null);
  const select = useFleet((s) => s.select);

  useFrame((_, delta) => {
    const r = live.latest.get(id);
    const s = smooth.current?.get(id);
    if (!r || !s || !root.current) return;
    root.current.position.set(s.x, MOUNT_Y, s.z);
    root.current.rotation.y = s.heading;

    const stale = isStale(id, performance.now());
    const mat = column.current?.material as THREE.MeshStandardMaterial | undefined;
    if (mat) mat.opacity = stale ? 0.35 : 1;
    if (stale) return; // 통신이 끊기면 마지막 자세에서 멈춘다(추정 동작을 그리지 않는다)

    const k = 1 - Math.exp(-delta * 20);
    const set = (ref: React.RefObject<THREE.Group | null>, axis: "x" | "y", v: number) => {
      const g = ref.current;
      if (g) g.rotation[axis] += (v - g.rotation[axis]) * k;
    };
    set(j[0], "y", r.joints[0]);
    set(j[1], "x", r.joints[1]);
    set(j[2], "x", r.joints[2]);
    set(j[3], "y", r.joints[3]);
    set(j[4], "x", r.joints[4]);
    set(j[5], "y", r.joints[5]);
  });

  return (
    <group
      ref={root}
      onClick={(e) => {
        e.stopPropagation();
        select(id);
      }}
    >
      <group ref={j[0]}>
        <Part ref={column} y={LINK.column / 2} args={[0.12, 0.14, LINK.column]} material={material} />
        <group ref={j[1]} position={[0, LINK.column, 0]}>
          <Joint material={material} />
          <Part y={LINK.upper / 2} args={[0.07, 0.08, LINK.upper]} material={material} />
          <group ref={j[2]} position={[0, LINK.upper, 0]}>
            <Joint material={material} />
            <group ref={j[3]}>
              <Part y={LINK.fore / 2} args={[0.055, 0.065, LINK.fore]} material={material} />
              <group ref={j[4]} position={[0, LINK.fore, 0]}>
                <Joint material={material} r={0.07} />
                <group ref={j[5]}>
                  <Part y={LINK.wrist / 2} args={[0.045, 0.045, LINK.wrist]} material={material} />
                  <mesh position={[0.04, LINK.wrist + 0.05, 0]} castShadow>
                    <boxGeometry args={[0.02, 0.1, 0.05]} />
                    <meshStandardMaterial color="#f97316" />
                  </mesh>
                  <mesh position={[-0.04, LINK.wrist + 0.05, 0]} castShadow>
                    <boxGeometry args={[0.02, 0.1, 0.05]} />
                    <meshStandardMaterial color="#f97316" />
                  </mesh>
                </group>
              </group>
            </group>
          </group>
        </group>
      </group>
    </group>
  );
}

type Mat = THREE.MeshStandardMaterial;

function Part({
  y,
  args,
  material,
  ref,
}: {
  y: number;
  args: [number, number, number];
  material: Mat;
  ref?: React.Ref<THREE.Mesh>;
}) {
  return (
    <mesh ref={ref} position={[0, y, 0]} castShadow material={material}>
      <cylinderGeometry args={[args[0], args[1], args[2], 20]} />
    </mesh>
  );
}

function Joint({ material, r = 0.09 }: { material: Mat; r?: number }) {
  return (
    <mesh rotation-z={Math.PI / 2} castShadow material={material}>
      <cylinderGeometry args={[r, r, r * 1.8, 20]} />
    </mesh>
  );
}
