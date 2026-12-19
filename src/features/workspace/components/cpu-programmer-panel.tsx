import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Cpu,
  FileUp,
  GripHorizontal,
  Maximize2,
  Minimize2,
  Minus,
  PanelLeftClose,
  Pause,
  PictureInPicture2,
  Play,
  RotateCcw,
  Square,
  StepForward,
  Terminal,
  Upload,
  Wrench,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import type { PpiPortConfig } from '@/features/circuit-designer/domain/types';
import { Memory1MB, toPhysicalAddress } from '@/features/cpu8086/domain/memory';
import { formatHex } from '@/features/cpu8086/domain/types';
import type { CpuInstanceSnapshot } from '@/features/hardware-integration/domain/types';
import {
  clampPanelRect,
  LAYOUT_BOUNDS,
  type PanelRect,
} from '@/features/hardware-integration/presentation/stores/workspace-ui-store';
import { DOS_COMPATIBILITY_REPORT } from '@/features/dos-runtime/domain/compatibility';
import type { PpiSnapshot } from '@/features/ppi8255/domain/ppi8255';
import { AssemblyEditor } from './assembly-editor';
import { cn } from '@/lib/utils';

type PanelTab = 'code' | 'machine' | 'inspector' | 'output' | 'iomap';
type ResizeEdge = 'e' | 's' | 'w' | 'n' | 'se' | 'sw' | 'ne' | 'nw';

interface CpuProgrammerPanelProps {
  cpu: CpuInstanceSnapshot;
  allCpus: CpuInstanceSnapshot[];
  ppis: Record<string, PpiSnapshot>;
  memory: Memory1MB | null;
  isRunning: boolean;
  breakpointLines: Set<number>;
  mode: 'floating' | 'docked';
  minimized: boolean;
  maximized: boolean;
  rect: PanelRect;
  onModeChange: (mode: 'floating' | 'docked') => void;
  onMinimizeToggle: (minimized: boolean) => void;
  onMaximizeToggle: (maximized: boolean) => void;
  onRectChange: (rect: PanelRect) => void;
  onSelectCpu: (id: string) => void;
  onClose: () => void;
  onSourceChange: (source: string) => void;
  onAssemble: () => void;
  onLoadProgram: () => void;
  onRunToggle: () => void;
  onStop: () => void;
  onStep: () => void;
  onReset: () => void;
  onToggleBreakpointLine: (line: number) => void;
  onUpdateIoMap: (nextMap: PpiPortConfig) => void;
  onSelectTargetPpi: (ppiId: string | null) => void;
  terminalOpen: boolean;
  onToggleTerminal: () => void;
  onImportAsm?: (fileName: string, content: string) => void;
}

export function CpuProgrammerPanel({
  cpu,
  allCpus,
  ppis,
  memory,
  isRunning,
  breakpointLines,
  mode,
  minimized,
  maximized,
  rect,
  onModeChange,
  onMinimizeToggle,
  onMaximizeToggle,
  onRectChange,
  onSelectCpu,
  onClose,
  onSourceChange,
  onAssemble,
  onLoadProgram,
  onRunToggle,
  onStop,
  onStep,
  onReset,
  onToggleBreakpointLine,
  onUpdateIoMap,
  onSelectTargetPpi,
  terminalOpen,
  onToggleTerminal,
  onImportAsm,
}: CpuProgrammerPanelProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [tab, setTab] = useState<PanelTab>('code');
  const [portDraft, setPortDraft] = useState({
    portA: formatHex(cpu.ioMap.portA, 2),
    portB: formatHex(cpu.ioMap.portB, 2),
    portC: formatHex(cpu.ioMap.portC, 2),
    control: formatHex(cpu.ioMap.control, 2),
  });
  const [isMobile, setIsMobile] = useState(
    () => typeof window !== 'undefined' && window.innerWidth < 768
  );
  const [interacting, setInteracting] = useState(false);

  const interactionRef = useRef<{
    type: 'drag' | 'resize';
    edge?: ResizeEdge;
    startX: number;
    startY: number;
    originRect: PanelRect;
  } | null>(null);
  const rafRef = useRef<number | null>(null);
  const latestRectRef = useRef<PanelRect>(rect);
  latestRectRef.current = rect;

  useEffect(() => {
    const onResize = () => {
      const mobile = window.innerWidth < 768;
      setIsMobile(mobile);
      if (!mobile && mode === 'floating' && !maximized) {
        onRectChange(clampPanelRect(latestRectRef.current, window.innerWidth, window.innerHeight));
      }
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [mode, maximized, onRectChange]);

  useEffect(() => {
    setPortDraft({
      portA: formatHex(cpu.ioMap.portA, 2),
      portB: formatHex(cpu.ioMap.portB, 2),
      portC: formatHex(cpu.ioMap.portC, 2),
      control: formatHex(cpu.ioMap.control, 2),
    });
  }, [cpu.id, cpu.ioMap.portA, cpu.ioMap.portB, cpu.ioMap.portC, cpu.ioMap.control]);

  const regs = cpu.cpu.registers;
  const flags = cpu.cpu.flags;
  const diagCount = cpu.assembled?.diagnostics.length ?? 0;

  const stackRows = useMemo(() => {
    if (!memory) return [];
    const rows: { offset: number; word: number }[] = [];
    for (let i = 0; i < 6; i++) {
      const offset = (regs.SP + i * 2) & 0xffff;
      rows.push({ offset, word: memory.readWord(toPhysicalAddress(regs.SS, offset)) });
    }
    return rows;
  }, [memory, regs.SP, regs.SS, cpu.cpu.stepCount]);

  const handleApplyIoMap = () => {
    const parseByte = (raw: string, fallback: number) => {
      const n = parseInt(raw.replace(/h$/i, ''), 16);
      return Number.isFinite(n) && n >= 0 && n <= 255 ? n : fallback;
    };
    onUpdateIoMap({
      portA: parseByte(portDraft.portA, cpu.ioMap.portA),
      portB: parseByte(portDraft.portB, cpu.ioMap.portB),
      portC: parseByte(portDraft.portC, cpu.ioMap.portC),
      control: parseByte(portDraft.control, cpu.ioMap.control),
    });
  };

  const commitRect = (next: PanelRect) => {
    const clamped = clampPanelRect(next);
    latestRectRef.current = clamped;
    if (rafRef.current === null) {
      rafRef.current = window.requestAnimationFrame(() => {
        rafRef.current = null;
        onRectChange(latestRectRef.current);
      });
    }
  };

  const startDrag = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (isMobile || mode !== 'floating' || maximized) return;
    if ((e.target as HTMLElement).closest('button, select, input')) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    setInteracting(true);
    interactionRef.current = {
      type: 'drag',
      startX: e.clientX,
      startY: e.clientY,
      originRect: { ...rect },
    };
  };

  const startResize = (edge: ResizeEdge) => (e: ReactPointerEvent<HTMLDivElement>) => {
    if (isMobile || mode !== 'floating' || maximized || minimized) return;
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    setInteracting(true);
    interactionRef.current = {
      type: 'resize',
      edge,
      startX: e.clientX,
      startY: e.clientY,
      originRect: { ...rect },
    };
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const op = interactionRef.current;
    if (!op) return;
    const dx = e.clientX - op.startX;
    const dy = e.clientY - op.startY;
    const o = op.originRect;

    if (op.type === 'drag') {
      commitRect({ ...o, x: o.x + dx, y: o.y + dy });
      return;
    }

    const edge = op.edge!;
    let nextX = o.x;
    let nextY = o.y;
    let nextW = o.width;
    let nextH = o.height;

    if (edge.includes('e')) nextW = o.width + dx;
    if (edge.includes('s')) nextH = o.height + dy;
    if (edge.includes('w')) {
      const clampedW = Math.max(
        LAYOUT_BOUNDS.cpuPanelWidth.min,
        Math.min(LAYOUT_BOUNDS.cpuPanelWidth.max, o.width - dx)
      );
      nextX = o.x + (o.width - clampedW);
      nextW = clampedW;
    }
    if (edge.includes('n')) {
      const clampedH = Math.max(
        LAYOUT_BOUNDS.cpuPanelHeight.min,
        Math.min(LAYOUT_BOUNDS.cpuPanelHeight.max, o.height - dy)
      );
      nextY = o.y + (o.height - clampedH);
      nextH = clampedH;
    }

    commitRect({ x: nextX, y: nextY, width: nextW, height: nextH });
  };

  const endInteraction = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!interactionRef.current) return;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
    interactionRef.current = null;
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    onRectChange(latestRectRef.current);
    setInteracting(false);
  };

  const isFloating = !isMobile && mode === 'floating';

  // Minimized pill chip floating above bottom-left so it never blocks the canvas
  if (minimized) {
    return (
      <div
        className={cn(
          'z-30 flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-1.5 shadow-md',
          isFloating || isMobile ? 'fixed bottom-4 left-4' : 'shrink-0 border-b'
        )}
      >
        <Cpu className="size-3.5 text-primary" />
        <button
          type="button"
          onClick={() => onMinimizeToggle(false)}
          className="flex items-center gap-2 font-mono text-xs font-semibold text-foreground hover:text-primary cursor-pointer"
        >
          <span>{cpu.label}</span>
          <span className="text-[10px] font-normal text-muted-foreground tabular-nums">
            {formatHex(regs.CS)}:{formatHex(regs.IP)}H
          </span>
        </button>
        <span
          className={cn(
            'font-mono text-[10px] uppercase',
            cpu.executionStatus === 'fault'
              ? 'text-destructive'
              : cpu.executionStatus === 'halted'
                ? 'text-primary'
                : 'text-muted-foreground'
          )}
        >
          {cpu.executionStatus}
        </span>
        <Button
          variant="ghost"
          size="icon-sm"
          className="h-6 w-6"
          onClick={() => onMinimizeToggle(false)}
          aria-label="Restore CPU programmer panel"
        >
          <Maximize2 className="size-3" />
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          className="h-6 w-6"
          onClick={onClose}
          aria-label="Close CPU programmer panel"
        >
          <X className="size-3" />
        </Button>
      </div>
    );
  }

  const floatingStyle =
    isFloating && !maximized
      ? {
          left: `${rect.x}px`,
          top: `${rect.y}px`,
          width: `${rect.width}px`,
          height: `${rect.height}px`,
        }
      : undefined;

  return (
    <aside
      aria-label={`Intel 8086 CPU programmer for ${cpu.label}`}
      style={floatingStyle}
      className={cn(
        'flex min-h-0 flex-col bg-card',
        isMobile
          ? 'fixed inset-x-2 top-14 bottom-2 z-40 rounded-lg border border-border shadow-xl'
          : isFloating
            ? maximized
              ? 'fixed inset-3 top-14 z-40 rounded-lg border border-border shadow-xl'
              : 'fixed z-30 rounded-lg border border-border shadow-lg'
            : 'h-full border-b border-border lg:border-r lg:border-b-0',
        interacting && 'select-none'
      )}
    >
      {/* Multi-edge resize handles for floating mode */}
      {isFloating && !maximized && (
        <>
          <div
            onPointerDown={startResize('n')}
            onPointerMove={handlePointerMove}
            onPointerUp={endInteraction}
            onPointerCancel={endInteraction}
            className="absolute inset-x-2 -top-1 h-2 cursor-ns-resize touch-none"
          />
          <div
            onPointerDown={startResize('s')}
            onPointerMove={handlePointerMove}
            onPointerUp={endInteraction}
            onPointerCancel={endInteraction}
            className="absolute inset-x-2 -bottom-1 h-2 cursor-ns-resize touch-none"
          />
          <div
            onPointerDown={startResize('w')}
            onPointerMove={handlePointerMove}
            onPointerUp={endInteraction}
            onPointerCancel={endInteraction}
            className="absolute inset-y-2 -left-1 w-2 cursor-ew-resize touch-none"
          />
          <div
            onPointerDown={startResize('e')}
            onPointerMove={handlePointerMove}
            onPointerUp={endInteraction}
            onPointerCancel={endInteraction}
            className="absolute inset-y-2 -right-1 w-2 cursor-ew-resize touch-none"
          />
          <div
            onPointerDown={startResize('se')}
            onPointerMove={handlePointerMove}
            onPointerUp={endInteraction}
            onPointerCancel={endInteraction}
            className="absolute -right-1 -bottom-1 z-10 h-3.5 w-3.5 cursor-nwse-resize touch-none"
            title="Drag to resize"
          />
          <div
            onPointerDown={startResize('sw')}
            onPointerMove={handlePointerMove}
            onPointerUp={endInteraction}
            onPointerCancel={endInteraction}
            className="absolute -bottom-1 -left-1 z-10 h-3.5 w-3.5 cursor-nesw-resize touch-none"
          />
          <div
            onPointerDown={startResize('ne')}
            onPointerMove={handlePointerMove}
            onPointerUp={endInteraction}
            onPointerCancel={endInteraction}
            className="absolute -top-1 -right-1 z-10 h-3.5 w-3.5 cursor-nesw-resize touch-none"
          />
          <div
            onPointerDown={startResize('nw')}
            onPointerMove={handlePointerMove}
            onPointerUp={endInteraction}
            onPointerCancel={endInteraction}
            className="absolute -top-1 -left-1 z-10 h-3.5 w-3.5 cursor-nwse-resize touch-none"
          />
        </>
      )}

      {/* Draggable Header */}
      <div
        onPointerDown={startDrag}
        onPointerMove={handlePointerMove}
        onPointerUp={endInteraction}
        onPointerCancel={endInteraction}
        className={cn(
          'flex shrink-0 items-center justify-between gap-2 border-b border-border bg-muted/40 px-2.5 py-2',
          (isFloating || isMobile) && 'rounded-t-lg',
          isFloating && !maximized && 'cursor-grab active:cursor-grabbing'
        )}
      >
        <div className="flex min-w-0 items-center gap-1.5">
          {isFloating && !maximized && (
            <GripHorizontal className="size-3.5 shrink-0 text-muted-foreground" />
          )}
          <Cpu className="size-4 shrink-0 text-primary" />
          {allCpus.length > 1 ? (
            <select
              value={cpu.id}
              onChange={(e) => onSelectCpu(e.target.value)}
              aria-label="Select 8086 CPU instance"
              className="h-7 max-w-[160px] rounded border border-border bg-background px-1.5 font-mono text-xs font-semibold text-foreground outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
            >
              {allCpus.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label} ({formatHex(item.cpu.registers.CS)}:{formatHex(item.cpu.registers.IP)})
                </option>
              ))}
            </select>
          ) : (
            <span className="truncate font-mono text-xs font-semibold text-foreground">
              {cpu.label} · Intel 8086
            </span>
          )}
          <span
            className={cn(
              'shrink-0 font-mono text-[10px] font-medium uppercase whitespace-nowrap',
              cpu.executionStatus === 'fault'
                ? 'text-destructive'
                : cpu.executionStatus === 'halted'
                  ? 'text-primary'
                  : 'text-muted-foreground'
            )}
          >
            {cpu.executionStatus}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-0.5">
          {!isMobile && (
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={() => onModeChange(mode === 'floating' ? 'docked' : 'floating')}
              className="h-6 w-6"
              title={mode === 'floating' ? 'Dock beside canvas' : 'Pop out as floating window'}
              aria-label={mode === 'floating' ? 'Dock CPU programmer panel' : 'Undock CPU programmer panel'}
            >
              {mode === 'floating' ? (
                <PanelLeftClose className="size-3.5" />
              ) : (
                <PictureInPicture2 className="size-3.5" />
              )}
            </Button>
          )}
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={() => onMinimizeToggle(true)}
            className="h-6 w-6"
            title="Minimize panel"
            aria-label="Minimize CPU programmer panel"
          >
            <Minus className="size-3.5" />
          </Button>
          {!isMobile && (
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={() => {
                if (mode === 'docked') onModeChange('floating');
                onMaximizeToggle(!maximized);
              }}
              className="h-6 w-6"
              title={maximized ? 'Restore panel size' : 'Maximize panel'}
              aria-label={maximized ? 'Restore CPU programmer panel' : 'Maximize CPU programmer panel'}
            >
              {maximized ? (
                <Minimize2 className="size-3.5" />
              ) : (
                <Maximize2 className="size-3.5" />
              )}
            </Button>
          )}
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={onClose}
            className="h-6 w-6"
            title="Close panel"
            aria-label="Close CPU programmer panel"
          >
            <X className="size-3.5" />
          </Button>
        </div>
      </div>

      {/* Selected CPU execution transport */}
      <div className="flex shrink-0 flex-wrap items-center gap-1 border-b border-border bg-background/60 px-2.5 py-1.5">
        <Button
          size="sm"
          variant="outline"
          onClick={onAssemble}
          disabled={isRunning}
          className="h-7 px-2 text-[11px] whitespace-nowrap"
          title="Assemble source code"
        >
          <Wrench className="size-3" />
          Assemble
        </Button>
        <Button
          size="sm"
          variant="outline"
          onClick={onLoadProgram}
          disabled={isRunning}
          className="h-7 px-2 text-[11px] whitespace-nowrap"
          title="Load assembled machine code into this CPU instance"
        >
          <Upload className="size-3" />
          Load
        </Button>
        <Button
          size="sm"
          variant={isRunning ? 'secondary' : 'default'}
          onClick={onRunToggle}
          className="h-7 px-2 text-[11px] whitespace-nowrap"
        >
          {isRunning ? <Pause className="size-3" /> : <Play className="size-3" />}
          {isRunning ? 'Pause' : 'Run'}
        </Button>
        <Button
          size="sm"
          variant="outline"
          onClick={onStep}
          disabled={isRunning}
          className="h-7 px-2 text-[11px] whitespace-nowrap"
        >
          <StepForward className="size-3" />
          Step
        </Button>
        <Button
          size="icon-sm"
          variant="outline"
          onClick={onStop}
          className="h-7 w-7"
          title="Stop execution"
          aria-label="Stop CPU execution"
        >
          <Square className="size-3" />
        </Button>
        <Button
          size="icon-sm"
          variant="ghost"
          onClick={onReset}
          className="h-7 w-7"
          title="Restart CPU and reset connected outputs"
          aria-label="Restart selected CPU"
        >
          <RotateCcw className="size-3" />
        </Button>
        <Button
          size="sm"
          variant="outline"
          onClick={() => fileInputRef.current?.click()}
          disabled={isRunning}
          className="h-7 px-2 text-[11px] whitespace-nowrap"
          title="Import an .asm source file into this CPU"
        >
          <FileUp className="size-3" />
          Import .asm
        </Button>
        <input
          ref={fileInputRef}
          type="file"
          accept=".asm,.txt,.inc"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            const reader = new FileReader();
            reader.onload = () => {
              const content = typeof reader.result === 'string' ? reader.result : '';
              if (onImportAsm) onImportAsm(file.name, content);
              else onSourceChange(content);
              setTab('code');
            };
            reader.readAsText(file);
            e.target.value = '';
          }}
        />
        <span className="ml-auto font-mono text-[10px] text-muted-foreground tabular-nums">
          {formatHex(regs.CS)}:{formatHex(regs.IP)}H
        </span>
      </div>

      {/* Automatic runtime mode / input-required indicator */}
      {(cpu.dos.status === 'waiting-for-input' || cpu.runtimeRequirements.mode !== 'compute') && (
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border bg-muted/20 px-2.5 py-1 text-[10.5px]">
          <span className="text-muted-foreground">
            {cpu.runtimeRequirements.mode === 'mixed'
              ? 'Detected: DOS Console + Hardware I/O'
              : cpu.runtimeRequirements.mode === 'dos'
                ? 'Detected: DOS/BIOS Console Program (terminal opens automatically on Run)'
                : cpu.runtimeRequirements.mode === 'hardware'
                  ? 'Detected: Hardware I/O Program'
                  : ''}
          </span>
          {cpu.dos.status === 'waiting-for-input' && (
            <button
              type="button"
              onClick={onToggleTerminal}
              className="inline-flex items-center gap-1 rounded bg-amber-500/20 px-2 py-0.5 font-medium text-amber-700 hover:bg-amber-500/30 dark:text-amber-300 cursor-pointer"
            >
              <Terminal className="size-3" />
              Input required — {terminalOpen ? 'Focus' : 'Restore'} Console
            </button>
          )}
        </div>
      )}

      {/* Sub-tabs */}
      <div
        role="tablist"
        aria-label="CPU programmer sections"
        className="flex shrink-0 items-center overflow-x-auto border-b border-border bg-muted/20 px-2 pt-1"
      >
        {(
          [
            ['code', 'Assembly'],
            ['machine', 'Machine'],
            ['inspector', 'Registers'],
            ['output', diagCount > 0 ? `Output (${diagCount})` : 'Output'],
            ['iomap', 'I/O Map'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            role="tab"
            type="button"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={cn(
              'border-b-2 px-2.5 py-1.5 text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50',
              tab === id
                ? 'border-primary text-foreground'
                : 'border-transparent text-muted-foreground hover:text-foreground',
              id === 'output' &&
                cpu.assembled &&
                !cpu.assembled.success &&
                'text-destructive'
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Tab content */}
      <div className="min-h-0 flex-1 overflow-hidden">
        {tab === 'code' && (
          <AssemblyEditor
            source={cpu.source}
            onChange={onSourceChange}
            onAssemble={onAssemble}
            assembled={cpu.assembled}
            activeIpOffset={regs.IP}
            breakpointLines={breakpointLines}
            onToggleBreakpointLine={onToggleBreakpointLine}
          />
        )}

        {tab === 'machine' && (
          <div className="h-full overflow-y-auto p-3 font-mono text-[11px] tabular-nums">
            {!cpu.assembled ? (
              <p className="font-sans text-xs text-muted-foreground">
                Click Assemble to generate Intel 8086 machine code bytes and source offsets.
              </p>
            ) : !cpu.assembled.success ? (
              <div className="flex flex-col gap-2 font-sans text-xs text-destructive">
                <p>
                  Assembly failed with {cpu.assembled.diagnostics.length} error(s). Check the Output tab for line-by-line diagnostics.
                </p>
                <Button
                  size="sm"
                  variant="outline"
                  className="w-fit h-7 text-xs"
                  onClick={() => setTab('output')}
                >
                  Open Output
                </Button>
              </div>
            ) : cpu.assembled.sourceMap.length === 0 ? (
              <p className="font-sans text-xs text-muted-foreground">
                Program contains no executable instructions.
              </p>
            ) : (
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between text-[10px] text-muted-foreground">
                  <span>{cpu.assembled.bytes.length} byte(s)</span>
                  <span>Origin {formatHex(cpu.assembled.origin)}H</span>
                </div>
                <table className="w-full text-left">
                  <thead className="border-b border-border text-muted-foreground">
                    <tr>
                      <th className="py-1 pr-2">Offset</th>
                      <th className="py-1 pr-2">Bytes</th>
                      <th className="py-1">Line</th>
                    </tr>
                  </thead>
                  <tbody>
                    {cpu.assembled.sourceMap.map((entry, idx) => (
                      <tr
                        key={`${entry.address}-${idx}`}
                        className={cn(
                          'border-b border-border/40',
                          entry.address === regs.IP && 'bg-primary/15 font-semibold'
                        )}
                      >
                        <td className="py-1 pr-2 text-primary">
                          {formatHex(entry.address)}H
                        </td>
                        <td className="py-1 pr-2 text-foreground">
                          {entry.bytes.map((b) => formatHex(b, 2)).join(' ')}
                        </td>
                        <td className="py-1 text-muted-foreground">L{entry.line}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {tab === 'inspector' && (
          <div className="flex h-full flex-col gap-3 overflow-y-auto p-3 font-mono text-[11px] tabular-nums">
            <div className="grid grid-cols-2 gap-x-4 gap-y-1">
              {(
                [
                  ['AX', regs.AX],
                  ['BX', regs.BX],
                  ['CX', regs.CX],
                  ['DX', regs.DX],
                  ['SP', regs.SP],
                  ['BP', regs.BP],
                  ['SI', regs.SI],
                  ['DI', regs.DI],
                  ['CS', regs.CS],
                  ['DS', regs.DS],
                  ['SS', regs.SS],
                  ['ES', regs.ES],
                  ['IP', regs.IP],
                ] as const
              ).map(([name, val]) => (
                <div
                  key={name}
                  className="flex items-center justify-between border-b border-border/50 py-0.5"
                >
                  <span className="text-muted-foreground">{name}</span>
                  <span className="font-semibold text-foreground">{formatHex(val)}H</span>
                </div>
              ))}
              <div className="flex items-center justify-between border-b border-border/50 py-0.5">
                <span className="text-muted-foreground">AH/AL</span>
                <span className="text-foreground">
                  {formatHex((regs.AX >> 8) & 0xff, 2)}/{formatHex(regs.AX & 0xff, 2)}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-border pt-2">
              {(
                [
                  ['CF', flags.CF],
                  ['PF', flags.PF],
                  ['AF', flags.AF],
                  ['ZF', flags.ZF],
                  ['SF', flags.SF],
                  ['DF', flags.DF],
                  ['IF', flags.IF],
                  ['OF', flags.OF],
                ] as const
              ).map(([name, set]) => (
                <span key={name} className="inline-flex items-center gap-1">
                  <span className="text-muted-foreground">{name}</span>
                  <span className={set ? 'font-bold text-primary' : 'text-foreground'}>
                    {set ? '1' : '0'}
                  </span>
                </span>
              ))}
            </div>

            {stackRows.length > 0 && (
              <div className="border-t border-border pt-2">
                <div className="mb-1 font-sans text-[11px] font-medium text-muted-foreground">
                  Stack (SS:SP)
                </div>
                {stackRows.map((row, idx) => (
                  <div
                    key={row.offset}
                    className={cn(
                      'flex justify-between py-0.5',
                      idx === 0 && 'font-semibold text-primary'
                    )}
                  >
                    <span>
                      {formatHex(regs.SS)}:{formatHex(row.offset)}
                    </span>
                    <span>{formatHex(row.word)}H</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === 'output' && (
          <div className="flex h-full flex-col gap-2 overflow-y-auto p-3 text-xs">
            {!cpu.assembled ? (
              <p className="text-muted-foreground">
                No build output yet. Click Assemble to check syntax and encode machine code.
              </p>
            ) : cpu.assembled.success ? (
              <div className="flex items-start gap-2 rounded-md border border-primary/40 bg-primary/5 p-2.5 text-foreground">
                <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-primary" />
                <div>
                  <div className="font-medium">Assembly succeeded</div>
                  <p className="mt-0.5 font-mono text-[11px] text-muted-foreground tabular-nums">
                    {cpu.assembled.bytes.length} byte(s) · Origin {formatHex(cpu.assembled.origin)}H · Status: {cpu.programStatus}
                  </p>
                </div>
              </div>
            ) : (
              <div className="flex flex-col gap-1.5">
                {cpu.assembled.diagnostics.map((d, idx) => (
                  <div
                    key={`${d.line}-${idx}`}
                    className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/10 p-2 text-[11px] text-destructive"
                  >
                    <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
                    <div>
                      <span className="font-mono font-semibold">Line {d.line}: </span>
                      <span>{d.message}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="mt-1 border-t border-border pt-2 font-mono text-[11px] text-muted-foreground tabular-nums">
              <div>Execution status: {cpu.executionStatus}</div>
              <div>DOS runtime: {cpu.dos.status}</div>
              {cpu.dos.exitCode !== null && <div>Exit code: {cpu.dos.exitCode}</div>}
              <div>Steps executed: {cpu.cpu.stepCount}</div>
              <div>
                Current IP: {formatHex(regs.CS)}:{formatHex(regs.IP)}H
              </div>
              {cpu.assembled?.isMasmModel && (
                <div>
                  MASM model · expanded lines: {cpu.assembled.expandedLineCount ?? 0}
                </div>
              )}
              {(cpu.cpu.fault || cpu.dos.errorMessage) && (
                <div className="mt-1 text-destructive">
                  Error: {cpu.cpu.fault ?? cpu.dos.errorMessage}
                </div>
              )}
            </div>

            <details className="mt-2 rounded-md border border-border bg-muted/20 p-2 text-[11px]">
              <summary className="cursor-pointer font-medium text-foreground">
                8086 &amp; DOS Compatibility Report
              </summary>
              <div className="mt-2 flex flex-col gap-2">
                {DOS_COMPATIBILITY_REPORT.supported.map((group) => (
                  <div key={group.category}>
                    <div className="font-semibold text-foreground">{group.category}</div>
                    <p className="mt-0.5 font-mono text-[10px] text-muted-foreground">
                      {group.items.join(' · ')}
                    </p>
                  </div>
                ))}
                {DOS_COMPATIBILITY_REPORT.unsupported.map((group) => (
                  <div key={group.category} className="border-t border-border/60 pt-2">
                    <div className="font-semibold text-amber-600 dark:text-amber-300">
                      {group.category}
                    </div>
                    <p className="mt-0.5 font-mono text-[10px] text-muted-foreground">
                      {group.items.join(' · ')}
                    </p>
                    {group.notes && (
                      <p className="mt-1 text-[10px] text-muted-foreground">{group.notes}</p>
                    )}
                  </div>
                ))}
              </div>
            </details>
          </div>
        )}

        {tab === 'iomap' && (
          <div className="flex h-full flex-col gap-3 overflow-y-auto p-3 text-xs">
            <p className="text-[11px] text-muted-foreground">
              Intel 8086 instructions access generic 16-bit I/O peripherals (<span className="font-mono">0000H–FFFFH</span>) such as 8-Bit Output Latches and 8-Bit Input Interfaces through the I/O Address Decoder.
            </p>

            <div className="rounded-md border border-border bg-muted/20 p-2.5 font-mono text-[11px] text-muted-foreground">
              <div className="mb-1 font-sans text-[11px] font-medium text-foreground">
                Detected Program Mode
              </div>
              <div className="flex flex-wrap gap-x-3 gap-y-1">
                <span>
                  Mode: <strong className="text-foreground uppercase">{cpu.runtimeRequirements.mode}</strong>
                </span>
                <span>INT 21h: {cpu.runtimeRequirements.usesInt21 ? 'Yes' : 'No'}</span>
                <span>INT 10h: {cpu.runtimeRequirements.usesInt10 ? 'Yes' : 'No'}</span>
                <span>IN/OUT: {cpu.runtimeRequirements.usesHardwareIo ? 'Yes' : 'No'}</span>
              </div>
            </div>

            {Object.keys(ppis).length > 0 && (
              <div className="flex flex-col gap-2.5 border-t border-border pt-3">
                <div className="text-[11px] font-medium text-amber-600 dark:text-amber-300">
                  Legacy 8255 Compatibility (saved project)
                </div>
                <div className="flex flex-col gap-1">
                  <label
                    htmlFor="target-ppi-select"
                    className="text-[11px] font-medium text-foreground"
                  >
                    Linked Legacy PPI
                  </label>
                  <select
                    id="target-ppi-select"
                    value={cpu.connectedPpiIds[0] ?? ''}
                    onChange={(e) => onSelectTargetPpi(e.target.value || null)}
                    className="h-7 rounded border border-border bg-background px-2 font-mono text-xs text-foreground outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
                  >
                    <option value="">None (disconnected)</option>
                    {Object.keys(ppis).map((ppiId) => (
                      <option key={ppiId} value={ppiId}>
                        {ppiId}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  {(
                    [
                      ['portA', 'Port A (hex)'],
                      ['portB', 'Port B (hex)'],
                      ['portC', 'Port C (hex)'],
                      ['control', 'Control (hex)'],
                    ] as const
                  ).map(([key, label]) => (
                    <label key={key} className="flex flex-col gap-1">
                      <span className="text-[11px] font-medium text-foreground">{label}</span>
                      <Input
                        value={portDraft[key]}
                        onChange={(e) =>
                          setPortDraft((prev) => ({ ...prev, [key]: e.target.value }))
                        }
                        className="h-7 font-mono text-xs"
                      />
                    </label>
                  ))}
                </div>

                <Button size="sm" variant="outline" onClick={handleApplyIoMap} className="w-fit h-7 text-xs">
                  Apply Legacy I/O Map
                </Button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Subtle resize corner affordance in floating mode */}
      {isFloating && !maximized && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute right-1 bottom-1 flex size-3 items-end justify-end opacity-40"
        >
          <span className="block h-1.5 w-1.5 border-r border-b border-muted-foreground" />
        </div>
      )}
    </aside>
  );
}
