import { LEVEL_COLOR, STATUS_COLOR, STATUS_LABEL, useFleet } from "../store/fleetStore.ts";

export function FleetList() {
  const robots = useFleet((s) => s.robots);
  const selectedId = useFleet((s) => s.selectedId);
  const select = useFleet((s) => s.select);
  const counts = robots.reduce<Record<string, number>>((acc, r) => {
    acc[r.status] = (acc[r.status] ?? 0) + 1;
    return acc;
  }, {});

  return (
    <section className="panel fleet">
      <header>
        <h2>로봇 {robots.length}대</h2>
        <span className="muted">
          작업 {counts.working ?? 0} · 이상 {(counts.fault ?? 0) + (counts.warning ?? 0) + (counts.offline ?? 0)}
        </span>
      </header>
      <ul>
        {robots.map((r) => (
          <li key={r.id}>
            <button className={r.id === selectedId ? "row selected" : "row"} onClick={() => select(r.id)}>
              <span className="dot" style={{ background: STATUS_COLOR[r.status] }} />
              <span className="id">{r.id}</span>
              <span className="status" style={{ color: STATUS_COLOR[r.status] }}>
                {STATUS_LABEL[r.status]}
              </span>
              <span className="task">{r.status === "offline" ? "마지막 상태 유지" : r.task}</span>
              <Battery value={r.battery} dim={r.status === "offline"} />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Battery({ value, dim }: { value: number; dim: boolean }) {
  const color = value < 20 ? "#ef4444" : value < 40 ? "#f59e0b" : "#22c55e";
  return (
    <span className="battery" style={{ opacity: dim ? 0.4 : 1 }} title={`배터리 ${Math.round(value)}%`}>
      <span style={{ width: `${value}%`, background: color }} />
      <em>{Math.round(value)}%</em>
    </span>
  );
}

export function AlertLog() {
  const alerts = useFleet((s) => s.alerts);
  const select = useFleet((s) => s.select);
  return (
    <section className="panel alerts">
      <header>
        <h2>이벤트</h2>
        <span className="muted">최근 {alerts.length}건</span>
      </header>
      <ul>
        {alerts.length === 0 && <li className="muted">아직 이벤트가 없습니다</li>}
        {alerts.map((a) => (
          <li key={a.key}>
            <button className="alert" onClick={() => select(a.robotId)}>
              <span className="time">{formatSimTime(a.t)}</span>
              <span className="id" style={{ color: LEVEL_COLOR[a.level] }}>
                {a.robotId}
              </span>
              <span>{a.message}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function formatSimTime(ms: number) {
  const s = Math.floor(ms / 1000);
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

export function TopBar({ onOutage, source }: { onOutage(): void; source: string }) {
  const link = useFleet((s) => s.link);
  const detail = useFleet((s) => s.linkDetail);
  const fps = useFleet((s) => s.fps);
  const label = link === "open" ? "연결됨" : link === "connecting" ? "연결 중" : "재연결 중";
  return (
    <header className="topbar">
      <h1>Robot Fleet 3D Monitor</h1>
      <span className={`link ${link}`}>● {label}</span>
      <span className="muted">
        {source} · {detail} · 수신 {Math.round(fps)} fps
      </span>
      <button className="ghost" onClick={onOutage} title="3초 동안 데이터 수신을 끊어 단절 판정과 복구를 확인">
        네트워크 3초 끊기
      </button>
    </header>
  );
}
