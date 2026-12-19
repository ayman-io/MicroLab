import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type WheelEvent as ReactWheelEvent,
} from 'react';
import {
  Copy,
  Cpu,
  Crosshair,
  Grid3x3,
  Keyboard,
  Magnet,
  Maximize2,
  Minimize2,
  Minus,
  Plus,
  RotateCcw,
  RotateCw,
  ScanSearch,
  Trash2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  COMPONENT_CATALOG,
  getPinAbsolutePosition,
} from '@/features/circuit-designer/domain/catalog';
import type { ElectricalDiagnostic } from '@/features/circuit-designer/domain/electrical-validator';
import type {
  CircuitComponent,
  CircuitDocument,
  Position,
} from '@/features/circuit-designer/domain/types';
import type {
  SignalValue,
  SimulationSnapshot,
} from '@/features/circuit-simulation/domain/types';
import {
  DIP40_HEIGHT,
  DIP40_WIDTH,
  resolveIntel8086Pins,
  type ResolvedIntel8086Pin,
} from '@/features/cpu8086/domain/dip40-pinout';
import { formatHex } from '@/features/cpu8086/domain/types';
import type {
  CpuInstanceSnapshot,
  HardwareIoTraceEvent,
} from '@/features/hardware-integration/domain/types';
import type {
  InputInterfaceSnapshot,
  IoDecoderSnapshot,
  OutputLatchSnapshot,
} from '@/features/hardware-integration/domain/generic-io';
import type { PpiSnapshot } from '@/features/ppi8255/domain/ppi8255';

export interface CanvasFocusTarget {
  componentId: string;
  pinId?: string;
  nonce: number;
}

interface CircuitCanvasProps {
  circuit: CircuitDocument;
  snapshot: SimulationSnapshot;
  electricalDiagnostics: ElectricalDiagnostic[];
  cpus: Record<string, CpuInstanceSnapshot>;
  ppis: Record<string, PpiSnapshot>;
  outputLatches?: Record<string, OutputLatchSnapshot>;
  inputInterfaces?: Record<string, InputInterfaceSnapshot>;
  ioDecoders?: Record<string, IoDecoderSnapshot>;
  lastIoEvent?: HardwareIoTraceEvent | null;
  selectedComponentId: string | null;
  selectedComponentIds: string[];
  selectedCpuId: string | null;
  selectedPin: { componentId: string; pinId: string } | null;
  selectedWireId: string | null;
  wireNotice: string | null;
  gridVisible: boolean;
  snapToGrid: boolean;
  canvasMaximized: boolean;
  focusTarget: CanvasFocusTarget | null;
  onToggleGrid: () => void;
  onToggleSnap: () => void;
  onToggleMaximize: () => void;
  onSelectComponent: (id: string | null, isCpu?: boolean) => void;
  onToggleSelectComponent: (id: string, isCpu?: boolean) => void;
  onSelectPin: (componentId: string, pinId: string) => void;
  onSelectWire: (id: string | null) => void;
  onMoveComponents: (moves: { id: string; x: number; y: number }[], commit: boolean) => void;
  onConnectPins: (
    fromCompId: string,
    fromPinId: string,
    toCompId: string,
    toPinId: string
  ) => void;
  onToggleSwitch: (id: string) => void;
  onToggleSwitchBankBit?: (id: string, bit: number) => void;
  onSetButton: (id: string, active: boolean) => void;
  onRotateComponent: (id: string) => void;
  onDuplicateComponent: (id: string) => void;
  onDeleteComponent: (id: string) => void;
  onDeleteWire: (id: string) => void;
  onOpenCpuProgrammer: (id: string) => void;
  onInspectPins: (id: string) => void;
  fitNonce?: number;
}

interface HoveredPinInfo {
  componentId: string;
  componentLabel: string;
  pin: ResolvedIntel8086Pin | null;
  pinLabel: string;
  pinDirection: string;
  signal: SignalValue;
  connectedCount: number;
  screenX: number;
  screenY: number;
}

interface ContextMenuState {
  x: number;
  y: number;
  kind: 'component' | 'wire';
  id: string;
  isCpu?: boolean;
}

const GRID_SIZE = 20;
const DRAG_THRESHOLD_PX = 4;
const ALIGN_TOLERANCE = 6;

function snap(v: number, enabled: boolean): number {
  return enabled ? Math.round(v / GRID_SIZE) * GRID_SIZE : Math.round(v);
}

function signalColor(sig: SignalValue | undefined): string {
  switch (sig) {
    case 'HIGH':
      return 'var(--color-primary)';
    case 'LOW':
      return 'oklch(0.56 0.015 260)';
    case 'HIGH-Z':
      return 'oklch(0.65 0.09 245)';
    default:
      return 'oklch(0.75 0.16 70)';
  }
}

function programStatusLabel(status: CpuInstanceSnapshot['programStatus'] | undefined): string {
  switch (status) {
    case 'loaded':
      return 'LOADED';
    case 'assembled':
      return 'ASSEMBLED';
    case 'error':
      return 'ASM ERR';
    default:
      return 'NO PROG';
  }
}

function resolveLedFill(color?: string, lit?: boolean): string {
  if (!lit) return 'var(--color-muted)';
  switch (color) {
    case 'red':
      return '#ef4444';
    case 'yellow':
    case 'amber':
      return '#eab308';
    case 'green':
      return '#22c55e';
    default:
      return 'var(--color-primary)';
  }
}

function SevenSegBody({
  segments,
  activeLow,
}: {
  segments: (Record<'a' | 'b' | 'c' | 'd' | 'e' | 'f' | 'g', boolean> & { dp?: boolean }) | undefined;
  activeLow?: boolean;
}) {
  const on = (k: 'a' | 'b' | 'c' | 'd' | 'e' | 'f' | 'g' | 'dp') =>
    segments?.[k] ? 'var(--color-primary)' : 'var(--color-muted)';

  return (
    <g transform="translate(26, 22)">
      <rect x="0" y="0" width="58" height="104" rx="6" className="fill-background stroke-border" />
      <rect x="13" y="10" width="28" height="6" rx="3" fill={on('a')} />
      <rect x="40" y="16" width="6" height="27" rx="3" fill={on('b')} />
      <rect x="40" y="49" width="6" height="27" rx="3" fill={on('c')} />
      <rect x="13" y="76" width="28" height="6" rx="3" fill={on('d')} />
      <rect x="8" y="49" width="6" height="27" rx="3" fill={on('e')} />
      <rect x="8" y="16" width="6" height="27" rx="3" fill={on('f')} />
      <rect x="13" y="43" width="28" height="6" rx="3" fill={on('g')} />
      <circle cx="50" cy="79" r="3.5" fill={on('dp')} />
      <text
        x="29"
        y="96"
        textAnchor="middle"
        className="fill-muted-foreground font-mono text-[8px]"
      >
        {activeLow ? 'CA' : 'CC'}
      </text>
    </g>
  );
}

export function CircuitCanvas({
  circuit,
  snapshot,
  electricalDiagnostics,
  cpus,
  ppis,
  outputLatches = {},
  inputInterfaces = {},
  ioDecoders = {},
  lastIoEvent = null,
  selectedComponentId,
  selectedComponentIds,
  selectedCpuId,
  selectedPin,
  selectedWireId,
  wireNotice,
  gridVisible,
  snapToGrid,
  canvasMaximized,
  focusTarget,
  onToggleGrid,
  onToggleSnap,
  onToggleMaximize,
  onSelectComponent,
  onToggleSelectComponent,
  onSelectPin,
  onSelectWire,
  onMoveComponents,
  onConnectPins,
  onToggleSwitch,
  onToggleSwitchBankBit,
  onSetButton,
  onRotateComponent,
  onDuplicateComponent,
  onDeleteComponent,
  onDeleteWire,
  onOpenCpuProgrammer,
  onInspectPins,
  fitNonce,
}: CircuitCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<Position>({ x: 0, y: 0 });
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [hoveredPin, setHoveredPin] = useState<HoveredPinInfo | null>(null);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [alignmentGuides, setAlignmentGuides] = useState<{
    xs: number[];
    ys: number[];
  }>({ xs: [], ys: [] });

  const [dragging, setDragging] = useState<{
    primaryId: string;
    startClientX: number;
    startClientY: number;
    startWorldX: number;
    startWorldY: number;
    active: boolean;
    origins: { id: string; x: number; y: number }[];
  } | null>(null);

  const [panning, setPanning] = useState<{
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  } | null>(null);

  const [pendingPin, setPendingPin] = useState<{
    compId: string;
    pinId: string;
    pos: Position;
  } | null>(null);
  const [pointerWorld, setPointerWorld] = useState<Position | null>(null);

  const compMap = useMemo(
    () => new Map(circuit.components.map((c) => [c.id, c])),
    [circuit.components]
  );

  // Pin connection counts for clear connected vs unconnected styling
  const pinConnectionCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const w of circuit.wires) {
      const k1 = `${w.fromComponentId}:${w.fromPinId}`;
      const k2 = `${w.toComponentId}:${w.toPinId}`;
      map.set(k1, (map.get(k1) ?? 0) + 1);
      map.set(k2, (map.get(k2) ?? 0) + 1);
    }
    return map;
  }, [circuit.wires]);

  const errorDiagnostics = useMemo(
    () => electricalDiagnostics.filter((d) => d.severity === 'error'),
    [electricalDiagnostics]
  );

  const selectedSet = useMemo(() => new Set(selectedComponentIds), [selectedComponentIds]);

  const clientToWorld = useCallback(
    (clientX: number, clientY: number): Position => {
      const rect = svgRef.current?.getBoundingClientRect();
      if (!rect) return { x: 0, y: 0 };
      return {
        x: (clientX - rect.left - pan.x) / zoom,
        y: (clientY - rect.top - pan.y) / zoom,
      };
    },
    [pan, zoom]
  );

  const fitBounds = useCallback((comps: CircuitComponent[], maxZoom = 1.35) => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect || comps.length === 0) {
      setZoom(1);
      setPan({ x: 0, y: 0 });
      return;
    }
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const c of comps) {
      const def = COMPONENT_CATALOG[c.type];
      minX = Math.min(minX, c.position.x - 24);
      minY = Math.min(minY, c.position.y - 24);
      maxX = Math.max(maxX, c.position.x + def.width + 24);
      maxY = Math.max(maxY, c.position.y + def.height + 24);
    }
    const contentW = Math.max(1, maxX - minX);
    const contentH = Math.max(1, maxY - minY);
    const pad = 48;
    const nextZoom = Math.max(
      0.35,
      Math.min(maxZoom, (rect.width - pad * 2) / contentW, (rect.height - pad * 2) / contentH)
    );
    const nextPanX = (rect.width - contentW * nextZoom) / 2 - minX * nextZoom;
    const nextPanY = (rect.height - contentH * nextZoom) / 2 - minY * nextZoom;
    setZoom(Number(nextZoom.toFixed(2)));
    setPan({ x: Math.round(nextPanX), y: Math.round(nextPanY) });
  }, []);

  const handleFitToContent = useCallback(() => {
    fitBounds(circuit.components, 1.35);
  }, [circuit.components, fitBounds]);

  const handleZoomToSelection = useCallback(() => {
    const selected = circuit.components.filter(
      (c) => selectedSet.has(c.id) || c.id === selectedComponentId
    );
    if (selected.length > 0) fitBounds(selected, 1.6);
  }, [circuit.components, selectedSet, selectedComponentId, fitBounds]);

  // Fit triggered externally (e.g. pressing 'F')
  useEffect(() => {
    if (fitNonce && fitNonce > 0) {
      handleFitToContent();
    }
  }, [fitNonce, handleFitToContent]);

  // Smoothly focus/pan toward a pin or component selected in the Pin Inspector
  useEffect(() => {
    if (!focusTarget) return;
    const rect = svgRef.current?.getBoundingClientRect();
    const comp = compMap.get(focusTarget.componentId);
    if (!rect || !comp) return;
    const def = COMPONENT_CATALOG[comp.type];
    let worldX = comp.position.x + def.width / 2;
    let worldY = comp.position.y + def.height / 2;
    if (focusTarget.pinId) {
      const abs = getPinAbsolutePosition(comp, focusTarget.pinId);
      if (abs) {
        worldX = abs.x;
        worldY = abs.y;
      }
    }
    const targetZoom = Math.max(zoom, 1.15);
    setZoom(targetZoom);
    setPan({
      x: Math.round(rect.width / 2 - worldX * targetZoom),
      y: Math.round(rect.height / 2 - worldY * targetZoom),
    });
  }, [focusTarget]);

  // Escape cancels pending wire or closes context menu/shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPendingPin(null);
        setPointerWorld(null);
        setContextMenu(null);
        setShowShortcuts(false);
      }
    };
    const onWindowClick = () => setContextMenu(null);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('click', onWindowClick);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('click', onWindowClick);
    };
  }, []);

  const handleWheel = (e: ReactWheelEvent<SVGSVGElement>) => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect) return;
    const pointerX = e.clientX - rect.left;
    const pointerY = e.clientY - rect.top;
    const worldX = (pointerX - pan.x) / zoom;
    const worldY = (pointerY - pan.y) / zoom;
    const factor = e.deltaY < 0 ? 1.1 : 0.9;
    const nextZoom = Math.max(0.35, Math.min(2.4, Number((zoom * factor).toFixed(2))));
    setZoom(nextZoom);
    setPan({
      x: Math.round(pointerX - worldX * nextZoom),
      y: Math.round(pointerY - worldY * nextZoom),
    });
  };

  const handleBackgroundPointerDown = (e: ReactPointerEvent<SVGSVGElement>) => {
    setContextMenu(null);
    if (e.button === 1 || e.button === 0) {
      const isBg =
        e.target === svgRef.current || (e.target as Element).getAttribute('data-bg') === 'true';
      if (isBg || e.button === 1) {
        if (e.button === 0) {
          onSelectComponent(null, false);
          onSelectWire(null);
          setPendingPin(null);
          setPointerWorld(null);
        }
        setPanning({
          startX: e.clientX,
          startY: e.clientY,
          originX: pan.x,
          originY: pan.y,
        });
      }
    }
  };

  const computeAlignmentGuides = useCallback(
    (primaryId: string, nextX: number, nextY: number, movingIds: Set<string>) => {
      const primary = compMap.get(primaryId);
      if (!primary) return { xs: [], ys: [], snapX: nextX, snapY: nextY };
      const pDef = COMPONENT_CATALOG[primary.type];
      const pCx = nextX + pDef.width / 2;
      const pCy = nextY + pDef.height / 2;
      const xs: number[] = [];
      const ys: number[] = [];
      let adjX = nextX;
      let adjY = nextY;

      for (const other of circuit.components) {
        if (movingIds.has(other.id)) continue;
        const oDef = COMPONENT_CATALOG[other.type];
        const oCx = other.position.x + oDef.width / 2;
        const oCy = other.position.y + oDef.height / 2;

        if (Math.abs(nextX - other.position.x) <= ALIGN_TOLERANCE) {
          xs.push(other.position.x);
          adjX = other.position.x;
        } else if (Math.abs(pCx - oCx) <= ALIGN_TOLERANCE) {
          xs.push(oCx);
          adjX = oCx - pDef.width / 2;
        }

        if (Math.abs(nextY - other.position.y) <= ALIGN_TOLERANCE) {
          ys.push(other.position.y);
          adjY = other.position.y;
        } else if (Math.abs(pCy - oCy) <= ALIGN_TOLERANCE) {
          ys.push(oCy);
          adjY = oCy - pDef.height / 2;
        }
      }
      return { xs, ys, snapX: adjX, snapY: adjY };
    },
    [circuit.components, compMap]
  );

  const handlePointerMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    const world = clientToWorld(e.clientX, e.clientY);
    if (pendingPin) {
      setPointerWorld(world);
    }

    if (dragging) {
      const dist = Math.hypot(
        e.clientX - dragging.startClientX,
        e.clientY - dragging.startClientY
      );
      if (!dragging.active && dist < DRAG_THRESHOLD_PX) return;

      const rawDx = world.x - dragging.startWorldX;
      const rawDy = world.y - dragging.startWorldY;
      const primaryOrigin = dragging.origins.find((o) => o.id === dragging.primaryId);
      if (!primaryOrigin) return;

      let nextPrimaryX = snap(primaryOrigin.x + rawDx, snapToGrid);
      let nextPrimaryY = snap(primaryOrigin.y + rawDy, snapToGrid);

      const movingIds = new Set(dragging.origins.map((o) => o.id));
      const guides = computeAlignmentGuides(
        dragging.primaryId,
        nextPrimaryX,
        nextPrimaryY,
        movingIds
      );
      nextPrimaryX = guides.snapX;
      nextPrimaryY = guides.snapY;
      setAlignmentGuides({ xs: guides.xs, ys: guides.ys });

      const dx = nextPrimaryX - primaryOrigin.x;
      const dy = nextPrimaryY - primaryOrigin.y;
      if (!dragging.active) {
        setDragging({ ...dragging, active: true });
      }
      onMoveComponents(
        dragging.origins.map((o) => ({ id: o.id, x: o.x + dx, y: o.y + dy })),
        false
      );
    } else if (panning) {
      setPan({
        x: panning.originX + (e.clientX - panning.startX),
        y: panning.originY + (e.clientY - panning.startY),
      });
    }
  };

  const handlePointerUp = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (dragging) {
      if (dragging.active) {
        const world = clientToWorld(e.clientX, e.clientY);
        const rawDx = world.x - dragging.startWorldX;
        const rawDy = world.y - dragging.startWorldY;
        const primaryOrigin = dragging.origins.find((o) => o.id === dragging.primaryId);
        if (primaryOrigin) {
          const nextPrimaryX = snap(primaryOrigin.x + rawDx, snapToGrid);
          const nextPrimaryY = snap(primaryOrigin.y + rawDy, snapToGrid);
          const dx = nextPrimaryX - primaryOrigin.x;
          const dy = nextPrimaryY - primaryOrigin.y;
          onMoveComponents(
            dragging.origins.map((o) => ({ id: o.id, x: o.x + dx, y: o.y + dy })),
            true
          );
        }
      }
      setAlignmentGuides({ xs: [], ys: [] });
      setDragging(null);
    }
    if (panning) setPanning(null);
  };

  const handlePinClick = (comp: CircuitComponent, pinId: string) => {
    onSelectPin(comp.id, pinId);
    const abs = getPinAbsolutePosition(comp, pinId);
    if (!abs) return;

    if (!pendingPin) {
      setPendingPin({ compId: comp.id, pinId, pos: abs });
      setPointerWorld(abs);
      return;
    }

    if (pendingPin.compId === comp.id && pendingPin.pinId === pinId) {
      setPendingPin(null);
      setPointerWorld(null);
      return;
    }

    onConnectPins(pendingPin.compId, pendingPin.pinId, comp.id, pinId);
    setPendingPin(null);
    setPointerWorld(null);
  };

  const openComponentMenu = (
    e: React.MouseEvent,
    comp: CircuitComponent,
    isCpu: boolean
  ) => {
    e.preventDefault();
    e.stopPropagation();
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    if (!selectedSet.has(comp.id)) onSelectComponent(comp.id, isCpu);
    setContextMenu({
      x: Math.min(rect.width - 180, Math.max(8, e.clientX - rect.left)),
      y: Math.min(rect.height - 200, Math.max(8, e.clientY - rect.top)),
      kind: 'component',
      id: comp.id,
      isCpu,
    });
  };

  const openWireMenu = (e: React.MouseEvent, wireId: string) => {
    e.preventDefault();
    e.stopPropagation();
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    onSelectWire(wireId);
    setContextMenu({
      x: Math.min(rect.width - 160, Math.max(8, e.clientX - rect.left)),
      y: Math.min(rect.height - 80, Math.max(8, e.clientY - rect.top)),
      kind: 'wire',
      id: wireId,
    });
  };

  return (
    <div
      ref={containerRef}
      className="relative flex h-full min-h-[240px] flex-1 flex-col overflow-hidden bg-background"
    >
      {/* Floating canvas toolbar */}
      <div className="pointer-events-auto absolute top-3 right-3 z-10 flex flex-wrap items-center gap-0.5 rounded-lg border border-border bg-card/95 p-1 shadow-xs backdrop-blur-sm">
        <Button
          variant="ghost"
          size="icon-sm"
          className="h-7 w-7"
          onClick={() => setZoom((z) => Math.max(0.35, Number((z - 0.15).toFixed(2))))}
          aria-label="Zoom out"
          title="Zoom out"
        >
          <Minus className="size-3.5" />
        </Button>
        <span className="w-11 text-center font-mono text-[11px] text-foreground tabular-nums">
          {Math.round(zoom * 100)}%
        </span>
        <Button
          variant="ghost"
          size="icon-sm"
          className="h-7 w-7"
          onClick={() => setZoom((z) => Math.min(2.4, Number((z + 0.15).toFixed(2))))}
          aria-label="Zoom in"
          title="Zoom in (Ctrl/Cmd + Scroll)"
        >
          <Plus className="size-3.5" />
        </Button>
        <div className="mx-0.5 h-4 w-px bg-border" />
        <Button
          variant="ghost"
          size="icon-sm"
          className="h-7 w-7"
          onClick={handleFitToContent}
          aria-label="Fit circuit to view"
          title="Fit to content (F)"
        >
          <ScanSearch className="size-3.5" />
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          className="h-7 w-7"
          onClick={handleZoomToSelection}
          disabled={!selectedComponentId}
          aria-label="Zoom to selection"
          title="Zoom to selection"
        >
          <Crosshair className="size-3.5" />
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          className="h-7 w-7"
          onClick={() => {
            setZoom(1);
            setPan({ x: 0, y: 0 });
          }}
          aria-label="Reset zoom and pan"
          title="Reset view"
        >
          <RotateCcw className="size-3.5" />
        </Button>
        <div className="mx-0.5 h-4 w-px bg-border" />
        <Button
          variant={gridVisible ? 'secondary' : 'ghost'}
          size="icon-sm"
          className="h-7 w-7"
          onClick={onToggleGrid}
          aria-label="Toggle grid visibility"
          aria-pressed={gridVisible}
          title={gridVisible ? 'Hide grid' : 'Show grid'}
        >
          <Grid3x3 className="size-3.5" />
        </Button>
        <Button
          variant={snapToGrid ? 'secondary' : 'ghost'}
          size="icon-sm"
          className="h-7 w-7"
          onClick={onToggleSnap}
          aria-label="Toggle snap to grid"
          aria-pressed={snapToGrid}
          title={snapToGrid ? 'Disable snap to grid' : 'Enable snap to grid'}
        >
          <Magnet className="size-3.5" />
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          className="h-7 w-7"
          onClick={() => setShowShortcuts((v) => !v)}
          aria-label="Show keyboard shortcuts"
          title="Keyboard shortcuts"
        >
          <Keyboard className="size-3.5" />
        </Button>
        <Button
          variant={canvasMaximized ? 'secondary' : 'ghost'}
          size="icon-sm"
          className="hidden h-7 w-7 md:inline-flex"
          onClick={onToggleMaximize}
          aria-label={canvasMaximized ? 'Restore workspace panels' : 'Maximize canvas'}
          title={canvasMaximized ? 'Restore workspace' : 'Maximize canvas'}
        >
          {canvasMaximized ? (
            <Minimize2 className="size-3.5" />
          ) : (
            <Maximize2 className="size-3.5" />
          )}
        </Button>
      </div>

      {/* Keyboard shortcut reference popover */}
      {showShortcuts && (
        <div className="absolute top-14 right-3 z-20 w-60 rounded-lg border border-border bg-card p-3 text-[11px] shadow-md">
          <div className="mb-2 font-semibold text-foreground">Canvas Shortcuts</div>
          <div className="flex flex-col gap-1 text-muted-foreground">
            <div className="flex justify-between">
              <span>Zoom</span>
              <span className="font-mono text-foreground">Ctrl + Scroll</span>
            </div>
            <div className="flex justify-between">
              <span>Pan</span>
              <span className="font-mono text-foreground">Drag background</span>
            </div>
            <div className="flex justify-between">
              <span>Multi-select</span>
              <span className="font-mono text-foreground">Shift + Click</span>
            </div>
            <div className="flex justify-between">
              <span>Fit to content</span>
              <span className="font-mono text-foreground">F</span>
            </div>
            <div className="flex justify-between">
              <span>Cancel wire</span>
              <span className="font-mono text-foreground">Esc</span>
            </div>
            <div className="flex justify-between">
              <span>Undo / Redo</span>
              <span className="font-mono text-foreground">Ctrl+Z / Shift+Z</span>
            </div>
            <div className="flex justify-between">
              <span>Delete</span>
              <span className="font-mono text-foreground">Del / Backspace</span>
            </div>
            <div className="flex justify-between">
              <span>Context menu</span>
              <span className="font-mono text-foreground">Right-click</span>
            </div>
          </div>
        </div>
      )}

      {/* Rich floating hover tooltip for pins */}
      {hoveredPin && !dragging && !panning && (
        <div
          style={{
            left: `${Math.min((containerRef.current?.clientWidth ?? 800) - 240, Math.max(12, hoveredPin.screenX + 14))}px`,
            top: `${Math.min((containerRef.current?.clientHeight ?? 600) - 120, Math.max(48, hoveredPin.screenY + 12))}px`,
          }}
          className="pointer-events-none absolute z-20 w-56 rounded-md border border-border bg-popover p-2 text-[11px] text-popover-foreground shadow-md"
        >
          <div className="flex items-center justify-between gap-2 font-mono">
            <span className="font-semibold text-foreground">
              {hoveredPin.pin
                ? `Pin ${hoveredPin.pin.number} · ${hoveredPin.pin.name}`
                : `${hoveredPin.componentLabel}:${hoveredPin.pinLabel}`}
            </span>
            <span
              className={
                hoveredPin.signal === 'HIGH'
                  ? 'font-semibold text-primary'
                  : hoveredPin.signal === 'UNKNOWN'
                    ? 'text-amber-600 dark:text-amber-300'
                    : 'text-muted-foreground'
              }
            >
              {hoveredPin.signal}
            </span>
          </div>
          <div className="mt-0.5 flex flex-wrap gap-x-2 font-mono text-[10px] text-muted-foreground">
            <span className="uppercase">{hoveredPin.pinDirection}</span>
            {hoveredPin.pin?.activeLow && (
              <span className="text-primary">active-LOW</span>
            )}
            {hoveredPin.pin?.alternateName && (
              <span>alt: {hoveredPin.pin.alternateName}</span>
            )}
            <span>
              {hoveredPin.connectedCount > 0
                ? `${hoveredPin.connectedCount} wire(s)`
                : 'unconnected'}
            </span>
          </div>
          {hoveredPin.pin && (
            <p className="mt-1 leading-snug text-muted-foreground">
              {hoveredPin.pin.description}
            </p>
          )}
        </div>
      )}

      {/* Right-click context menu */}
      {contextMenu && (
        <div
          style={{ left: `${contextMenu.x}px`, top: `${contextMenu.y}px` }}
          onClick={(e) => e.stopPropagation()}
          className="absolute z-30 flex w-44 flex-col rounded-md border border-border bg-popover p-1 text-xs shadow-lg"
        >
          {contextMenu.kind === 'component' ? (
            <>
              {contextMenu.isCpu && (
                <button
                  type="button"
                  onClick={() => {
                    onOpenCpuProgrammer(contextMenu.id);
                    setContextMenu(null);
                  }}
                  className="flex items-center gap-2 rounded px-2 py-1.5 text-left hover:bg-muted cursor-pointer"
                >
                  <Cpu className="size-3.5 text-primary" />
                  Program 8086
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  onInspectPins(contextMenu.id);
                  setContextMenu(null);
                }}
                className="flex items-center gap-2 rounded px-2 py-1.5 text-left hover:bg-muted cursor-pointer"
              >
                <Crosshair className="size-3.5" />
                Inspect Pins
              </button>
              <button
                type="button"
                onClick={() => {
                  onRotateComponent(contextMenu.id);
                  setContextMenu(null);
                }}
                className="flex items-center gap-2 rounded px-2 py-1.5 text-left hover:bg-muted cursor-pointer"
              >
                <RotateCw className="size-3.5" />
                Rotate 90°
              </button>
              <button
                type="button"
                onClick={() => {
                  onDuplicateComponent(contextMenu.id);
                  setContextMenu(null);
                }}
                className="flex items-center gap-2 rounded px-2 py-1.5 text-left hover:bg-muted cursor-pointer"
              >
                <Copy className="size-3.5" />
                Duplicate
              </button>
              <button
                type="button"
                onClick={() => {
                  const comp = compMap.get(contextMenu.id);
                  if (comp) fitBounds([comp], 1.5);
                  setContextMenu(null);
                }}
                className="flex items-center gap-2 rounded px-2 py-1.5 text-left hover:bg-muted cursor-pointer"
              >
                <ScanSearch className="size-3.5" />
                Zoom to Part
              </button>
              <div className="my-1 h-px bg-border" />
              <button
                type="button"
                onClick={() => {
                  onDeleteComponent(contextMenu.id);
                  setContextMenu(null);
                }}
                className="flex items-center gap-2 rounded px-2 py-1.5 text-left text-destructive hover:bg-destructive/10 cursor-pointer"
              >
                <Trash2 className="size-3.5" />
                Delete
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => {
                onDeleteWire(contextMenu.id);
                setContextMenu(null);
              }}
              className="flex items-center gap-2 rounded px-2 py-1.5 text-left text-destructive hover:bg-destructive/10 cursor-pointer"
            >
              <Trash2 className="size-3.5" />
              Delete Wire
            </button>
          )}
        </div>
      )}

      {/* Notices */}
      {(wireNotice ||
        pendingPin ||
        selectedComponentIds.length > 1 ||
        errorDiagnostics.length > 0 ||
        snapshot.conflicts.length > 0 ||
        snapshot.oscillationDetected) && (
        <div className="pointer-events-none absolute bottom-3 left-3 z-10 flex max-w-md flex-col gap-1">
          {pendingPin && (
            <div className="rounded-md border border-primary/60 bg-card/95 px-2.5 py-1 text-xs text-foreground shadow-sm">
              Wiring from <span className="font-mono font-semibold">{pendingPin.pinId}</span> · Click destination pin or press <span className="font-mono">Esc</span> to cancel
            </div>
          )}
          {selectedComponentIds.length > 1 && (
            <div className="rounded-md border border-border bg-card/95 px-2.5 py-1 text-xs text-muted-foreground shadow-sm">
              {selectedComponentIds.length} components selected · Drag to move together
            </div>
          )}
          {wireNotice && (
            <div className="rounded-md border border-destructive/40 bg-card/95 px-2.5 py-1 text-xs text-destructive shadow-sm">
              {wireNotice}
            </div>
          )}
          {errorDiagnostics.length > 0 && (
            <div className="rounded-md border border-destructive/40 bg-card/95 px-2.5 py-1 text-xs text-destructive shadow-sm">
              {errorDiagnostics[0].message}
              {errorDiagnostics.length > 1 ? ` (+${errorDiagnostics.length - 1} more)` : ''}
            </div>
          )}
          {snapshot.conflicts.length > 0 && (
            <div className="rounded-md border border-amber-500/40 bg-card/95 px-2.5 py-1 text-xs text-amber-600 dark:text-amber-300 shadow-sm">
              {snapshot.conflicts[0]}
            </div>
          )}
          {snapshot.oscillationDetected && (
            <div className="rounded-md border border-amber-500/40 bg-card/95 px-2.5 py-1 text-xs text-amber-600 dark:text-amber-300 shadow-sm">
              Feedback loop stabilized at iteration limit
            </div>
          )}
        </div>
      )}

      {circuit.components.length === 0 && (
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-6 text-center">
          <p className="text-sm font-medium text-foreground">
            Empty circuit canvas
          </p>
          <p className="mt-1 max-w-sm text-xs text-muted-foreground">
            Add an Intel 8086 (DIP-40), I/O Address Decoder, Output Latch, Input Interface, switches, gates, LEDs, or open a ready-to-run Hardware Example.
          </p>
        </div>
      )}

      <svg
        ref={svgRef}
        onPointerDown={handleBackgroundPointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={handlePointerUp}
        onWheel={handleWheel}
        style={
          gridVisible
            ? {
                backgroundImage:
                  'radial-gradient(var(--color-border) 1px, transparent 1px)',
                backgroundSize: `${GRID_SIZE * zoom}px ${GRID_SIZE * zoom}px`,
                backgroundPosition: `${pan.x}px ${pan.y}px`,
              }
            : undefined
        }
        className="h-full w-full touch-none select-none cursor-grab active:cursor-grabbing"
        role="application"
        aria-label="Interactive digital circuit and Intel 8086 DIP-40 microprocessor canvas"
      >
        <g transform={`translate(${pan.x}, ${pan.y}) scale(${zoom})`}>
          {/* Alignment & spacing guides during component dragging */}
          {alignmentGuides.xs.map((x, i) => (
            <line
              key={`gx-${i}`}
              x1={x}
              y1={-4000}
              x2={x}
              y2={4000}
              stroke="var(--color-primary)"
              strokeOpacity={0.45}
              strokeWidth={1 / zoom}
              strokeDasharray={`${4 / zoom} ${4 / zoom}`}
              className="pointer-events-none"
            />
          ))}
          {alignmentGuides.ys.map((y, i) => (
            <line
              key={`gy-${i}`}
              x1={-4000}
              y1={y}
              x2={4000}
              y2={y}
              stroke="var(--color-primary)"
              strokeOpacity={0.45}
              strokeWidth={1 / zoom}
              strokeDasharray={`${4 / zoom} ${4 / zoom}`}
              className="pointer-events-none"
            />
          ))}

          {/* Logical CPU-to-8255 I/O bus indicators (distinct from the 40 physical DIP pins) */}
          {circuit.components
            .filter((c) => c.type === 'cpu-8086')
            .flatMap((cpuComp) => {
              const linked = cpus[cpuComp.id]?.connectedPpiIds ?? [];
              return linked.map((ppiId) => {
                const ppiComp = compMap.get(ppiId);
                if (!ppiComp) return null;
                const ppiDef = COMPONENT_CATALOG[ppiComp.type];
                const startX = cpuComp.position.x + DIP40_WIDTH / 2;
                const startY = cpuComp.position.y + DIP40_HEIGHT;
                const endX = ppiComp.position.x + ppiDef.width / 2;
                const endY = ppiComp.position.y;
                const midY = Math.max(startY, endY) + 28;
                const d = `M ${startX} ${startY} C ${startX} ${midY}, ${endX} ${Math.min(startY, endY) - 24}, ${endX} ${endY}`;
                return (
                  <g key={`logical-bus-${cpuComp.id}-${ppiId}`} className="pointer-events-none">
                    <path
                      d={d}
                      fill="none"
                      stroke="var(--color-primary)"
                      strokeOpacity={0.38}
                      strokeWidth={1.75}
                      strokeDasharray="6 5"
                    />
                  </g>
                );
              });
            })}

          {/* Physical electrical wires */}
          {circuit.wires.map((wire) => {
            const fromComp = compMap.get(wire.fromComponentId);
            const toComp = compMap.get(wire.toComponentId);
            if (!fromComp || !toComp) return null;
            const a = getPinAbsolutePosition(fromComp, wire.fromPinId);
            const b = getPinAbsolutePosition(toComp, wire.toPinId);
            if (!a || !b) return null;
            const midX = (a.x + b.x) / 2;
            const sig = snapshot.wireValues[wire.id];
            const isSelected = selectedWireId === wire.id;
            const isPinHighlighted = Boolean(
              selectedPin &&
                ((wire.fromComponentId === selectedPin.componentId &&
                  wire.fromPinId === selectedPin.pinId) ||
                  (wire.toComponentId === selectedPin.componentId &&
                    wire.toPinId === selectedPin.pinId))
            );
            const d = `M ${a.x} ${a.y} C ${midX} ${a.y}, ${midX} ${b.y}, ${b.x} ${b.y}`;
            return (
              <g
                key={wire.id}
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectComponent(null, false);
                  onSelectWire(wire.id);
                }}
                onContextMenu={(e) => openWireMenu(e, wire.id)}
                className="cursor-pointer"
              >
                <path d={d} fill="none" stroke="transparent" strokeWidth="14" />
                {isPinHighlighted && !isSelected && (
                  <path
                    d={d}
                    fill="none"
                    stroke="var(--color-primary)"
                    strokeOpacity={0.32}
                    strokeWidth={6}
                  />
                )}
                <path
                  d={d}
                  fill="none"
                  stroke={
                    isSelected
                      ? 'var(--color-destructive)'
                      : isPinHighlighted
                        ? 'var(--color-primary)'
                        : signalColor(sig)
                  }
                  strokeWidth={
                    isSelected ? 3 : isPinHighlighted ? 2.75 : sig === 'HIGH' ? 2.25 : 1.65
                  }
                  strokeDasharray={sig === 'UNKNOWN' ? '4 3' : undefined}
                />
              </g>
            );
          })}

          {/* Smooth bezier wire preview while connecting pins */}
          {pendingPin && pointerWorld && (
            <path
              d={`M ${pendingPin.pos.x} ${pendingPin.pos.y} C ${(pendingPin.pos.x + pointerWorld.x) / 2} ${pendingPin.pos.y}, ${(pendingPin.pos.x + pointerWorld.x) / 2} ${pointerWorld.y}, ${pointerWorld.x} ${pointerWorld.y}`}
              fill="none"
              stroke="var(--color-primary)"
              strokeWidth="2.25"
              strokeDasharray="6 4"
              className="pointer-events-none"
            />
          )}

          {/* Components */}
          {circuit.components.map((comp) => {
            const def = COMPONENT_CATALOG[comp.type];
            const isCpu = comp.type === 'cpu-8086';
            const isSelected =
              selectedComponentId === comp.id || selectedSet.has(comp.id);
            const isActiveCpu = isCpu && selectedCpuId === comp.id;
            const cx = def.width / 2;
            const cy = def.height / 2;
            const ledState = snapshot.leds[comp.id];
            const bankState = snapshot.ledBanks?.[comp.id];
            const segState = snapshot.sevenSegs[comp.id];
            const cpuSnap = isCpu ? cpus[comp.id] : undefined;
            const ppiSnap = comp.type === 'ppi-8255' ? ppis[comp.id] : undefined;
            const latchSnap = comp.type === 'output-latch-8' ? outputLatches[comp.id] : undefined;
            const inputSnap = comp.type === 'input-interface-8' ? inputInterfaces[comp.id] : undefined;
            const decoderSnap = comp.type === 'io-decoder' ? ioDecoders[comp.id] : undefined;
            const isActivePeripheral = Boolean(lastIoEvent && lastIoEvent.peripheralId === comp.id);
            const effectiveMode =
              cpuSnap?.operatingMode ?? comp.properties.cpuConfig?.operatingMode ?? 'minimum';
            const resolvedDipPins = isCpu ? resolveIntel8086Pins(effectiveMode) : null;

            return (
              <g
                key={comp.id}
                transform={`translate(${comp.position.x}, ${comp.position.y}) rotate(${comp.rotation} ${cx} ${cy})`}
                onPointerDown={(e) => {
                  if (e.button !== 0) return;
                  e.stopPropagation();
                  onSelectWire(null);
                  if (e.shiftKey) {
                    onToggleSelectComponent(comp.id, isCpu);
                    return;
                  }
                  const alreadyInMulti = selectedSet.has(comp.id) && selectedSet.size > 1;
                  if (!alreadyInMulti) {
                    onSelectComponent(comp.id, isCpu);
                  }
                  const movingComps = alreadyInMulti
                    ? circuit.components.filter((c) => selectedSet.has(c.id))
                    : [comp];
                  const world = clientToWorld(e.clientX, e.clientY);
                  setDragging({
                    primaryId: comp.id,
                    startClientX: e.clientX,
                    startClientY: e.clientY,
                    startWorldX: world.x,
                    startWorldY: world.y,
                    active: false,
                    origins: movingComps.map((c) => ({
                      id: c.id,
                      x: c.position.x,
                      y: c.position.y,
                    })),
                  });
                }}
                onContextMenu={(e) => openComponentMenu(e, comp, isCpu)}
                className={isCpu ? 'cursor-pointer' : 'cursor-move'}
              >
                {/* Intel 8086 physical 40-pin DIP IC body */}
                {isCpu && resolvedDipPins ? (
                  <g>
                    {/* Dark charcoal epoxy DIP-40 package */}
                    <rect
                      x={10}
                      y={0}
                      width={DIP40_WIDTH - 20}
                      height={DIP40_HEIGHT}
                      rx={8}
                      fill="oklch(0.175 0.008 260)"
                      stroke={
                        isSelected || isActiveCpu
                          ? 'var(--color-primary)'
                          : 'oklch(0.32 0.01 260)'
                      }
                      strokeWidth={isSelected || isActiveCpu ? 2.25 : 1.5}
                    />
                    {/* Crisp inner recess border */}
                    <rect
                      x={15}
                      y={6}
                      width={DIP40_WIDTH - 30}
                      height={DIP40_HEIGHT - 12}
                      rx={5}
                      fill="none"
                      stroke="oklch(0.28 0.008 260)"
                      strokeWidth="0.75"
                    />
                    {/* Orientation notch at top center */}
                    <path
                      d={`M ${DIP40_WIDTH / 2 - 14} 0 A 14 10 0 0 0 ${DIP40_WIDTH / 2 + 14} 0`}
                      fill="var(--color-background)"
                      stroke={
                        isSelected || isActiveCpu
                          ? 'var(--color-primary)'
                          : 'oklch(0.36 0.01 260)'
                      }
                      strokeWidth="1.25"
                    />
                    {/* Pin 1 dimple marker */}
                    <circle cx={26} cy={22} r={3.25} fill="oklch(0.48 0.01 260)" />
                    <circle cx={26} cy={22} r={1.25} fill="oklch(0.28 0.01 260)" />

                    {/* Center silkscreen marking */}
                    <g transform={`translate(${DIP40_WIDTH / 2}, ${DIP40_HEIGHT / 2})`}>
                      <text
                        x={0}
                        y={-42}
                        textAnchor="middle"
                        className="font-mono text-[9.5px] font-semibold tracking-widest"
                        fill="oklch(0.74 0.01 260)"
                      >
                        INTEL
                      </text>
                      <text
                        x={0}
                        y={-18}
                        textAnchor="middle"
                        className="font-mono text-[21px] font-bold tracking-tight"
                        fill="oklch(0.96 0.004 260)"
                      >
                        8086
                      </text>
                      <text
                        x={0}
                        y={-2}
                        textAnchor="middle"
                        className="font-mono text-[8px]"
                        fill="oklch(0.64 0.01 260)"
                      >
                        DIP-40 · {comp.label}
                      </text>

                      {/* Operating mode indicator */}
                      <text
                        x={0}
                        y={20}
                        textAnchor="middle"
                        className="font-mono text-[8.5px] font-semibold"
                        fill="var(--color-primary)"
                      >
                        {effectiveMode === 'minimum' ? 'MIN MODE' : 'MAX MODE'}
                      </text>
                      <text
                        x={0}
                        y={32}
                        textAnchor="middle"
                        className="font-mono text-[7.5px]"
                        fill="oklch(0.62 0.01 260)"
                      >
                        {cpuSnap?.modeSource === 'pin-33' ? 'PIN 33 EXT' : 'CONFIG'}
                      </text>

                      {/* Live CS:IP readout */}
                      <text
                        x={0}
                        y={54}
                        textAnchor="middle"
                        className="font-mono text-[9px] font-semibold tabular-nums"
                        fill="oklch(0.92 0.005 260)"
                      >
                        {cpuSnap
                          ? `${formatHex(cpuSnap.cpu.registers.CS)}:${formatHex(cpuSnap.cpu.registers.IP)}`
                          : '1000:0000'}
                      </text>
                      <text
                        x={0}
                        y={68}
                        textAnchor="middle"
                        className="font-mono text-[7.5px] font-semibold"
                        fill={
                          cpuSnap?.executionStatus === 'fault'
                            ? 'var(--color-destructive)'
                            : cpuSnap?.executionStatus === 'halted'
                              ? 'var(--color-primary)'
                              : 'oklch(0.76 0.01 260)'
                        }
                      >
                        {cpuSnap?.executionStatus?.toUpperCase() ?? 'READY'} · {programStatusLabel(cpuSnap?.programStatus)}
                      </text>
                    </g>

                    {/* 40 Physical DIP Pins */}
                    {resolvedDipPins.map((pin) => {
                      const defPin = def.pins.find((p) => p.id === pin.pinId);
                      if (!defPin) return null;
                      const sig = snapshot.pinValues[`${comp.id}:${pin.pinId}`] ?? 'UNKNOWN';
                      const isPending =
                        pendingPin?.compId === comp.id && pendingPin.pinId === pin.pinId;
                      const isPinSelected =
                        selectedPin?.componentId === comp.id && selectedPin.pinId === pin.pinId;
                      const isHovered =
                        hoveredPin?.componentId === comp.id &&
                        hoveredPin.pin?.pinId === pin.pinId;
                      const connCount = pinConnectionCounts.get(`${comp.id}:${pin.pinId}`) ?? 0;
                      const isConnected = connCount > 0;
                      const isLeft = pin.side === 'left';
                      const leadX = isLeft ? 0 : DIP40_WIDTH - 10;

                      return (
                        <g
                          key={pin.pinId}
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={(e) => {
                            e.stopPropagation();
                            handlePinClick(comp, pin.pinId);
                          }}
                          onPointerEnter={(e) => {
                            const rect = containerRef.current?.getBoundingClientRect();
                            if (!rect) return;
                            setHoveredPin({
                              componentId: comp.id,
                              componentLabel: comp.label,
                              pin,
                              pinLabel: pin.name,
                              pinDirection: pin.direction,
                              signal: sig,
                              connectedCount: connCount,
                              screenX: e.clientX - rect.left,
                              screenY: e.clientY - rect.top,
                            });
                          }}
                          onPointerLeave={() => setHoveredPin(null)}
                          className="cursor-crosshair"
                        >
                          {/* Subtle hover/selection row highlight */}
                          {(isPinSelected || isHovered || isPending) && (
                            <rect
                              x={isLeft ? 15 : DIP40_WIDTH - 76}
                              y={defPin.offsetY - 8}
                              width={61}
                              height={16}
                              rx={3}
                              fill="var(--color-primary)"
                              fillOpacity={isPinSelected || isPending ? 0.22 : 0.12}
                            />
                          )}
                          {/* Metallic IC leg stub */}
                          <rect
                            x={leadX}
                            y={defPin.offsetY - 3}
                            width={10}
                            height={6}
                            rx={1}
                            fill={
                              isPinSelected || isPending || isHovered
                                ? 'var(--color-primary)'
                                : isConnected
                                  ? 'oklch(0.88 0.01 260)'
                                  : 'oklch(0.50 0.01 260)'
                            }
                          />
                          {/* Generous invisible hit area without changing geometry */}
                          <circle
                            cx={defPin.offsetX}
                            cy={defPin.offsetY}
                            r={10}
                            fill="transparent"
                          />
                          {/* Electrical state terminal dot */}
                          <circle
                            cx={defPin.offsetX}
                            cy={defPin.offsetY}
                            r={isPinSelected || isPending ? 5.5 : isHovered ? 4.75 : isConnected ? 3.75 : 3.25}
                            fill={isPending ? 'var(--color-primary)' : signalColor(sig)}
                            stroke={
                              isPinSelected || isHovered
                                ? 'var(--color-primary)'
                                : isConnected
                                  ? 'oklch(0.96 0.005 260)'
                                  : 'oklch(0.22 0.008 260)'
                            }
                            strokeWidth={isPinSelected ? 2 : 1.1}
                          />
                          {/* Physical pin number */}
                          <text
                            x={isLeft ? 18 : DIP40_WIDTH - 18}
                            y={defPin.offsetY + 2.8}
                            textAnchor={isLeft ? 'start' : 'end'}
                            className="font-mono text-[7.5px] tabular-nums"
                            fill={
                              isPinSelected || isHovered
                                ? 'oklch(0.95 0.005 260)'
                                : 'oklch(0.62 0.01 260)'
                            }
                          >
                            {pin.number}
                          </text>
                          {/* Signal label (mode-aware, active-low clearly tinted & accented) */}
                          <text
                            x={isLeft ? 32 : DIP40_WIDTH - 32}
                            y={defPin.offsetY + 2.8}
                            textAnchor={isLeft ? 'start' : 'end'}
                            className="font-mono text-[7.5px] font-medium"
                            fill={
                              isPinSelected || isHovered
                                ? 'var(--color-primary)'
                                : pin.activeLow
                                  ? 'oklch(0.86 0.11 128)'
                                  : pin.category === 'power'
                                    ? 'oklch(0.84 0.13 75)'
                                    : isConnected
                                      ? 'oklch(0.94 0.005 260)'
                                      : 'oklch(0.76 0.01 260)'
                            }
                          >
                            {pin.name}
                          </text>
                        </g>
                      );
                    })}
                  </g>
                ) : (
                  /* Standard component chassis */
                  <rect
                    x={0}
                    y={0}
                    width={def.width}
                    height={def.height}
                    rx={8}
                    fill="var(--color-card)"
                    stroke={isSelected ? 'var(--color-primary)' : 'var(--color-border)'}
                    strokeWidth={isSelected ? 2 : 1.25}
                  />
                )}

                {/* Non-CPU type-specific interiors */}
                {comp.type === 'switch' && (
                  <g
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleSwitch(comp.id);
                    }}
                    className="cursor-pointer"
                  >
                    <rect
                      x={12}
                      y={12}
                      width={36}
                      height={20}
                      rx={10}
                      fill={comp.properties.active ? 'var(--color-primary)' : 'var(--color-muted)'}
                      stroke="var(--color-border)"
                    />
                    <circle
                      cx={comp.properties.active ? 38 : 22}
                      cy={22}
                      r={7}
                      fill="var(--color-background)"
                    />
                    <text
                      x={62}
                      y={26}
                      textAnchor="middle"
                      className="fill-foreground font-mono text-[11px] font-semibold"
                    >
                      {comp.properties.active ? '1' : '0'}
                    </text>
                  </g>
                )}

                {comp.type === 'button' && (
                  <g
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      onSetButton(comp.id, true);
                    }}
                    onPointerUp={(e) => {
                      e.stopPropagation();
                      onSetButton(comp.id, false);
                    }}
                    onPointerLeave={() => {
                      if (comp.properties.active) onSetButton(comp.id, false);
                    }}
                    className="cursor-pointer"
                  >
                    <circle
                      cx={32}
                      cy={22}
                      r={12}
                      fill={comp.properties.active ? 'var(--color-primary)' : 'var(--color-muted)'}
                      stroke="var(--color-border)"
                      strokeWidth="1.5"
                    />
                    <text
                      x={59}
                      y={26}
                      textAnchor="middle"
                      className="fill-foreground font-mono text-[10px]"
                    >
                      PB
                    </text>
                  </g>
                )}

                {isActivePeripheral && (
                  <rect
                    x={-5}
                    y={-5}
                    width={def.width + 10}
                    height={def.height + 10}
                    rx={10}
                    fill="none"
                    stroke="var(--color-primary)"
                    strokeWidth="2"
                    strokeDasharray="4 3"
                    className="pointer-events-none"
                  />
                )}

                {comp.type === 'led' && (
                  <g>
                    <circle
                      cx={34}
                      cy={20}
                      r={11}
                      fill={resolveLedFill(comp.properties.color, ledState?.lit)}
                      stroke={ledState?.lit ? resolveLedFill(comp.properties.color, true) : 'var(--color-border)'}
                      strokeWidth="1.5"
                    />
                    <text
                      x={34}
                      y={23.5}
                      textAnchor="middle"
                      className={
                        ledState?.lit
                          ? 'fill-primary-foreground font-mono text-[9px] font-bold'
                          : 'fill-muted-foreground font-mono text-[9px]'
                      }
                    >
                      {ledState?.lit ? '1' : ledState?.signal === 'UNKNOWN' ? '?' : '0'}
                    </text>
                  </g>
                )}

                {(comp.type === 'led-array' || comp.type === 'led-bank-8') && (
                  <g>
                    {Array.from({ length: comp.type === 'led-array' ? 4 : 8 }, (_, i) => {
                      const lit = bankState?.bits[i] ?? false;
                      const ledFill = resolveLedFill(comp.properties.color, lit);
                      const cyBit = 24 + i * 22;
                      return (
                        <g key={i}>
                          <text
                            x={14}
                            y={cyBit + 3}
                            textAnchor="start"
                            className="fill-muted-foreground font-mono text-[8.5px]"
                          >
                            D{i}
                          </text>
                          <circle
                            cx={def.width - 26}
                            cy={cyBit}
                            r={7.5}
                            fill={ledFill}
                            stroke={lit ? ledFill : 'var(--color-border)'}
                            strokeWidth="1.25"
                          />
                        </g>
                      );
                    })}
                    <text
                      x={def.width / 2}
                      y={def.height - 6}
                      textAnchor="middle"
                      className="fill-primary font-mono text-[8.5px] font-semibold tabular-nums"
                    >
                      {formatHex(bankState?.value ?? 0, 2)}H
                    </text>
                  </g>
                )}

                {comp.type === 'input-switch-bank-8' && (
                  <g>
                    {Array.from({ length: 8 }, (_, i) => {
                      const active = Boolean(comp.properties.switchStates?.[i]);
                      const cyBit = 24 + i * 22;
                      return (
                        <g
                          key={i}
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            onToggleSwitchBankBit?.(comp.id, i);
                          }}
                          className="cursor-pointer"
                        >
                          <rect
                            x={12}
                            y={cyBit - 7}
                            width={28}
                            height={14}
                            rx={7}
                            fill={active ? 'var(--color-primary)' : 'var(--color-muted)'}
                            stroke="var(--color-border)"
                          />
                          <circle
                            cx={active ? 33 : 19}
                            cy={cyBit}
                            r={5}
                            fill="var(--color-background)"
                          />
                          <text
                            x={48}
                            y={cyBit + 3}
                            textAnchor="start"
                            className="fill-foreground font-mono text-[9px] font-semibold"
                          >
                            {active ? '1' : '0'}
                          </text>
                          <text
                            x={def.width - 10}
                            y={cyBit + 3}
                            textAnchor="end"
                            className="fill-muted-foreground font-mono text-[8.5px]"
                          >
                            D{i}
                          </text>
                        </g>
                      );
                    })}
                    <text
                      x={def.width / 2}
                      y={def.height - 6}
                      textAnchor="middle"
                      className="fill-primary font-mono text-[8.5px] font-semibold tabular-nums"
                    >
                      {formatHex(
                        (comp.properties.switchStates ?? []).reduce(
                          (acc, on, idx) => (on ? acc | (1 << idx) : acc),
                          0
                        ),
                        2
                      )}
                      H
                    </text>
                  </g>
                )}

                {comp.type === 'io-decoder' && (
                  <g>
                    <text
                      x={def.width / 2}
                      y={44}
                      textAnchor="middle"
                      className="fill-foreground font-mono text-[10.5px] font-semibold"
                    >
                      I/O DECODER
                    </text>
                    <text
                      x={def.width / 2}
                      y={60}
                      textAnchor="middle"
                      className="fill-primary font-mono text-[9.5px] tabular-nums"
                    >
                      {formatHex(comp.properties.ioAddress ?? 0x0300, 4)}–
                      {formatHex(comp.properties.ioAddressEnd ?? (comp.properties.ioAddress ?? 0x0300) + 3, 4)}H
                    </text>
                    <text
                      x={def.width / 2}
                      y={76}
                      textAnchor="middle"
                      className="fill-muted-foreground font-mono text-[8.5px]"
                    >
                      {decoderSnap?.activeSlot !== null && decoderSnap?.activeSlot !== undefined
                        ? `ACTIVE CS${decoderSnap.activeSlot}`
                        : 'IDLE'}
                    </text>
                  </g>
                )}

                {comp.type === 'output-latch-8' && (
                  <g>
                    <text
                      x={def.width / 2 - 4}
                      y={32}
                      textAnchor="middle"
                      className="fill-foreground font-mono text-[10px] font-semibold"
                    >
                      OUT LATCH
                    </text>
                    <text
                      x={def.width / 2 - 4}
                      y={48}
                      textAnchor="middle"
                      className="fill-muted-foreground font-mono text-[9px] tabular-nums"
                    >
                      PORT {formatHex(comp.properties.ioAddress ?? 0x0300, 4)}H
                    </text>
                    <text
                      x={def.width / 2 - 4}
                      y={72}
                      textAnchor="middle"
                      className="fill-primary font-mono text-[16px] font-bold tabular-nums"
                    >
                      {formatHex(latchSnap?.value ?? 0, 2)}H
                    </text>
                    <text
                      x={def.width / 2 - 4}
                      y={88}
                      textAnchor="middle"
                      className="fill-muted-foreground font-mono text-[8.5px] tabular-nums"
                    >
                      {(latchSnap?.value ?? 0).toString(2).padStart(8, '0')}
                    </text>
                  </g>
                )}

                {comp.type === 'input-interface-8' && (
                  <g>
                    <text
                      x={def.width / 2 + 4}
                      y={32}
                      textAnchor="middle"
                      className="fill-foreground font-mono text-[10px] font-semibold"
                    >
                      IN BUFFER
                    </text>
                    <text
                      x={def.width / 2 + 4}
                      y={48}
                      textAnchor="middle"
                      className="fill-muted-foreground font-mono text-[9px] tabular-nums"
                    >
                      PORT {formatHex(comp.properties.ioAddress ?? 0x0300, 4)}H
                    </text>
                    <text
                      x={def.width / 2 + 4}
                      y={72}
                      textAnchor="middle"
                      className="fill-primary font-mono text-[16px] font-bold tabular-nums"
                    >
                      {formatHex(inputSnap?.value ?? 0, 2)}H
                    </text>
                    <text
                      x={def.width / 2 + 4}
                      y={88}
                      textAnchor="middle"
                      className="fill-muted-foreground font-mono text-[8.5px] tabular-nums"
                    >
                      {(inputSnap?.value ?? 0).toString(2).padStart(8, '0')}
                    </text>
                  </g>
                )}

                {comp.type === 'seven-seg' && (
                  <SevenSegBody segments={segState?.segments} activeLow={comp.properties.activeLow} />
                )}

                {comp.type.startsWith('gate-') && (
                  <text
                    x={def.width / 2}
                    y={def.height / 2 + 4}
                    textAnchor="middle"
                    className="fill-foreground font-mono text-[11px] font-semibold"
                  >
                    {comp.type.replace('gate-', '').toUpperCase()}
                  </text>
                )}

                {comp.type === 'vcc' && (
                  <text
                    x={def.width / 2 - 4}
                    y={24}
                    textAnchor="middle"
                    className="fill-primary font-mono text-[11px] font-semibold"
                  >
                    +5V
                  </text>
                )}

                {comp.type === 'gnd' && (
                  <text
                    x={def.width / 2 - 4}
                    y={24}
                    textAnchor="middle"
                    className="fill-muted-foreground font-mono text-[11px] font-semibold"
                  >
                    GND
                  </text>
                )}

                {comp.type === 'ppi-8255' && (
                  <g>
                    <text
                      x={def.width / 2}
                      y={28}
                      textAnchor="middle"
                      className="fill-foreground font-mono text-[12px] font-semibold"
                    >
                      8255 PPI
                    </text>
                    <text
                      x={def.width / 2}
                      y={42}
                      textAnchor="middle"
                      className="fill-muted-foreground font-mono text-[9px]"
                    >
                      MODE 0 · CW {formatHex(ppiSnap?.controlWord ?? 0x9b, 2)}H
                    </text>
                    <text
                      x={def.width / 2}
                      y={def.height - 16}
                      textAnchor="middle"
                      className="fill-primary font-mono text-[9px] tabular-nums"
                    >
                      PA:{formatHex(ppiSnap?.portADir === 'output' ? ppiSnap.portAOut : ppiSnap?.portAIn ?? 0, 2)}H · PB:{formatHex(ppiSnap?.portBDir === 'output' ? ppiSnap.portBOut : ppiSnap?.portBIn ?? 0, 2)}H
                    </text>
                  </g>
                )}

                {/* Label above component */}
                <text
                  x={def.width / 2}
                  y={-7}
                  textAnchor="middle"
                  className="fill-muted-foreground font-sans text-[10px] font-medium"
                >
                  {comp.label}
                </text>

                {/* Pins for non-CPU components */}
                {!isCpu &&
                  def.pins.map((pin) => {
                    const isBus = pin.direction === 'bus';
                    const sig = snapshot.pinValues[`${comp.id}:${pin.id}`] ?? 'UNKNOWN';
                    const isPending =
                      pendingPin?.compId === comp.id && pendingPin.pinId === pin.id;
                    const isPinSelected =
                      selectedPin?.componentId === comp.id && selectedPin.pinId === pin.id;
                    const connCount = pinConnectionCounts.get(`${comp.id}:${pin.id}`) ?? 0;
                    return (
                      <g
                        key={pin.id}
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          handlePinClick(comp, pin.id);
                        }}
                        onPointerEnter={(e) => {
                          const rect = containerRef.current?.getBoundingClientRect();
                          if (!rect) return;
                          setHoveredPin({
                            componentId: comp.id,
                            componentLabel: comp.label,
                            pin: null,
                            pinLabel: pin.label,
                            pinDirection: pin.direction,
                            signal: sig,
                            connectedCount: connCount,
                            screenX: e.clientX - rect.left,
                            screenY: e.clientY - rect.top,
                          });
                        }}
                        onPointerLeave={() => setHoveredPin(null)}
                        className="cursor-crosshair"
                      >
                        <circle cx={pin.offsetX} cy={pin.offsetY} r={10} fill="transparent" />
                        {isBus ? (
                          <rect
                            x={pin.offsetX - 5.5}
                            y={pin.offsetY - 5.5}
                            width={11}
                            height={11}
                            rx={2}
                            fill={isPending ? 'var(--color-foreground)' : 'var(--color-primary)'}
                            stroke="var(--color-background)"
                            strokeWidth="1.5"
                          />
                        ) : (
                          <circle
                            cx={pin.offsetX}
                            cy={pin.offsetY}
                            r={isPinSelected || isPending ? 5.75 : 4.25}
                            fill={isPending ? 'var(--color-primary)' : signalColor(sig)}
                            stroke={isPinSelected ? 'var(--color-primary)' : 'var(--color-background)'}
                            strokeWidth={isPinSelected ? 2 : 1.5}
                          />
                        )}
                        {(comp.type === 'ppi-8255' ||
                          comp.type === 'io-decoder' ||
                          comp.type === 'output-latch-8' ||
                          comp.type === 'input-interface-8') && (
                          <text
                            x={
                              pin.side === 'top'
                                ? pin.offsetX
                                : pin.side === 'right'
                                  ? pin.offsetX - 8
                                  : pin.offsetX + 8
                            }
                            y={pin.side === 'top' ? pin.offsetY + 14 : pin.offsetY + 3}
                            textAnchor={
                              pin.side === 'top'
                                ? 'middle'
                                : pin.side === 'right'
                                  ? 'end'
                                  : 'start'
                            }
                            className={
                              isBus
                                ? 'fill-primary font-mono text-[8px] font-semibold'
                                : 'fill-muted-foreground font-mono text-[8.5px]'
                            }
                          >
                            {pin.label}
                          </text>
                        )}
                        {comp.type === 'seven-seg' && (
                          <text
                            x={pin.offsetX + 8}
                            y={pin.offsetY + 3}
                            textAnchor="start"
                            className="fill-muted-foreground font-mono text-[8.5px]"
                          >
                            {pin.label}
                          </text>
                        )}
                      </g>
                    );
                  })}
              </g>
            );
          })}
        </g>
      </svg>
    </div>
  );
}
