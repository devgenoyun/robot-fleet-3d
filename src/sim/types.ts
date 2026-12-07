// 시뮬레이터와 클라이언트가 함께 쓰는 메시지 형식.
// 실제 로봇이라면 이 자리에 로봇 컨트롤러가 내보내는 상태 스트림이 온다.

export type RobotStatus = "idle" | "working" | "charging" | "warning" | "fault";

/** 관절 6개(라디안). 순서: 베이스 회전, 어깨, 팔꿈치, 손목 회전, 손목 꺾기, 엔드 회전 */
export type Joints = [number, number, number, number, number, number];

export interface RobotState {
  id: string;
  name: string;
  status: RobotStatus;
  /** 0 ~ 100 */
  battery: number;
  task: string;
  /** 바닥 좌표(m) */
  x: number;
  z: number;
  /** 진행 방향(라디안) */
  heading: number;
  joints: Joints;
}

export type EventLevel = "info" | "warn" | "error";

export interface FleetEvent {
  t: number;
  robotId: string;
  level: EventLevel;
  message: string;
}

/** 한 틱(20ms)마다 오는 프레임. 통신이 끊긴 로봇은 프레임에서 빠진다. */
export interface FleetFrame {
  t: number;
  robots: RobotState[];
  events: FleetEvent[];
}
