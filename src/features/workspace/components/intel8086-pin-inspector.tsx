import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  Crosshair,
  Search,
  XCircle,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import type { ElectricalDiagnostic } from '@/features/circuit-designer/domain/electrical-validator';
import type { CircuitDocument, PinDirection } from '@/features/circuit-designer/domain/types';
import {
  INTEL_8086_CATEGORY_LABELS,
  resolveIntel8086Pins,
  type CPUOperatingMode,
  type Intel8086PinCategory,
  type ResolvedIntel8086Pin,
} from '@/features/cpu8086/domain/dip40-pinout';
import type { CpuInstanceSnapshot } from '@/features/hardware-integration/domain/types';
import { cn } from '@/lib/utils';

interface Intel8086PinInspectorProps {
  cpu: CpuInstanceSnapshot;
  circuit: CircuitDocument;
  diagnostics: ElectricalDiagnostic[];
  selectedPinId: string | null;
  onSelectPin: (pinId: string, focusCanvas?: boolean) => void;
  onChangeMode: (mode: CPUOperatingMode) => void;
}

const CATEGORY_ORDER: Intel8086PinCategory[] = [
  'address-data',
  'address-status',
  'control',
  'interrupt',
  'clock-reset',
  'mode',
  'power',
];

function stateTextClass(state: string): string {
  switch (state) {
    case 'HIGH':
      return 'text-primary font-semibold';
    case 'LOW':
      return 'text-muted-foreground';
    case 'HIGH-Z':
      return 'text-sky-500 dark:text-sky-400';
    default:
      return 'text-amber-600 dark:text-amber-300';
  }
}

export function Intel8086PinInspector({
  cpu,
  circuit,
  diagnostics,
  selectedPinId,
  onSelectPin,
  onChangeMode,
}: Intel8086PinInspectorProps) {
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState<'all' | Intel8086PinCategory>('all');
  const [dirFilter, setDirFilter] = useState<'all' | Exclude<PinDirection, 'bus'>>('all');
  const [connFilter, setConnFilter] = useState<'all' | 'connected' | 'unconnected'>('all');
  const [expandedPinId, setExpandedPinId] = useState<string | null>(selectedPinId);
  const rowRefs = useRef<Map<string, HTMLDivElement>>(new Map());

  const resolvedPins = useMemo(
    () => resolveIntel8086Pins(cpu.operatingMode),
    [cpu.operatingMode]
  );

  // Synchronize expansion and scroll when a pin is selected on the canvas
  useEffect(() => {
    if (!selectedPinId) return;
    setExpandedPinId(selectedPinId);
    const el = rowRefs.current.get(selectedPinId);
    if (el) {
      el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }, [selectedPinId]);

  // Map each physical pin ID to its connected wire peers and net names
  const pinConnections = useMemo(() => {
    const compMap = new Map(circuit.components.map((c) => [c.id, c]));
    const map = new Map<string, { label: string; wireId: string; peerId: string }[]>();
    for (const w of circuit.wires) {
      if (w.fromComponentId === cpu.id) {
        const peer = compMap.get(w.toComponentId);
        const list = map.get(w.fromPinId) ?? [];
        list.push({
          label: `${peer?.label ?? w.toComponentId}:${w.toPinId}`,
          wireId: w.id,
          peerId: w.toComponentId,
        });
        map.set(w.fromPinId, list);
      } else if (w.toComponentId === cpu.id) {
        const peer = compMap.get(w.fromComponentId);
        const list = map.get(w.toPinId) ?? [];
        list.push({
          label: `${peer?.label ?? w.fromComponentId}:${w.fromPinId}`,
          wireId: w.id,
          peerId: w.fromComponentId,
        });
        map.set(w.toPinId, list);
      }
    }
    return map;
  }, [circuit, cpu.id]);

  const cpuDiagnostics = useMemo(
    () => diagnostics.filter((d) => !d.componentId || d.componentId === cpu.id),
    [diagnostics, cpu.id]
  );

  const filteredPins = useMemo(() => {
    const q = search.trim().toLowerCase();
    return resolvedPins.filter((pin) => {
      if (catFilter !== 'all' && pin.category !== catFilter) return false;
      if (dirFilter !== 'all' && pin.direction !== dirFilter) return false;
      const connected = (pinConnections.get(pin.pinId)?.length ?? 0) > 0;
      if (connFilter === 'connected' && !connected) return false;
      if (connFilter === 'unconnected' && connected) return false;
      if (q) {
        const matchNum = String(pin.number) === q || `p${pin.number}` === q;
        const matchName = pin.name.toLowerCase().includes(q);
        const matchAlt = pin.alternateName?.toLowerCase().includes(q) ?? false;
        const matchDesc = pin.description.toLowerCase().includes(q);
        if (!matchNum && !matchName && !matchAlt && !matchDesc) return false;
      }
      return true;
    });
  }, [resolvedPins, search, catFilter, dirFilter, connFilter, pinConnections]);

  const groupedPins = useMemo(() => {
    const groups = new Map<Intel8086PinCategory, ResolvedIntel8086Pin[]>();
    for (const cat of CATEGORY_ORDER) {
      const items = filteredPins.filter((p) => p.category === cat);
      if (items.length > 0) groups.set(cat, items);
    }
    return groups;
  }, [filteredPins]);

  const hasFilters =
    search.trim() !== '' ||
    catFilter !== 'all' ||
    dirFilter !== 'all' ||
    connFilter !== 'all';

  return (
    <div className="flex flex-col gap-3 text-xs">
      {/* Component summary */}
      <div className="rounded-md border border-border bg-muted/20 p-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono font-semibold text-foreground">
            Intel 8086
          </span>
          <span className="font-mono text-[10px] text-muted-foreground">
            DIP-40 · {pinConnections.size}/40 wired
          </span>
        </div>
        <div className="mt-0.5 font-mono text-[10px] text-muted-foreground">
          {cpu.label} · ID {cpu.id}
        </div>

        {/* Operating Mode toggle (Minimum / Maximum) */}
        <div className="mt-2.5">
          <div className="mb-1 flex items-center justify-between text-[10px]">
            <span className="font-medium text-foreground">Operating Mode (Pin 33)</span>
            <span className="font-mono text-muted-foreground">
              {cpu.modeSource === 'pin-33' ? 'Driven by MN/MX#' : 'Configured'}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-1 rounded bg-muted p-0.5">
            {(['minimum', 'maximum'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => onChangeMode(mode)}
                className={cn(
                  'rounded py-1 text-[11px] font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50',
                  cpu.operatingMode === mode
                    ? 'bg-background text-foreground shadow-xs dark:bg-card'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                {mode === 'minimum' ? 'Min (HIGH)' : 'Max (LOW)'}
              </button>
            ))}
          </div>
          {cpu.modeSource === 'pin-33' && (
            <p className="mt-1 text-[10px] text-amber-600 dark:text-amber-300">
              Pin 33 (MN/MX#) is externally wired and overrides the default toggle.
            </p>
          )}
        </div>
      </div>

      {/* Electrical diagnostics */}
      {cpuDiagnostics.length > 0 && (
        <div className="flex flex-col gap-1">
          {cpuDiagnostics.slice(0, 4).map((diag, idx) => (
            <div
              key={`${diag.code}-${idx}`}
              className={cn(
                'flex items-start gap-1.5 rounded border px-2 py-1.5 text-[10.5px] leading-snug',
                diag.severity === 'error'
                  ? 'border-destructive/40 bg-destructive/10 text-destructive'
                  : 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300'
              )}
            >
              {diag.severity === 'error' ? (
                <XCircle className="mt-0.5 size-3 shrink-0" />
              ) : (
                <AlertTriangle className="mt-0.5 size-3 shrink-0" />
              )}
              <span>{diag.message}</span>
            </div>
          ))}
        </div>
      )}

      {/* Search & multi-axis filters */}
      <div className="flex flex-col gap-1.5">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search pin #, signal, or function..."
            aria-label="Search 8086 pins"
            className="h-7 pl-7 text-xs"
          />
        </div>
        <select
          value={catFilter}
          onChange={(e) => setCatFilter(e.target.value as typeof catFilter)}
          aria-label="Filter pins by signal category"
          className="h-7 rounded border border-border bg-background px-1.5 text-[11px] text-foreground outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
        >
          <option value="all">All categories</option>
          {CATEGORY_ORDER.map((cat) => (
            <option key={cat} value={cat}>
              {INTEL_8086_CATEGORY_LABELS[cat]}
            </option>
          ))}
        </select>
        <div className="grid grid-cols-2 gap-1.5">
          <select
            value={dirFilter}
            onChange={(e) => setDirFilter(e.target.value as typeof dirFilter)}
            aria-label="Filter pins by direction"
            className="h-7 rounded border border-border bg-background px-1.5 text-[11px] text-foreground outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
          >
            <option value="all">All directions</option>
            <option value="input">Input</option>
            <option value="output">Output</option>
            <option value="bidirectional">Bidirectional</option>
            <option value="power">Power</option>
          </select>
          <select
            value={connFilter}
            onChange={(e) => setConnFilter(e.target.value as typeof connFilter)}
            aria-label="Filter pins by connection state"
            className="h-7 rounded border border-border bg-background px-1.5 text-[11px] text-foreground outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
          >
            <option value="all">All states</option>
            <option value="connected">Connected</option>
            <option value="unconnected">Unconnected</option>
          </select>
        </div>
        {hasFilters && (
          <div className="flex items-center justify-between text-[10px] text-muted-foreground">
            <span>Showing {filteredPins.length} of 40 pins</span>
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setCatFilter('all');
                setDirFilter('all');
                setConnFilter('all');
              }}
              className="text-primary hover:underline cursor-pointer"
            >
              Clear filters
            </button>
          </div>
        )}
      </div>

      {/* Grouped expandable 40-pin rows */}
      <div className="flex flex-col gap-2.5">
        {Array.from(groupedPins.entries()).map(([category, pins]) => (
          <div key={category}>
            <div className="mb-1 flex items-center justify-between text-[10.5px] font-semibold text-muted-foreground">
              <span>{INTEL_8086_CATEGORY_LABELS[category]}</span>
              <span className="font-mono text-[10px] tabular-nums">{pins.length}</span>
            </div>
            <div className="divide-y divide-border/50 rounded border border-border bg-background/50">
              {pins.map((pin) => {
                const state = cpu.pinStates[pin.pinId] ?? 'UNKNOWN';
                const conns = pinConnections.get(pin.pinId) ?? [];
                const isSel = selectedPinId === pin.pinId;
                const isExpanded = expandedPinId === pin.pinId;

                return (
                  <div
                    key={pin.pinId}
                    ref={(el) => {
                      if (el) rowRefs.current.set(pin.pinId, el);
                      else rowRefs.current.delete(pin.pinId);
                    }}
                    className={cn(isSel && 'bg-primary/10')}
                  >
                    <button
                      type="button"
                      aria-expanded={isExpanded}
                      onClick={() => {
                        setExpandedPinId(isExpanded && isSel ? null : pin.pinId);
                        onSelectPin(pin.pinId, true);
                      }}
                      className="flex w-full items-center justify-between gap-2 px-2 py-1.5 text-left font-mono text-[10.5px] transition-colors cursor-pointer hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/50"
                    >
                      <span className="flex min-w-0 items-center gap-1.5">
                        {isExpanded ? (
                          <ChevronDown className="size-3 shrink-0 text-muted-foreground" />
                        ) : (
                          <ChevronRight className="size-3 shrink-0 text-muted-foreground" />
                        )}
                        <span className="w-4 shrink-0 text-right text-muted-foreground tabular-nums">
                          {pin.number}
                        </span>
                        <span className="truncate font-semibold text-foreground">
                          {pin.name}
                        </span>
                        {pin.activeLow && (
                          <span
                            className="text-[9px] text-primary"
                            title="Active-LOW signal"
                          >
                            L
                          </span>
                        )}
                        {conns.length > 0 && (
                          <span
                            className="size-1.5 shrink-0 rounded-full bg-primary"
                            title={`${conns.length} wire(s) connected`}
                          />
                        )}
                      </span>
                      <span
                        className={cn(
                          'shrink-0 text-[9.5px] tabular-nums',
                          stateTextClass(state)
                        )}
                      >
                        {pin.support === 'unmodeled' && state === 'UNKNOWN'
                          ? 'N/M'
                          : state}
                      </span>
                    </button>

                    {isExpanded && (
                      <div className="border-t border-border/40 bg-muted/20 px-2.5 py-2 text-[10.5px]">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-[10px] text-muted-foreground">
                          <span className="uppercase">{pin.direction}</span>
                          {pin.activeLow && (
                            <span className="text-primary">active-LOW</span>
                          )}
                          {pin.multiplexed && <span>multiplexed</span>}
                          {pin.alternateName && (
                            <span>
                              Alt ({cpu.operatingMode === 'minimum' ? 'MAX' : 'MIN'}):{' '}
                              {pin.alternateName}
                            </span>
                          )}
                        </div>
                        <p className="mt-1 leading-snug text-foreground/90">
                          {pin.description}
                        </p>
                        {pin.supportNote && (
                          <p className="mt-1 text-[10px] text-muted-foreground">
                            {pin.support === 'unmodeled'
                              ? 'Not modeled: '
                              : 'Model note: '}
                            {pin.supportNote}
                          </p>
                        )}
                        <div className="mt-1.5 flex items-center justify-between gap-2 border-t border-border/40 pt-1.5 font-mono text-[10px]">
                          <span className="truncate text-muted-foreground">
                            {conns.length > 0
                              ? conns.map((c) => c.label).join(', ')
                              : 'Unconnected'}
                          </span>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => onSelectPin(pin.pinId, true)}
                            className="h-5 shrink-0 px-1.5 font-sans text-[10px]"
                          >
                            <Crosshair className="size-3" />
                            Focus
                          </Button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        ))}
        {filteredPins.length === 0 && (
          <div className="flex flex-col items-center gap-2 py-6 text-center text-[11px] text-muted-foreground">
            <span>No pins match your current search or filters.</span>
            <Button
              variant="outline"
              size="sm"
              className="h-7 text-xs"
              onClick={() => {
                setSearch('');
                setCatFilter('all');
                setDirFilter('all');
                setConnFilter('all');
              }}
            >
              Clear filters
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
