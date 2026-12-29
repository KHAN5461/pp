import { useCallback, type MutableRefObject } from 'react';
import type { FiberNodeInfo } from '../../types/editor';
import { safeQueryVreElement } from '../../core/dom/domHelpers';

function isVisibleInspectableEl(el: Element): el is HTMLElement {
  if (!(el instanceof HTMLElement)) return false;
  if (el.id === 'visual-react-editor-root' || el.closest('#visual-react-editor-root')) return false;
  if (el.closest('[data-morph-ignore="true"]')) return false;
  const tag = el.tagName.toLowerCase();
  if (
    tag === 'script' ||
    tag === 'style' ||
    tag === 'link' ||
    tag === 'meta' ||
    tag === 'noscript'
  ) {
    return false;
  }
  const cs = window.getComputedStyle(el);
  if (cs.display === 'none' || cs.visibility === 'hidden') return false;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0;
}

interface UseTreeNavigationOptions {
  selectedNodeRef: MutableRefObject<FiberNodeInfo | null>;
  ensureElementVreId: (el: HTMLElement) => string;
  handleSelectVreId: (vreId: string) => void;
}

export function useTreeNavigation({
  selectedNodeRef,
  ensureElementVreId,
  handleSelectVreId,
}: UseTreeNavigationOptions) {
  const handleSelectChild = useCallback(() => {
    const node = selectedNodeRef.current;
    if (!node) return;
    const el = safeQueryVreElement(node.vreId);
    if (!el) return;
    const child = Array.from(el.children).find(isVisibleInspectableEl);
    if (!child) return;
    const vreId = ensureElementVreId(child);
    handleSelectVreId(vreId);
  }, [ensureElementVreId, handleSelectVreId, selectedNodeRef]);

  const handleSelectParent = useCallback(() => {
    const node = selectedNodeRef.current;
    if (!node) return;
    const el = safeQueryVreElement(node.vreId);
    const parent = el?.parentElement;
    if (!parent || parent === document.body || parent === document.documentElement) return;
    if (!isVisibleInspectableEl(parent)) return;
    const vreId = ensureElementVreId(parent);
    handleSelectVreId(vreId);
  }, [ensureElementVreId, handleSelectVreId, selectedNodeRef]);

  const handleSelectSibling = useCallback(
    (dir: 1 | -1) => {
      const node = selectedNodeRef.current;
      if (!node) return;
      const el = safeQueryVreElement(node.vreId);
      const parent = el?.parentElement;
      if (!el || !parent) return;
      const siblings = Array.from(parent.children).filter(isVisibleInspectableEl);
      if (siblings.length <= 1) return;
      const idx = siblings.indexOf(el);
      if (idx < 0) return;
      const next = siblings[(idx + dir + siblings.length) % siblings.length];
      if (!next) return;
      const vreId = ensureElementVreId(next);
      handleSelectVreId(vreId);
    },
    [ensureElementVreId, handleSelectVreId, selectedNodeRef]
  );

  return { handleSelectChild, handleSelectParent, handleSelectSibling };
}
