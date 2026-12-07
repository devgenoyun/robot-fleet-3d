import assert from "node:assert/strict";
import { test } from "node:test";
import { FleetSimulator } from "./simulator.ts";

const run = (sim: FleetSimulator, ticks: number) => {
  let last = sim.step();
  for (let i = 1; i < ticks; i++) last = sim.step();
  return last;
};

test("같은 시드면 같은 시나리오가 나온다", () => {
  const a = run(new FleetSimulator({ seed: 42 }), 500);
  const b = run(new FleetSimulator({ seed: 42 }), 500);
  assert.deepEqual(a, b);
});

test("프레임은 20ms 간격이다", () => {
  const sim = new FleetSimulator();
  assert.equal(sim.step().t, 20);
  assert.equal(sim.step().t, 40);
});

test("통신이 끊긴 로봇은 프레임에서 빠지고, 복구되면 다시 실린다", () => {
  const sim = new FleetSimulator({ robots: 1, seed: 1, faultRate: 0, linkDropRate: 50 });
  let dropped = false;
  let recovered = false;
  for (let i = 0; i < 1000 && !recovered; i++) {
    const f = sim.step();
    if (f.robots.length === 0) dropped = true;
    if (dropped && f.robots.length === 1) recovered = true;
  }
  assert.ok(dropped, "단절이 한 번은 일어나야 한다");
  assert.ok(recovered, "복구되면 프레임에 다시 실려야 한다");
});

test("고장 중에는 팔이 멈춘다", () => {
  const sim = new FleetSimulator({ robots: 1, seed: 3, faultRate: 1000, linkDropRate: 0 });
  let before: number[] | undefined;
  for (let i = 0; i < 200; i++) {
    const r = sim.step().robots[0];
    if (r.status === "fault") {
      if (before) {
        assert.deepEqual(r.joints, before);
        return;
      }
      before = [...r.joints];
    }
  }
  assert.fail("고장 상태가 두 프레임 이상 이어져야 한다");
});

test("배터리가 낮으면 충전소로 가서 충전한다", () => {
  const sim = new FleetSimulator({ robots: 1, seed: 5, faultRate: 0, linkDropRate: 0 });
  const seen = new Set<string>();
  for (let i = 0; i < 60_000; i++) {
    const r = sim.step().robots[0];
    seen.add(r.status);
    if (seen.has("charging")) break;
  }
  assert.ok(seen.has("charging"));
});
