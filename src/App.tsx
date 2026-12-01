import { useState } from 'react';
import { AssetQaPanel } from './ui/AssetQaPanel';
import { MerchantDashboard } from './ui/MerchantDashboard';
import { TryOnStage } from './ui/TryOnStage';
import { WidgetTryOnView } from './ui/WidgetTryOnView';
import { parseWidgetEmbedParams } from './widget/widgetParams';

type WorkspaceView = 'try-on' | 'asset-qa' | 'merchant';

export function App() {
  const [embedParams] = useState(() =>
    parseWidgetEmbedParams(typeof window !== 'undefined' ? window.location.search : ''),
  );
  const [activeView, setActiveView] = useState<WorkspaceView>('try-on');

  if (embedParams.isWidgetEmbed) {
    return <WidgetTryOnView params={embedParams} />;
  }

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="brand-group">
          <span className="brand-kicker">Release 1–3 · AR Try-On, Asset QA &amp; SaaS Portal</span>
          <h1 className="brand-title">Jewelry AR Try-On</h1>
        </div>

        <nav className="view-nav" aria-label="Workspace views">
          <button
            type="button"
            className="btn btn-secondary btn-compact"
            aria-current={activeView === 'try-on' ? 'page' : undefined}
            onClick={() => {
              setActiveView('try-on');
            }}
          >
            Ring Try-On
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-compact"
            aria-current={activeView === 'asset-qa' ? 'page' : undefined}
            onClick={() => {
              setActiveView('asset-qa');
            }}
          >
            Asset QA
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-compact"
            aria-current={activeView === 'merchant' ? 'page' : undefined}
            onClick={() => {
              setActiveView('merchant');
            }}
          >
            Merchant Portal
          </button>
        </nav>

        <div className="privacy-pill">
          <span className="privacy-dot" aria-hidden="true" />
          <span>On-device camera · Zero video upload</span>
        </div>
      </header>

      <main className="main-content">
        {activeView === 'try-on' && <TryOnStage />}
        {activeView === 'asset-qa' && <AssetQaPanel />}
        {activeView === 'merchant' && <MerchantDashboard />}
      </main>

      <footer className="app-footer">
        <p>
          On-device MediaPipe hand tracking, Three.js GLB ring rendering (Draco/KTX2-ready), and
          local GLB asset validation.
        </p>
      </footer>
    </div>
  );
}

export default App;
