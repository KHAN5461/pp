import type { ComputedBox, ExtensionMessage } from '../../types/editor';

function nextFrame(): Promise<void> {
  return new Promise((resolve) => requestAnimationFrame(() => resolve()));
}

export async function cropDataUrl(dataUrl: string, rect: ComputedBox['rect'], pad = 12): Promise<string | null> {
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = dataUrl;
    });
    const dpr = window.devicePixelRatio || 1;
    const sx = Math.max(0, (rect.left - pad) * dpr);
    const sy = Math.max(0, (rect.top - pad) * dpr);
    const sw = Math.min(img.width - sx, (rect.width + pad * 2) * dpr);
    const sh = Math.min(img.height - sy, (rect.height + pad * 2) * dpr);
    if (sw <= 2 || sh <= 2) return null;

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    const scale = Math.min(1, 480 / Math.max(sw, sh));
    canvas.width = Math.max(1, Math.round(sw * scale));
    canvas.height = Math.max(1, Math.round(sh * scale));
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.75);
  } catch {
    return null;
  }
}

export async function captureHudFreeTab(options?: { hideOverrides?: boolean }): Promise<{
  dataUrl: string | null;
  error?: string;
}> {
  if (!chrome.runtime?.id) {
    return { dataUrl: null, error: 'Extension runtime unavailable' };
  }

  const host = document.getElementById('visual-react-editor-root');
  const overrideStyle = document.getElementById('vre-live-overrides') as HTMLStyleElement | null;
  const prevVis = host?.style.visibility ?? '';
  const prevDisabled = overrideStyle?.disabled ?? false;

  try {
    if (host) host.style.visibility = 'hidden';
    if (options?.hideOverrides && overrideStyle) overrideStyle.disabled = true;
    await nextFrame();
    await nextFrame();

    const res = await new Promise<{ ok?: boolean; dataUrl?: string; error?: string }>((resolve) => {
      let settled = false;
      const timer = window.setTimeout(() => {
        if (!settled) {
          settled = true;
          resolve({ ok: false, error: 'Tab capture timed out' });
        }
      }, 1500);
      try {
        chrome.runtime.sendMessage({ type: 'CAPTURE_TAB' } satisfies ExtensionMessage, (r) => {
          if (settled) return;
          settled = true;
          window.clearTimeout(timer);
          if (chrome.runtime.lastError) {
            resolve({ ok: false, error: chrome.runtime.lastError.message || 'Runtime error' });
            return;
          }
          resolve(r || { ok: false, error: 'No response from background' });
        });
      } catch {
        if (!settled) {
          settled = true;
          window.clearTimeout(timer);
          resolve({ ok: false, error: 'Extension context invalidated' });
        }
      }
    });

    if (!res.ok || !res.dataUrl) {
      return { dataUrl: null, error: res.error || 'Tab capture failed (tab may be unfocused)' };
    }
    return { dataUrl: res.dataUrl };
  } finally {
    if (host) host.style.visibility = prevVis;
    if (options?.hideOverrides && overrideStyle) overrideStyle.disabled = prevDisabled;
  }
}

export async function captureCleanElementSnapshot(
  rect: ComputedBox['rect'],
  options?: { hideOverrides?: boolean }
): Promise<{ dataUrl: string | null; error?: string }> {
  const tab = await captureHudFreeTab(options);
  if (!tab.dataUrl) return tab;
  const cropped = await cropDataUrl(tab.dataUrl, rect);
  if (!cropped) return { dataUrl: null, error: 'Element bounds outside viewport' };
  return { dataUrl: cropped };
}
