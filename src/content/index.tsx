import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import shadowCss from './styles.css?inline';
import type {
  ContentToPageMessage,
  EditSession,
  ExtensionMessage,
  FiberNodeInfo,
  LayoutReorder,
  MotionSpec,
  PageToContentMessage,
} from '../types/editor';
import { computeStyleDeltas, extractComputedTailwind } from '../utils/tailwindMapper';
import { CanvasOverlay } from './components/CanvasOverlay';
import { InspectorDock } from './components/InspectorDock';
import { KeyframeDrawer } from './components/KeyframeDrawer';
import { ExportModal } from './components/ExportModal';
import { EdgeLauncher } from './components/EdgeLauncher';
import { BottomToolbar } from './components/BottomToolbar';
import { ContextMenu } from './components/ContextMenu';
import { LayersDrawer } from './components/LayersDrawer';

const HOST_ID = 'visual-react-editor-root';

function postToBridge(msg: ContentToPageMessage): void {
  window.postMessage(msg, '*');
}

function getSessionKey(): string {
  return `${window.location.origin}${window.location.pathname}`;
}

const EditorApp: React.FC = () => {
  const [active, setActive] = useState(false);
  const [minimized, setMinimized] = useState(false);
  const [edgeSide, setEdgeSide] = useState<'left' | 'right'>('right');
  const [dockSide, setDockSide] = useState<'left' | 'center' | 'right'>('center');
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [compactMode, setCompactMode] = useState(() => window.innerWidth < 1024);
  const compactManualRef = useRef(false);
  const [activeTool, setActiveTool] = useState<'select' | 'text'>('select');
  const [wireframe, setWireframe] = useState(false);
  const [showLayers, setShowLayers] = useState(false);
  const [viewportMode, setViewportMode] = useState<'full' | 'tablet' | 'mobile'>('full');
  const [compareActive, setCompareActive] = useState(false);

  const [hoveredNode, setHoveredNode] = useState<FiberNodeInfo | null>(null);
  const [selectedNode, setSelectedNode] = useState<FiberNodeInfo | null>(null);
  const [edits, setEdits] = useState<EditSession[]>([]);
  const [undoStack, setUndoStack] = useState<EditSession[][]>([]);
  const [redoStack, setRedoStack] = useState<EditSession[][]>([]);
  const [snapToScale, setSnapToScale] = useState(true);
  const [showTimeline, setShowTimeline] = useState(false);
  const [showExport, setShowExport] = useState(false);
  const [playhead, setPlayhead] = useState(1);
  const [isRecordingKeyframes, setIsRecordingKeyframes] = useState(false);
  const [liveScrollPreview, setLiveScrollPreview] = useState(false);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; node: FiberNodeInfo } | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2000);
  }, []);

  const selectedVreIdRef = useRef<string | null>(null);
  selectedVreIdRef.current = selectedNode?.vreId ?? null;
  const sessionLoadedRef = useRef(false);

  const commitEdits = useCallback((updater: (prev: EditSession[]) => EditSession[], transient = false) => {
    setEdits((prev) => {
      const next = updater(prev);
      if (!transient) {
        setUndoStack((u) => [...u.slice(-24), prev]);
        setRedoStack([]);
      }
      return next;
    });
  }, []);

  const handleGestureStart = useCallback(() => {
    setEdits((prev) => {
      setUndoStack((u) => [...u.slice(-24), prev]);
      setRedoStack([]);
      return prev;
    });
  }, []);

  const rehydrateToBridge = useCallback((list: EditSession[]) => {
    if (list.length === 0) return;
    postToBridge({
      source: 'morph-content-script',
      type: 'REHYDRATE_TARGETS',
      targets: list.map((e) => ({
        vreId: e.vreId,
        selector: e.target.fallback_selector,
        ...(e.enabled && e.textDelta ? { text: e.textDelta.after } : {}),
      })),
    });
  }, []);

  // Sync live CSS overrides & persist session whenever edits change
  useEffect(() => {
    if (!active) return;
    const rules = edits
      .filter((e) => e.enabled)
      .map((e) => ({ vreId: e.vreId, styles: e.overrides }));
    postToBridge({ source: 'morph-content-script', type: 'APPLY_OVERRIDES', rules });

    if (sessionLoadedRef.current && chrome.runtime?.id) {
      chrome.runtime.sendMessage({
        type: 'SAVE_SESSION',
        sessionKey: getSessionKey(),
        edits,
      } satisfies ExtensionMessage);
    }
  }, [edits, active]);

  // Pause page hover/click interception while minimized to edge pill
  useEffect(() => {
    postToBridge({
      source: 'morph-content-script',
      type: 'SET_ACTIVE',
      active: active && !minimized,
    });
    postToBridge({
      source: 'morph-content-script',
      type: 'SET_WIREFRAME',
      enabled: active && !minimized && wireframe,
    });
    const vpWidth = !active || minimized ? null : viewportMode === 'mobile' ? 390 : viewportMode === 'tablet' ? 768 : null;
    postToBridge({
      source: 'morph-content-script',
      type: 'SET_VIEWPORT',
      width: vpWidth,
    });
    if (minimized) {
      setHoveredNode(null);
    }
  }, [active, minimized, wireframe, viewportMode]);

  // Recompute style deltas when snapToScale toggles
  useEffect(() => {
    setEdits((prev) =>
      prev.map((ed) => ({
        ...ed,
        styleDeltas: computeStyleDeltas(ed.baselineBox, ed.overrides, snapToScale),
      }))
    );
  }, [snapToScale]);

  // Listen to background state & initial tab state
  useEffect(() => {
    if (!chrome.runtime?.id) return;
    chrome.runtime.sendMessage({ type: 'GET_TAB_STATE' } satisfies ExtensionMessage, (res?: { active?: boolean }) => {
      if (res?.active) {
        setActive(true);
      }
    });

    chrome.runtime.sendMessage(
      { type: 'LOAD_SESSION', sessionKey: getSessionKey() } satisfies ExtensionMessage,
      (res?: { edits?: EditSession[] }) => {
        sessionLoadedRef.current = true;
        if (res?.edits && res.edits.length > 0) {
          setEdits(res.edits);
          rehydrateToBridge(res.edits);
        }
      }
    );

    const listener = (msg: ExtensionMessage) => {
      if (msg.type === 'EDITOR_STATE_CHANGED') {
        setActive(msg.active);
        if (msg.active) {
          setMinimized(false);
        } else {
          setHoveredNode(null);
        }
      }
    };
    chrome.runtime.onMessage.addListener(listener);
    return () => chrome.runtime.onMessage.removeListener(listener);
  }, []);

  // Listen to MAIN world page-bridge messages
  useEffect(() => {
    const onMessage = (event: MessageEvent<PageToContentMessage>) => {
      if (event.source !== window || !event.data || event.data.source !== 'morph-page-bridge') {
        return;
      }
      const msg = event.data;
      switch (msg.type) {
        case 'BRIDGE_READY':
          postToBridge({
            source: 'morph-content-script',
            type: 'SET_ACTIVE',
            active: active && !minimized,
          });
          rehydrateToBridge(edits);
          break;
        case 'HOVER_NODE':
          setHoveredNode(msg.payload);
          break;
        case 'SELECT_NODE':
          setSelectedNode(msg.payload);
          setContextMenu(null);
          if (activeTool === 'text' && msg.payload && msg.payload.textContent !== null) {
            postToBridge({
              source: 'morph-content-script',
              type: 'START_INLINE_EDIT',
              vreId: msg.payload.vreId,
              mode: 'cursor',
            });
          }
          break;
        case 'CONTEXT_SELECT_NODE':
          setSelectedNode(msg.payload);
          setContextMenu({ x: msg.x, y: msg.y, node: msg.payload });
          break;
        case 'REFRESH_BOX':
          setSelectedNode((prev) =>
            prev && prev.vreId === msg.payload.vreId
              ? { ...prev, computedBox: msg.payload.computedBox, siblingGuides: msg.payload.siblingGuides }
              : prev
          );
          break;
        case 'INLINE_EDIT_COMMIT':
          commitEdits((prev) => {
            const idx = prev.findIndex((e) => e.vreId === msg.vreId);
            if (idx >= 0) {
              const cur = prev[idx];
              const before = cur.textDelta?.before ?? selectedNode?.textContent ?? msg.text;
              if (before === msg.text && !cur.textDelta) return prev;
              const copy = [...prev];
              copy[idx] = { ...cur, textDelta: { before, after: msg.text }, updatedAt: Date.now() };
              return copy;
            }
            if (!selectedNode || selectedNode.vreId !== msg.vreId) return prev;
            const before = selectedNode.textContent ?? '';
            if (before === msg.text) return prev;
            return [
              ...prev,
              {
                id: `session_${Date.now()}_${msg.vreId}`,
                vreId: msg.vreId,
                enabled: true,
                target: {
                  component_name: selectedNode.componentName,
                  source_file: selectedNode.sourceLocation?.fileName ?? null,
                  source_line: selectedNode.sourceLocation?.lineNumber ?? null,
                  fallback_selector: selectedNode.fallbackSelector,
                  props_context: selectedNode.propsSnapshot,
                },
                userIntentNote: '',
                textDelta: { before, after: msg.text },
                styleDeltas: [],
                layoutReorder: null,
                motionSpec: null,
                overrides: {},
                baselineBox: selectedNode.computedBox,
                updatedAt: Date.now(),
              },
            ];
          });
          setSelectedNode((prev) =>
            prev && prev.vreId === msg.vreId ? { ...prev, textContent: msg.text } : prev
          );
          postToBridge({ source: 'morph-content-script', type: 'REQUEST_REFRESH', vreId: msg.vreId });
          showToast('Updated text');
          break;
        case 'INLINE_EDIT_CANCEL':
          postToBridge({ source: 'morph-content-script', type: 'REQUEST_REFRESH', vreId: msg.vreId });
          break;
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [active, minimized, activeTool, selectedNode, showToast]);

  // Sync bounding box on scroll/resize via requestAnimationFrame
  useEffect(() => {
    if (!active || minimized) return;
    let rafId = 0;
    const scheduleRefresh = () => {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        if (selectedVreIdRef.current) {
          postToBridge({
            source: 'morph-content-script',
            type: 'REQUEST_REFRESH',
            vreId: selectedVreIdRef.current,
          });
        }
      });
    };
    const onResize = () => {
      scheduleRefresh();
      if (!compactManualRef.current) {
        setCompactMode(window.innerWidth < 1024);
      }
    };
    window.addEventListener('scroll', scheduleRefresh, true);
    window.addEventListener('resize', onResize);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', scheduleRefresh, true);
      window.removeEventListener('resize', onResize);
    };
  }, [active, minimized]);

  const upsertEditForSelected = useCallback(
    (mutate: (current: EditSession) => EditSession, transient = false) => {
      if (!selectedNode) return;
      commitEdits((prev) => {
        const existingIdx = prev.findIndex((e) => e.vreId === selectedNode.vreId);
        const base: EditSession =
          existingIdx >= 0
            ? prev[existingIdx]
            : {
                id: `session_${Date.now()}_${selectedNode.vreId}`,
                vreId: selectedNode.vreId,
                enabled: true,
                target: {
                  component_name: selectedNode.componentName,
                  source_file: selectedNode.sourceLocation?.fileName ?? null,
                  source_line: selectedNode.sourceLocation?.lineNumber ?? null,
                  fallback_selector: selectedNode.fallbackSelector,
                  props_context: selectedNode.propsSnapshot,
                },
                userIntentNote: '',
                styleDeltas: [],
                layoutReorder: null,
                motionSpec: null,
                overrides: {},
                baselineBox: selectedNode.computedBox,
                updatedAt: Date.now(),
              };
        const updated = mutate({ ...base, updatedAt: Date.now() });
        updated.styleDeltas = computeStyleDeltas(updated.baselineBox, updated.overrides, snapToScale);

        if (existingIdx >= 0) {
          const copy = [...prev];
          copy[existingIdx] = updated;
          return copy;
        }
        return [...prev, updated];
      }, transient);
      requestAnimationFrame(() => {
        postToBridge({ source: 'morph-content-script', type: 'REQUEST_REFRESH', vreId: selectedNode.vreId });
      });
    },
    [selectedNode, snapToScale, commitEdits]
  );

  const handleStyleChange = (property: string, value: string) => {
    upsertEditForSelected((cur) => ({
      ...cur,
      overrides: { ...cur.overrides, [property]: value },
    }));
  };

  const handleTextChange = useCallback(
    (text: string) => {
      if (!selectedNode) return;
      const before = selectedNode.textContent ?? '';
      postToBridge({ source: 'morph-content-script', type: 'APPLY_TEXT', vreId: selectedNode.vreId, text });
      upsertEditForSelected((cur) => ({
        ...cur,
        textDelta: { before, after: text },
      }));
    },
    [selectedNode, upsertEditForSelected]
  );

  const handleAddComment = useCallback(
    (text: string) => {
      if (!selectedNode) return;
      upsertEditForSelected((cur) => ({
        ...cur,
        comments: [
          ...(cur.comments ?? []),
          { id: `c_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, text, createdAt: Date.now() },
        ],
      }));
      showToast('Comment attached for AI agent');
    },
    [selectedNode, upsertEditForSelected, showToast]
  );

  const handleRemoveComment = useCallback(
    (commentId: string) => {
      if (!selectedNode) return;
      upsertEditForSelected((cur) => ({
        ...cur,
        comments: (cur.comments ?? []).filter((c) => c.id !== commentId),
      }));
    },
    [selectedNode, upsertEditForSelected]
  );

  const handleDuplicate = useCallback(
    (node: FiberNodeInfo) => {
      postToBridge({ source: 'morph-content-script', type: 'DUPLICATE_ELEMENT', vreId: node.vreId });
      upsertEditForSelected((cur) => ({
        ...cur,
        duplicated: true,
      }));
      showToast(`Duplicated <${node.componentName} />`);
    },
    [upsertEditForSelected, showToast]
  );

  const handleDeleteSelected = useCallback(() => {
    if (!selectedNode) return;
    upsertEditForSelected((cur) => ({
      ...cur,
      deleted: true,
      overrides: { ...cur.overrides, display: 'none' },
    }));
    setSelectedNode(null);
    showToast('Element hidden · Ctrl/Cmd+Z to undo');
  }, [selectedNode, upsertEditForSelected, showToast]);

  const handleResetSelected = useCallback(() => {
    if (!selectedNode) return;
    if (selectedNode.textContent !== null) {
      postToBridge({
        source: 'morph-content-script',
        type: 'APPLY_TEXT',
        vreId: selectedNode.vreId,
        text: selectedNode.textContent,
      });
    }
    commitEdits((prev) => prev.filter((e) => e.vreId !== selectedNode.vreId));
    showToast(`Reset <${selectedNode.componentName} /> overrides`);
  }, [selectedNode, commitEdits, showToast]);

  const handleCopyTailwind = useCallback(async () => {
    if (!selectedNode) return;
    const ed = edits.find((e) => e.vreId === selectedNode.vreId);
    const classes = ed?.styleDeltas.map((d) => d.tailwindSuggestion).filter(Boolean) ?? [];
    if (classes.length === 0) {
      showToast('No Tailwind deltas to copy yet');
      return;
    }
    await navigator.clipboard.writeText(classes.join(' '));
    showToast(`Copied ${classes.length} Tailwind class${classes.length === 1 ? '' : 'es'}`);
  }, [selectedNode, edits, showToast]);

  const handleCopyComputedTailwind = useCallback(
    async (node: FiberNodeInfo) => {
      const classes = extractComputedTailwind(node.computedBox, snapToScale);
      if (!classes) {
        showToast('No computed Tailwind utilities');
        return;
      }
      await navigator.clipboard.writeText(classes);
      showToast('Copied computed Tailwind classes');
    },
    [snapToScale, showToast]
  );

  const handleCopySelector = useCallback(
    async (node: FiberNodeInfo) => {
      await navigator.clipboard.writeText(node.fallbackSelector);
      showToast('Copied CSS selector');
    },
    [showToast]
  );

  const handleCopyComponentInfo = useCallback(
    async (node: FiberNodeInfo) => {
      const loc = node.sourceLocation
        ? `${node.sourceLocation.fileName}:${node.sourceLocation.lineNumber}`
        : node.fallbackSelector;
      const info = `<${node.componentName} />\nSource: ${loc}\nProps: ${JSON.stringify(node.propsSnapshot, null, 2)}`;
      await navigator.clipboard.writeText(info);
      showToast(`Copied <${node.componentName} /> info`);
    },
    [showToast]
  );

  const handleCopyDesignPrompt = useCallback(
    async (node: FiberNodeInfo) => {
      const tw = extractComputedTailwind(node.computedBox, snapToScale);
      const b = node.computedBox;
      const prompt = [
        `Recreate this React + Tailwind component (<${node.componentName} />):`,
        `- Size: ${Math.round(b.rect.width)}x${Math.round(b.rect.height)}px`,
        tw ? `- Tailwind utilities: \`${tw}\`` : null,
        `- Colors: bg \`${b.backgroundColor}\`, text \`${b.color}\``,
        node.textContent ? `- Sample text: "${node.textContent}"` : null,
      ]
        .filter(Boolean)
        .join('\n');
      await navigator.clipboard.writeText(prompt);
      showToast('Copied AI Design Prompt');
    },
    [snapToScale, showToast]
  );

  const handleResize = (width: string, height: string, transient = false) => {
    upsertEditForSelected(
      (cur) => ({
        ...cur,
        overrides: { ...cur.overrides, width, height },
      }),
      transient
    );
  };

  const handleMoveOffset = (translateX: number, translateY: number, transient = false) => {
    if (showTimeline && isRecordingKeyframes && selectedNode) {
      upsertEditForSelected(
        (cur) => {
          const existingSpec = cur.motionSpec ?? {
            trigger: 'onScroll' as const,
            duration_ms: 450,
            delay_ms: 0,
            easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
            keyframes: [
              { offset: 0, translateX: 0, translateY: 0, scale: 1, rotate: 0, opacity: 1, blur: 0 },
              { offset: 1, translateX: 0, translateY: 0, scale: 1, rotate: 0, opacity: 1, blur: 0 },
            ],
            framer_motion_hint: '',
          };
          const rounded = Number(playhead.toFixed(2));
          const hasStop = existingSpec.keyframes.some((k) => Math.abs(k.offset - rounded) < 0.02);
          const nextFrames = hasStop
            ? existingSpec.keyframes.map((k) =>
                Math.abs(k.offset - rounded) < 0.02 ? { ...k, translateX, translateY } : k
              )
            : [
                ...existingSpec.keyframes,
                { offset: rounded, translateX, translateY, scale: 1, rotate: 0, opacity: 1, blur: 0 },
              ].sort((a, b) => a.offset - b.offset);
          return {
            ...cur,
            motionSpec: { ...existingSpec, keyframes: nextFrames },
          };
        },
        transient
      );
      return;
    }

    upsertEditForSelected(
      (cur) => ({
        ...cur,
        overrides: { ...cur.overrides, transform: `translate(${translateX}px, ${translateY}px)` },
        layoutReorder: { mode: 'transform', translateX, translateY },
      }),
      transient
    );
  };

  const handleFlexReorder = (reorder: LayoutReorder, orderCss: string) => {
    upsertEditForSelected((cur) => ({
      ...cur,
      overrides: { ...cur.overrides, order: orderCss },
      layoutReorder: reorder,
    }));
  };

  const syncTextDeltasToBridge = useCallback((current: EditSession[], next: EditSession[]) => {
    // Restore text for any edit that was removed or had its textDelta undone
    for (const prevEd of current) {
      if (!prevEd.textDelta) continue;
      const nextEd = next.find((e) => e.vreId === prevEd.vreId);
      if (!nextEd || !nextEd.textDelta || !nextEd.enabled) {
        postToBridge({
          source: 'morph-content-script',
          type: 'APPLY_TEXT',
          vreId: prevEd.vreId,
          text: prevEd.textDelta.before,
        });
      }
    }
    // Apply text for any active edit in next
    for (const nextEd of next) {
      if (nextEd.enabled && nextEd.textDelta) {
        postToBridge({
          source: 'morph-content-script',
          type: 'APPLY_TEXT',
          vreId: nextEd.vreId,
          text: nextEd.textDelta.after,
        });
      }
    }
  }, []);

  const handleUndo = () => {
    if (undoStack.length === 0) return;
    const prev = undoStack[undoStack.length - 1];
    syncTextDeltasToBridge(edits, prev);
    setUndoStack((u) => u.slice(0, -1));
    setRedoStack((r) => [...r, edits]);
    setEdits(prev);
    if (selectedNode) {
      requestAnimationFrame(() => {
        postToBridge({ source: 'morph-content-script', type: 'REQUEST_REFRESH', vreId: selectedNode.vreId });
      });
    }
    showToast('Undid last edit');
  };

  const handleRedo = () => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    syncTextDeltasToBridge(edits, next);
    setRedoStack((r) => r.slice(0, -1));
    setUndoStack((u) => [...u, edits]);
    setEdits(next);
    if (selectedNode) {
      requestAnimationFrame(() => {
        postToBridge({ source: 'morph-content-script', type: 'REQUEST_REFRESH', vreId: selectedNode.vreId });
      });
    }
    showToast('Redid edit');
  };

  const handleRevertAll = () => {
    postToBridge({ source: 'morph-content-script', type: 'REVERT_ALL' });
    commitEdits(() => []);
    setSelectedNode(null);
  };

  // Dismiss context menu on any outside click
  useEffect(() => {
    if (!contextMenu) return;
    const closeMenu = () => setContextMenu(null);
    window.addEventListener('mousedown', closeMenu);
    return () => window.removeEventListener('mousedown', closeMenu);
  }, [contextMenu]);

  // Figma-style keyboard shortcuts & direct-type text editing
  useEffect(() => {
    if (!active) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.composedPath()[0] as HTMLElement | undefined;
      const tag = target?.tagName?.toLowerCase();
      const isTyping = tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable;
      if (isTyping) return;

      // Cmd/Ctrl + \ toggles Studio UI (even when minimized)
      if ((e.metaKey || e.ctrlKey) && e.key === '\\') {
        e.preventDefault();
        setMinimized((m) => !m);
        return;
      }

      if (minimized) return;

      if (e.key === 'Escape') {
        if (contextMenu) setContextMenu(null);
        else if (showExport) setShowExport(false);
        else if (showTimeline) setShowTimeline(false);
        else setSelectedNode(null);
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'e') {
        e.preventDefault();
        setShowExport((v) => !v);
        return;
      }

      // Delete ONLY via Delete key (never Backspace)
      if (e.key === 'Delete' && selectedNode) {
        e.preventDefault();
        handleDeleteSelected();
        return;
      }

      // Backspace on a text element enters inline editing & erases last char (never deletes element)
      if (e.key === 'Backspace') {
        if (selectedNode && selectedNode.textContent !== null) {
          e.preventDefault();
          postToBridge({
            source: 'morph-content-script',
            type: 'START_INLINE_EDIT',
            vreId: selectedNode.vreId,
            mode: 'backspace',
          });
        }
        return;
      }

      // Arrow nudging (1px, or 10px with Shift)
      if (selectedNode && ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
        e.preventDefault();
        const step = e.shiftKey ? 10 : 1;
        const curReorder = activeEdit?.layoutReorder;
        const curX = curReorder?.mode === 'transform' ? (curReorder.translateX ?? 0) : 0;
        const curY = curReorder?.mode === 'transform' ? (curReorder.translateY ?? 0) : 0;
        const nextX = curX + (e.key === 'ArrowRight' ? step : e.key === 'ArrowLeft' ? -step : 0);
        const nextY = curY + (e.key === 'ArrowDown' ? step : e.key === 'ArrowUp' ? -step : 0);
        handleMoveOffset(nextX, nextY);
        return;
      }

      if (!e.ctrlKey && !e.metaKey && !e.altKey) {
        const lower = e.key.toLowerCase();
        if (lower === 'm' && selectedNode) {
          e.preventDefault();
          setShowTimeline((v) => !v);
          return;
        }
        if (lower === 'l') {
          e.preventDefault();
          setShowLayers((v) => !v);
          return;
        }
        if (lower === 'g') {
          e.preventDefault();
          setWireframe((w) => {
            showToast(!w ? 'Layout outlines ON' : 'Layout outlines OFF');
            return !w;
          });
          return;
        }
        if (lower === 't') {
          if (selectedNode && selectedNode.textContent !== null) {
            e.preventDefault();
            postToBridge({
              source: 'morph-content-script',
              type: 'START_INLINE_EDIT',
              vreId: selectedNode.vreId,
              mode: 'cursor',
            });
            return;
          }
          e.preventDefault();
          setActiveTool('text');
          showToast('Text tool (T)');
          return;
        }
        if (lower === 'v') {
          e.preventDefault();
          setActiveTool('select');
          showToast('Select tool (V)');
          return;
        }
        // Direct typing on a selected text element overwrites text inline
        if (selectedNode && selectedNode.textContent !== null && e.key.length === 1) {
          e.preventDefault();
          postToBridge({
            source: 'morph-content-script',
            type: 'START_INLINE_EDIT',
            vreId: selectedNode.vreId,
            mode: 'overwrite',
            initialChar: e.key,
          });
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  if (!active) return null;

  const activeCount = edits.filter((e) => e.enabled).length;
  const activeEdit = selectedNode ? edits.find((e) => e.vreId === selectedNode.vreId) ?? null : null;

  return (
    <div data-theme={theme}>
      {minimized ? (
        <>
          <EdgeLauncher
            side={edgeSide}
            theme={theme}
            editCount={activeCount}
            onExpand={() => setMinimized(false)}
            onQuickExport={() => setShowExport(true)}
            onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
            onRevertAll={handleRevertAll}
            onChangeSide={setEdgeSide}
          />
          {showExport && (
            <ExportModal
              edits={edits}
              onImportSession={(imported) => {
                commitEdits(() => imported);
                rehydrateToBridge(imported);
                showToast(`Imported ${imported.length} edit(s)`);
              }}
              onRevertAll={handleRevertAll}
              onClose={() => setShowExport(false)}
            />
          )}
        </>
      ) : (
        <>
          <CanvasOverlay
            hoveredNode={hoveredNode}
            selectedNode={selectedNode}
            comments={activeEdit?.comments ?? []}
            hasTailwindDeltas={Boolean(activeEdit && activeEdit.styleDeltas.length > 0)}
            onSelectBreadcrumb={(vreId) =>
              postToBridge({ source: 'morph-content-script', type: 'SELECT_BY_VRE_ID', vreId })
            }
            onResize={handleResize}
            onMoveOffset={handleMoveOffset}
            onFlexReorder={handleFlexReorder}
            onStartInlineEdit={() =>
              selectedNode &&
              postToBridge({
                source: 'morph-content-script',
                type: 'START_INLINE_EDIT',
                vreId: selectedNode.vreId,
                mode: 'cursor',
              })
            }
            onAddComment={handleAddComment}
            onCopyTailwind={handleCopyTailwind}
            onDeleteSelected={handleDeleteSelected}
            onGestureStart={handleGestureStart}
          />

          {showLayers && (
            <LayersDrawer
              selectedNode={selectedNode}
              edits={edits}
              onSelectVreId={(vreId) =>
                postToBridge({ source: 'morph-content-script', type: 'SELECT_BY_VRE_ID', vreId })
              }
              onClose={() => setShowLayers(false)}
            />
          )}

          <InspectorDock
            selectedNode={selectedNode}
            activeEdit={activeEdit}
            edits={edits}
            dockSide={dockSide}
            compactMode={compactMode}
            onChangeDockSide={setDockSide}
            onStyleChange={handleStyleChange}
            onLoadFont={(fontFamily) =>
              postToBridge({ source: 'morph-content-script', type: 'LOAD_FONT', fontFamily })
            }
            onTextChange={handleTextChange}
            onAddComment={handleAddComment}
            onRemoveComment={handleRemoveComment}
            onStartInlineEdit={() =>
              selectedNode &&
              postToBridge({
                source: 'morph-content-script',
                type: 'START_INLINE_EDIT',
                vreId: selectedNode.vreId,
                mode: 'cursor',
              })
            }
            onSelectParent={() => {
              if (!selectedNode) return;
              const h = selectedNode.hierarchy;
              if (h.length > 1) {
                postToBridge({
                  source: 'morph-content-script',
                  type: 'SELECT_BY_VRE_ID',
                  vreId: h[h.length - 2].vreId,
                });
              }
            }}
            onOpenMotion={() => setShowTimeline(true)}
            onCopyTailwind={handleCopyTailwind}
            onResetSelected={handleResetSelected}
            onDeleteSelected={handleDeleteSelected}
            onNoteChange={(note) => upsertEditForSelected((cur) => ({ ...cur, userIntentNote: note }))}
            onToggleEditEnabled={(id) =>
              commitEdits((prev) => {
                const next = prev.map((e) => (e.id === id ? { ...e, enabled: !e.enabled } : e));
                syncTextDeltasToBridge(prev, next);
                return next;
              })
            }
            onRemoveEdit={(id) =>
              commitEdits((prev) => {
                const next = prev.filter((e) => e.id !== id);
                syncTextDeltasToBridge(prev, next);
                return next;
              })
            }
            onClearAllEdits={handleRevertAll}
            onSelectEdit={(vreId) =>
              postToBridge({ source: 'morph-content-script', type: 'SELECT_BY_VRE_ID', vreId })
            }
          />

          <BottomToolbar
            theme={theme}
            compactMode={compactMode}
            activeTool={activeTool}
            wireframe={wireframe}
            showLayers={showLayers}
            viewportMode={viewportMode}
            compareActive={compareActive}
            snapToScale={snapToScale}
            showTimeline={showTimeline}
            hasSelection={Boolean(selectedNode)}
            activeCount={activeCount}
            canUndo={undoStack.length > 0}
            canRedo={redoStack.length > 0}
            onSelectTool={(tool) => {
              setActiveTool(tool);
              showToast(tool === 'text' ? 'Text tool (T)' : 'Select tool (V)');
            }}
            onToggleCompact={() => {
              compactManualRef.current = true;
              setCompactMode((c) => {
                showToast(!c ? 'Compact Mode ON' : 'Full Studio Mode');
                return !c;
              });
            }}
            onToggleWireframe={() =>
              setWireframe((w) => {
                showToast(!w ? 'Layout outlines ON' : 'Layout outlines OFF');
                return !w;
              })
            }
            onToggleLayers={() => setShowLayers((l) => !l)}
            onCycleViewport={() =>
              setViewportMode((m) => {
                const next = m === 'full' ? 'tablet' : m === 'tablet' ? 'mobile' : 'full';
                showToast(`Viewport: ${next === 'full' ? 'Full' : next === 'tablet' ? '768px Tablet' : '390px Mobile'}`);
                return next;
              })
            }
            onSetCompare={(cmp) => {
              setCompareActive(cmp);
              postToBridge({ source: 'morph-content-script', type: 'SET_COMPARE', active: cmp });
            }}
            onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
            onToggleSnap={() => setSnapToScale((s) => !s)}
            onToggleTimeline={() => setShowTimeline((s) => !s)}
            onUndo={handleUndo}
            onRedo={handleRedo}
            onOpenExport={() => setShowExport(true)}
            onMinimize={() => setMinimized(true)}
            onCloseEditor={() =>
              chrome.runtime.sendMessage({ type: 'TOGGLE_EDITOR', active: false } satisfies ExtensionMessage)
            }
          />

          {showTimeline && selectedNode && (
            <KeyframeDrawer
              componentName={selectedNode.componentName}
              dockSide={dockSide}
              showLayers={showLayers}
              compactMode={compactMode}
              motionSpec={activeEdit?.motionSpec ?? null}
              playhead={playhead}
              isRecording={isRecordingKeyframes}
              liveScrollPreview={liveScrollPreview}
              onPlayheadChange={setPlayhead}
              onToggleRecord={() => {
                setIsRecordingKeyframes((r) => !r);
                showToast(!isRecordingKeyframes ? 'Auto-Key Recording ON' : 'Auto-Key Recording OFF');
              }}
              onToggleLiveScroll={() => {
                const next = !liveScrollPreview;
                setLiveScrollPreview(next);
                const spec = activeEdit?.motionSpec;
                postToBridge({
                  source: 'morph-content-script',
                  type: 'SET_SCROLL_PREVIEW',
                  enabled: next,
                  vreId: selectedNode.vreId,
                  keyframes: spec?.keyframes ?? [],
                  easing: spec?.easing ?? 'linear',
                  mode: spec?.scrollConfig?.mode ?? 'view',
                });
                showToast(next ? 'Live Scroll Preview ON — scroll page' : 'Live Scroll Preview OFF');
              }}
              onChange={(spec: MotionSpec) => {
                upsertEditForSelected((cur) => ({ ...cur, motionSpec: spec }));
                if (liveScrollPreview) {
                  postToBridge({
                    source: 'morph-content-script',
                    type: 'SET_SCROLL_PREVIEW',
                    enabled: true,
                    vreId: selectedNode.vreId,
                    keyframes: spec.keyframes,
                    easing: spec.easing,
                    mode: spec.scrollConfig?.mode ?? 'view',
                  });
                }
              }}
              onPreview={(spec: MotionSpec) => {
                setLiveScrollPreview(false);
                postToBridge({
                  source: 'morph-content-script',
                  type: 'PREVIEW_ANIMATION',
                  vreId: selectedNode.vreId,
                  keyframes: spec.keyframes,
                  duration: spec.duration_ms,
                  delay: spec.delay_ms,
                  easing: spec.easing,
                });
              }}
              onScrub={(spec: MotionSpec, progress: number | null) =>
                postToBridge({
                  source: 'morph-content-script',
                  type: 'SCRUB_ANIMATION',
                  vreId: selectedNode.vreId,
                  keyframes: spec.keyframes,
                  easing: spec.easing,
                  progress,
                })
              }
              onClose={() => {
                setLiveScrollPreview(false);
                setIsRecordingKeyframes(false);
                postToBridge({
                  source: 'morph-content-script',
                  type: 'SET_SCROLL_PREVIEW',
                  enabled: false,
                  vreId: selectedNode.vreId,
                  keyframes: [],
                  easing: 'linear',
                  mode: 'view',
                });
                setShowTimeline(false);
              }}
            />
          )}

          {showExport && (
            <ExportModal
              edits={edits}
              onImportSession={(imported) => {
                commitEdits(() => imported);
                rehydrateToBridge(imported);
                showToast(`Imported ${imported.length} edit(s)`);
              }}
              onRevertAll={handleRevertAll}
              onClose={() => setShowExport(false)}
            />
          )}

          {contextMenu && (
            <ContextMenu
              x={contextMenu.x}
              y={contextMenu.y}
              node={contextMenu.node}
              hasEdits={Boolean(activeEdit)}
              hasDeltas={Boolean(activeEdit && activeEdit.styleDeltas.length > 0)}
              onEditText={() =>
                postToBridge({
                  source: 'morph-content-script',
                  type: 'START_INLINE_EDIT',
                  vreId: contextMenu.node.vreId,
                  mode: 'cursor',
                })
              }
              onSelectParent={() => {
                const h = contextMenu.node.hierarchy;
                if (h.length > 1) {
                  postToBridge({
                    source: 'morph-content-script',
                    type: 'SELECT_BY_VRE_ID',
                    vreId: h[h.length - 2].vreId,
                  });
                }
              }}
              onOpenMotion={() => setShowTimeline(true)}
              onDuplicate={() => handleDuplicate(contextMenu.node)}
              onFocusComment={() => {
                const text = window.prompt(`Add comment for <${contextMenu.node.componentName} />:`);
                if (text?.trim()) handleAddComment(text.trim());
              }}
              onCopyTailwindDeltas={handleCopyTailwind}
              onCopyComputedTailwind={() => handleCopyComputedTailwind(contextMenu.node)}
              onCopyDesignPrompt={() => handleCopyDesignPrompt(contextMenu.node)}
              onCopySelector={() => handleCopySelector(contextMenu.node)}
              onCopyComponentInfo={() => handleCopyComponentInfo(contextMenu.node)}
              onResetElement={handleResetSelected}
              onDeleteElement={handleDeleteSelected}
              onClose={() => setContextMenu(null)}
            />
          )}

          {toast && (
            <div className="pointer-events-none fixed bottom-16 left-1/2 z-[2147483647] -translate-x-1/2 rounded-full border border-surface-border bg-surface px-3 py-1 text-[11px] font-medium text-ink shadow-xl backdrop-blur-md">
              {toast}
            </div>
          )}
        </>
      )}
    </div>
  );
};

function mountShadowEditor(): void {
  if (document.getElementById(HOST_ID)) return;
  const host = document.createElement('div');
  host.id = HOST_ID;
  host.style.position = 'fixed';
  host.style.inset = '0';
  host.style.zIndex = '2147483647';
  host.style.pointerEvents = 'none';
  document.documentElement.appendChild(host);

  const shadowRoot = host.attachShadow({ mode: 'open' });
  const styleEl = document.createElement('style');
  styleEl.textContent = shadowCss;
  shadowRoot.appendChild(styleEl);

  const mountPoint = document.createElement('div');
  shadowRoot.appendChild(mountPoint);

  createRoot(mountPoint).render(
    <React.StrictMode>
      <EditorApp />
    </React.StrictMode>
  );
}

mountShadowEditor();
