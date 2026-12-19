import { useState } from 'react';
import { ArrowRight, Cpu, CircuitBoard, BookOpen } from 'lucide-react';
import cpuMacroImg from '@/assets/images/cpu_architecture_macro_1797706038344.jpg';
import circuitBenchImg from '@/assets/images/circuit_breadboard_bench_1797706040694.jpg';
import hardwareDeskImg from '@/assets/images/hardware_lab_desk_1797706039825.jpg';
import { Button } from '@/components/ui/button';
import type { AppRoute } from '@/app/routes';
import { WorkspacePreview } from './workspace-preview';

interface LandingPageProps {
  onNavigate: (route: AppRoute) => void;
}

const FEATURES = [
  {
    number: '01.',
    title: '8086 Emulator',
    description:
      'Models general-purpose, segment, pointer, index, IP, and FLAGS registers over 1 MB of real-mode memory using explicit physical address calculation.',
    meta: '(segment << 4) + offset · 20-bit address space',
    wide: true,
  },
  {
    number: '02.',
    title: 'Assembly & Debugger',
    description:
      'Parse instructions, resolve labels, inspect generated machine code, step line by line, and halt on breakpoints.',
    meta: 'Source mapping · Register watch',
    wide: false,
  },
  {
    number: '03.',
    title: 'Circuit Designer',
    description:
      'Arrange logic gates, switches, LEDs, push buttons, and seven-segment displays on a grid-snapped canvas with undo and redo.',
    meta: 'Pin graph · Rotate · Zoom & pan',
    wide: false,
  },
  {
    number: '04.',
    title: '8255 PPI Integration',
    description:
      'Bridge CPU IN and OUT instructions straight into simulated breadboard hardware through configurable Mode 0 port mapping.',
    meta: 'Illustrative ports: PA 00H · PB 02H · PC 04H · CR 06H',
    wide: true,
  },
  {
    number: '05.',
    title: 'Logic Analyzer',
    description:
      'Capture signal transitions and inspect waveform history across explicit digital states without guesswork.',
    meta: 'HIGH · LOW · UNKNOWN · HIGH-Z',
    wide: false,
  },
  {
    number: '06.',
    title: 'Learning Tools',
    description:
      'Explore memory dumps, stack frames, address and control bus views, and a built-in instruction reference alongside every lab.',
    meta: 'Memory inspector · Bus visualizer · Reference',
    wide: true,
  },
];

const WORKFLOW_STEPS = [
  {
    step: '01.',
    title: 'Write your assembly',
    description:
      'Draft 8086 programs with clear register intent, labels, and explicit port addresses inside the browser editor.',
  },
  {
    step: '02.',
    title: 'Wire your circuit',
    description:
      'Place digital components, route connections between pins, and bind peripheral I/O lines to your 8255 PPI ports.',
  },
  {
    step: '03.',
    title: 'Trace every signal',
    description:
      'Step through instructions and watch registers, flags, buses, and connected LEDs respond together in real time.',
  },
];

interface MediaFrameProps {
  src: string;
  alt: string;
  aspectClass: string;
  fallbackLabel: string;
  fallbackIcon: 'cpu' | 'circuit' | 'desk';
}

function MediaFrame({
  src,
  alt,
  aspectClass,
  fallbackLabel,
  fallbackIcon,
}: MediaFrameProps) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div
        className={`flex w-full items-center justify-center rounded-xl border border-border bg-muted/50 text-muted-foreground ${aspectClass}`}
      >
        <div className="flex flex-col items-center gap-2 px-6 text-center">
          {fallbackIcon === 'cpu' && <Cpu className="size-8 text-primary" />}
          {fallbackIcon === 'circuit' && (
            <CircuitBoard className="size-8 text-primary" />
          )}
          {fallbackIcon === 'desk' && <BookOpen className="size-8 text-primary" />}
          <span className="text-sm font-medium text-foreground">
            {fallbackLabel}
          </span>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`overflow-hidden rounded-xl border border-border bg-muted/30 ${aspectClass}`}
    >
      <img
        src={src}
        alt={alt}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="h-full w-full object-cover"
      />
    </div>
  );
}

export function LandingPage({ onNavigate }: LandingPageProps) {
  const scrollToFeatures = () => {
    const el = document.getElementById('features');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <div className="flex flex-col">
      {/* Hero section */}
      <section className="mx-auto flex w-full max-w-6xl flex-col gap-10 px-4 pt-12 pb-16 sm:px-6 sm:pt-16 lg:px-8 lg:pt-20 lg:pb-24">
        <div className="flex max-w-3xl flex-col gap-5">
          <h1
            className="font-heading font-bold tracking-tight text-foreground"
            style={{
              fontSize: 'clamp(2.25rem, 4.4vw, 3.75rem)',
              lineHeight: 1.08,
              textWrap: 'balance',
            }}
          >
            Write Assembly. Design Circuits. See the Hardware Come Alive.
          </h1>
          <p className="max-w-2xl text-base leading-relaxed text-muted-foreground sm:text-lg">
            MicroLab 8086 brings an Intel 8086 microprocessor simulator, an
            assembly debugger, and a digital circuit designer into one
            browser-based lab — so every instruction maps directly to the pins
            and signals it drives.
          </p>
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <Button
              size="lg"
              onClick={() => onNavigate('workspace')}
              className="whitespace-nowrap shrink-0"
            >
              Start Building
              <ArrowRight className="size-4" />
            </Button>
            <Button
              size="lg"
              variant="outline"
              onClick={scrollToFeatures}
              className="whitespace-nowrap shrink-0"
            >
              Explore Features
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            Browser-only engineering environment
            <span className="mx-2" aria-hidden="true">
              ·
            </span>
            Local project storage
            <span className="mx-2" aria-hidden="true">
              ·
            </span>
            No backend or account required
          </p>
        </div>

        <WorkspacePreview />
      </section>

      {/* Core features asymmetric bento */}
      <section
        id="features"
        className="scroll-mt-20 border-t border-border bg-muted/20"
      >
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-10 px-4 py-16 sm:px-6 lg:px-8 lg:py-24">
          <div className="flex max-w-2xl flex-col gap-3">
            <h2
              className="font-heading text-2xl font-bold tracking-tight text-foreground sm:text-3xl"
              style={{ textWrap: 'balance' }}
            >
              Core platform capabilities
            </h2>
            <p className="text-base leading-relaxed text-muted-foreground">
              Designed around architectural honesty: CPU execution, circuit
              modeling, and I/O interfacing stay strictly separated and
              inspectable.
            </p>
          </div>

          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((feature) => (
              <article
                key={feature.title}
                className={`flex flex-col justify-between gap-6 rounded-xl border border-border bg-card p-6 ${
                  feature.wide ? 'lg:col-span-2' : 'lg:col-span-1'
                }`}
              >
                <div className="flex flex-col gap-2.5">
                  <span className="font-mono text-xs font-medium text-primary tabular-nums">
                    {feature.number}
                  </span>
                  <h3 className="font-heading text-xl font-semibold tracking-tight text-foreground">
                    {feature.title}
                  </h3>
                  <p className="max-w-xl text-sm leading-relaxed text-muted-foreground">
                    {feature.description}
                  </p>
                </div>
                <p className="border-t border-border pt-3 font-mono text-xs text-muted-foreground tabular-nums">
                  {feature.meta}
                </p>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* How it works */}
      <section id="how-it-works" className="scroll-mt-20 border-t border-border">
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-10 px-4 py-16 sm:px-6 lg:px-8 lg:py-24">
          <div className="flex max-w-2xl flex-col gap-3">
            <h2
              className="font-heading text-2xl font-bold tracking-tight text-foreground sm:text-3xl"
              style={{ textWrap: 'balance' }}
            >
              How it works
            </h2>
            <p className="text-base leading-relaxed text-muted-foreground">
              Three direct steps connect software instructions to visible
              hardware state.
            </p>
          </div>

          <div className="grid gap-8 md:grid-cols-3">
            {WORKFLOW_STEPS.map((item) => (
              <div
                key={item.step}
                className="flex flex-col gap-3 border-t border-border pt-5"
              >
                <span className="font-mono text-sm font-medium text-primary tabular-nums">
                  {item.step}
                </span>
                <h3 className="font-heading text-lg font-semibold tracking-tight text-foreground">
                  {item.title}
                </h3>
                <p className="text-sm leading-relaxed text-muted-foreground">
                  {item.description}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Architecture deep dives */}
      <section
        id="architecture"
        className="scroll-mt-20 border-t border-border bg-muted/20"
      >
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-20 px-4 py-16 sm:px-6 lg:px-8 lg:py-24">
          {/* CPU Simulation */}
          <div className="grid items-stretch gap-8 lg:grid-cols-2 lg:gap-12">
            <div className="flex flex-col justify-center gap-4">
              <p className="text-xs font-medium text-primary">
                01. Microprocessor modeling
              </p>
              <h2
                className="font-heading text-2xl font-bold tracking-tight text-foreground sm:text-3xl"
                style={{ textWrap: 'balance' }}
              >
                Accurate 8086 CPU simulation without black boxes
              </h2>
              <p className="text-sm leading-relaxed text-muted-foreground sm:text-base">
                Every architectural register is exposed alongside real-mode
                memory addressing and arithmetic flags. Byte-level access,
                segment offsets, and instruction decoding are structured so
                students can verify why each value changed rather than taking
                emulator output on faith.
              </p>
              <div className="mt-2 grid grid-cols-2 gap-6 border-t border-border pt-5 sm:grid-cols-3">
                <div>
                  <div className="font-mono text-lg font-semibold text-foreground tabular-nums">
                    1 MB
                  </div>
                  <div className="text-xs text-muted-foreground">
                    Physical memory
                  </div>
                </div>
                <div>
                  <div className="font-mono text-lg font-semibold text-foreground tabular-nums">
                    20-bit
                  </div>
                  <div className="text-xs text-muted-foreground">
                    Address space
                  </div>
                </div>
                <div>
                  <div className="font-mono text-lg font-semibold text-foreground tabular-nums">
                    14
                  </div>
                  <div className="text-xs text-muted-foreground">
                    Core registers
                  </div>
                </div>
              </div>
            </div>
            <MediaFrame
              src={cpuMacroImg}
              alt="Macro photograph of a ceramic DIP microprocessor mounted on a dark circuit board with fine lime-green copper traces"
              aspectClass="aspect-video lg:aspect-auto lg:h-full lg:min-h-[320px]"
              fallbackLabel="8086 Microprocessor Architecture"
              fallbackIcon="cpu"
            />
          </div>

          {/* Circuit Design & 8255 PPI */}
          <div className="grid items-stretch gap-8 lg:grid-cols-2 lg:gap-12">
            <div className="order-2 lg:order-1">
              <MediaFrame
                src={circuitBenchImg}
                alt="Isometric photograph of a minimalist digital electronics breadboard with logic ICs, jumper wires, toggle switches, and lime-green LEDs"
                aspectClass="aspect-[4/3] lg:aspect-auto lg:h-full lg:min-h-[320px]"
                fallbackLabel="Digital Circuit Breadboard & 8255 PPI"
                fallbackIcon="circuit"
              />
            </div>
            <div className="order-1 flex flex-col justify-center gap-4 lg:order-2">
              <p className="text-xs font-medium text-primary">
                02. Digital circuits and hardware integration
              </p>
              <h2
                className="font-heading text-2xl font-bold tracking-tight text-foreground sm:text-3xl"
                style={{ textWrap: 'balance' }}
              >
                Connect software ports straight to simulated hardware
              </h2>
              <p className="text-sm leading-relaxed text-muted-foreground sm:text-base">
                The circuit graph and simulation engine stay separate from the
                canvas view, tracking explicit logic states across every wire.
                An Intel 8255 Programmable Peripheral Interface starts with
                Mode 0 using a documented, project-configurable port map so CPU
                I/O instructions can directly read switches and light LEDs.
              </p>
              <div className="mt-2 grid grid-cols-2 gap-4 border-t border-border pt-5 font-mono text-xs tabular-nums sm:grid-cols-4">
                <div>
                  <div className="font-semibold text-foreground">00H</div>
                  <div className="text-muted-foreground">Port A</div>
                </div>
                <div>
                  <div className="font-semibold text-foreground">02H</div>
                  <div className="text-muted-foreground">Port B</div>
                </div>
                <div>
                  <div className="font-semibold text-foreground">04H</div>
                  <div className="text-muted-foreground">Port C</div>
                </div>
                <div>
                  <div className="font-semibold text-foreground">06H</div>
                  <div className="text-muted-foreground">Control</div>
                </div>
              </div>
            </div>
          </div>

          {/* Learning & Education */}
          <div
            id="learning"
            className="scroll-mt-20 grid items-stretch gap-8 lg:grid-cols-2 lg:gap-12"
          >
            <div className="flex flex-col justify-center gap-4">
              <p className="text-xs font-medium text-primary">
                03. Built for engineering education
              </p>
              <h2
                className="font-heading text-2xl font-bold tracking-tight text-foreground sm:text-3xl"
                style={{ textWrap: 'balance' }}
              >
                Local ownership, zero setup, honest scope
              </h2>
              <p className="text-sm leading-relaxed text-muted-foreground sm:text-base">
                Built as a university graduation project, MicroLab 8086 runs
                entirely in the browser with no required backend, login, or
                external servers. Every unfinished capability is clearly labeled
                in the phased specification pack so students and reviewers can
                inspect progress directly.
              </p>
              <div className="flex flex-wrap items-center gap-3 pt-2">
                <Button
                  variant="outline"
                  onClick={() => onNavigate('reference')}
                  className="whitespace-nowrap shrink-0"
                >
                  Instruction Reference
                </Button>
                <Button
                  variant="ghost"
                  onClick={() => onNavigate('settings')}
                  className="whitespace-nowrap shrink-0"
                >
                  Settings &amp; Docs
                </Button>
              </div>
            </div>
            <MediaFrame
              src={hardwareDeskImg}
              alt="Overhead editorial photograph of an electrical engineering study desk with a blank grid notebook, circuit module, oscilloscope probe, and calipers"
              aspectClass="aspect-[4/3] lg:aspect-auto lg:h-full lg:min-h-[320px]"
              fallbackLabel="Engineering Learning Environment"
              fallbackIcon="desk"
            />
          </div>
        </div>
      </section>

      {/* Closing CTA */}
      <section className="border-t border-border">
        <div className="mx-auto flex w-full max-w-6xl flex-col items-start justify-between gap-6 px-4 py-16 sm:px-6 md:flex-row md:items-center lg:px-8 lg:py-20">
          <div className="flex max-w-xl flex-col gap-2">
            <h2
              className="font-heading text-2xl font-bold tracking-tight text-foreground sm:text-3xl"
              style={{ textWrap: 'balance' }}
            >
              Understand Every Instruction. Visualize Every Connection.
            </h2>
            <p className="text-sm text-muted-foreground sm:text-base">
              Inspect the current Phase 0B build status, design tokens, and full
              implementation roadmap.
            </p>
          </div>
          <Button
            size="lg"
            onClick={() => onNavigate('workspace')}
            className="whitespace-nowrap shrink-0"
          >
            Start Building
            <ArrowRight className="size-4" />
          </Button>
        </div>
      </section>
    </div>
  );
}
