import { WebSocketServer } from "ws";
import { FleetSimulator, SIM_TICK_MS } from "../src/sim/simulator.ts";

// 실제 로봇 게이트웨이 자리를 대신하는 WebSocket 서버.
// 실행: npm run dev:server  →  브라우저에서 ?ws=ws://localhost:8787

const PORT = Number(process.env.PORT ?? 8787);
const sim = new FleetSimulator();
const wss = new WebSocketServer({ port: PORT });

setInterval(() => {
  const payload = JSON.stringify(sim.step());
  for (const client of wss.clients) {
    // 느린 클라이언트에 버퍼가 쌓이면 그 프레임은 버린다(최신 상태만 의미가 있다)
    if (client.readyState === client.OPEN && client.bufferedAmount < 256 * 1024) {
      client.send(payload);
    }
  }
}, SIM_TICK_MS);

wss.on("connection", (socket, req) => {
  console.log(`[sim] client connected ${req.socket.remoteAddress ?? ""} (total ${wss.clients.size})`);
  socket.on("close", () => console.log(`[sim] client left (total ${wss.clients.size})`));
});

console.log(`[sim] fleet stream on ws://localhost:${PORT} (${1000 / SIM_TICK_MS} Hz)`);
