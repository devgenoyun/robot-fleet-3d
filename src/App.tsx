import { useEffect, useRef } from "react";
import { JointChart } from "./components/JointChart.tsx";
import { AlertLog, FleetList, TopBar } from "./components/Panels.tsx";
import { Scene } from "./components/Scene.tsx";
import { SceneBoundary } from "./components/SceneBoundary.tsx";
import { useFleet } from "./store/fleetStore.ts";
import { ingest } from "./store/live.ts";
import { createTransport, type Transport } from "./transport/index.ts";

const SUMMARY_INTERVAL_MS = 250;
const SOURCE = new URLSearchParams(location.search).has("ws") ? "WebSocket" : "Web Worker";

export default function App() {
  const transport = useRef<Transport | null>(null);

  useEffect(() => {
    const { setLink, pushEvents, summarize } = useFleet.getState();
    const t = createTransport({
      onFrame: (frame) => {
        ingest(frame, performance.now());
        pushEvents(frame.events);
      },
      onLink: setLink,
    });
    transport.current = t;

    // 목록 · 단절 판정은 4Hz 로만 React 에 반영
    const timer = window.setInterval(() => summarize(performance.now()), SUMMARY_INTERVAL_MS);
    return () => {
      window.clearInterval(timer);
      t.close();
    };
  }, []);

  return (
    <div className="app">
      <TopBar source={SOURCE} onOutage={() => transport.current?.simulateOutage(3000)} />
      <aside className="left">
        <FleetList />
      </aside>
      <main className="stage">
        <SceneBoundary>
          <Scene />
        </SceneBoundary>
      </main>
      <aside className="right">
        <JointChart />
        <AlertLog />
      </aside>
    </div>
  );
}
