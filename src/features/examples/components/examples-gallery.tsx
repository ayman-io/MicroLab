import { useMemo, useState } from 'react';
import { Copy, Play, Search } from 'lucide-react';
import { COMPONENT_CATALOG, getPinAbsolutePosition } from '@/features/circuit-designer/domain/catalog';
import {
  EXAMPLE_CATEGORIES,
  HARDWARE_EXAMPLES,
  type ExampleCategory,
  type ExampleDifficulty,
  type HardwareExample,
} from '../domain/examples';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

interface ExamplesGalleryProps {
  onOpenExample: (example: HardwareExample, variationId?: string) => void;
  onSaveCopy?: (example: HardwareExample, variationId?: string) => void;
  compact?: boolean;
}

function ExampleCircuitPreview({ example }: { example: HardwareExample }) {
  const doc = useMemo(() => example.build('preview').circuit, [example]);

  const bounds = useMemo(() => {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const c of doc.components) {
      const def = COMPONENT_CATALOG[c.type];
      minX = Math.min(minX, c.position.x);
      minY = Math.min(minY, c.position.y);
      maxX = Math.max(maxX, c.position.x + def.width);
      maxY = Math.max(maxY, c.position.y + def.height);
    }
    if (!Number.isFinite(minX)) return { x: 0, y: 0, w: 400, h: 200 };
    const pad = 28;
    return {
      x: minX - pad,
      y: minY - pad,
      w: maxX - minX + pad * 2,
      h: maxY - minY + pad * 2,
    };
  }, [doc]);

  return (
    <svg
      viewBox={`${bounds.x} ${bounds.y} ${bounds.w} ${bounds.h}`}
      className="h-32 w-full rounded-md border border-border bg-background/80"
      aria-label={`${example.title} circuit preview`}
    >
      {doc.wires.map((w) => {
        const fromComp = doc.components.find((c) => c.id === w.fromComponentId);
        const toComp = doc.components.find((c) => c.id === w.toComponentId);
        if (!fromComp || !toComp) return null;
        const p1 = getPinAbsolutePosition(fromComp, w.fromPinId);
        const p2 = getPinAbsolutePosition(toComp, w.toPinId);
        if (!p1 || !p2) return null;
        const midX = (p1.x + p2.x) / 2;
        return (
          <path
            key={w.id}
            d={`M ${p1.x} ${p1.y} L ${midX} ${p1.y} L ${midX} ${p2.y} L ${p2.x} ${p2.y}`}
            fill="none"
            stroke="var(--muted-foreground)"
            strokeWidth={2}
            strokeOpacity={0.65}
          />
        );
      })}
      {doc.components.map((c) => {
        const def = COMPONENT_CATALOG[c.type];
        const fill =
          c.type === 'cpu-8086'
            ? 'color-mix(in oklch, var(--primary) 18%, var(--card))'
            : c.type === 'io-decoder'
              ? 'color-mix(in oklch, var(--chart-2) 18%, var(--card))'
              : c.type === 'output-latch-8' || c.type === 'input-interface-8'
                ? 'var(--muted)'
                : 'var(--card)';
        const ledDotColor =
          c.properties.color === 'red'
            ? '#ef4444'
            : c.properties.color === 'yellow' || c.properties.color === 'amber'
              ? '#eab308'
              : '#84cc16';

        return (
          <g key={c.id} transform={`translate(${c.position.x}, ${c.position.y})`}>
            <rect
              width={def.width}
              height={def.height}
              rx={6}
              fill={fill}
              stroke="var(--border)"
              strokeWidth={2}
            />
            {c.type === 'led' && (
              <circle
                cx={def.width / 2}
                cy={def.height / 2}
                r={9}
                fill={ledDotColor}
                opacity={0.9}
              />
            )}
            <text
              x={def.width / 2}
              y={c.type === 'led' ? def.height + 14 : def.height / 2 + 4}
              textAnchor="middle"
              fontSize={c.type === 'cpu-8086' ? 20 : 12}
              fontFamily="var(--font-mono)"
              fill="var(--foreground)"
            >
              {c.label}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

export function ExamplesGallery({
  onOpenExample,
  onSaveCopy,
  compact = false,
}: ExamplesGalleryProps) {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<'all' | ExampleCategory>('all');
  const [difficulty, setDifficulty] = useState<'all' | ExampleDifficulty>('all');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return HARDWARE_EXAMPLES.filter((ex) => {
      if (category !== 'all' && ex.category !== category) return false;
      if (difficulty !== 'all' && ex.difficulty !== difficulty) return false;
      if (!q) return true;
      return (
        ex.title.toLowerCase().includes(q) ||
        ex.description.toLowerCase().includes(q) ||
        ex.requiredComponents.some((c) => c.toLowerCase().includes(q)) ||
        ex.ioMapSummary.toLowerCase().includes(q)
      );
    });
  }, [search, category, difficulty]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search examples, parts, or ports (e.g. LED, 0300H)..."
            className="h-8 pl-8 text-xs"
          />
        </div>
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value as 'all' | ExampleCategory)}
          aria-label="Filter examples by category"
          className="h-8 rounded-md border border-border bg-background px-2 text-xs text-foreground"
        >
          <option value="all">All categories</option>
          {EXAMPLE_CATEGORIES.map((cat) => (
            <option key={cat} value={cat}>
              {cat}
            </option>
          ))}
        </select>
        <select
          value={difficulty}
          onChange={(e) => setDifficulty(e.target.value as 'all' | ExampleDifficulty)}
          aria-label="Filter examples by difficulty"
          className="h-8 rounded-md border border-border bg-background px-2 text-xs text-foreground"
        >
          <option value="all">All levels</option>
          <option value="Beginner">Beginner</option>
          <option value="Intermediate">Intermediate</option>
        </select>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border p-8 text-center text-xs text-muted-foreground">
          No hardware examples match your filter.
        </div>
      ) : (
        <div className={`grid gap-3 ${compact ? 'grid-cols-1 md:grid-cols-2' : 'grid-cols-1 md:grid-cols-2 xl:grid-cols-3'}`}>
          {filtered.map((ex) => (
            <article
              key={ex.id}
              className="flex flex-col justify-between gap-3 rounded-lg border border-border bg-card p-3.5 transition-colors hover:border-primary/40"
            >
              <div className="space-y-2.5">
                <ExampleCircuitPreview example={ex} />
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-foreground">{ex.title}</h3>
                    <p className="mt-0.5 font-mono text-[10px] text-primary">{ex.ioMapSummary}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <Badge variant="outline" className="px-1.5 py-0 text-[10px]">
                      {ex.difficulty}
                    </Badge>
                  </div>
                </div>
                <p className="text-xs leading-relaxed text-muted-foreground">{ex.description}</p>
                {!compact && (
                  <p className="text-[11px] leading-relaxed text-muted-foreground/90">
                    <span className="font-medium text-foreground">Expected:</span> {ex.expectedBehavior}
                  </p>
                )}
                <div className="flex flex-wrap gap-1">
                  {ex.requiredComponents.slice(0, compact ? 3 : 6).map((part) => (
                    <span
                      key={part}
                      className="rounded border border-border bg-muted/40 px-1.5 py-0.5 text-[10px] text-muted-foreground"
                    >
                      {part}
                    </span>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 border-t border-border/60 pt-2.5">
                <Button size="sm" className="h-7 flex-1 text-xs" onClick={() => onOpenExample(ex)}>
                  <Play className="mr-1 h-3 w-3" /> Open Example
                </Button>
                {ex.variations?.map((v) =>
                  v.id !== 'on' ? (
                    <Button
                      key={v.id}
                      size="sm"
                      variant="outline"
                      className="h-7 text-[11px]"
                      onClick={() => onOpenExample(ex, v.id)}
                      title={v.description}
                    >
                      {v.label}
                    </Button>
                  ) : null
                )}
                {onSaveCopy && (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-7 px-2 text-xs"
                    onClick={() => onSaveCopy(ex)}
                    title="Save editable copy to My Projects"
                  >
                    <Copy className="h-3.5 w-3.5" />
                  </Button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
