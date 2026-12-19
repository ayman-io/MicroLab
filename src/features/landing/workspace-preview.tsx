const SAMPLE_ASM = [
  { line: '01', code: 'ORG 1000H', note: '; Code start', active: false },
  { line: '02', code: 'MOV AL, 80H', note: '; 8255 Mode 0 output', active: false },
  { line: '03', code: 'OUT 06H, AL', note: '; Write control port', active: false },
  { line: '04', code: 'MOV AL, 05H', note: '; Bit pattern 0101b', active: false },
  { line: '05', code: 'OUT 00H, AL', note: '; Drive Port A LEDs', active: true },
  { line: '06', code: 'HLT', note: '; Stop execution', active: false },
];

const SAMPLE_REGS = [
  { name: 'AX', hex: '0005H' },
  { name: 'BX', hex: '0000H' },
  { name: 'CX', hex: '0000H' },
  { name: 'DX', hex: '0000H' },
  { name: 'CS', hex: '1000H' },
  { name: 'IP', hex: '000AH' },
  { name: 'SP', hex: 'FFFEH' },
];

const SAMPLE_FLAGS = [
  { flag: 'CF', value: '0' },
  { flag: 'ZF', value: '0' },
  { flag: 'SF', value: '0' },
  { flag: 'OF', value: '0' },
];

const SAMPLE_LEDS = [
  { label: 'D3', high: false },
  { label: 'D2', high: true },
  { label: 'D1', high: false },
  { label: 'D0', high: true },
];

export function WorkspacePreview() {
  return (
    <figure className="overflow-hidden rounded-xl border border-border bg-card">
      {/* Top workspace chrome */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-muted/40 px-4 py-2.5 text-xs">
        <div className="flex items-center gap-2 font-mono text-foreground">
          <span>8086_ppi_leds.asm</span>
          <span className="text-muted-foreground" aria-hidden="true">
            ·
          </span>
          <span className="text-muted-foreground">Mode 0 · Port A (00H)</span>
        </div>
        <span className="text-muted-foreground">
          Static workspace preview
        </span>
      </div>

      {/* 3-pane workspace layout */}
      <div className="grid divide-y divide-border lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1.4fr)_minmax(0,0.8fr)] lg:divide-x lg:divide-y-0">
        {/* Assembly editor mock */}
        <div className="flex flex-col">
          <div className="border-b border-border px-4 py-2 text-xs font-medium text-muted-foreground">
            Assembly Editor
          </div>
          <div className="flex-1 bg-background/60 py-3 font-mono text-xs tabular-nums">
            {SAMPLE_ASM.map((row) => (
              <div
                key={row.line}
                className={
                  row.active
                    ? 'flex items-baseline gap-3 bg-primary/12 px-4 py-1.5 text-foreground'
                    : 'flex items-baseline gap-3 px-4 py-1.5 text-muted-foreground'
                }
              >
                <span className="w-5 shrink-0 select-none text-right text-[11px] opacity-60">
                  {row.line}
                </span>
                <span
                  className={
                    row.active
                      ? 'font-medium text-foreground'
                      : 'text-foreground/85'
                  }
                >
                  {row.code}
                </span>
                <span className="hidden truncate text-[11px] text-muted-foreground xl:inline">
                  {row.note}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Circuit diagram mock */}
        <div className="flex flex-col">
          <div className="flex items-center justify-between border-b border-border px-4 py-2 text-xs font-medium text-muted-foreground">
            <span>Circuit Canvas</span>
            <span className="font-mono text-[11px] tabular-nums">
              OUT 00H, 05H
            </span>
          </div>
          <div className="relative flex flex-1 items-center justify-center bg-background/40 p-5 [background-image:radial-gradient(var(--color-border)_1px,transparent_1px)] [background-size:18px_18px]">
            <svg
              viewBox="0 0 420 200"
              className="h-auto w-full max-w-[440px]"
              role="img"
              aria-label="Static illustrative diagram connecting an 8086 CPU to an 8255 PPI and four LEDs showing pattern 0101"
            >
              {/* Data bus wires */}
              <path
                d="M116 86 H166"
                className="stroke-primary"
                strokeWidth="2"
              />
              <path
                d="M116 100 H166"
                className="stroke-muted-foreground/50"
                strokeWidth="1.5"
              />
              <path
                d="M116 114 H166"
                className="stroke-muted-foreground/50"
                strokeWidth="1.5"
              />
              <text
                x="141"
                y="78"
                textAnchor="middle"
                className="fill-muted-foreground font-mono text-[9px]"
              >
                D0-D7
              </text>

              {/* 8086 block */}
              <rect
                x="16"
                y="56"
                width="100"
                height="88"
                rx="8"
                className="fill-card stroke-border"
                strokeWidth="1.5"
              />
              <text
                x="66"
                y="94"
                textAnchor="middle"
                className="fill-foreground font-mono text-[14px] font-semibold"
              >
                8086
              </text>
              <text
                x="66"
                y="112"
                textAnchor="middle"
                className="fill-muted-foreground font-sans text-[10px]"
              >
                CPU Core
              </text>

              {/* 8255 block */}
              <rect
                x="166"
                y="40"
                width="112"
                height="120"
                rx="8"
                className="fill-card stroke-primary/60"
                strokeWidth="1.5"
              />
              <text
                x="222"
                y="76"
                textAnchor="middle"
                className="fill-foreground font-mono text-[13px] font-semibold"
              >
                8255 PPI
              </text>
              <text
                x="222"
                y="96"
                textAnchor="middle"
                className="fill-muted-foreground font-mono text-[9px]"
              >
                PA 00H · PB 02H
              </text>
              <text
                x="222"
                y="112"
                textAnchor="middle"
                className="fill-muted-foreground font-mono text-[9px]"
              >
                PC 04H · CR 06H
              </text>
              <text
                x="222"
                y="136"
                textAnchor="middle"
                className="fill-primary font-mono text-[9px] font-medium"
              >
                MODE 0 OUT
              </text>

              {/* LED traces and nodes */}
              {SAMPLE_LEDS.map((led, idx) => {
                const y = 58 + idx * 28;
                return (
                  <g key={led.label}>
                    <path
                      d={`M278 ${y} H346`}
                      className={
                        led.high
                          ? 'stroke-primary'
                          : 'stroke-muted-foreground/40'
                      }
                      strokeWidth={led.high ? '2' : '1.5'}
                    />
                    <rect
                      x="306"
                      y={y - 5}
                      width="20"
                      height="10"
                      rx="2"
                      className="fill-card stroke-border"
                      strokeWidth="1"
                    />
                    <circle
                      cx="356"
                      cy={y}
                      r="8"
                      className={
                        led.high
                          ? 'fill-primary stroke-primary'
                          : 'fill-muted stroke-border'
                      }
                      strokeWidth="1.5"
                    />
                    <text
                      x="376"
                      y={y + 3.5}
                      className="fill-foreground font-mono text-[10px] font-medium"
                    >
                      {led.label}
                    </text>
                    <text
                      x="398"
                      y={y + 3.5}
                      className={
                        led.high
                          ? 'fill-primary font-mono text-[10px] font-semibold'
                          : 'fill-muted-foreground font-mono text-[10px]'
                      }
                    >
                      {led.high ? '1' : '0'}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        </div>

        {/* Register inspector mock */}
        <div className="flex flex-col">
          <div className="border-b border-border px-4 py-2 text-xs font-medium text-muted-foreground">
            Registers
          </div>
          <div className="flex flex-1 flex-col justify-between gap-4 bg-background/60 p-4 font-mono text-xs tabular-nums">
            <div className="grid gap-1.5">
              {SAMPLE_REGS.map((reg) => (
                <div
                  key={reg.name}
                  className="flex items-center justify-between py-0.5"
                >
                  <span className="text-muted-foreground">{reg.name}</span>
                  <span
                    className={
                      reg.name === 'AX' || reg.name === 'IP'
                        ? 'font-medium text-primary'
                        : 'text-foreground'
                    }
                  >
                    {reg.hex}
                  </span>
                </div>
              ))}
            </div>
            <div className="grid grid-cols-4 gap-1.5 border-t border-border pt-3 text-center">
              {SAMPLE_FLAGS.map((item) => (
                <div key={item.flag} className="flex flex-col gap-0.5">
                  <span className="text-[10px] text-muted-foreground">
                    {item.flag}
                  </span>
                  <span className="font-medium text-foreground">
                    {item.value}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      <figcaption className="border-t border-border bg-muted/25 px-4 py-2.5 text-xs text-muted-foreground">
        Illustrative static mockup only. CPU execution, assembler parsing, and digital circuit simulation are planned for later phases.
      </figcaption>
    </figure>
  );
}
