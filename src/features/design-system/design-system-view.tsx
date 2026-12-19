import { useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  Copy,
  Cpu,
  Download,
  Info,
  Loader2,
  Play,
  RotateCcw,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import { MicroLabLogo } from '@/components/brand/logo';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Separator } from '@/components/ui/separator';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { useThemeStore } from '@/stores/theme-store';
import { CHART_TOKENS, COLOR_TOKENS, MOCK_REGISTERS } from './tokens';

export function DesignSystemView() {
  const theme = useThemeStore((state) => state.theme);
  const setTheme = useThemeStore((state) => state.setTheme);
  const [copiedVar, setCopiedVar] = useState<string | null>(null);
  const [inputValue, setInputValue] = useState('MOV AX, 004FH');

  const handleCopy = async (text: string, id: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedVar(id);
      window.setTimeout(() => {
        setCopiedVar((current) => (current === id ? null : current));
      }, 1400);
    } catch {
      // Clipboard may be unavailable in restricted contexts.
    }
  };

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-10 px-4 py-8 sm:px-6 lg:px-8">
      {/* Brand identity hero */}
      <section className="flex flex-col gap-6 rounded-2xl border border-border bg-card p-6 sm:p-8">
        <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
          <div className="flex flex-col gap-3">
            <Badge variant="success" className="w-fit font-mono">
              Phase 0A · Design System
            </Badge>
            <h1 className="font-heading text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
              MicroLab <span className="font-mono text-primary">8086</span>
            </h1>
            <p className="max-w-2xl text-base text-muted-foreground sm:text-lg">
              Understand Every Instruction. Visualize Every Connection.
            </p>
            <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">
              Visual identity, OKLCH lime-green and neutral token foundation, and
              accessible UI primitives from <span className="font-mono text-foreground">prompts/02-brand-and-design-system.md</span>.
              No CPU emulator, assembler, or circuit simulation engine is included in this phase.
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <Button
              variant={theme === 'dark' ? 'default' : 'outline'}
              size="sm"
              onClick={() => setTheme('dark')}
            >
              Dark (Default)
            </Button>
            <Button
              variant={theme === 'light' ? 'default' : 'outline'}
              size="sm"
              onClick={() => setTheme('light')}
            >
              Light
            </Button>
          </div>
        </div>

        <Separator />

        {/* Logo variants on dark and light surfaces */}
        <div className="grid gap-4 md:grid-cols-2">
          <div className="dark flex flex-col gap-4 rounded-xl border border-border bg-background p-5 text-foreground">
            <div className="flex items-center justify-between">
              <span className="font-mono text-xs uppercase tracking-wider text-muted-foreground">
                Dark Surface
              </span>
              <span className="font-mono text-[11px] text-muted-foreground">
                oklch(0.148 0.004 228.8)
              </span>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-4 py-2">
              <MicroLabLogo variant="full" />
              <div className="flex items-center gap-4">
                <MicroLabLogo variant="compact" />
                <MicroLabLogo variant="icon" />
              </div>
            </div>
          </div>

          <div className="flex flex-col gap-4 rounded-xl border border-zinc-200 bg-white p-5 text-zinc-950">
            <div className="flex items-center justify-between">
              <span className="font-mono text-xs uppercase tracking-wider text-zinc-500">
                Light Surface
              </span>
              <span className="font-mono text-[11px] text-zinc-500">
                oklch(1 0 0)
              </span>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-4 py-2">
              <div className="[&_.text-foreground]:text-zinc-950 [&_.text-muted-foreground]:text-zinc-500 [&_.fill-foreground]:fill-zinc-950">
                <MicroLabLogo variant="full" />
              </div>
              <div className="flex items-center gap-4 [&_.text-foreground]:text-zinc-950 [&_.fill-foreground]:fill-zinc-950">
                <MicroLabLogo variant="compact" />
                <MicroLabLogo variant="icon" />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* OKLCH Color tokens */}
      <section className="flex flex-col gap-4">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="font-heading text-xl font-semibold tracking-tight text-foreground">
              OKLCH Color Tokens
            </h2>
            <p className="text-sm text-muted-foreground">
              Showing active <span className="font-mono text-foreground">{theme}</span> values. Click any token to copy its CSS variable.
            </p>
          </div>
          <span className="font-mono text-xs text-muted-foreground">
            --radius: 0.625rem
          </span>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {COLOR_TOKENS.map((token) => {
            const activeValue = theme === 'dark' ? token.dark : token.light;
            const isCopied = copiedVar === token.variable;
            return (
              <button
                key={token.variable}
                type="button"
                onClick={() => handleCopy(`var(${token.variable})`, token.variable)}
                className="group flex items-start gap-3 rounded-xl border border-border bg-card p-3.5 text-left transition-colors hover:border-primary/50 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 cursor-pointer"
              >
                <span
                  className={`mt-0.5 size-10 shrink-0 rounded-lg border border-black/10 dark:border-white/10 ${token.swatchClass}`}
                  aria-hidden="true"
                />
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm font-medium text-foreground">
                      {token.name}
                    </span>
                    {isCopied ? (
                      <Check className="size-3.5 shrink-0 text-primary" />
                    ) : (
                      <Copy className="size-3.5 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />
                    )}
                  </div>
                  <code className="truncate font-mono text-[11px] text-primary">
                    {token.variable}
                  </code>
                  <code className="truncate font-mono text-[11px] text-muted-foreground">
                    {activeValue}
                  </code>
                  <span className="mt-0.5 text-xs text-muted-foreground">
                    {token.usage}
                  </span>
                </div>
              </button>
            );
          })}
        </div>

        <Card>
          <CardHeader className="pb-0">
            <CardTitle className="text-sm">Lime Chart &amp; Signal Ramp</CardTitle>
            <CardDescription className="text-xs">
              Sequential OKLCH scale reserved for future waveform and bus visualizations.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            {CHART_TOKENS.map((item) => (
              <div key={item.variable} className="flex flex-col gap-1.5">
                <div
                  className={`h-10 w-full rounded-md border border-black/10 dark:border-white/10 ${item.swatchClass}`}
                />
                <div className="flex flex-col">
                  <span className="text-xs font-medium text-foreground">{item.name}</span>
                  <code className="truncate font-mono text-[10px] text-muted-foreground">
                    {item.variable}
                  </code>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      </section>

      {/* Typography */}
      <section className="flex flex-col gap-4">
        <div>
          <h2 className="font-heading text-xl font-semibold tracking-tight text-foreground">
            Typography
          </h2>
          <p className="text-sm text-muted-foreground">
            <span className="font-medium text-foreground">Geist</span> for interface copy and headings;{' '}
            <span className="font-mono text-foreground">Geist Mono</span> for assembly, opcodes, registers, and hex addresses.
          </p>
        </div>

        <Card>
          <CardContent className="divide-y divide-border p-0">
            <div className="flex flex-col gap-1 p-5 sm:flex-row sm:items-baseline sm:justify-between">
              <span className="font-heading text-2xl font-bold tracking-tight">
                Heading Large — 8086 Execution Architecture
              </span>
              <code className="font-mono text-xs text-muted-foreground">
                font-heading · 24px / 700
              </code>
            </div>
            <div className="flex flex-col gap-1 p-5 sm:flex-row sm:items-baseline sm:justify-between">
              <span className="text-base font-medium">
                Interface Label — Digital Circuit Designer &amp; Inspector
              </span>
              <code className="font-mono text-xs text-muted-foreground">
                font-sans · 16px / 500
              </code>
            </div>
            <div className="flex flex-col gap-1 p-5 sm:flex-row sm:items-baseline sm:justify-between">
              <span className="text-sm text-muted-foreground">
                Body Copy — Real-mode physical address equals (segment &lt;&lt; 4) + offset across 1 MB space.
              </span>
              <code className="font-mono text-xs text-muted-foreground">
                font-sans · 14px / 400
              </code>
            </div>
            <div className="flex flex-col gap-1 bg-muted/40 p-5 sm:flex-row sm:items-baseline sm:justify-between">
              <code className="font-mono text-sm text-foreground">
                1000:0000  B0 80   MOV AL, 80H   ; 8255 Mode 0 control word
              </code>
              <code className="font-mono text-xs text-muted-foreground">
                font-mono · 14px / 400
              </code>
            </div>
          </CardContent>
        </Card>
      </section>

      {/* Core components */}
      <section className="flex flex-col gap-4">
        <div>
          <h2 className="font-heading text-xl font-semibold tracking-tight text-foreground">
            UI Primitives
          </h2>
          <p className="text-sm text-muted-foreground">
            Accessible shadcn/ui-pattern components styled directly on the OKLCH theme tokens.
          </p>
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          {/* Buttons & overlays */}
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Buttons &amp; Overlays</CardTitle>
              <CardDescription>
                Primary, secondary, outline, ghost, destructive, disabled, and loading states.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-5">
              <div className="flex flex-wrap gap-2">
                <Button>
                  <Play className="size-4" />
                  Primary
                </Button>
                <Button variant="secondary">Secondary</Button>
                <Button variant="outline">
                  <Download className="size-4" />
                  Outline
                </Button>
                <Button variant="ghost">Ghost</Button>
                <Button variant="destructive">
                  <Trash2 className="size-4" />
                  Destructive
                </Button>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button size="sm">Small</Button>
                <Button size="default">Default</Button>
                <Button size="lg">Large</Button>
                <Button size="icon" variant="outline" aria-label="Reset icon sample">
                  <RotateCcw className="size-4" />
                </Button>
                <Button disabled>
                  <Loader2 className="size-4 animate-spin" />
                  Loading
                </Button>
                <Button variant="outline" disabled>
                  Disabled
                </Button>
              </div>

              <Separator />

              <div className="flex flex-wrap items-center gap-2">
                <Dialog>
                  <DialogTrigger asChild>
                    <Button variant="outline" size="sm">
                      Open Dialog
                    </Button>
                  </DialogTrigger>
                  <DialogContent>
                    <DialogHeader>
                      <DialogTitle>Project Settings Preview</DialogTitle>
                      <DialogDescription>
                        Static Phase 0A dialog demonstrating focus trapping, backdrop blur, and OKLCH card contrast.
                      </DialogDescription>
                    </DialogHeader>
                    <div className="flex flex-col gap-2 py-1">
                      <label htmlFor="dialog-port" className="text-xs font-medium text-muted-foreground">
                        8255 Control Port (Illustrative)
                      </label>
                      <Input id="dialog-port" defaultValue="06H" className="font-mono" />
                    </div>
                    <DialogFooter>
                      <DialogClose asChild>
                        <Button variant="outline">Cancel</Button>
                      </DialogClose>
                      <DialogClose asChild>
                        <Button>Done</Button>
                      </DialogClose>
                    </DialogFooter>
                  </DialogContent>
                </Dialog>

                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="outline" size="sm">
                      <SlidersHorizontal className="size-4" />
                      Dropdown
                      <ChevronDown className="size-3.5" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start">
                    <DropdownMenuLabel>Theme Mode</DropdownMenuLabel>
                    <DropdownMenuItem onClick={() => setTheme('dark')}>
                      Dark workspace (default)
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => setTheme('light')}>
                      Light mode
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuLabel>Port Mapping (Doc)</DropdownMenuLabel>
                    <DropdownMenuItem disabled>Port A — 00H</DropdownMenuItem>
                    <DropdownMenuItem disabled>Port B — 02H</DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>

                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button variant="ghost" size="sm">
                      <Info className="size-4" />
                      Hover Tooltip
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent>
                    Focus ring &amp; popover token preview
                  </TooltipContent>
                </Tooltip>
              </div>
            </CardContent>
          </Card>

          {/* Badges & inputs */}
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Badges &amp; Inputs</CardTitle>
              <CardDescription>
                Semantic status badges and keyboard-accessible form controls.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-5">
              <div className="flex flex-wrap gap-2">
                <Badge>Active</Badge>
                <Badge variant="success">
                  <Check className="size-3" />
                  HIGH (1)
                </Badge>
                <Badge variant="secondary">LOW (0)</Badge>
                <Badge variant="warning">
                  <AlertTriangle className="size-3" />
                  UNKNOWN
                </Badge>
                <Badge variant="destructive">Error</Badge>
                <Badge variant="muted">HIGH-Z</Badge>
                <Badge variant="outline">Planned</Badge>
              </div>

              <div className="grid gap-3">
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="sample-asm-input" className="text-xs font-medium text-muted-foreground">
                    Instruction Input (focus to preview ring)
                  </label>
                  <Input
                    id="sample-asm-input"
                    value={inputValue}
                    onChange={(e) => setInputValue(e.target.value)}
                    className="font-mono"
                    placeholder="MOV AX, BX"
                  />
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="sample-error-input" className="text-xs font-medium text-destructive">
                      Invalid State
                    </label>
                    <Input
                      id="sample-error-input"
                      aria-invalid="true"
                      defaultValue="MOV AX, ZZZ"
                      className="font-mono"
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="sample-disabled-input" className="text-xs font-medium text-muted-foreground">
                      Disabled State
                    </label>
                    <Input
                      id="sample-disabled-input"
                      disabled
                      defaultValue="0x00000"
                      className="font-mono"
                    />
                  </div>
                </div>
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="sample-notes" className="text-xs font-medium text-muted-foreground">
                    Circuit Notes
                  </label>
                  <Textarea
                    id="sample-notes"
                    placeholder="Document your pin mapping or lab notes..."
                    rows={2}
                  />
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Static engineering panel preview */}
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Cpu className="size-4 text-primary" />
                <CardTitle className="text-base">Engineering Surface Preview</CardTitle>
              </div>
              <Badge variant="muted" className="font-mono">
                Static mock · No simulation logic
              </Badge>
            </div>
            <CardDescription>
              Demonstrates tabs, panel contrast, and monospace alignment for future phases. Values are static placeholders.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Tabs defaultValue="registers">
              <TabsList>
                <TabsTrigger value="registers">Registers</TabsTrigger>
                <TabsTrigger value="ppi">8255 Mapping</TabsTrigger>
              </TabsList>
              <TabsContent value="registers" className="pt-2">
                <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                  {MOCK_REGISTERS.map((reg) => (
                    <div
                      key={reg.name}
                      className="flex items-center justify-between rounded-lg border border-border bg-muted/35 px-3.5 py-2.5"
                    >
                      <div className="flex flex-col">
                        <span className="font-mono text-xs font-semibold text-foreground">
                          {reg.name}
                        </span>
                        <span className="text-[11px] text-muted-foreground">
                          {reg.desc}
                        </span>
                      </div>
                      <span className="font-mono text-sm font-medium text-primary">
                        {reg.value}
                      </span>
                    </div>
                  ))}
                </div>
              </TabsContent>
              <TabsContent value="ppi" className="pt-2">
                <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                  {[
                    { port: 'Port A', addr: '00H', note: 'Project config example' },
                    { port: 'Port B', addr: '02H', note: 'Project config example' },
                    { port: 'Port C', addr: '04H', note: 'Project config example' },
                    { port: 'Control', addr: '06H', note: 'Mode 0 word target' },
                  ].map((item) => (
                    <div
                      key={item.port}
                      className="flex flex-col gap-1 rounded-lg border border-border bg-muted/35 px-3.5 py-2.5"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-medium text-foreground">
                          {item.port}
                        </span>
                        <code className="font-mono text-xs font-semibold text-primary">
                          {item.addr}
                        </code>
                      </div>
                      <span className="text-[11px] text-muted-foreground">
                        {item.note}
                      </span>
                    </div>
                  ))}
                </div>
              </TabsContent>
            </Tabs>
          </CardContent>
        </Card>
      </section>
    </div>
  );
}
