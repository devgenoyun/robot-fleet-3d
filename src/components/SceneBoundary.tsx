import { Component, type ReactNode } from "react";

// WebGL 을 못 만드는 환경(GPU 꺼진 원격 · 오래된 기기)에서 3D 하나 때문에 관제 화면 전체가 내려가지 않게 한다.
// 목록 · 그래프 · 이벤트는 3D 와 독립적으로 계속 동작한다.

interface State {
  error: Error | null;
}

export class SceneBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error) {
    console.warn("[scene] 3D 화면을 띄우지 못했습니다:", error.message);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="scene-fallback" role="status">
        <strong>3D 화면을 표시할 수 없습니다</strong>
        <span>이 환경에서 WebGL 을 쓸 수 없습니다. 목록 · 그래프 · 이벤트는 계속 갱신됩니다.</span>
        <button className="ghost" onClick={() => this.setState({ error: null })}>
          다시 시도
        </button>
      </div>
    );
  }
}
