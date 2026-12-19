import { useMemo, useRef, type KeyboardEvent } from 'react';
import { Hammer, AlertCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { AssembleResult } from '@/features/assembler/domain/types';
import { formatHex } from '@/features/cpu8086/domain/types';
import { cn } from '@/lib/utils';

interface AssemblyEditorProps {
  source: string;
  onChange: (next: string) => void;
  onAssemble: () => void;
  assembled: AssembleResult | null;
  activeIpOffset: number;
  breakpointLines: Set<number>;
  onToggleBreakpointLine: (line: number) => void;
}

export function AssemblyEditor({
  source,
  onChange,
  onAssemble,
  assembled,
  activeIpOffset,
  breakpointLines,
  onToggleBreakpointLine,
}: AssemblyEditorProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const gutterRef = useRef<HTMLDivElement>(null);

  const lines = useMemo(() => source.replace(/\r\n/g, '\n').split('\n'), [source]);

  const errorByLine = useMemo(() => {
    const map = new Map<number, string>();
    if (assembled) {
      for (const d of assembled.diagnostics) {
        if (!map.has(d.line)) map.set(d.line, d.message);
      }
    }
    return map;
  }, [assembled]);

  const lineAddressMap = useMemo(() => {
    const map = new Map<number, { addr: number; bytes: number[] }>();
    if (assembled) {
      for (const entry of assembled.sourceMap) {
        map.set(entry.line, { addr: entry.address, bytes: entry.bytes });
      }
    }
    return map;
  }, [assembled]);

  const activeLine = useMemo(() => {
    if (!assembled) return null;
    const match = assembled.sourceMap.find((e) => e.address === activeIpOffset);
    return match ? match.line : null;
  }, [assembled, activeIpOffset]);

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Tab') {
      e.preventDefault();
      const target = e.currentTarget;
      const start = target.selectionStart;
      const end = target.selectionEnd;
      const next = `${source.slice(0, start)}  ${source.slice(end)}`;
      onChange(next);
      window.requestAnimationFrame(() => {
        target.selectionStart = start + 2;
        target.selectionEnd = start + 2;
      });
    }
  };

  const handleScroll = () => {
    if (textareaRef.current && gutterRef.current) {
      gutterRef.current.scrollTop = textareaRef.current.scrollTop;
    }
  };

  return (
    <div className="flex h-full min-h-0 flex-col bg-background">
      {/* Editor header */}
      <div className="flex items-center justify-between gap-2 border-b border-border bg-muted/30 px-3 py-2">
        <div className="flex items-center gap-2 text-xs">
          <span className="font-mono font-medium text-foreground">main.asm</span>
          {assembled && (
            <span
              className={
                assembled.success
                  ? 'text-primary'
                  : 'text-destructive'
              }
            >
              {assembled.success
                ? `${assembled.bytes.length} B`
                : `${assembled.diagnostics.length} err`}
            </span>
          )}
        </div>
        <Button size="sm" variant="outline" onClick={onAssemble} className="h-7 px-2.5 text-xs">
          <Hammer className="size-3.5" />
          Assemble
        </Button>
      </div>

      {/* Gutter + textarea */}
      <div className="relative flex min-h-0 flex-1 overflow-hidden font-mono text-xs leading-6">
        <div
          ref={gutterRef}
          className="w-20 shrink-0 overflow-hidden border-r border-border bg-muted/20 py-2 select-none"
        >
          {lines.map((_, idx) => {
            const lineNo = idx + 1;
            const hasBp = breakpointLines.has(lineNo);
            const isErr = errorByLine.has(lineNo);
            const isActive = activeLine === lineNo;
            const addrInfo = lineAddressMap.get(lineNo);

            return (
              <button
                key={lineNo}
                type="button"
                onClick={() => onToggleBreakpointLine(lineNo)}
                title={
                  isErr
                    ? errorByLine.get(lineNo)
                    : hasBp
                      ? 'Remove breakpoint'
                      : 'Toggle breakpoint'
                }
                className={cn(
                  'flex h-6 w-full items-center justify-between px-2 text-[11px] tabular-nums transition-colors cursor-pointer',
                  isActive && 'bg-primary/20 text-foreground font-semibold',
                  isErr && 'text-destructive'
                )}
              >
                <span className="flex items-center gap-1.5">
                  <span
                    className={cn(
                      'size-2 rounded-full',
                      hasBp ? 'bg-destructive' : 'bg-transparent'
                    )}
                  />
                  <span className="w-4 text-right text-muted-foreground">
                    {lineNo}
                  </span>
                </span>
                <span className="text-[10px] text-muted-foreground/70">
                  {addrInfo ? formatHex(addrInfo.addr, 4) : ''}
                </span>
              </button>
            );
          })}
        </div>

        <textarea
          ref={textareaRef}
          value={source}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={handleKeyDown}
          onScroll={handleScroll}
          spellCheck={false}
          aria-label="8086 Assembly source editor"
          className="h-full min-h-0 flex-1 resize-none overflow-auto bg-transparent p-2 font-mono text-xs leading-6 text-foreground outline-none whitespace-pre"
        />
      </div>

      {/* Diagnostics summary */}
      {assembled && assembled.diagnostics.length > 0 && (
        <div className="max-h-24 overflow-y-auto border-t border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
          {assembled.diagnostics.map((d, i) => (
            <div key={i} className="flex items-start gap-1.5 py-0.5 font-mono">
              <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
              <span>
                L{d.line}: {d.message}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
