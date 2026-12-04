import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';
import { initPersistentState } from './services/persistentState';

const root = createRoot(document.getElementById('root')!);

async function bootstrap() {
  if (!window.electronAPI?.isElectron) {
    // All market data flows through the Electron main process; a plain browser can't run the app.
    root.render(
      <div style={{ padding: 32, fontFamily: 'sans-serif', lineHeight: 1.6 }}>
        <h2>MultiChartViewer는 데스크톱(Electron) 앱입니다</h2>
        <p>
          <code>npm run dev:electron</code>으로 실행하거나 릴리즈의 포터블 실행 파일을 사용해 주세요.
        </p>
      </div>
    );
    return;
  }

  await initPersistentState();
  root.render(
    <StrictMode>
      <App />
    </StrictMode>
  );
}

void bootstrap();
