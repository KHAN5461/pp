import { describe, expect, it } from 'vitest';
import { getSmartExportConfig } from '../../content/components/SmartExportSplitButton';

describe('SmartExportSplitButton state resolver', () => {
  it('returns Push (N) and 4 IDE push flyout actions when IDE Plugin is online', () => {
    const config = getSmartExportConfig({
      ideBridgeConnected: true,
      ideName: 'Cursor',
      editCount: 5,
      directPatchCount: 3,
      aiPlanCount: 2,
    });

    expect(config.isOnline).toBe(true);
    expect(config.primaryLabel).toBe('Push (5)');
    expect(config.primaryActionId).toBe('smart-push');
    expect(config.flyoutItems).toEqual([
      {
        id: 'smart-push',
        label: 'Smart Push (3 direct · 2 AI)',
        isDefault: true,
      },
      { id: 'push-branch', label: 'Push to Branch (morph/ui-polish)' },
      { id: 'direct-patch', label: 'Direct Patch Only' },
      { id: 'send-agent-prompt', label: 'Send Full Prompt to Cursor Agent' },
      { id: 'review-diff', label: 'Review Diff & Export Modal' },
    ]);
  });

  it('returns Copy Prompt (N) and 4 clipboard/connect flyout actions when IDE Plugin is offline', () => {
    const config = getSmartExportConfig({
      ideBridgeConnected: false,
      ideName: 'Cursor',
      editCount: 4,
    });

    expect(config.isOnline).toBe(false);
    expect(config.primaryLabel).toBe('Copy Prompt (4)');
    expect(config.primaryActionId).toBe('copy-prompt');
    expect(config.flyoutItems).toEqual([
      { id: 'copy-prompt', label: 'Copy AI Prompt', isDefault: true },
      { id: 'copy-diff', label: 'Copy CSS / Tailwind Diff' },
      { id: 'copy-json', label: 'Copy JSON Patch' },
      { id: 'connect-ide', label: 'Connect IDE Plugin…' },
    ]);
  });

  it('omits (0) suffix when edit count is zero and switches cleanly offline ↔ online', () => {
    const offlineEmpty = getSmartExportConfig({
      ideBridgeConnected: false,
      editCount: 0,
    });
    expect(offlineEmpty.primaryLabel).toBe('Copy Prompt');
    expect(offlineEmpty.primaryActionId).toBe('copy-prompt');

    const onlineEmpty = getSmartExportConfig({
      ideBridgeConnected: true,
      ideName: 'VS Code',
      editCount: 0,
    });
    expect(onlineEmpty.primaryLabel).toBe('Push');
    expect(onlineEmpty.primaryActionId).toBe('smart-push');
    expect(onlineEmpty.flyoutItems[2].label).toBe('Send Full Prompt to VS Code Agent');
  });
});
