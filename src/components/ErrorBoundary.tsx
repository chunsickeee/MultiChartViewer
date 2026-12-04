import React from 'react';

interface ErrorBoundaryState {
  error: Error | null;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error) {
    console.error('[App ErrorBoundary]', error);
  }

  render() {
    if (this.state.error) {
      return (
        <div
          style={{
            height: '100vh',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 12,
            background: '#131722',
            color: '#d1d4dc',
            padding: 24,
            textAlign: 'center',
          }}
        >
          <div style={{ fontSize: 16, fontWeight: 700 }}>차트 렌더링 중 오류가 발생했습니다</div>
          <div
            style={{
              fontSize: 12,
              color: '#f23645',
              maxWidth: 560,
              wordBreak: 'break-word',
              background: '#1e222d',
              padding: '8px 12px',
              borderRadius: 6,
            }}
          >
            {this.state.error.message}
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              onClick={() => this.setState({ error: null })}
              style={{
                padding: '8px 16px',
                borderRadius: 6,
                background: '#2962ff',
                color: '#fff',
                fontWeight: 600,
                cursor: 'pointer',
                border: 'none',
              }}
            >
              차트 복구하기
            </button>
            <button
              onClick={() => {
                if (window.electronAPI?.windowControls?.reloadApp) {
                  void window.electronAPI.windowControls.reloadApp();
                } else {
                  window.location.reload();
                }
              }}
              style={{
                padding: '8px 16px',
                borderRadius: 6,
                background: '#2a2e39',
                color: '#d1d4dc',
                fontWeight: 600,
                cursor: 'pointer',
                border: '1px solid #363a45',
              }}
            >
              화면 새로고침 (F5)
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
