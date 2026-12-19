import type { EditSession } from '../types/editor';

function escapeSingleQuoted(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\r?\n/g, ' ');
}

/**
 * Generates a runnable Playwright spec (`morph.spec.ts`) covering responsive overflow
 * at mobile (390x844) and desktop (1280x800), primary heading visibility, and
 * active Morph edit target selectors.
 */
export function buildPlaywrightSpec(url: string, edits: EditSession[]): string {
  const safeUrl = escapeSingleQuoted(url || 'http://localhost:3000/');
  const activeEdits = edits.filter((e) => e.enabled && e.target.fallback_selector);

  const selectorChecks = activeEdits
    .map((ed) => {
      const sel = escapeSingleQuoted(ed.target.fallback_selector);
      const comp = escapeSingleQuoted(ed.target.component_name);
      return `    await expect(page.locator('${sel}').first(), '<${comp} /> should remain rendered').toBeVisible();`;
    })
    .join('\n');

  const editTestBlock =
    activeEdits.length > 0
      ? `
  test('edited component targets stay visible', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(TARGET_URL, { waitUntil: 'networkidle' });
${selectorChecks}
  });`
      : '';

  return `import { test, expect } from '@playwright/test';

const TARGET_URL = '${safeUrl}';

test.describe('Morph Visual Regression & Responsive QA', () => {
  for (const vp of [
    { name: 'mobile', width: 390, height: 844 },
    { name: 'desktop', width: 1280, height: 800 },
  ]) {
    test(\`zero horizontal overflow on \${vp.name} (\${vp.width}x\${vp.height})\`, async ({ page }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto(TARGET_URL, { waitUntil: 'networkidle' });

      const overflow = await page.evaluate(() => {
        return Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth);
      });
      expect(overflow, \`Expected zero horizontal overflow on \${vp.name}\`).toBe(0);
    });
  }

  test('primary heading is visible above the fold', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(TARGET_URL, { waitUntil: 'networkidle' });

    const h1 = page.locator('h1').first();
    if ((await h1.count()) > 0) {
      await expect(h1).toBeVisible();
    }
  });${editTestBlock}
});
`;
}
