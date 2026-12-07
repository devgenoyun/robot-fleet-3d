import assert from "node:assert/strict";
import { test } from "node:test";
import type { FleetFrame, RobotState } from "../sim/types.ts";
import { useFleet } from "./fleetStore.ts";
import { ingest, STALE_MS } from "./live.ts";

const robot = (id: string): RobotState => ({
  id,
  name: id,
  status: "working",
  battery: 80,
  task: "test",
  x: 0,
  z: 0,
  heading: 0,
  joints: [0, 0, 0, 0, 0, 0],
});

const frame = (t: number, ids: string[]): FleetFrame => ({ t, robots: ids.map(robot), events: [] });

test("프레임이 끊기면 단절로 판정하고 경고를 남기며, 다시 오면 복구로 판정한다", () => {
  const { summarize } = useFleet.getState();

  ingest(frame(20, ["A", "B"]), 0);
  summarize(10);
  assert.deepEqual(
    useFleet.getState().robots.map((r) => r.status),
    ["working", "working"],
  );

  // B 만 계속 오고 A 는 침묵
  ingest(frame(40, ["B"]), STALE_MS);
  summarize(STALE_MS + 1);
  const afterSilence = useFleet.getState();
  assert.equal(afterSilence.robots.find((r) => r.id === "A")?.status, "offline");
  assert.equal(afterSilence.robots.find((r) => r.id === "B")?.status, "working");
  assert.equal(afterSilence.alerts[0]?.message, "통신 단절 — 응답 없음");

  // 같은 단절로 경고를 두 번 내지 않는다
  summarize(STALE_MS + 300);
  assert.equal(useFleet.getState().alerts.filter((a) => a.robotId === "A").length, 1);

  // A 복귀
  ingest(frame(60, ["A", "B"]), STALE_MS + 400);
  summarize(STALE_MS + 410);
  const afterReturn = useFleet.getState();
  assert.equal(afterReturn.robots.find((r) => r.id === "A")?.status, "working");
  assert.equal(afterReturn.alerts[0]?.message, "통신 복구 — 수신 재개");
});

test("서버 재시작으로 시각이 되돌아가면 관절 이력을 비운다", async () => {
  const { live } = await import("./live.ts");
  ingest(frame(10_000, ["C"]), 0);
  assert.ok((live.history.get("C")?.size ?? 0) > 0);
  ingest(frame(20, ["C"]), 1);
  assert.equal(live.history.get("C")?.size, 1);
});
