import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clampNumber,
  clampPanelRect,
  DEFAULT_WORKSPACE_LAYOUT,
  LAYOUT_BOUNDS,
  LAYOUT_STORAGE_KEY,
  loadPersistedLayout,
  useWorkspaceUiStore,
} from './workspace-ui-store';

function createMemoryStorage() {
  const store = new Map<string, string>();
  return {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
    clear: () => {
      store.clear();
    },
  };
}

describe('Workspace UI Layout Store & Persistence', () => {
  beforeEach(() => {
    const mockStorage = createMemoryStorage();
    vi.stubGlobal('window', {
      localStorage: mockStorage,
      innerWidth: 1440,
      innerHeight: 900,
    });
    useWorkspaceUiStore.getState().resetLayout();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('clamps numeric panel sizes within defined min/max bounds', () => {
    expect(clampNumber(50, LAYOUT_BOUNDS.leftWidth.min, LAYOUT_BOUNDS.leftWidth.max)).toBe(
      LAYOUT_BOUNDS.leftWidth.min
    );
    expect(clampNumber(999, LAYOUT_BOUNDS.leftWidth.min, LAYOUT_BOUNDS.leftWidth.max)).toBe(
      LAYOUT_BOUNDS.leftWidth.max
    );
    expect(clampNumber(Number.NaN, 200, 420)).toBe(200);
  });

  it('clamps floating CPU programmer panel rectangle inside viewport bounds', () => {
    const clamped = clampPanelRect(
      { x: -120, y: 10, width: 1200, height: 1200 },
      1280,
      720
    );
    expect(clamped.x).toBeGreaterThanOrEqual(8);
    expect(clamped.y).toBeGreaterThanOrEqual(48);
    expect(clamped.width).toBeLessThanOrEqual(LAYOUT_BOUNDS.cpuPanelWidth.max);
    expect(clamped.height).toBeLessThanOrEqual(720 - 72);
  });

  it('persists resized panel dimensions and preferences to localStorage', () => {
    const store = useWorkspaceUiStore.getState();
    store.setLeftWidth(340);
    store.setRightWidth(410);
    store.setDockHeight(310);
    store.setGridVisible(false);
    store.setSnapToGrid(false);
    store.setCpuPanelMode('docked');

    const reloaded = loadPersistedLayout();
    expect(reloaded.leftWidth).toBe(340);
    expect(reloaded.rightWidth).toBe(410);
    expect(reloaded.dockHeight).toBe(310);
    expect(reloaded.gridVisible).toBe(false);
    expect(reloaded.snapToGrid).toBe(false);
    expect(reloaded.cpuPanelMode).toBe('docked');
  });

  it('falls back gracefully when localStorage contains corrupted JSON', () => {
    window.localStorage.setItem(LAYOUT_STORAGE_KEY, '{not-valid-json');
    const loaded = loadPersistedLayout();
    expect(loaded).toEqual(DEFAULT_WORKSPACE_LAYOUT);
  });

  it('maximizes the canvas and restores exact previous panel visibility states', () => {
    const store = useWorkspaceUiStore.getState();
    store.setLeftOpen(true);
    store.setRightOpen(false);
    store.setDockOpen(true);

    store.toggleCanvasMaximized();
    expect(useWorkspaceUiStore.getState().canvasMaximized).toBe(true);
    expect(useWorkspaceUiStore.getState().leftOpen).toBe(false);
    expect(useWorkspaceUiStore.getState().rightOpen).toBe(false);
    expect(useWorkspaceUiStore.getState().dockOpen).toBe(false);

    store.toggleCanvasMaximized();
    expect(useWorkspaceUiStore.getState().canvasMaximized).toBe(false);
    expect(useWorkspaceUiStore.getState().leftOpen).toBe(true);
    expect(useWorkspaceUiStore.getState().rightOpen).toBe(false);
    expect(useWorkspaceUiStore.getState().dockOpen).toBe(true);
  });

  it('restores default layout on resetLayout without throwing', () => {
    const store = useWorkspaceUiStore.getState();
    store.setLeftWidth(400);
    store.setRightWidth(500);
    store.setDockHeight(400);
    store.setLeftOpen(false);

    store.resetLayout();
    const state = useWorkspaceUiStore.getState();
    expect(state.leftWidth).toBe(DEFAULT_WORKSPACE_LAYOUT.leftWidth);
    expect(state.rightWidth).toBe(DEFAULT_WORKSPACE_LAYOUT.rightWidth);
    expect(state.dockHeight).toBe(DEFAULT_WORKSPACE_LAYOUT.dockHeight);
    expect(state.leftOpen).toBe(true);
    expect(state.rightOpen).toBe(true);
    expect(state.dockOpen).toBe(true);
  });

  it('supports multi-component selection toggling cleanly', () => {
    const store = useWorkspaceUiStore.getState();
    store.selectComponent('a');
    store.toggleComponentSelection('b');
    expect(useWorkspaceUiStore.getState().selectedComponentIds).toEqual(['a', 'b']);

    store.toggleComponentSelection('a');
    expect(useWorkspaceUiStore.getState().selectedComponentIds).toEqual(['b']);
  });
});
