import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/tajawal/400.css';
import '@fontsource/tajawal/500.css';
import '@fontsource/tajawal/700.css';
import '@fontsource/tajawal/800.css';
import './styles.css';
import App from './App';

interface Hot { ready?: (fn: (d: Record<string, unknown>) => void) => void; data?: Record<string, unknown>; snapshot?: (fn: () => unknown) => void }
const hot = (window as unknown as { claude?: { hot?: Hot } }).claude?.hot;

function start(data: Record<string, unknown> = {}) {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App hotData={data} />
    </StrictMode>,
  );
}
if (hot?.ready) hot.ready(start);
else start(hot?.data ?? {});
