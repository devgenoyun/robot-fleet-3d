import { scaleLinear } from "d3-scale";
import { line } from "d3-shape";
import { useEffect, useRef } from "react";
import { useFleet } from "../store/fleetStore.ts";
import { HISTORY_LEN, HISTORY_SECONDS, live } from "../store/live.ts";

// 선택한 로봇의 관절 6개 각도를 최근 6초 동안 그린다.
// SVG 대신 canvas: 50Hz × 6선을 DOM 노드 없이 매 프레임 다시 그린다.
// d3 는 스케일과 선 생성기만 쓰고(context 렌더), 그리기 루프는 rAF.

const COLORS = ["#60a5fa", "#34d399", "#fbbf24", "#f472b6", "#a78bfa", "#f87171"];
const NAMES = ["J1 베이스", "J2 어깨", "J3 팔꿈치", "J4 손목 회전", "J5 손목", "J6 엔드"];

export function JointChart() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const selectedId = useFleet((s) => s.selectedId);

  useEffect(() => {
    const el = canvas.current;
    if (!el || !selectedId) return;
    const ctx = el.getContext("2d");
    if (!ctx) return;

    let raf = 0;
    const draw = () => {
      raf = requestAnimationFrame(draw);
      const dpr = window.devicePixelRatio || 1;
      const w = el.clientWidth;
      const h = el.clientHeight;
      if (el.width !== w * dpr || el.height !== h * dpr) {
        el.width = w * dpr;
        el.height = h * dpr;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      const hist = live.history.get(selectedId);
      if (!hist || hist.size < 2) return;

      const end = live.simTime;
      const x = scaleLinear().domain([end - HISTORY_SECONDS * 1000, end]).range([0, w]);
      const y = scaleLinear().domain([-Math.PI, Math.PI]).range([h - 4, 4]);

      // 0 기준선
      ctx.strokeStyle = "#1e293b";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, y(0));
      ctx.lineTo(w, y(0));
      ctx.stroke();

      const start = (hist.head - hist.size + HISTORY_LEN) % HISTORY_LEN;
      const indices = Array.from({ length: hist.size }, (_, i) => (start + i) % HISTORY_LEN);
      for (let j = 0; j < 6; j++) {
        const path = line<number>()
          .x((i) => x(hist.t[i]))
          .y((i) => y(hist.joints[i * 6 + j]))
          .context(ctx);
        ctx.beginPath();
        path(indices);
        ctx.strokeStyle = COLORS[j];
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [selectedId]);

  return (
    <section className="panel chart">
      <header>
        <h2>관절 각도 · 최근 {HISTORY_SECONDS}초</h2>
        <span className="muted">{selectedId ?? "-"}</span>
      </header>
      <canvas ref={canvas} />
      <ul className="legend">
        {NAMES.map((n, i) => (
          <li key={n}>
            <i style={{ background: COLORS[i] }} />
            {n}
          </li>
        ))}
      </ul>
    </section>
  );
}
