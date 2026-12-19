import { useState } from 'react';
import { Send } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  offlineEducationalAssistant,
  type AssistantReply,
} from '@/features/ai-assistant/domain/assistant';
import type { CpuInstanceSnapshot } from '@/features/hardware-integration/domain/types';
import type { PpiSnapshot } from '@/features/ppi8255/domain/ppi8255';

interface AssistantPanelProps {
  assemblySource: string;
  activeCpu: CpuInstanceSnapshot | null;
  activePpi: PpiSnapshot | null;
  onApplyCode: (code: string) => void;
}

const SUGGESTIONS = [
  'Explain current flags',
  'Explain 8255 PPI state',
  'Explain active errors',
  'Explain ADD',
];

export function AssistantPanel({
  assemblySource,
  activeCpu,
  activePpi,
  onApplyCode,
}: AssistantPanelProps) {
  const [question, setQuestion] = useState('');
  const [reply, setReply] = useState<AssistantReply | null>(null);

  const ask = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    if (!activeCpu) {
      setReply({
        title: 'No Intel 8086 CPU selected',
        explanation:
          'Add an Intel 8086 CPU component from the Parts library and click it to inspect registers, flags, and 8255 PPI state.',
        facts: ['Tip: wire the CPU square BUS pin to an 8255 PPI top BUS pin.'],
        source: 'offline-rule-engine',
      });
      setQuestion('');
      return;
    }
    const fallbackPpi: PpiSnapshot = activePpi ?? {
      config: activeCpu.ioMap,
      controlWord: 0x9b,
      portADir: 'input',
      portBDir: 'input',
      portCUpperDir: 'input',
      portCLowerDir: 'input',
      portAOut: 0,
      portBOut: 0,
      portCOut: 0,
      portAIn: 0,
      portBIn: 0,
      portCIn: 0,
      modeA: 0,
      modeB: 0,
      diagnostics: ['No 8255 PPI wired to this CPU.'],
    };
    const answer = offlineEducationalAssistant.ask(trimmed, {
      assemblySource,
      cpu: activeCpu.cpu,
      ppi: fallbackPpi,
      assembled: activeCpu.assembled,
    });
    setReply(answer);
    setQuestion('');
  };

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 overflow-y-auto p-3 text-xs">
      <div className="text-muted-foreground">
        Offline local lab guide grounded in the current CPU, assembler, and 8255
        state. No external API keys or backend used.
      </div>

      <div className="flex flex-wrap gap-1.5">
        {SUGGESTIONS.map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => ask(s)}
            className="rounded-md border border-border bg-muted/40 px-2 py-1 text-[11px] text-foreground transition-colors hover:border-primary/50 cursor-pointer"
          >
            {s}
          </button>
        ))}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          ask(question);
        }}
        className="flex gap-1.5"
      >
        <Input
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Ask about ADD, flags, 8255..."
          className="h-8 text-xs"
          aria-label="Ask offline lab assistant"
        />
        <Button type="submit" size="icon-sm" aria-label="Send question">
          <Send className="size-3.5" />
        </Button>
      </form>

      {reply && (
        <div className="flex flex-col gap-2.5 rounded-lg border border-border bg-muted/25 p-3">
          <div className="font-semibold text-foreground">{reply.title}</div>
          <p className="leading-relaxed text-muted-foreground">
            {reply.explanation}
          </p>

          <div className="rounded border border-border bg-background/70 p-2 font-mono text-[10px] text-muted-foreground">
            <div className="mb-1 font-sans text-[10px] font-medium text-foreground">
              Verified Simulator Snapshot
            </div>
            {reply.facts.map((fact, idx) => (
              <div key={idx}>{fact}</div>
            ))}
          </div>

          {reply.suggestedCode && (
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-medium text-foreground">
                  {reply.suggestedCode.label}
                </span>
                <span
                  className={
                    reply.suggestedCode.verified
                      ? 'text-primary'
                      : 'text-destructive'
                  }
                >
                  {reply.suggestedCode.verified ? 'Verified' : 'Error'}
                </span>
              </div>
              <pre className="overflow-x-auto rounded border border-border bg-background p-2 font-mono text-[10px] text-foreground">
                {reply.suggestedCode.code}
              </pre>
              {reply.suggestedCode.verified && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => onApplyCode(reply.suggestedCode!.code)}
                  className="h-7 text-xs"
                >
                  Apply to Editor
                </Button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
