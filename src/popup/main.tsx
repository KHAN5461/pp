import React from 'react';
import { createRoot } from 'react-dom/client';
import './popup.css';
import { Popup } from './Popup';

class PopupErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; message: string }
> {
  state = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error?.message || 'Popup failed to render.' };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          role="alert"
          className="flex w-[320px] flex-col gap-2 bg-[#141518] p-4 font-sans text-[12px] text-[#ECEDF0]"
        >
          <p className="font-semibold">Morph popup encountered an error</p>
          <p className="text-[11px] text-[#969EAF]">{this.state.message}</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-1 inline-flex w-fit items-center rounded-lg bg-[#2563EB] px-3 py-1.5 text-[11px] font-medium text-white"
          >
            Reload Popup
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

const rootEl = document.getElementById('root');
if (rootEl) {
  createRoot(rootEl).render(
    <React.StrictMode>
      <PopupErrorBoundary>
        <Popup />
      </PopupErrorBoundary>
    </React.StrictMode>
  );
}
