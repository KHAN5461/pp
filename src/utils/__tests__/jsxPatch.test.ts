import { describe, expect, it } from 'vitest';
import { createUnifiedDiff, patchJsxClassName } from '../../../mcp-server/jsx-patch.mjs';

describe('jsx-patch (apply_simple_patch v2)', () => {
  it('patches static double-quoted and single-quoted className strings', () => {
    const src = [
      'export function Card() {',
      '  return (',
      '    <div className="p-2 rounded-sm bg-white">',
      '      Hello',
      '    </div>',
      '  );',
      '}',
    ].join('\n');

    const res = patchJsxClassName(src, 3, ['p-6', 'rounded-xl'], ['p-2', 'rounded-sm'], 'src/Card.tsx');
    expect(res.ok).toBe(true);
    expect(res.strategy).toBe('static-string');
    expect(res.content).toContain('className="bg-white p-6 rounded-xl"');
    expect(res.diff).toContain('-    <div className="p-2 rounded-sm bg-white">');
    expect(res.diff).toContain('+    <div className="bg-white p-6 rounded-xl">');
  });

  it('patches multi-line cn()/clsx()/twMerge() wrapper calls while preserving indentation', () => {
    const src = [
      'export function Button({ active }: { active: boolean }) {',
      '  return (',
      '    <button',
      '      className={cn(',
      "        'inline-flex items-center px-2 py-1 text-xs',",
      "        active && 'bg-indigo-600 text-white'",
      '      )}',
      '    >',
      '      Save',
      '    </button>',
      '  );',
      '}',
    ].join('\n');

    const res = patchJsxClassName(src, 3, ['px-4', 'text-sm'], ['px-2', 'text-xs'], 'src/Button.tsx');
    expect(res.ok).toBe(true);
    expect(res.strategy).toBe('wrapper-literal');
    expect(res.content).toContain("'inline-flex items-center py-1 px-4 text-sm'");
    expect(res.content).toContain("active && 'bg-indigo-600 text-white'");
  });

  it('appends a new class literal inside cn() when no top-level static string exists', () => {
    const src = [
      'export function Badge({ cls }: { cls: string }) {',
      '  return <span className={twMerge(cls)}>New</span>;',
      '}',
    ].join('\n');

    const res = patchJsxClassName(src, 2, ['font-semibold', 'tracking-tight'], [], 'src/Badge.tsx');
    expect(res.ok).toBe(true);
    expect(res.strategy).toBe('wrapper-append');
    expect(res.content).toContain("className={twMerge(cls, 'font-semibold tracking-tight')}");
  });

  it('patches static segments of template literal className without breaking expressions', () => {
    const src = [
      'export function Pill({ selected }: { selected: boolean }) {',
      "  return <div className={`flex gap-1 ${selected ? 'bg-blue-500' : 'bg-zinc-800'} p-2`} />;",
      '}',
    ].join('\n');

    const res = patchJsxClassName(src, 2, ['gap-2', 'rounded-full'], ['gap-1'], 'src/Pill.tsx');
    expect(res.ok).toBe(true);
    expect(res.strategy).toBe('template-literal');
    expect(res.content).toContain("className={`flex gap-2 rounded-full ${selected ? 'bg-blue-500' : 'bg-zinc-800'} p-2`}");
  });

  it('injects className onto the target JSX opening tag when none exists', () => {
    const src = [
      'export function Section() {',
      '  return (',
      '    <section id="hero">',
      '      <h1>Title</h1>',
      '    </section>',
      '  );',
      '}',
    ].join('\n');

    const res = patchJsxClassName(src, 3, ['py-12', 'px-6'], [], 'src/Section.tsx');
    expect(res.ok).toBe(true);
    expect(res.strategy).toBe('injected');
    expect(res.content).toContain('<section className="py-12 px-6" id="hero">');
  });

  it('patches multi-line clsx() calls while keeping conditional object arguments intact', () => {
    const src = [
      'export function Panel({ open }: { open: boolean }) {',
      '  return (',
      '    <aside',
      '      className={clsx(',
      '        "flex flex-col gap-1 border p-2",',
      '        { "opacity-100": open, "opacity-0": !open }',
      '      )}',
      '    />',
      '  );',
      '}',
    ].join('\n');

    const res = patchJsxClassName(src, 3, ['gap-3', 'rounded-xl'], ['gap-1'], 'src/Panel.tsx');
    expect(res.ok).toBe(true);
    expect(res.strategy).toBe('wrapper-literal');
    expect(res.content).toContain('"flex flex-col border p-2 gap-3 rounded-xl"');
    expect(res.content).toContain('{ "opacity-100": open, "opacity-0": !open }');
  });

  it('generates unified diff preview and returns empty string when unchanged', () => {
    expect(createUnifiedDiff('a.tsx', 'same', 'same')).toBe('');
    const diff = createUnifiedDiff('src/Foo.tsx', 'line1\nold\nline3', 'line1\nnew\nline3');
    expect(diff).toContain('--- a/src/Foo.tsx');
    expect(diff).toContain('+++ b/src/Foo.tsx');
    expect(diff).toContain('-old');
    expect(diff).toContain('+new');
  });
});
