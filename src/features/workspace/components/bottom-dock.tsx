import { useMemo, useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Memory1MB, toPhysicalAddress } from '@/features/cpu8086/domain/memory';
import { formatHex } from '@/features/cpu8086/domain/types';
import type {
  CpuInstanceSnapshot,
  UnifiedHardwareSnapshot,
} from '@/features/hardware-integration/domain/types';
import type { DockTab } from '@/features/hardware-integration/presentation/stores/workspace-ui-store';
import { DosTerminalSurface } from './dos-runtime-window';
import { cn } from '@/lib/utils';

interface BottomDockProps {
  snapshot: UnifiedHardwareSnapshot;
  activeCpu: CpuInstanceSnapshot | null;
  memory: Memory1MB | null;
  isRunning?: boolean;
  activeTab: DockTab;
  onTabChange: (tab: DockTab) => void;
  open: boolean;
  height: number;
  onToggleOpen: () => void;
  onTerminalKeyInput?: (key: string) => void;
  onPopOutTerminal?: () => void;
}

const TABS: { id: DockTab; label: string }[] = [
  { id: 'runtime', label: 'Runtime' },
  { id: 'io-trace', label: 'I/O Trace' },
  { id: 'console', label: 'Console' },
  { id: 'registers', label: 'Registers' },
  { id: 'memory', label: 'Memory & Stack' },
  { id: 'trace', label: 'Trace' },
  { id: 'logic', label: 'Logic Analyzer' },
  { id: 'bus', label: 'Bus Monitor' },
];

export function BottomDock({
  snapshot,
  activeCpu,
  memory,
  isRunning = false,
  activeTab,
  onTabChange,
  open,
  height,
  onToggleOpen,
  onTerminalKeyInput,
  onPopOutTerminal,
}: BottomDockProps) {
  const [memSeg, setMemSeg] = useState('1000');
  const [memOff, setMemOff] = useState('0000');

  const basePhys = useMemo(() => {
    const s = parseInt(memSeg, 16);
    const o = parseInt(memOff, 16);
    return toPhysicalAddress(Number.isFinite(s) ? s : 0, Number.isFinite(o) ? o : 0);
  }, [memSeg, memOff]);

  const memRows = useMemo(() => {
    if (!memory) return [];
    const rows: { addr: number; bytes: number[]; ascii: string }[] = [];
    for (let r = 0; r < 6; r++) {
      const addr = (basePhys + r * 16) & 0xfffff;
      const bytes: number[] = [];
      let ascii = '';
      for (let c = 0; c < 16; c++) {
        const b = memory.readByte(addr + c);
        bytes.push(b);
        ascii += b >= 32 && b <= 126 ? String.fromCharCode(b) : '.';
      }
      rows.push({ addr, bytes, ascii });
    }
    return rows;
  }, [basePhys, memory, activeCpu?.cpu.stepCount]);

  const stackRows = useMemo(() => {
    if (!memory || !activeCpu) return [];
    const sp = activeCpu.cpu.registers.SP;
    const ss = activeCpu.cpu.registers.SS;
    const out: { offset: number; phys: number; word: number }[] = [];
    for (let i = 0; i < 6; i++) {
      const offset = (sp + i * 2) & 0xffff;
      const phys = toPhysicalAddress(ss, offset);
      out.push({ offset, phys, word: memory.readWord(phys) });
    }
    return out;
  }, [memory, activeCpu, activeCpu?.cpu.registers.SP, activeCpu?.cpu.registers.SS, activeCpu?.cpu.stepCount]);

  const signalNames = useMemo(() => {
    const set = new Set<string>();
    for (const sample of snapshot.waveform) {
      for (const k of Object.keys(sample.signals)) set.add(k);
    }
    return Array.from(set).slice(0, 8);
  }, [snapshot.waveform]);

  const regs = activeCpu?.cpu.registers;
  const flags = activeCpu?.cpu.flags;

  return (
    <section
      aria-label="Inspection dock"
      style={open ? { height: `${height}px` } : undefined}
      className={cn(
        'flex shrink-0 flex-col border-t border-border bg-card',
        !open && 'h-9'
      )}
    >
      <div className="flex h-9 shrink-0 items-center justify-between border-b border-border bg-muted/30 px-2">
        <div className="flex items-center gap-0.5 overflow-x-auto">
          {TABS.map((t) => {
            const waiting =
              t.id === 'runtime' && activeCpu?.dos.status === 'waiting-for-input';
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  onTabChange(t.id);
                  if (!open) onToggleOpen();
                }}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer',
                  activeTab === t.id && open
                    ? 'bg-background text-foreground shadow-xs dark:bg-card'
                    : 'text-muted-foreground hover:text-foreground',
                  waiting && 'text-amber-600 dark:text-amber-300'
                )}
              >
                {t.label}
                {waiting && (
                  <span
                    aria-label="Input required"
                    className="h-1.5 w-1.5 rounded-full bg-amber-400"
                  />
                )}
              </button>
            );
          })}
        </div>
        <div className="flex items-center gap-2">
          {activeCpu && (
            <span className="hidden font-mono text-[10px] text-muted-foreground sm:inline">
              Target: {activeCpu.label}
            </span>
          )}
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={onToggleOpen}
            className="h-7 w-7 shrink-0"
            aria-label={open ? 'Collapse dock' : 'Expand dock'}
          >
            {open ? <ChevronDown className="size-4" /> : <ChevronUp className="size-4" />}
          </Button>
        </div>
      </div>

      {open && (
        <div
          className={cn(
            'min-h-0 flex-1 overflow-auto text-xs',
            activeTab === 'runtime' ? 'p-0' : 'p-3'
          )}
        >
          {activeTab === 'runtime' &&
            (activeCpu ? (
              <DosTerminalSurface
                dos={activeCpu.dos}
                isRunning={isRunning}
                compact
                onKeyInput={(key) => onTerminalKeyInput?.(key)}
                onPopOut={onPopOutTerminal}
              />
            ) : (
              <p className="p-3 text-muted-foreground">
                Add or select an Intel 8086 CPU to open its interactive DOS runtime terminal.
              </p>
            ))}

          {activeTab === 'io-trace' && (
            <div className="font-mono text-[11px] tabular-nums">
              {snapshot.ioEvents.length === 0 ? (
                <p className="font-sans text-xs text-muted-foreground">
                  No IN/OUT hardware events yet. Run or step a wired Intel 8086 CPU to see how Assembly instructions read from Input Interfaces and drive Output Latches, LEDs, and displays.
                </p>
              ) : (
                <table className="w-full text-left">
                  <thead className="border-b border-border text-muted-foreground">
                    <tr>
                      <th className="py-1 pr-3">CPU</th>
                      <th className="py-1 pr-3">Step</th>
                      <th className="py-1 pr-3">Op</th>
                      <th className="py-1 pr-3">Port</th>
                      <th className="py-1 pr-3">Value</th>
                      <th className="py-1">Hardware Target</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...snapshot.ioEvents].reverse().slice(0, 80).map((evt) => (
                      <tr key={evt.id} className="border-b border-border/40">
                        <td className="py-1 pr-3 text-foreground">{evt.cpuLabel}</td>
                        <td className="py-1 pr-3 text-muted-foreground">{evt.step}</td>
                        <td
                          className={cn(
                            'py-1 pr-3 font-semibold',
                            evt.operation === 'OUT' ? 'text-primary' : 'text-foreground'
                          )}
                        >
                          {evt.operation}
                        </td>
                        <td className="py-1 pr-3 text-foreground">
                          {formatHex(evt.port, evt.port > 0xff ? 4 : 2)}H
                        </td>
                        <td className="py-1 pr-3 text-foreground">
                          {formatHex(evt.value, 2)}H
                        </td>
                        <td
                          className={cn(
                            'py-1',
                            evt.ppiId ? 'text-foreground' : 'text-amber-600 dark:text-amber-300'
                          )}
                        >
                          {evt.ppiLabel ? `${evt.ppiLabel} · ${evt.target}` : evt.target}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}

          {activeTab === 'console' && (
            <div className="flex flex-col gap-1 font-mono">
              {snapshot.logs.length === 0 ? (
                <p className="font-sans text-xs text-muted-foreground">
                  No events yet. Assemble or step an 8086 CPU to view activity.
                </p>
              ) : (
                snapshot.logs.map((entry) => (
                  <div key={entry.id} className="flex gap-2">
                    <span className="w-16 shrink-0 uppercase text-muted-foreground">
                      [{entry.source}]
                    </span>
                    <span
                      className={
                        entry.level === 'error'
                          ? 'text-destructive'
                          : entry.level === 'warning'
                            ? 'text-amber-600 dark:text-amber-300'
                            : entry.level === 'success'
                              ? 'text-primary'
                              : 'text-foreground'
                      }
                    >
                      {entry.message}
                    </span>
                  </div>
                ))
              )}
            </div>
          )}

          {activeTab === 'registers' && (
            !activeCpu || !regs || !flags ? (
              <p className="text-muted-foreground">
                Add or click an Intel 8086 CPU component on the canvas to inspect its registers and flags.
              </p>
            ) : (
              <div className="flex flex-col gap-3 font-mono tabular-nums">
                <div className="grid grid-cols-2 gap-x-6 gap-y-1.5 sm:grid-cols-4 lg:grid-cols-7">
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
                      className="flex items-center justify-between border-b border-border/60 py-1"
                    >
                      <span className="text-muted-foreground">{name}</span>
                      <span className="font-semibold text-foreground">
                        {formatHex(val, 4)}H
                      </span>
                    </div>
                  ))}
                  <div className="flex items-center justify-between border-b border-border/60 py-1">
                    <span className="text-muted-foreground">PHYS</span>
                    <span className="font-semibold text-primary">
                      {formatHex(activeCpu.cpu.physicalIp, 5)}H
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-4 pt-1">
                  <span className="text-muted-foreground">FLAGS:</span>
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
                  <span className="ml-auto text-muted-foreground">
                    Step {activeCpu.cpu.stepCount}
                    {activeCpu.cpu.halted ? ' · HALTED' : ''}
                    {activeCpu.cpu.fault ? ' · FAULT' : ''}
                  </span>
                </div>
              </div>
            )
          )}

          {activeTab === 'memory' && (
            !activeCpu || !memory || !regs ? (
              <p className="text-muted-foreground">
                Select an Intel 8086 CPU component on the canvas to inspect its 1 MB memory and stack.
              </p>
            ) : (
              <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_220px]">
                <div className="flex flex-col gap-2">
                  <div className="flex items-center gap-2 font-mono">
                    <span className="text-muted-foreground">Addr:</span>
                    <Input
                      value={memSeg}
                      onChange={(e) => setMemSeg(e.target.value)}
                      className="h-7 w-16 px-2 font-mono text-xs"
                      aria-label="Memory segment hex"
                    />
                    <span>:</span>
                    <Input
                      value={memOff}
                      onChange={(e) => setMemOff(e.target.value)}
                      className="h-7 w-16 px-2 font-mono text-xs"
                      aria-label="Memory offset hex"
                    />
                    <span className="text-[11px] text-muted-foreground">
                      Phys {formatHex(basePhys, 5)}H
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setMemSeg(formatHex(regs.CS, 4));
                        setMemOff('0000');
                      }}
                      className="ml-auto text-[11px] text-primary hover:underline cursor-pointer"
                    >
                      CS:0000
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMemSeg(formatHex(regs.DS, 4));
                        setMemOff('0000');
                      }}
                      className="text-[11px] text-primary hover:underline cursor-pointer"
                    >
                      DS:0000
                    </button>
                  </div>
                  <div className="overflow-x-auto font-mono text-[11px] tabular-nums">
                    {memRows.map((row) => (
                      <div key={row.addr} className="flex gap-3 py-0.5">
                        <span className="text-primary">{formatHex(row.addr, 5)}</span>
                        <span className="flex gap-1.5 text-foreground">
                          {row.bytes.map((b, idx) => {
                            const isRecent =
                              activeCpu.cpu.lastMemoryAccess?.address ===
                              ((row.addr + idx) & 0xfffff);
                            return (
                              <span
                                key={idx}
                                className={
                                  isRecent
                                    ? 'rounded bg-primary/30 px-0.5 font-semibold text-foreground'
                                    : ''
                                }
                              >
                                {formatHex(b, 2)}
                              </span>
                            );
                          })}
                        </span>
                        <span className="text-muted-foreground">{row.ascii}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="border-t border-border pt-2 font-mono text-[11px] tabular-nums lg:border-t-0 lg:border-l lg:pt-0 lg:pl-4">
                  <div className="mb-1.5 font-sans text-xs font-medium text-muted-foreground">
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
                        {formatHex(regs.SS, 4)}:{formatHex(row.offset, 4)}
                      </span>
                      <span>{formatHex(row.word, 4)}H</span>
                    </div>
                  ))}
                </div>
              </div>
            )
          )}

          {activeTab === 'trace' && (
            <div className="font-mono text-[11px] tabular-nums">
              {!activeCpu || activeCpu.trace.length === 0 ? (
                <p className="font-sans text-xs text-muted-foreground">
                  No instructions executed on the selected CPU yet.
                </p>
              ) : (
                <table className="w-full text-left">
                  <thead className="border-b border-border text-muted-foreground">
                    <tr>
                      <th className="py-1 pr-3">Step</th>
                      <th className="py-1 pr-3">CS:IP</th>
                      <th className="py-1 pr-3">Bytes</th>
                      <th className="py-1">Instruction</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...activeCpu.trace].reverse().map((evt) => (
                      <tr key={evt.step} className="border-b border-border/40">
                        <td className="py-1 pr-3 text-muted-foreground">{evt.step}</td>
                        <td className="py-1 pr-3 text-primary">
                          {formatHex(evt.cs)}:{formatHex(evt.ip)}
                        </td>
                        <td className="py-1 pr-3 text-muted-foreground">
                          {evt.bytes.map((b) => formatHex(b, 2)).join(' ')}
                        </td>
                        <td className="py-1 text-foreground">{evt.mnemonic}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}

          {activeTab === 'logic' && (
            <div className="flex flex-col gap-2">
              <p className="text-[11px] text-muted-foreground">
                Simulation-step waveform history (not cycle-accurate hardware timing). Bounded to 80 samples.
              </p>
              {signalNames.length === 0 ? (
                <p className="font-mono text-muted-foreground">
                  Add switches, LEDs, or I/O interfaces to observe waveforms.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  {signalNames.map((name) => {
                    const pts = snapshot.waveform;
                    const stepW = 24;
                    const width = Math.max(240, pts.length * stepW);
                    const path = pts
                      .map((p, i) => {
                        const val = p.signals[name] ?? 'UNKNOWN';
                        const y = val === 'HIGH' ? 6 : val === 'LOW' ? 22 : 14;
                        const x0 = i * stepW;
                        const x1 = (i + 1) * stepW;
                        return `${i === 0 ? 'M' : 'L'} ${x0} ${y} L ${x1} ${y}`;
                      })
                      .join(' ');
                    return (
                      <div key={name} className="flex items-center gap-3 py-0.5">
                        <span className="w-28 shrink-0 truncate font-mono text-[11px] text-foreground">
                          {name}
                        </span>
                        <svg width={width} height={28} className="shrink-0">
                          <path
                            d={path}
                            fill="none"
                            stroke="var(--color-primary)"
                            strokeWidth="1.75"
                          />
                        </svg>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {activeTab === 'bus' && (
            <div className="font-mono text-[11px] tabular-nums">
              {!activeCpu || activeCpu.busEvents.length === 0 ? (
                <p className="font-sans text-xs text-muted-foreground">
                  No bus transactions recorded for the selected CPU yet.
                </p>
              ) : (
                <table className="w-full text-left">
                  <thead className="border-b border-border text-muted-foreground">
                    <tr>
                      <th className="py-1 pr-3">Step</th>
                      <th className="py-1 pr-3">Op</th>
                      <th className="py-1 pr-3">Address</th>
                      <th className="py-1 pr-3">Data</th>
                      <th className="py-1">Width</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...activeCpu.busEvents].reverse().slice(0, 80).map((evt, idx) => (
                      <tr key={idx} className="border-b border-border/40">
                        <td className="py-1 pr-3 text-muted-foreground">{evt.step}</td>
                        <td
                          className={cn(
                            'py-1 pr-3 font-semibold',
                            evt.operation.startsWith('IO') ? 'text-primary' : 'text-foreground'
                          )}
                        >
                          {evt.operation}
                        </td>
                        <td className="py-1 pr-3 text-foreground">
                          {formatHex(evt.address, evt.operation.startsWith('IO') ? 2 : 5)}H
                        </td>
                        <td className="py-1 pr-3 text-foreground">
                          {formatHex(evt.data, evt.width === 16 ? 4 : 2)}H
                        </td>
                        <td className="py-1 text-muted-foreground">{evt.width}-bit</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
