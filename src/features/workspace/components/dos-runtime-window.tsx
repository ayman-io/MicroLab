import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  AlertCircle,
  Eraser,
  GripHorizontal,
  Maximize2,
  Minimize2,
  Minus,
  PanelBottom,
  Pause,
  PictureInPicture2,
  Play,
  RotateCcw,
  Square,
  Terminal,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { DosRuntimeSnapshot } from '@/features/dos-runtime/domain/types';
import {
  clampTerminalRect,
  LAYOUT_BOUNDS,
  type PanelRect,
} from '@/features/hardware-integration/presentation/stores/workspace-ui-store';
import { cn } from '@/lib/utils';

type ResizeEdge = 'e' | 's' | 'w' | 'n' | 'se' | 'sw' | 'ne' | 'nw';

function statusBadgeMeta(status: DosRuntimeSnapshot['status'], exitCode: number | null) {
  switch (status) {
    case 'running':
      return { label: 'Running', className: 'text-emerald-400' };
    case 'waiting-for-input':
      return { label: 'Input Required', className: 'text-amber-300' };
    case 'paused':
      return { label: 'Paused', className: 'text-zinc-300' };
    case 'completed':
      return {
        label: exitCode !== null ? `Exited (${exitCode})` : 'Completed',
        className: 'text-lime-400',
      };
    case 'stopped':
      return { label: 'Stopped', className: 'text-zinc-400' };
    case 'error':
      return { label: 'Error', className: 'text-rose-400' };
    default:
      return { label: 'Ready', className: 'text-zinc-400' };
  }
}

export interface DosTerminalSurfaceProps {
  dos: DosRuntimeSnapshot;
  isRunning: boolean;
  autoFocus?: boolean;
  compact?: boolean;
  onKeyInput: (key: string) => void;
  onPopOut?: () => void;
  className?: string;
}

/**
 * Interactive 80x25 text-mode DOS screen surface.
 * Captures keyboard events strictly when focused so it never steals shortcuts
 * from the Assembly editor or canvas.
 */
export function DosTerminalSurface({
  dos,
  isRunning,
  autoFocus = false,
  compact = false,
  onKeyInput,
  onPopOut,
  className,
}: DosTerminalSurfaceProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (autoFocus && containerRef.current) {
      containerRef.current.focus({ preventScroll: true });
    }
  }, [autoFocus]);

  useEffect(() => {
    if (dos.status === 'waiting-for-input' && autoFocus && containerRef.current) {
      containerRef.current.focus({ preventScroll: true });
    }
  }, [dos.status, autoFocus]);

  const handleKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    // Allow browser/copy shortcuts with Ctrl/Meta (except typing characters)
    if (e.metaKey || (e.ctrlKey && e.key.toLowerCase() !== 'c')) return;
    if (e.ctrlKey && e.key.toLowerCase() === 'c') return;

    const { key } = e;
    if (
      key === 'Enter' ||
      key === 'Backspace' ||
      key === 'Escape' ||
      key === 'Tab' ||
      (key.length === 1 && key.charCodeAt(0) >= 0x20 && key.charCodeAt(0) <= 0x7e)
    ) {
      e.preventDefault();
      e.stopPropagation();
      onKeyInput(key);
    }
  };

  const { rows, cursorRow, cursorCol, lines, hasOutput } = dos.console;
  const waiting = dos.status === 'waiting-for-input';
  const showCursor = waiting || isRunning || focused;

  return (
    <div className={cn('flex h-full min-h-0 flex-col bg-[#0b100b] text-[#d6f5c9]', className)}>
      {/* Status / prompt strip */}
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-lime-500/20 bg-[#101710] px-2.5 py-1 font-mono text-[10.5px]">
        <div className="flex min-w-0 items-center gap-2">
          <span
            className={cn(
              'truncate font-semibold uppercase tracking-wide',
              statusBadgeMeta(dos.status, dos.exitCode).className
            )}
          >
            {statusBadgeMeta(dos.status, dos.exitCode).label}
          </span>
          {waiting && dos.pendingInput && (
            <span className="truncate text-amber-200/90">
              {dos.pendingInput.kind === 'buffered'
                ? `Buffered input (Enter to submit · max ${dos.pendingInput.maxLength ?? 0})`
                : dos.pendingInput.kind === 'char-no-echo'
                  ? 'Waiting for hidden key press...'
                  : 'Waiting for key press...'}
            </span>
          )}
          {!waiting && !focused && hasOutput && (
            <span className="hidden text-zinc-400 sm:inline">
              Click screen to focus keyboard
            </span>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-2 text-zinc-400 tabular-nums">
          <span>
            {dos.console.cols}x{rows}
          </span>
          <span>
            R{cursorRow + 1}:C{cursorCol + 1}
          </span>
          {onPopOut && (
            <button
              type="button"
              onClick={onPopOut}
              title="Pop out DOS runtime window"
              className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] text-lime-300 hover:bg-lime-500/15 cursor-pointer"
            >
              <PictureInPicture2 className="size-3" />
              Pop out
            </button>
          )}
        </div>
      </div>

      {/* Main 80x25 character grid */}
      <div
        ref={containerRef}
        tabIndex={0}
        role="region"
        aria-label="DOS 80x25 text terminal"
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onKeyDown={handleKeyDown}
        onClick={() => containerRef.current?.focus()}
        className={cn(
          'min-h-0 flex-1 overflow-auto font-mono outline-none select-text',
          compact ? 'px-2 py-1.5 text-[11px] leading-[1.35]' : 'px-3 py-2 text-[12.5px] leading-[1.4]',
          focused
            ? 'ring-2 ring-inset ring-lime-400/50'
            : waiting
              ? 'ring-2 ring-inset ring-amber-400/40'
              : ''
        )}
      >
        {!hasOutput && dos.status === 'idle' ? (
          <div className="flex h-full flex-col items-center justify-center gap-1.5 text-center text-zinc-400">
            <Terminal className="size-5 text-lime-400/70" />
            <p className="font-sans text-xs text-zinc-300">
              DOS text-mode runtime is ready
            </p>
            <p className="max-w-xs font-sans text-[11px] text-zinc-500">
              Assemble and run an 8086 program using INT 10h or INT 21h to interact with real CPU output here.
            </p>
          </div>
        ) : (
          <pre className="m-0 min-w-max font-mono whitespace-pre">
            {lines.map((line, rowIdx) => {
              const isCursorRow = rowIdx === cursorRow && showCursor;
              if (!isCursorRow) {
                return (
                  <div key={rowIdx} className="h-[1.35em]">
                    {line || ' '}
                  </div>
                );
              }
              const padded = line.padEnd(Math.max(line.length, cursorCol + 1), ' ');
              const before = padded.slice(0, cursorCol);
              const ch = padded[cursorCol] ?? ' ';
              const after = padded.slice(cursorCol + 1);
              return (
                <div key={rowIdx} className="h-[1.35em]">
                  <span>{before}</span>
                  <span
                    className={cn(
                      'inline-block min-w-[1ch]',
                      waiting
                        ? 'animate-pulse bg-amber-300 text-[#0b100b]'
                        : focused
                          ? 'animate-pulse bg-lime-400 text-[#0b100b]'
                          : 'bg-lime-400/50 text-[#0b100b]'
                    )}
                  >
                    {ch}
                  </span>
                  <span>{after}</span>
                </div>
              );
            })}
          </pre>
        )}
      </div>

      {/* Runtime error strip */}
      {dos.errorMessage && (
        <div className="flex shrink-0 items-start gap-2 border-t border-rose-500/30 bg-rose-950/60 px-2.5 py-1.5 font-sans text-[11px] text-rose-200">
          <AlertCircle className="mt-0.5 size-3.5 shrink-0 text-rose-400" />
          <span className="min-w-0 break-words">{dos.errorMessage}</span>
        </div>
      )}

      {/* Keyboard focus hint footer when waiting for input while unfocused */}
      {waiting && !focused && (
        <button
          type="button"
          onClick={() => containerRef.current?.focus()}
          className="shrink-0 border-t border-amber-400/30 bg-amber-500/15 px-2.5 py-1 text-left font-sans text-[11px] font-medium text-amber-200 hover:bg-amber-500/25 cursor-pointer"
        >
          Program is waiting for keyboard input — click here to focus and type.
        </button>
      )}
    </div>
  );
}

interface DOSRuntimeWindowProps {
  programName: string;
  dos: DosRuntimeSnapshot;
  isRunning: boolean;
  minimized: boolean;
  maximized: boolean;
  rect: PanelRect;
  onMinimizeToggle: (minimized: boolean) => void;
  onMaximizeToggle: (maximized: boolean) => void;
  onDockToBottom: () => void;
  onClose: () => void;
  onRectChange: (rect: PanelRect) => void;
  onKeyInput: (key: string) => void;
  onClear: () => void;
  onRestart: () => void;
  onPauseToggle: () => void;
  onStop: () => void;
}

/**
 * Floating, draggable, multi-edge resizable in-app DOS Runtime Window.
 * Styled to harmonize with the MicroLab 8086 workspace and design tokens.
 */
export function DOSRuntimeWindow({
  programName,
  dos,
  isRunning,
  minimized,
  maximized,
  rect,
  onMinimizeToggle,
  onMaximizeToggle,
  onDockToBottom,
  onClose,
  onRectChange,
  onKeyInput,
  onClear,
  onRestart,
  onPauseToggle,
  onStop,
}: DOSRuntimeWindowProps) {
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
      if (!mobile && !maximized) {
        onRectChange(
          clampTerminalRect(latestRectRef.current, window.innerWidth, window.innerHeight)
        );
      }
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [maximized, onRectChange]);

  const commitRect = (next: PanelRect) => {
    const clamped = clampTerminalRect(next);
    latestRectRef.current = clamped;
    if (rafRef.current === null) {
      rafRef.current = window.requestAnimationFrame(() => {
        rafRef.current = null;
        onRectChange(latestRectRef.current);
      });
    }
  };

  const startDrag = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (isMobile || maximized) return;
    if ((e.target as HTMLElement).closest('button, input, select')) return;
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
    if (isMobile || maximized || minimized) return;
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
        LAYOUT_BOUNDS.terminalWidth.min,
        Math.min(LAYOUT_BOUNDS.terminalWidth.max, o.width - dx)
      );
      nextX = o.x + (o.width - clampedW);
      nextW = clampedW;
    }
    if (edge.includes('n')) {
      const clampedH = Math.max(
        LAYOUT_BOUNDS.terminalHeight.min,
        Math.min(LAYOUT_BOUNDS.terminalHeight.max, o.height - dy)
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

  const badge = statusBadgeMeta(dos.status, dos.exitCode);

  if (minimized) {
    return (
      <div className="fixed right-4 bottom-4 z-40 flex items-center gap-2 rounded-lg border border-lime-500/40 bg-[#0d130d] px-3 py-1.5 text-lime-200 shadow-lg">
        <Terminal className="size-3.5 text-lime-400" />
        <button
          type="button"
          onClick={() => onMinimizeToggle(false)}
          className="flex items-center gap-2 font-mono text-xs font-semibold hover:text-lime-300 cursor-pointer"
        >
          <span>{programName}</span>
          <span className={cn('text-[10px] font-normal uppercase', badge.className)}>
            {badge.label}
          </span>
        </button>
        <Button
          variant="ghost"
          size="icon-sm"
          className="h-6 w-6 text-zinc-300 hover:bg-white/10 hover:text-white"
          onClick={() => onMinimizeToggle(false)}
          aria-label="Restore DOS runtime window"
        >
          <Maximize2 className="size-3" />
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          className="h-6 w-6 text-zinc-300 hover:bg-white/10 hover:text-white"
          onClick={onClose}
          aria-label="Hide DOS runtime window"
        >
          <X className="size-3" />
        </Button>
      </div>
    );
  }

  const floatingStyle =
    !isMobile && !maximized
      ? {
          left: `${rect.x}px`,
          top: `${rect.y}px`,
          width: `${rect.width}px`,
          height: `${rect.height}px`,
        }
      : undefined;

  return (
    <section
      aria-label={`DOS Runtime Window for ${programName}`}
      style={floatingStyle}
      className={cn(
        'fixed z-40 flex min-h-0 flex-col overflow-hidden rounded-lg border border-lime-500/35 bg-[#0b100b] shadow-2xl',
        isMobile
          ? 'inset-x-2 top-14 bottom-2'
          : maximized
            ? 'inset-3 top-14'
            : '',
        interacting && 'select-none'
      )}
    >
      {/* Multi-edge resize handles */}
      {!isMobile && !maximized && (
        <>
          <div
            onPointerDown={startResize('n')}
            onPointerMove={handlePointerMove}
            onPointerUp={endInteraction}
            onPointerCancel={endInteraction}
            className="absolute inset-x-2 -top-1 z-10 h-2 cursor-ns-resize touch-none"
          />
          <div
            onPointerDown={startResize('s')}
            onPointerMove={handlePointerMove}
            onPointerUp={endInteraction}
            onPointerCancel={endInteraction}
            className="absolute inset-x-2 -bottom-1 z-10 h-2 cursor-ns-resize touch-none"
          />
          <div
            onPointerDown={startResize('w')}
            onPointerMove={handlePointerMove}
            onPointerUp={endInteraction}
            onPointerCancel={endInteraction}
            className="absolute inset-y-2 -left-1 z-10 w-2 cursor-ew-resize touch-none"
          />
          <div
            onPointerDown={startResize('e')}
            onPointerMove={handlePointerMove}
            onPointerUp={endInteraction}
            onPointerCancel={endInteraction}
            className="absolute inset-y-2 -right-1 z-10 w-2 cursor-ew-resize touch-none"
          />
          <div
            onPointerDown={startResize('se')}
            onPointerMove={handlePointerMove}
            onPointerUp={endInteraction}
            onPointerCancel={endInteraction}
            className="absolute -right-1 -bottom-1 z-20 h-3.5 w-3.5 cursor-nwse-resize touch-none"
          />
          <div
            onPointerDown={startResize('sw')}
            onPointerMove={handlePointerMove}
            onPointerUp={endInteraction}
            onPointerCancel={endInteraction}
            className="absolute -bottom-1 -left-1 z-20 h-3.5 w-3.5 cursor-nesw-resize touch-none"
          />
          <div
            onPointerDown={startResize('ne')}
            onPointerMove={handlePointerMove}
            onPointerUp={endInteraction}
            onPointerCancel={endInteraction}
            className="absolute -top-1 -right-1 z-20 h-3.5 w-3.5 cursor-nesw-resize touch-none"
          />
          <div
            onPointerDown={startResize('nw')}
            onPointerMove={handlePointerMove}
            onPointerUp={endInteraction}
            onPointerCancel={endInteraction}
            className="absolute -top-1 -left-1 z-20 h-3.5 w-3.5 cursor-nwse-resize touch-none"
          />
        </>
      )}

      {/* Draggable Titlebar */}
      <div
        onPointerDown={startDrag}
        onPointerMove={handlePointerMove}
        onPointerUp={endInteraction}
        onPointerCancel={endInteraction}
        className={cn(
          'flex shrink-0 items-center justify-between gap-2 border-b border-lime-500/25 bg-[#121a12] px-2.5 py-1.5 text-zinc-100',
          !isMobile && !maximized && 'cursor-grab active:cursor-grabbing'
        )}
      >
        <div className="flex min-w-0 items-center gap-1.5">
          {!isMobile && !maximized && (
            <GripHorizontal className="size-3.5 shrink-0 text-zinc-500" />
          )}
          <Terminal className="size-3.5 shrink-0 text-lime-400" />
          <span className="truncate font-mono text-xs font-semibold text-zinc-100">
            DOS Terminal — {programName}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-0.5">
          {!isMobile && (
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={onDockToBottom}
              className="h-6 w-6 text-zinc-300 hover:bg-white/10 hover:text-white"
              title="Dock terminal in bottom panel"
              aria-label="Dock DOS terminal"
            >
              <PanelBottom className="size-3.5" />
            </Button>
          )}
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={() => onMinimizeToggle(true)}
            className="h-6 w-6 text-zinc-300 hover:bg-white/10 hover:text-white"
            title="Minimize window"
            aria-label="Minimize DOS runtime window"
          >
            <Minus className="size-3.5" />
          </Button>
          {!isMobile && (
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={() => onMaximizeToggle(!maximized)}
              className="h-6 w-6 text-zinc-300 hover:bg-white/10 hover:text-white"
              title={maximized ? 'Restore size' : 'Maximize window'}
              aria-label={maximized ? 'Restore DOS runtime window' : 'Maximize DOS runtime window'}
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
            className="h-6 w-6 text-zinc-300 hover:bg-white/10 hover:text-white"
            title="Close window (program state is preserved)"
            aria-label="Close DOS runtime window"
          >
            <X className="size-3.5" />
          </Button>
        </div>
      </div>

      {/* Program execution toolbar */}
      <div className="flex shrink-0 flex-wrap items-center gap-1 border-b border-lime-500/15 bg-[#0e150e] px-2.5 py-1">
        <Button
          size="sm"
          variant="ghost"
          onClick={onPauseToggle}
          disabled={dos.status === 'completed' || dos.status === 'error'}
          className="h-6 px-2 text-[11px] text-zinc-200 hover:bg-white/10 hover:text-white"
        >
          {isRunning ? <Pause className="size-3" /> : <Play className="size-3" />}
          {isRunning ? 'Pause' : 'Resume'}
        </Button>
        <Button
          size="sm"
          variant="ghost"
          onClick={onStop}
          className="h-6 px-2 text-[11px] text-zinc-200 hover:bg-white/10 hover:text-white"
        >
          <Square className="size-3" />
          Stop
        </Button>
        <Button
          size="sm"
          variant="ghost"
          onClick={onRestart}
          className="h-6 px-2 text-[11px] text-zinc-200 hover:bg-white/10 hover:text-white"
        >
          <RotateCcw className="size-3" />
          Restart
        </Button>
        <Button
          size="sm"
          variant="ghost"
          onClick={onClear}
          className="h-6 px-2 text-[11px] text-zinc-200 hover:bg-white/10 hover:text-white"
        >
          <Eraser className="size-3" />
          Clear
        </Button>
      </div>

      <DosTerminalSurface
        dos={dos}
        isRunning={isRunning}
        autoFocus
        onKeyInput={onKeyInput}
        className="min-h-0 flex-1"
      />
    </section>
  );
}
