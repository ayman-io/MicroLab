import { useMemo, useState, type ReactNode } from 'react';
import { Check, Copy, FileText, Search } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { PROMPT_PACK_DOCS, type PromptDoc } from './prompt-files';

function renderInline(text: string): ReactNode[] {
  const parts = text.split(/(`[^`]+`|\*\*[^*]+\*\*)/g);
  return parts.map((part, index) => {
    if (part.startsWith('`') && part.endsWith('`') && part.length >= 2) {
      return (
        <code
          key={index}
          className="rounded bg-muted px-1.5 py-0.5 font-mono text-[0.85em] text-foreground"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part.startsWith('**') && part.endsWith('**') && part.length >= 4) {
      return (
        <strong key={index} className="font-semibold text-foreground">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return part;
  });
}

function MarkdownView({ content }: { content: string }) {
  const lines = content.replace(/\r\n/g, '\n').split('\n');
  const blocks: ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    if (line.startsWith('```')) {
      const lang = line.slice(3).trim();
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      i++;
      blocks.push(
        <div
          key={`code-${i}`}
          className="my-3 overflow-hidden rounded-lg border border-border bg-muted/40"
        >
          {lang && (
            <div className="border-b border-border px-3 py-1 font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
              {lang}
            </div>
          )}
          <pre className="overflow-x-auto p-3.5 font-mono text-xs leading-relaxed text-foreground">
            <code>{codeLines.join('\n')}</code>
          </pre>
        </div>
      );
      continue;
    }

    if (line.startsWith('|') && i + 1 < lines.length && lines[i + 1].startsWith('|')) {
      const tableLines: string[] = [];
      while (i < lines.length && lines[i].startsWith('|')) {
        tableLines.push(lines[i]);
        i++;
      }
      const parseRow = (row: string) =>
        row
          .split('|')
          .slice(1, -1)
          .map((cell) => cell.trim());
      const headers = parseRow(tableLines[0]);
      const bodyRows = tableLines.slice(2).map(parseRow);
      blocks.push(
        <div key={`table-${i}`} className="my-3 overflow-x-auto rounded-lg border border-border">
          <table className="w-full border-collapse text-left text-sm">
            <thead className="bg-muted/60 text-xs font-medium text-muted-foreground">
              <tr>
                {headers.map((header, idx) => (
                  <th key={idx} className="border-b border-border px-3 py-2">
                    {renderInline(header)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {bodyRows.map((row, rIdx) => (
                <tr key={rIdx}>
                  {row.map((cell, cIdx) => (
                    <td key={cIdx} className="px-3 py-2 text-muted-foreground">
                      {renderInline(cell)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }

    if (/^#{1,4}\s+/.test(line)) {
      const level = line.match(/^(#{1,4})/)?.[1].length ?? 1;
      const text = line.replace(/^#{1,4}\s+/, '');
      if (level === 1) {
        blocks.push(
          <h1 key={`h1-${i}`} className="mt-1 mb-3 font-heading text-2xl font-bold tracking-tight text-foreground">
            {renderInline(text)}
          </h1>
        );
      } else if (level === 2) {
        blocks.push(
          <h2 key={`h2-${i}`} className="mt-6 mb-2 border-b border-border pb-1.5 font-heading text-lg font-semibold tracking-tight text-foreground">
            {renderInline(text)}
          </h2>
        );
      } else {
        blocks.push(
          <h3 key={`h3-${i}`} className="mt-4 mb-1.5 font-heading text-base font-semibold text-foreground">
            {renderInline(text)}
          </h3>
        );
      }
      i++;
      continue;
    }

    if (line.startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].startsWith('>')) {
        quoteLines.push(lines[i].replace(/^>\s?/, ''));
        i++;
      }
      blocks.push(
        <blockquote
          key={`quote-${i}`}
          className="my-3 rounded-lg border border-border bg-muted/40 px-4 py-2.5 text-sm text-foreground"
        >
          {renderInline(quoteLines.join(' '))}
        </blockquote>
      );
      continue;
    }

    if (/^[-*]\s+/.test(line)) {
      const listItems: string[] = [];
      while (i < lines.length && /^[-*]\s+/.test(lines[i])) {
        listItems.push(lines[i].replace(/^[-*]\s+/, ''));
        i++;
      }
      blocks.push(
        <ul key={`ul-${i}`} className="my-2 list-disc space-y-1 pl-5 text-sm leading-relaxed text-muted-foreground">
          {listItems.map((item, idx) => (
            <li key={idx}>{renderInline(item)}</li>
          ))}
        </ul>
      );
      continue;
    }

    if (/^\d+\.\s+/.test(line)) {
      const listItems: string[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i])) {
        listItems.push(lines[i].replace(/^\d+\.\s+/, ''));
        i++;
      }
      blocks.push(
        <ol key={`ol-${i}`} className="my-2 list-decimal space-y-1 pl-5 text-sm leading-relaxed text-muted-foreground">
          {listItems.map((item, idx) => (
            <li key={idx}>{renderInline(item)}</li>
          ))}
        </ol>
      );
      continue;
    }

    if (line.trim() === '---') {
      blocks.push(<hr key={`hr-${i}`} className="my-4 border-border" />);
      i++;
      continue;
    }

    if (line.trim() === '') {
      i++;
      continue;
    }

    blocks.push(
      <p key={`p-${i}`} className="my-2 text-sm leading-relaxed text-muted-foreground">
        {renderInline(line)}
      </p>
    );
    i++;
  }

  return <div>{blocks}</div>;
}

function StatusBadge({ status }: { status: PromptDoc['status'] }) {
  if (status === 'active') {
    return <Badge variant="success">Active</Badge>;
  }
  if (status === 'context') {
    return <Badge variant="secondary">Context</Badge>;
  }
  return <Badge variant="outline">Planned</Badge>;
}

export function PromptPackView() {
  const defaultDoc =
    PROMPT_PACK_DOCS.find((d) => d.id.includes('02-brand-and-design-system')) ??
    PROMPT_PACK_DOCS[0];
  const [selectedId, setSelectedId] = useState(defaultDoc?.id ?? '');
  const [query, setQuery] = useState('');
  const [copied, setCopied] = useState(false);

  const filteredDocs = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return PROMPT_PACK_DOCS;
    return PROMPT_PACK_DOCS.filter(
      (doc) =>
        doc.label.toLowerCase().includes(q) ||
        doc.path.toLowerCase().includes(q) ||
        doc.title.toLowerCase().includes(q)
    );
  }, [query]);

  const activeDoc =
    PROMPT_PACK_DOCS.find((doc) => doc.id === selectedId) ?? PROMPT_PACK_DOCS[0];

  const handleCopyPrompt = async () => {
    if (!activeDoc) return;
    try {
      await navigator.clipboard.writeText(activeDoc.content);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1400);
    } catch {
      // Clipboard may be unavailable in restricted contexts.
    }
  };

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-5 px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex flex-col gap-1">
        <h1 className="font-heading text-2xl font-bold tracking-tight text-foreground">
          Imported Prompt Pack
        </h1>
        <p className="text-sm text-muted-foreground">
          Browse all {PROMPT_PACK_DOCS.length} Markdown specifications imported from{' '}
          <code className="font-mono text-foreground">ayman-io/MicroLab</code>.
        </p>
      </div>

      <div className="grid gap-4 lg:grid-cols-[290px_minmax(0,1fr)]">
        <Card className="h-fit gap-3 p-3">
          <div className="relative">
            <Search className="pointer-events-none absolute top-2.5 left-2.5 size-4 text-muted-foreground" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter prompt files..."
              className="pl-8 text-sm"
              aria-label="Filter prompt files"
            />
          </div>
          <nav
            aria-label="Prompt pack documents"
            className="flex max-h-[60vh] flex-col gap-1 overflow-y-auto pr-1"
          >
            {filteredDocs.length === 0 ? (
              <p className="px-2 py-6 text-center text-xs text-muted-foreground">
                No matching prompt files.
              </p>
            ) : (
              filteredDocs.map((doc) => {
                const isSelected = doc.id === activeDoc?.id;
                return (
                  <button
                    key={doc.id}
                    type="button"
                    onClick={() => setSelectedId(doc.id)}
                    className={cn(
                      'flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-sm transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      isSelected
                        ? 'bg-primary/15 text-foreground font-medium'
                        : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                    )}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <span
                        className={cn(
                          'w-9 shrink-0 font-mono text-[11px]',
                          isSelected ? 'text-primary font-semibold' : 'text-muted-foreground'
                        )}
                      >
                        {doc.order}
                      </span>
                      <span className="truncate">{doc.label}</span>
                    </span>
                    {doc.status === 'active' && (
                      <span className="size-1.5 shrink-0 rounded-full bg-primary" />
                    )}
                  </button>
                );
              })
            )}
          </nav>
        </Card>

        {activeDoc && (
          <Card className="min-w-0 gap-0 overflow-hidden p-0">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-muted/30 px-5 py-3.5">
              <div className="flex min-w-0 items-center gap-2.5">
                <FileText className="size-4 shrink-0 text-primary" />
                <code className="truncate font-mono text-xs text-foreground">
                  {activeDoc.path}
                </code>
                <StatusBadge status={activeDoc.status} />
              </div>
              <Button variant="outline" size="sm" onClick={handleCopyPrompt}>
                {copied ? (
                  <>
                    <Check className="size-3.5 text-primary" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="size-3.5" />
                    Copy Markdown
                  </>
                )}
              </Button>
            </div>
            <div className="max-h-[70vh] overflow-y-auto px-6 py-5">
              <MarkdownView content={activeDoc.content} />
            </div>
          </Card>
        )}
      </div>
    </div>
  );
}
