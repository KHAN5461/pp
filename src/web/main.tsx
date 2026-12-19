import './chromeShim';
import '../popup/popup.css';
import React from 'react';
import { createRoot } from 'react-dom/client';
import { DemoSandbox } from './DemoSandbox';
import '../content/index';
import '../page-bridge';

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <DemoSandbox />
  </React.StrictMode>
);
