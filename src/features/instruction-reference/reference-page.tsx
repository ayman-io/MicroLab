import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { INSTRUCTION_REFERENCE } from './data/instructions';
import { cn } from '@/lib/utils';

const GROUPS = [
  'All',
  'Data Transfer',
  'Arithmetic',
  'Logic & Shift',
  'Control Flow',
  'I/O & Flags',
  'Unsupported',
] as const;

export function InstructionReferencePage() {
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState<(typeof GROUPS)[number]>('All');

  const items = useMemo(() => {
    const q = query.trim().toLowerCase();
    return INSTRUCTION_REFERENCE.filter((entry) => {
      if (group !== 'All' && entry.group !== group) return false;
      if (!q) return true;
      return (
        entry.mnemonic.toLowerCase().includes(q) ||
        entry.summary.toLowerCase().includes(q) ||
        entry.syntax.toLowerCase().includes(q)
      );
    });
  }, [query, group]);

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-8 px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex flex-col gap-1.5 border-b border-border pb-6">
        <h1 className="font-heading text-3xl font-bold tracking-tight text-foreground">
          8086 Instruction Reference
        </h1>
        <p className="max-w-2xl text-sm text-muted-foreground sm:text-base">
          Honest matrix of implemented and unsupported Intel 8086 instructions in
          MicroLab 8086, alongside the project-configured Intel 8255 PPI Mode 0
          control word reference.
        </p>
      </div>

      <div className="flex flex-col justify-between gap-3 md:flex-row md:items-center">
        <div className="flex flex-wrap gap-1 rounded-lg bg-muted p-1">
          {GROUPS.map((g) => (
            <button
              key={g}
              type="button"
              onClick={() => setGroup(g)}
              className={cn(
                'rounded-md px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer',
                group === g
                  ? 'bg-background text-foreground shadow-xs dark:bg-card'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              {g}
            </button>
          ))}
        </div>

        <div className="relative w-full md:w-64">
          <Search className="pointer-events-none absolute top-2.5 left-2.5 size-4 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter mnemonics..."
            className="pl-8"
            aria-label="Filter mnemonics"
          />
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl border border-border bg-card">
        <table className="w-full border-collapse text-left text-sm">
          <thead className="border-b border-border bg-muted/40 text-xs font-medium text-muted-foreground">
            <tr>
              <th className="px-4 py-3">Mnemonic</th>
              <th className="px-4 py-3">Syntax</th>
              <th className="px-4 py-3">Description</th>
              <th className="px-4 py-3">Flags</th>
              <th className="px-4 py-3">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {items.map((item) => (
              <tr key={item.mnemonic} className="align-top hover:bg-muted/20">
                <td className="px-4 py-3 font-mono text-xs font-semibold text-foreground whitespace-nowrap">
                  {item.mnemonic}
                </td>
                <td className="px-4 py-3 font-mono text-xs text-muted-foreground whitespace-nowrap">
                  {item.syntax}
                </td>
                <td className="px-4 py-3 text-xs leading-relaxed text-muted-foreground">
                  <div className="text-foreground">{item.summary}</div>
                  {item.example && (
                    <code className="mt-1 inline-block font-mono text-[11px] text-primary">
                      {item.example}
                    </code>
                  )}
                </td>
                <td className="px-4 py-3 font-mono text-[11px] text-muted-foreground whitespace-nowrap">
                  {item.flags}
                </td>
                <td className="px-4 py-3 text-xs whitespace-nowrap">
                  <span
                    className={
                      item.supported
                        ? 'font-medium text-primary'
                        : 'text-muted-foreground'
                    }
                  >
                    {item.supported ? 'Supported' : 'Not implemented'}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <section className="rounded-xl border border-border bg-card p-6">
        <h2 className="font-heading text-lg font-semibold text-foreground">
          Intel 8255 PPI Control Word (Mode 0)
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Default project I/O mapping (configurable in Workspace Settings): Port A ={' '}
          <code className="font-mono text-foreground">00H</code>, Port B ={' '}
          <code className="font-mono text-foreground">02H</code>, Port C ={' '}
          <code className="font-mono text-foreground">04H</code>, Control ={' '}
          <code className="font-mono text-foreground">06H</code>.
        </p>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full border-collapse text-center font-mono text-xs">
            <thead>
              <tr className="border-b border-border text-muted-foreground">
                {['D7', 'D6–D5', 'D4', 'D3', 'D2', 'D1', 'D0'].map((bit) => (
                  <th key={bit} className="px-3 py-2 font-medium">
                    {bit}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr className="text-foreground">
                <td className="px-3 py-2.5">1 = Mode Set</td>
                <td className="px-3 py-2.5">00 = Mode 0</td>
                <td className="px-3 py-2.5">PA (1=IN)</td>
                <td className="px-3 py-2.5">PCU (1=IN)</td>
                <td className="px-3 py-2.5">0 = Mode 0</td>
                <td className="px-3 py-2.5">PB (1=IN)</td>
                <td className="px-3 py-2.5">PCL (1=IN)</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
