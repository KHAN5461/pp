# `src/content/components/` Guide

Morph uses a **lean 2-surface floating architecture** (Studio & Lens). Components are grouped below by responsibility so contributors can locate any surface or control quickly.

## Core Surfaces
- `StudioWorkspace.tsx` — Main floating Studio orchestrator (coordinates canvas selection, drawers, AI companion, export, and IDE bridge actions via `hooks/useIdeBridgeActions.ts`).
- `InspectorDock.tsx` — Right/left docked design & changes inspector with quick-scrub controls (`ui/ScrubNumberInput.tsx`) and live IDE/MCP footer row (`Undo in IDE`, `Push N edits`, `Connect`).
- `StitchCompanion.tsx` — Contextual AI design companion (`companion/`).
- `VisualIntelligenceModal.tsx` — Morph Lens read-only design system, Grab DNA, and Audit modal (`lens-tabs/`).

## Canvas Overlays & Chrome
- `CanvasOverlay.tsx` — Selection frames, corner handles, `Alt` hatched padding/margin redlines, padding edge drag pills, and Ghost Preview Slots.
- `SpecXRayOverlay.tsx` — Non-blocking component/token/WCAG X-Ray overlay (`D` / `{}` flyout).
- `VisualScanOverlay.tsx` — Live audit badges & quick-fix micro-pills.
- `DesignDiffOverlay.tsx` — Visual before/after diff overlay.
- `AgentCanvasWidgets.tsx` — Multi-agent live cursors and on-canvas agent status pills.
- `SectionMiniMapRail.tsx` — Vertical viewport scrub rail showing modified sections.
- `EdgeLauncher.tsx` — Minimized floating edge tab.
- `FirstLaunchHint.tsx` — Subtle one-time onboarding hint.

## Toolbars, Menus & Navigation
- `SelectionMiniToolbar.tsx` — Floating mini-toolbar above the active selection.
- `LandmarkQuickSwapBar.tsx` — Dual-dropdown quick-swap bar for top-level landmarks.
- `StitchToolRail.tsx` — Two-zone bottom floating rail (`Primary Tools | Studio / Lens`).
- `SmartExportSplitButton.tsx` — Context-aware `Push (N) ▾` / `Copy Prompt (N) ▾` split button.
- `CanvasContextMenu.tsx` — Active right-click Figma Canvas context menu (`Select Parent`, `Copy/Paste Styles`, `Copy Section DNA`, `Apply Skill…`, `Hide Section`, `Jump to IDE`).
- `ContextMenu.tsx` — Legacy context menu retained for test compatibility (`m4bStudioUi.test.ts`).
- `LayersDrawer.tsx` — DOM/React Fiber layer tree drawer.

## Modals & Palettes
- `CommandPalette.tsx` — `Ctrl/⌘ + K` command palette (including Agent Skills toggles).
- `ExportModal.tsx` — Prompt, CSS/Tailwind Diff, and Connect IDE setup modal with `preferredIde` selector.
- `ShortcutsModal.tsx` — Keyboard shortcut reference (`?`).

## Organized Subdirectories
- `companion/` — AI companion composer, message stream, approval deck, skills popover, and checklists.
- `lens-tabs/` — Morph Lens tabs (`DesignMdTab`, `GrabComponentTab`, `PageAuditTab`).
- `panels/design/` — Inspector accordion sections (`AutoLayoutSection`, `TypographySection`, `FillStrokeSection`, `FrameSection`, `EffectsSection`, `TailwindTokenBar`, `EditsQueueSection`).
- `ui/` — Reusable primitive controls (`ScrubNumberInput`, `MorphWindowFrame`, `MorphEmptyState`, `KeycapTooltip`, `SurfaceErrorBoundary`, `QuickGeminiKeySetup`).
