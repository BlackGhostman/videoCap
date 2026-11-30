import React from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';
import { LauncherWindow } from './windows/LauncherWindow';
import { HudWindow } from './windows/HudWindow';
import { CountdownWindow } from './windows/CountdownWindow';
import { RegionSelectorWindow } from './windows/RegionSelectorWindow';
import { WebcamWindow } from './windows/WebcamWindow';
import { AnnotationWindow } from './windows/AnnotationWindow';

function AppRouter() {
  const hash = window.location.hash.replace(/^#\/?/, '').split('?')[0];

  switch (hash) {
    case 'hud':
      return <HudWindow />;
    case 'countdown':
      return <CountdownWindow />;
    case 'region':
      return <RegionSelectorWindow />;
    case 'webcam':
      return <WebcamWindow />;
    case 'annotations':
      return <AnnotationWindow />;
    case 'launcher':
    default:
      return <LauncherWindow />;
  }
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <AppRouter />
  </React.StrictMode>
);
