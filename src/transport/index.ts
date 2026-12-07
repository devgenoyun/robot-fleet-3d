import type { FleetFrame } from "../sim/types.ts";

export type LinkState = "connecting" | "open" | "reconnecting";

export interface Transport {
  readonly kind: "worker" | "websocket";
  /** 시연용: 일정 시간 수신을 끊는다 */
  simulateOutage(ms: number): void;
  close(): void;
}

interface Handlers {
  onFrame(frame: FleetFrame): void;
  onLink(state: LinkState, detail?: string): void;
}

/**
 * ?ws=ws://host:port 가 있으면 WebSocket 서버에, 없으면 브라우저 안 Web Worker 시뮬레이터에 붙는다.
 * 두 경로의 메시지 형식은 같아서 화면 코드는 출처를 모른다.
 */
export function createTransport(h: Handlers): Transport {
  const wsUrl = new URLSearchParams(location.search).get("ws");
  return wsUrl ? websocketTransport(wsUrl, h) : workerTransport(h);
}

function workerTransport(h: Handlers): Transport {
  const worker = new Worker(new URL("../sim/sim.worker.ts", import.meta.url), { type: "module" });
  worker.onmessage = (e: MessageEvent<FleetFrame>) => h.onFrame(e.data);
  h.onLink("open", "브라우저 내장 시뮬레이터");
  return {
    kind: "worker",
    simulateOutage: (ms) => worker.postMessage({ type: "pause", ms }),
    close: () => worker.terminate(),
  };
}

function websocketTransport(url: string, h: Handlers): Transport {
  let socket: WebSocket | undefined;
  let attempt = 0;
  let closed = false;
  let timer: number | undefined;
  let mutedUntil = 0;

  const connect = () => {
    h.onLink(attempt === 0 ? "connecting" : "reconnecting", url);
    socket = new WebSocket(url);
    socket.onopen = () => {
      attempt = 0;
      h.onLink("open", url);
    };
    socket.onmessage = (e) => {
      if (performance.now() < mutedUntil) return;
      h.onFrame(JSON.parse(e.data as string) as FleetFrame);
    };
    socket.onclose = () => {
      if (closed) return;
      // 지수 백오프(최대 8초). 서버가 살아나면 다시 붙는다.
      const delay = Math.min(8000, 500 * 2 ** attempt++);
      h.onLink("reconnecting", `${Math.round(delay / 100) / 10}초 뒤 재시도`);
      timer = window.setTimeout(connect, delay);
    };
  };
  connect();

  return {
    kind: "websocket",
    simulateOutage: (ms) => {
      mutedUntil = performance.now() + ms;
    },
    close: () => {
      closed = true;
      window.clearTimeout(timer);
      socket?.close();
    },
  };
}
