import type { FleetEvent, FleetFrame, Joints, RobotState, RobotStatus } from "./types.ts";

// 가짜 로봇 플릿. 실제 하드웨어 없이 관제 화면을 개발 · 시연하기 위한 것이다.
// 같은 시드면 같은 시나리오가 나온다(재현 가능한 데모 · 테스트).

const TICK_MS = 20;
const REST_POSE: Joints = [0, -0.6, 1.2, 0, 0.6, 0];
export const CHARGER = { x: -9, z: -5 };
const CHARGER_SLOT_GAP = 1.3;
const LOW_BATTERY = 20;
const FULL_BATTERY = 95;

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface SimRobot extends RobotState {
  route: { x: number; z: number }[];
  routeIndex: number;
  phase: number;
  /** 고장 · 경고가 풀리는 시각(ms) */
  statusUntil: number;
  /** 통신 단절이 풀리는 시각(ms). 0 이면 연결됨 */
  linkDownUntil: number;
  prevStatus: RobotStatus;
}

const TASKS = ["부품 피킹", "조립 보조", "검사 이송", "적재"];

export interface SimulatorOptions {
  robots?: number;
  seed?: number;
  /** 초당 고장 확률(로봇당) */
  faultRate?: number;
  /** 초당 통신 단절 확률(로봇당) */
  linkDropRate?: number;
}

export class FleetSimulator {
  private t = 0;
  private rand: () => number;
  private robots: SimRobot[];
  private faultRate: number;
  private linkDropRate: number;

  constructor(opts: SimulatorOptions = {}) {
    const count = opts.robots ?? 6;
    this.rand = mulberry32(opts.seed ?? 7);
    this.faultRate = opts.faultRate ?? 1 / 90;
    this.linkDropRate = opts.linkDropRate ?? 1 / 120;
    this.robots = Array.from({ length: count }, (_, i) => this.createRobot(i, count));
  }

  private createRobot(i: number, count: number): SimRobot {
    const lane = (i / Math.max(1, count - 1)) * 8 - 4;
    const route = [
      { x: -6, z: lane },
      { x: 6, z: lane },
      { x: 6, z: lane + 1.2 },
      { x: -6, z: lane + 1.2 },
    ];
    return {
      id: `R${String(i + 1).padStart(2, "0")}`,
      name: `Mobile Arm ${i + 1}`,
      status: "working",
      prevStatus: "working",
      battery: 40 + this.rand() * 60,
      task: TASKS[i % TASKS.length],
      x: route[0].x,
      z: route[0].z,
      heading: 0,
      joints: [...REST_POSE],
      route,
      routeIndex: 1,
      phase: this.rand() * Math.PI * 2,
      statusUntil: 0,
      linkDownUntil: 0,
    };
  }

  /** 20ms 만큼 시뮬레이션을 진행하고 프레임을 돌려준다. */
  step(): FleetFrame {
    this.t += TICK_MS;
    const dt = TICK_MS / 1000;
    const events: FleetEvent[] = [];
    const emit = (r: SimRobot, level: FleetEvent["level"], message: string) =>
      events.push({ t: this.t, robotId: r.id, level, message });

    for (const r of this.robots) {
      this.updateStatus(r, dt, emit);
      this.updateMotion(r, dt);
      this.updateLink(r, dt);
    }

    return {
      t: this.t,
      robots: this.robots.filter((r) => r.linkDownUntil === 0).map(toPublic),
      events,
    };
  }

  private updateStatus(
    r: SimRobot,
    dt: number,
    emit: (r: SimRobot, level: FleetEvent["level"], message: string) => void,
  ) {
    // 고장 · 경고 해제
    if ((r.status === "fault" || r.status === "warning") && this.t >= r.statusUntil) {
      emit(r, "info", r.status === "fault" ? "고장 해제 — 작업 재개" : "경고 해제");
      r.status = r.prevStatus === "charging" ? "charging" : "working";
    }

    // 새 고장 · 경고
    if (r.status === "working" && this.rand() < this.faultRate * dt) {
      const isFault = this.rand() < 0.4;
      r.prevStatus = r.status;
      r.status = isFault ? "fault" : "warning";
      r.statusUntil = this.t + (isFault ? 6000 : 4000) + this.rand() * 3000;
      emit(r, isFault ? "error" : "warn", isFault ? "관절 과부하로 정지" : "경로상 장애물 감지 — 감속");
    }

    // 배터리
    if (r.status === "charging") {
      r.battery = Math.min(100, r.battery + 6 * dt);
      if (r.battery >= FULL_BATTERY) {
        r.status = "working";
        r.task = TASKS[Math.floor(this.rand() * TASKS.length)];
        emit(r, "info", `충전 완료 — ${r.task} 재개`);
      }
    } else if (r.status !== "fault") {
      r.battery = Math.max(0, r.battery - (r.status === "working" ? 0.9 : 0.2) * dt);
      if (r.battery < LOW_BATTERY && r.status === "working") {
        r.status = "idle";
        r.task = "충전소 이동";
        emit(r, "warn", `배터리 ${Math.round(r.battery)}% — 충전소로 이동`);
      }
    }
  }

  private updateMotion(r: SimRobot, dt: number) {
    const goingToCharger = r.task === "충전소 이동";
    const moving = r.status === "working" || r.status === "warning" || goingToCharger;

    if (moving) {
      const target = goingToCharger ? chargerSlot(r) : r.route[r.routeIndex];
      const dx = target.x - r.x;
      const dz = target.z - r.z;
      const dist = Math.hypot(dx, dz);
      const speed = (r.status === "warning" ? 0.4 : 1.2) * dt;
      if (dist <= speed) {
        r.x = target.x;
        r.z = target.z;
        if (goingToCharger) {
          r.status = "charging";
          r.task = "충전 중";
        } else {
          r.routeIndex = (r.routeIndex + 1) % r.route.length;
        }
      } else {
        r.x += (dx / dist) * speed;
        r.z += (dz / dist) * speed;
        r.heading = Math.atan2(dx, dz);
      }
    }

    // 팔: 작업 중엔 피킹 동작, 그 외엔 휴지 자세로 천천히 복귀
    const target: Joints =
      r.status === "working"
        ? armMotion(this.t / 1000 + r.phase)
        : REST_POSE;
    const follow = r.status === "fault" ? 0 : Math.min(1, 4 * dt);
    for (let j = 0; j < 6; j++) {
      r.joints[j] += (target[j] - r.joints[j]) * follow;
    }
  }

  private updateLink(r: SimRobot, dt: number) {
    if (r.linkDownUntil !== 0) {
      if (this.t >= r.linkDownUntil) {
        // 단절 · 복구 모두 로봇이 알리지 않는다 — 클라이언트가 프레임 유무(침묵)로 판정한다.
        r.linkDownUntil = 0;
      }
      return;
    }
    if (this.rand() < this.linkDropRate * dt) {
      r.linkDownUntil = this.t + 3000 + this.rand() * 4000;
    }
  }
}

/** 충전소 자리를 로봇마다 나눠 겹치지 않게 한다 */
function chargerSlot(r: SimRobot) {
  const index = Number(r.id.slice(1)) - 1;
  return { x: CHARGER.x, z: CHARGER.z + index * CHARGER_SLOT_GAP };
}

function armMotion(s: number): Joints {
  return [
    Math.sin(s * 0.7) * 1.2,
    -0.6 + Math.sin(s * 1.3) * 0.35,
    1.2 + Math.sin(s * 1.3 + 0.8) * 0.4,
    Math.sin(s * 2.1) * 0.8,
    0.6 + Math.sin(s * 1.7) * 0.5,
    Math.sin(s * 3.0) * 1.5,
  ];
}

function toPublic(r: SimRobot): RobotState {
  return {
    id: r.id,
    name: r.name,
    status: r.status,
    battery: r.battery,
    task: r.task,
    x: r.x,
    z: r.z,
    heading: r.heading,
    joints: [...r.joints] as Joints,
  };
}

export const SIM_TICK_MS = TICK_MS;
