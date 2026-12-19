import { create } from 'zustand';

export type LeftPanelTab = 'library' | 'reference' | 'assistant';
export type RightPanelTab = 'dip40' | 'properties' | 'pins' | 'ppi';
export type DockTab =
  | 'runtime'
  | 'io-trace'
  | 'console'
  | 'registers'
  | 'memory'
  | 'trace'
  | 'logic'
  | 'bus';

export interface PanelRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export const LAYOUT_STORAGE_KEY = 'microlab-8086:workspace-layout:v1';

export const LAYOUT_BOUNDS = {
  leftWidth: { min: 200, max: 420, default: 256 },
  rightWidth: { min: 240, max: 520, default: 304 },
  dockHeight: { min: 112, max: 480, default: 220 },
  cpuPanelWidth: { min: 360, max: 960, default: 500 },
  cpuPanelHeight: { min: 320, max: 760, default: 470 },
  terminalWidth: { min: 480, max: 1120, default: 720 },
  terminalHeight: { min: 300, max: 760, default: 460 },
} as const;

export interface PersistedWorkspaceLayout {
  leftWidth: number;
  rightWidth: number;
  dockHeight: number;
  leftOpen: boolean;
  rightOpen: boolean;
  dockOpen: boolean;
  leftTab: LeftPanelTab;
  rightTab: RightPanelTab;
  dockTab: DockTab;
  gridVisible: boolean;
  snapToGrid: boolean;
  cpuPanelMode: 'floating' | 'docked';
  cpuPanelMinimized: boolean;
  cpuPanelMaximized: boolean;
  cpuPanelRect: PanelRect;
  terminalMode: 'floating' | 'docked' | 'hidden';
  terminalAutoOpen: boolean;
  terminalMinimized: boolean;
  terminalMaximized: boolean;
  terminalRect: PanelRect;
}

export const DEFAULT_WORKSPACE_LAYOUT: PersistedWorkspaceLayout = {
  leftWidth: LAYOUT_BOUNDS.leftWidth.default,
  rightWidth: LAYOUT_BOUNDS.rightWidth.default,
  dockHeight: LAYOUT_BOUNDS.dockHeight.default,
  leftOpen: true,
  rightOpen: true,
  dockOpen: true,
  leftTab: 'library',
  rightTab: 'dip40',
  dockTab: 'io-trace',
  gridVisible: true,
  snapToGrid: true,
  cpuPanelMode: 'floating',
  cpuPanelMinimized: false,
  cpuPanelMaximized: false,
  cpuPanelRect: {
    x: 24,
    y: 56,
    width: LAYOUT_BOUNDS.cpuPanelWidth.default,
    height: LAYOUT_BOUNDS.cpuPanelHeight.default,
  },
  terminalMode: 'hidden',
  terminalAutoOpen: true,
  terminalMinimized: false,
  terminalMaximized: false,
  terminalRect: {
    x: 160,
    y: 80,
    width: LAYOUT_BOUNDS.terminalWidth.default,
    height: LAYOUT_BOUNDS.terminalHeight.default,
  },
};

export function clampNumber(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, Math.round(value)));
}

export function clampPanelRect(
  rect: PanelRect,
  viewportWidth?: number,
  viewportHeight?: number
): PanelRect {
  const vw =
    viewportWidth ?? (typeof window !== 'undefined' ? window.innerWidth : 1440);
  const vh =
    viewportHeight ?? (typeof window !== 'undefined' ? window.innerHeight : 900);

  const maxW = Math.max(LAYOUT_BOUNDS.cpuPanelWidth.min, Math.min(LAYOUT_BOUNDS.cpuPanelWidth.max, vw - 24));
  const maxH = Math.max(LAYOUT_BOUNDS.cpuPanelHeight.min, Math.min(LAYOUT_BOUNDS.cpuPanelHeight.max, vh - 72));
  const width = clampNumber(rect.width, Math.min(LAYOUT_BOUNDS.cpuPanelWidth.min, maxW), maxW);
  const height = clampNumber(rect.height, Math.min(LAYOUT_BOUNDS.cpuPanelHeight.min, maxH), maxH);
  const x = clampNumber(rect.x, 8, Math.max(8, vw - width - 8));
  const y = clampNumber(rect.y, 48, Math.max(48, vh - height - 8));
  return { x, y, width, height };
}

function isValidLeftTab(v: unknown): v is LeftPanelTab {
  return v === 'library' || v === 'reference' || v === 'assistant';
}

function isValidRightTab(v: unknown): v is RightPanelTab {
  return v === 'dip40' || v === 'properties' || v === 'pins' || v === 'ppi';
}

export function clampTerminalRect(
  rect: PanelRect,
  viewportWidth?: number,
  viewportHeight?: number
): PanelRect {
  const vw =
    viewportWidth ?? (typeof window !== 'undefined' ? window.innerWidth : 1440);
  const vh =
    viewportHeight ?? (typeof window !== 'undefined' ? window.innerHeight : 900);

  const maxW = Math.max(LAYOUT_BOUNDS.terminalWidth.min, Math.min(LAYOUT_BOUNDS.terminalWidth.max, vw - 24));
  const maxH = Math.max(LAYOUT_BOUNDS.terminalHeight.min, Math.min(LAYOUT_BOUNDS.terminalHeight.max, vh - 72));
  const width = clampNumber(rect.width, Math.min(LAYOUT_BOUNDS.terminalWidth.min, maxW), maxW);
  const height = clampNumber(rect.height, Math.min(LAYOUT_BOUNDS.terminalHeight.min, maxH), maxH);
  const x = clampNumber(rect.x, 8, Math.max(8, vw - width - 8));
  const y = clampNumber(rect.y, 48, Math.max(48, vh - height - 8));
  return { x, y, width, height };
}

function isValidDockTab(v: unknown): v is DockTab {
  return (
    v === 'runtime' ||
    v === 'io-trace' ||
    v === 'console' ||
    v === 'registers' ||
    v === 'memory' ||
    v === 'trace' ||
    v === 'logic' ||
    v === 'bus'
  );
}

export function loadPersistedLayout(): PersistedWorkspaceLayout {
  if (typeof window === 'undefined') return { ...DEFAULT_WORKSPACE_LAYOUT };
  try {
    const raw = window.localStorage.getItem(LAYOUT_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_WORKSPACE_LAYOUT };
    const parsed = JSON.parse(raw) as Partial<PersistedWorkspaceLayout> | null;
    if (!parsed || typeof parsed !== 'object') {
      return { ...DEFAULT_WORKSPACE_LAYOUT };
    }

    const rawRect = parsed.cpuPanelRect;
    const mergedRect: PanelRect =
      rawRect &&
      typeof rawRect === 'object' &&
      typeof rawRect.x === 'number' &&
      typeof rawRect.y === 'number' &&
      typeof rawRect.width === 'number' &&
      typeof rawRect.height === 'number'
        ? clampPanelRect(rawRect)
        : { ...DEFAULT_WORKSPACE_LAYOUT.cpuPanelRect };

    const rawTerminalRect = parsed.terminalRect;
    const mergedTerminalRect: PanelRect =
      rawTerminalRect &&
      typeof rawTerminalRect === 'object' &&
      typeof rawTerminalRect.x === 'number' &&
      typeof rawTerminalRect.y === 'number' &&
      typeof rawTerminalRect.width === 'number' &&
      typeof rawTerminalRect.height === 'number'
        ? clampTerminalRect(rawTerminalRect)
        : { ...DEFAULT_WORKSPACE_LAYOUT.terminalRect };

    return {
      leftWidth: clampNumber(
        typeof parsed.leftWidth === 'number'
          ? parsed.leftWidth
          : DEFAULT_WORKSPACE_LAYOUT.leftWidth,
        LAYOUT_BOUNDS.leftWidth.min,
        LAYOUT_BOUNDS.leftWidth.max
      ),
      rightWidth: clampNumber(
        typeof parsed.rightWidth === 'number'
          ? parsed.rightWidth
          : DEFAULT_WORKSPACE_LAYOUT.rightWidth,
        LAYOUT_BOUNDS.rightWidth.min,
        LAYOUT_BOUNDS.rightWidth.max
      ),
      dockHeight: clampNumber(
        typeof parsed.dockHeight === 'number'
          ? parsed.dockHeight
          : DEFAULT_WORKSPACE_LAYOUT.dockHeight,
        LAYOUT_BOUNDS.dockHeight.min,
        LAYOUT_BOUNDS.dockHeight.max
      ),
      leftOpen:
        typeof parsed.leftOpen === 'boolean'
          ? parsed.leftOpen
          : DEFAULT_WORKSPACE_LAYOUT.leftOpen,
      rightOpen:
        typeof parsed.rightOpen === 'boolean'
          ? parsed.rightOpen
          : DEFAULT_WORKSPACE_LAYOUT.rightOpen,
      dockOpen:
        typeof parsed.dockOpen === 'boolean'
          ? parsed.dockOpen
          : DEFAULT_WORKSPACE_LAYOUT.dockOpen,
      leftTab: isValidLeftTab(parsed.leftTab)
        ? parsed.leftTab
        : DEFAULT_WORKSPACE_LAYOUT.leftTab,
      rightTab: isValidRightTab(parsed.rightTab)
        ? parsed.rightTab
        : DEFAULT_WORKSPACE_LAYOUT.rightTab,
      dockTab: isValidDockTab(parsed.dockTab)
        ? parsed.dockTab
        : DEFAULT_WORKSPACE_LAYOUT.dockTab,
      gridVisible:
        typeof parsed.gridVisible === 'boolean'
          ? parsed.gridVisible
          : DEFAULT_WORKSPACE_LAYOUT.gridVisible,
      snapToGrid:
        typeof parsed.snapToGrid === 'boolean'
          ? parsed.snapToGrid
          : DEFAULT_WORKSPACE_LAYOUT.snapToGrid,
      cpuPanelMode:
        parsed.cpuPanelMode === 'docked' || parsed.cpuPanelMode === 'floating'
          ? parsed.cpuPanelMode
          : DEFAULT_WORKSPACE_LAYOUT.cpuPanelMode,
      cpuPanelMinimized:
        typeof parsed.cpuPanelMinimized === 'boolean'
          ? parsed.cpuPanelMinimized
          : DEFAULT_WORKSPACE_LAYOUT.cpuPanelMinimized,
      cpuPanelMaximized:
        typeof parsed.cpuPanelMaximized === 'boolean'
          ? parsed.cpuPanelMaximized
          : DEFAULT_WORKSPACE_LAYOUT.cpuPanelMaximized,
      cpuPanelRect: mergedRect,
      terminalMode:
        parsed.terminalMode === 'floating' ||
        parsed.terminalMode === 'docked' ||
        parsed.terminalMode === 'hidden'
          ? parsed.terminalMode
          : DEFAULT_WORKSPACE_LAYOUT.terminalMode,
      terminalAutoOpen:
        typeof parsed.terminalAutoOpen === 'boolean'
          ? parsed.terminalAutoOpen
          : DEFAULT_WORKSPACE_LAYOUT.terminalAutoOpen,
      terminalMinimized:
        typeof parsed.terminalMinimized === 'boolean'
          ? parsed.terminalMinimized
          : DEFAULT_WORKSPACE_LAYOUT.terminalMinimized,
      terminalMaximized:
        typeof parsed.terminalMaximized === 'boolean'
          ? parsed.terminalMaximized
          : DEFAULT_WORKSPACE_LAYOUT.terminalMaximized,
      terminalRect: mergedTerminalRect,
    };
  } catch {
    return { ...DEFAULT_WORKSPACE_LAYOUT };
  }
}

export function savePersistedLayout(layout: PersistedWorkspaceLayout): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LAYOUT_STORAGE_KEY, JSON.stringify(layout));
  } catch {
    // Ignore storage quota or private browsing failures silently
  }
}

interface WorkspaceUiState extends PersistedWorkspaceLayout {
  selectedComponentId: string | null;
  selectedComponentIds: string[];
  selectedWireId: string | null;
  selectedCpuId: string | null;
  cpuPanelOpen: boolean;
  canvasMaximized: boolean;
  preMaximizeState: { leftOpen: boolean; rightOpen: boolean; dockOpen: boolean } | null;

  selectComponent: (id: string | null, isCpu?: boolean) => void;
  toggleComponentSelection: (id: string, isCpu?: boolean) => void;
  setSelectedComponentIds: (ids: string[]) => void;
  selectWire: (id: string | null) => void;
  selectCpu: (id: string | null) => void;

  setCpuPanelOpen: (open: boolean) => void;
  setCpuPanelMode: (mode: 'floating' | 'docked') => void;
  setCpuPanelMinimized: (minimized: boolean) => void;
  setCpuPanelMaximized: (maximized: boolean) => void;
  setCpuPanelRect: (rect: PanelRect) => void;

  setTerminalMode: (mode: 'floating' | 'docked' | 'hidden') => void;
  setTerminalAutoOpen: (auto: boolean) => void;
  setTerminalMinimized: (minimized: boolean) => void;
  setTerminalMaximized: (maximized: boolean) => void;
  setTerminalRect: (rect: PanelRect) => void;

  setLeftOpen: (open: boolean) => void;
  setRightOpen: (open: boolean) => void;
  setDockOpen: (open: boolean) => void;
  setLeftWidth: (width: number) => void;
  setRightWidth: (width: number) => void;
  setDockHeight: (height: number) => void;
  setLeftTab: (tab: LeftPanelTab) => void;
  setRightTab: (tab: RightPanelTab) => void;
  setDockTab: (tab: DockTab) => void;
  setGridVisible: (visible: boolean) => void;
  setSnapToGrid: (snap: boolean) => void;
  toggleCanvasMaximized: () => void;
  resetLayout: () => void;
  resetSelection: () => void;
}

function extractPersisted(s: WorkspaceUiState): PersistedWorkspaceLayout {
  return {
    leftWidth: s.leftWidth,
    rightWidth: s.rightWidth,
    dockHeight: s.dockHeight,
    leftOpen: s.leftOpen,
    rightOpen: s.rightOpen,
    dockOpen: s.dockOpen,
    leftTab: s.leftTab,
    rightTab: s.rightTab,
    dockTab: s.dockTab,
    gridVisible: s.gridVisible,
    snapToGrid: s.snapToGrid,
    cpuPanelMode: s.cpuPanelMode,
    cpuPanelMinimized: s.cpuPanelMinimized,
    cpuPanelMaximized: s.cpuPanelMaximized,
    cpuPanelRect: s.cpuPanelRect,
    terminalMode: s.terminalMode,
    terminalAutoOpen: s.terminalAutoOpen,
    terminalMinimized: s.terminalMinimized,
    terminalMaximized: s.terminalMaximized,
    terminalRect: s.terminalRect,
  };
}

const initialLayout = loadPersistedLayout();

/**
 * Focused UI-only Zustand store for the Unified Simulation Workspace.
 * Layout preferences persist in localStorage separately from project/circuit data.
 * Domain CPU registers, circuit topology, and simulation signals do NOT live here.
 */
export const useWorkspaceUiStore = create<WorkspaceUiState>((set) => {
  const persistUpdate = (updater: (s: WorkspaceUiState) => Partial<WorkspaceUiState>) =>
    set((s) => {
      const next = { ...s, ...updater(s) };
      savePersistedLayout(extractPersisted(next));
      return next;
    });

  return {
    ...initialLayout,
    selectedComponentId: null,
    selectedComponentIds: [],
    selectedWireId: null,
    selectedCpuId: null,
    cpuPanelOpen: false,
    canvasMaximized: false,
    preMaximizeState: null,

    selectComponent: (id, isCpu = false) =>
      set((s) => ({
        selectedComponentId: id,
        selectedComponentIds: id ? [id] : [],
        selectedWireId: null,
        ...(isCpu && id
          ? { selectedCpuId: id, cpuPanelOpen: true, cpuPanelMinimized: false }
          : { selectedCpuId: s.selectedCpuId }),
      })),

    toggleComponentSelection: (id, isCpu = false) =>
      set((s) => {
        const exists = s.selectedComponentIds.includes(id);
        const nextIds = exists
          ? s.selectedComponentIds.filter((x) => x !== id)
          : [...s.selectedComponentIds, id];
        const primary = nextIds[nextIds.length - 1] ?? null;
        return {
          selectedComponentIds: nextIds,
          selectedComponentId: primary,
          selectedWireId: null,
          ...(isCpu && !exists ? { selectedCpuId: id } : {}),
        };
      }),

    setSelectedComponentIds: (ids) =>
      set({
        selectedComponentIds: ids,
        selectedComponentId: ids[ids.length - 1] ?? null,
        selectedWireId: null,
      }),

    selectWire: (id) =>
      set({
        selectedWireId: id,
        selectedComponentId: null,
        selectedComponentIds: [],
      }),

    selectCpu: (id) =>
      set({
        selectedCpuId: id,
        selectedComponentId: id,
        selectedComponentIds: id ? [id] : [],
        selectedWireId: null,
        cpuPanelOpen: Boolean(id),
        cpuPanelMinimized: false,
      }),

    setCpuPanelOpen: (open) =>
      set((s) => ({
        cpuPanelOpen: open,
        cpuPanelMinimized: open ? false : s.cpuPanelMinimized,
      })),

    setCpuPanelMode: (cpuPanelMode) =>
      persistUpdate(() => ({ cpuPanelMode, cpuPanelMaximized: false })),

    setCpuPanelMinimized: (cpuPanelMinimized) =>
      persistUpdate((s) => ({
        cpuPanelMinimized,
        cpuPanelMaximized: cpuPanelMinimized ? false : s.cpuPanelMaximized,
      })),

    setCpuPanelMaximized: (cpuPanelMaximized) =>
      persistUpdate(() => ({
        cpuPanelMaximized,
        cpuPanelMinimized: false,
      })),

    setCpuPanelRect: (rect) =>
      persistUpdate(() => ({ cpuPanelRect: clampPanelRect(rect) })),

    setTerminalMode: (terminalMode) =>
      persistUpdate(() => ({
        terminalMode,
        terminalMinimized: false,
        ...(terminalMode === 'docked' ? { dockOpen: true, dockTab: 'runtime' as DockTab } : {}),
        ...(terminalMode !== 'floating' ? { terminalMaximized: false } : {}),
      })),

    setTerminalAutoOpen: (terminalAutoOpen) =>
      persistUpdate(() => ({ terminalAutoOpen })),

    setTerminalMinimized: (terminalMinimized) =>
      persistUpdate((s) => ({
        terminalMinimized,
        terminalMaximized: terminalMinimized ? false : s.terminalMaximized,
      })),

    setTerminalMaximized: (terminalMaximized) =>
      persistUpdate(() => ({
        terminalMaximized,
        terminalMinimized: false,
      })),

    setTerminalRect: (rect) =>
      persistUpdate(() => ({ terminalRect: clampTerminalRect(rect) })),

    setLeftOpen: (leftOpen) =>
      persistUpdate(() => ({ leftOpen, canvasMaximized: false })),

    setRightOpen: (rightOpen) =>
      persistUpdate(() => ({ rightOpen, canvasMaximized: false })),

    setDockOpen: (dockOpen) =>
      persistUpdate(() => ({ dockOpen, canvasMaximized: false })),

    setLeftWidth: (w) =>
      persistUpdate(() => ({
        leftWidth: clampNumber(w, LAYOUT_BOUNDS.leftWidth.min, LAYOUT_BOUNDS.leftWidth.max),
      })),

    setRightWidth: (w) =>
      persistUpdate(() => ({
        rightWidth: clampNumber(w, LAYOUT_BOUNDS.rightWidth.min, LAYOUT_BOUNDS.rightWidth.max),
      })),

    setDockHeight: (h) =>
      persistUpdate(() => ({
        dockHeight: clampNumber(h, LAYOUT_BOUNDS.dockHeight.min, LAYOUT_BOUNDS.dockHeight.max),
      })),

    setLeftTab: (leftTab) => persistUpdate(() => ({ leftTab })),
    setRightTab: (rightTab) => persistUpdate(() => ({ rightTab })),
    setDockTab: (dockTab) => persistUpdate(() => ({ dockTab })),
    setGridVisible: (gridVisible) => persistUpdate(() => ({ gridVisible })),
    setSnapToGrid: (snapToGrid) => persistUpdate(() => ({ snapToGrid })),

    toggleCanvasMaximized: () =>
      persistUpdate((s) => {
        if (!s.canvasMaximized) {
          return {
            canvasMaximized: true,
            preMaximizeState: {
              leftOpen: s.leftOpen,
              rightOpen: s.rightOpen,
              dockOpen: s.dockOpen,
            },
            leftOpen: false,
            rightOpen: false,
            dockOpen: false,
          };
        }
        const restore = s.preMaximizeState ?? {
          leftOpen: true,
          rightOpen: true,
          dockOpen: true,
        };
        return {
          canvasMaximized: false,
          preMaximizeState: null,
          leftOpen: restore.leftOpen,
          rightOpen: restore.rightOpen,
          dockOpen: restore.dockOpen,
        };
      }),

    resetLayout: () => {
      const next = {
        ...DEFAULT_WORKSPACE_LAYOUT,
        cpuPanelRect: clampPanelRect(DEFAULT_WORKSPACE_LAYOUT.cpuPanelRect),
        terminalRect: clampTerminalRect(DEFAULT_WORKSPACE_LAYOUT.terminalRect),
      };
      savePersistedLayout(next);
      set({
        ...next,
        canvasMaximized: false,
        preMaximizeState: null,
      });
    },

    resetSelection: () =>
      set({
        selectedComponentId: null,
        selectedComponentIds: [],
        selectedWireId: null,
        selectedCpuId: null,
        cpuPanelOpen: false,
      }),
  };
});
