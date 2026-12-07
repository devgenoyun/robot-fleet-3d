import type { FleetFrame, RobotState } from "../sim/types.ts";

// 고빈도(50Hz) 데이터는 React 상태에 넣지 않는다.
// 3D 렌더 루프(useFrame)와 그래프 rAF 가 이 객체를 직접 읽고,
// React 화면(목록 · 경고)은 fleetStore 가 4Hz 로 요약해서 받는다.

export const HISTORY_SECONDS = 6;
const HISTORY_LEN = 300; // 50Hz × 6s

export interface JointHistory {
  /** 시각(ms) 링 버퍼 */
  t: Float64Array;
  /** 관절 6개 × HISTORY_LEN */
  joints: Float32Array;
  head: number;
  size: number;
}

export interface LiveData {
  latest: Map<string, RobotState>;
  /** 마지막으로 프레임에 실려 온 시각(브라우저 기준 ms) */
  lastSeen: Map<string, number>;
  history: Map<string, JointHistory>;
  frameCount: number;
  lastFrameAt: number;
  simTime: number;
}

export const live: LiveData = {
  latest: new Map(),
  lastSeen: new Map(),
  history: new Map(),
  frameCount: 0,
  lastFrameAt: 0,
  simTime: 0,
};

function historyFor(id: string): JointHistory {
  let h = live.history.get(id);
  if (!h) {
    h = { t: new Float64Array(HISTORY_LEN), joints: new Float32Array(HISTORY_LEN * 6), head: 0, size: 0 };
    live.history.set(id, h);
  }
  return h;
}

/** 프레임을 받아 최신 상태 · 수신 시각 · 관절 이력을 갱신한다. 할당 없이 링 버퍼에 쓴다. */
export function ingest(frame: FleetFrame, now: number) {
  // 서버가 재시작되면 시뮬레이션 시각이 처음부터 다시 간다 → 이전 이력은 시간축이 맞지 않으니 버린다
  if (frame.t < live.simTime) live.history.clear();
  live.frameCount++;
  live.lastFrameAt = now;
  live.simTime = frame.t;
  for (const r of frame.robots) {
    live.latest.set(r.id, r);
    live.lastSeen.set(r.id, now);
    const h = historyFor(r.id);
    h.t[h.head] = frame.t;
    const base = h.head * 6;
    for (let j = 0; j < 6; j++) h.joints[base + j] = r.joints[j];
    h.head = (h.head + 1) % HISTORY_LEN;
    h.size = Math.min(HISTORY_LEN, h.size + 1);
  }
}

/** 이 시간(ms) 넘게 프레임에 안 실리면 통신 단절로 본다. 프레임 간격 20ms 의 25배. */
export const STALE_MS = 500;

export function isStale(id: string, now: number): boolean {
  const seen = live.lastSeen.get(id);
  return seen === undefined || now - seen > STALE_MS;
}

export { HISTORY_LEN };
