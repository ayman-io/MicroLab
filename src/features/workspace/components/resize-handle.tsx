import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { cn } from '@/lib/utils';

interface ResizeHandleProps {
  orientation: 'vertical' | 'horizontal';
  label: string;
  value: number;
  min: number;
  max: number;
  /** Invert delta direction (e.g., dragging left increases a right-edge panel or dragging up increases bottom dock height) */
  invert?: boolean;
  onResize: (nextValue: number) => void;
  onDoubleClick?: () => void;
  className?: string;
}

/**
 * Accessible, compositor-friendly drag divider for resizing workspace panels.
 * Uses pointer capture for smooth dragging over SVGs and supports keyboard arrow keys.
 */
export function ResizeHandle({
  orientation,
  label,
  value,
  min,
  max,
  invert = false,
  onResize,
  onDoubleClick,
  className,
}: ResizeHandleProps) {
  const [active, setActive] = useState(false);
  const startRef = useRef<{ coord: number; value: number } | null>(null);
  const rafRef = useRef<number | null>(null);
  const pendingValueRef = useRef<number | null>(null);

  const isVerticalBar = orientation === 'vertical';

  const commit = (next: number) => {
    const clamped = Math.max(min, Math.min(max, Math.round(next)));
    pendingValueRef.current = clamped;
    if (rafRef.current === null) {
      rafRef.current = window.requestAnimationFrame(() => {
        rafRef.current = null;
        if (pendingValueRef.current !== null) {
          onResize(pendingValueRef.current);
          pendingValueRef.current = null;
        }
      });
    }
  };

  const handlePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    setActive(true);
    startRef.current = {
      coord: isVerticalBar ? e.clientX : e.clientY,
      value,
    };
  };

  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!startRef.current) return;
    const currentCoord = isVerticalBar ? e.clientX : e.clientY;
    const rawDelta = currentCoord - startRef.current.coord;
    const delta = invert ? -rawDelta : rawDelta;
    commit(startRef.current.value + delta);
  };

  const handlePointerUp = (e: PointerEvent<HTMLDivElement>) => {
    if (startRef.current) {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // Already released
      }
      startRef.current = null;
    }
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (pendingValueRef.current !== null) {
      onResize(pendingValueRef.current);
      pendingValueRef.current = null;
    }
    setActive(false);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 48 : 16;
    const decKey = isVerticalBar ? 'ArrowLeft' : 'ArrowUp';
    const incKey = isVerticalBar ? 'ArrowRight' : 'ArrowDown';

    if (e.key === decKey) {
      e.preventDefault();
      onResize(Math.max(min, Math.min(max, value + (invert ? step : -step))));
    } else if (e.key === incKey) {
      e.preventDefault();
      onResize(Math.max(min, Math.min(max, value + (invert ? -step : step))));
    } else if (e.key === 'Home') {
      e.preventDefault();
      onResize(min);
    } else if (e.key === 'End') {
      e.preventDefault();
      onResize(max);
    }
  };

  return (
    <div
      role="separator"
      aria-orientation={orientation}
      aria-label={label}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={Math.round(value)}
      tabIndex={0}
      title={`${label} (drag or use arrow keys, double-click to reset)`}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onDoubleClick={onDoubleClick}
      onKeyDown={handleKeyDown}
      className={cn(
        'group relative z-20 shrink-0 select-none touch-none outline-none transition-colors focus-visible:bg-primary/60',
        isVerticalBar
          ? 'w-1.5 cursor-col-resize bg-transparent hover:bg-primary/25'
          : 'h-1.5 cursor-row-resize bg-transparent hover:bg-primary/25',
        active && 'bg-primary/40',
        className
      )}
    >
      <div
        className={cn(
          'pointer-events-none absolute bg-border transition-colors group-hover:bg-primary group-focus-visible:bg-primary',
          isVerticalBar
            ? 'inset-y-0 left-1/2 w-px -translate-x-1/2'
            : 'inset-x-0 top-1/2 h-px -translate-y-1/2',
          active && 'bg-primary'
        )}
      />
    </div>
  );
}
