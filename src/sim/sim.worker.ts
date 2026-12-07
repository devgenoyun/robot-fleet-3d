/// <reference lib="webworker" />
import { FleetSimulator, SIM_TICK_MS } from "./simulator.ts";

// 서버 없이 데모가 돌도록 브라우저 Web Worker 안에서 시뮬레이터를 돌린다.
// 메인 스레드가 바빠도 틱이 밀리지 않고, 메시지 형식은 WebSocket 서버와 같다.

const sim = new FleetSimulator();
let pausedUntil = 0;

self.onmessage = (e: MessageEvent<{ type: "pause"; ms: number }>) => {
  if (e.data.type === "pause") pausedUntil = performance.now() + e.data.ms;
};

setInterval(() => {
  const frame = sim.step();
  // 「네트워크 끊김」 시연: 시뮬레이터는 계속 돌지만 프레임을 보내지 않는다
  if (performance.now() < pausedUntil) return;
  self.postMessage(frame);
}, SIM_TICK_MS);
