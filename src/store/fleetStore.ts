import { create } from "zustand";
import type { EventLevel, FleetEvent, RobotStatus } from "../sim/types.ts";
import type { LinkState } from "../transport/index.ts";
import { isStale, live } from "./live.ts";

// 화면 목록 · 경고 로그용 저빈도 상태. 50Hz 프레임을 그대로 넣지 않고 4Hz 로 요약한다.

export type DisplayStatus = RobotStatus | "offline";

export interface RobotSummary {
  id: string;
  name: string;
  status: DisplayStatus;
  battery: number;
  task: string;
}

export interface Alert extends FleetEvent {
  key: number;
}

interface FleetStore {
  robots: RobotSummary[];
  selectedId: string | null;
  alerts: Alert[];
  link: LinkState;
  linkDetail: string;
  fps: number;
  select(id: string | null): void;
  setLink(state: LinkState, detail?: string): void;
  pushEvents(events: FleetEvent[]): void;
  /** live 데이터를 요약해 목록을 갱신하고, 통신 단절 · 복구를 판정한다 */
  summarize(now: number): void;
}

const MAX_ALERTS = 60;
let alertKey = 0;
const offline = new Set<string>();
let lastCount = 0;
let lastAt = 0;

export const useFleet = create<FleetStore>((set, get) => ({
  robots: [],
  selectedId: null,
  alerts: [],
  link: "connecting",
  linkDetail: "",
  fps: 0,

  select: (id) => set({ selectedId: id }),

  setLink: (state, detail = "") => set({ link: state, linkDetail: detail }),

  pushEvents: (events) => {
    if (events.length === 0) return;
    const next = events.map((e) => ({ ...e, key: ++alertKey }));
    set({ alerts: [...next.reverse(), ...get().alerts].slice(0, MAX_ALERTS) });
  },

  summarize: (now) => {
    const generated: FleetEvent[] = [];
    const robots: RobotSummary[] = [];
    for (const [id, r] of live.latest) {
      const stale = isStale(id, now);
      // 로봇은 자기가 끊겼다고 알릴 수 없다 → 침묵(프레임 부재)으로 클라이언트가 판정
      if (stale && !offline.has(id)) {
        offline.add(id);
        generated.push({ t: live.simTime, robotId: id, level: "error", message: "통신 단절 — 응답 없음" });
      } else if (!stale && offline.has(id)) {
        offline.delete(id);
        generated.push({ t: live.simTime, robotId: id, level: "info", message: "통신 복구 — 수신 재개" });
      }
      robots.push({ id, name: r.name, status: stale ? "offline" : r.status, battery: r.battery, task: r.task });
    }
    robots.sort((a, b) => a.id.localeCompare(b.id));

    const elapsed = now - lastAt;
    const fps = elapsed > 0 ? ((live.frameCount - lastCount) * 1000) / elapsed : 0;
    lastCount = live.frameCount;
    lastAt = now;

    set({ robots, fps, selectedId: get().selectedId ?? robots[0]?.id ?? null });
    get().pushEvents(generated);
  },
}));

export const STATUS_LABEL: Record<DisplayStatus, string> = {
  idle: "대기",
  working: "작업 중",
  charging: "충전 중",
  warning: "경고",
  fault: "고장",
  offline: "통신 단절",
};

export const STATUS_COLOR: Record<DisplayStatus, string> = {
  idle: "#94a3b8",
  working: "#22c55e",
  charging: "#38bdf8",
  warning: "#f59e0b",
  fault: "#ef4444",
  offline: "#475569",
};

export const LEVEL_COLOR: Record<EventLevel, string> = {
  info: "#94a3b8",
  warn: "#f59e0b",
  error: "#ef4444",
};
