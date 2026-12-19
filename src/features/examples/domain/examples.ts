import { DEFAULT_PPI_CONFIG } from '@/features/circuit-designer/domain/operations';
import type { CircuitComponent, WireConnection } from '@/features/circuit-designer/domain/types';
import {
  PROJECT_SCHEMA_VERSION,
  type ProjectDocument,
} from '@/shared/infrastructure/storage/project-schema';

export type ExampleCategory = 'Basic Output' | 'Digital Input' | 'Displays' | 'Sequences' | 'Systems';
export type ExampleDifficulty = 'Beginner' | 'Intermediate';

export interface ExampleVariation {
  id: string;
  label: string;
  description: string;
  assemblySource: string;
}

export interface HardwareExample {
  id: string;
  title: string;
  category: ExampleCategory;
  difficulty: ExampleDifficulty;
  description: string;
  hardwareExplanation: string;
  expectedBehavior: string;
  requiredComponents: string[];
  ioMapSummary: string;
  recommendedSpeed?: 'slow' | 'medium' | 'fast';
  variations?: ExampleVariation[];
  build: (id: string, name?: string, variationId?: string) => ProjectDocument;
}

function makeBaseCpuSystem(source: string): {
  components: CircuitComponent[];
  wires: WireConnection[];
} {
  const components: CircuitComponent[] = [
    {
      id: 'gnd-1',
      type: 'gnd',
      label: 'GND',
      position: { x: 20, y: 40 },
      rotation: 0,
      properties: {},
    },
    {
      id: 'vcc-1',
      type: 'vcc',
      label: '+5V',
      position: { x: 400, y: 40 },
      rotation: 0,
      properties: {},
    },
    {
      id: 'cpu-1',
      type: 'cpu-8086',
      label: 'CPU1',
      position: { x: 140, y: 40 },
      rotation: 0,
      properties: {
        cpuConfig: {
          assemblySource: source,
          ioMap: { ...DEFAULT_PPI_CONFIG },
          operatingMode: 'minimum',
          targetDecoderId: 'dec-1',
          codeSegment: 0x0000,
          originOffset: 0x0000,
        },
      },
    },
    {
      id: 'dec-1',
      type: 'io-decoder',
      label: 'DEC1',
      position: { x: 400, y: 120 },
      rotation: 0,
      properties: { ioAddress: 0x0300, ioAddressEnd: 0x0303 },
    },
  ];

  const wires: WireConnection[] = [
    { id: 'w-gnd-p1', fromComponentId: 'gnd-1', fromPinId: 'out', toComponentId: 'cpu-1', toPinId: 'P1' },
    { id: 'w-gnd-p20', fromComponentId: 'gnd-1', fromPinId: 'out', toComponentId: 'cpu-1', toPinId: 'P20' },
    { id: 'w-vcc-p40', fromComponentId: 'vcc-1', fromPinId: 'out', toComponentId: 'cpu-1', toPinId: 'P40' },
    { id: 'w-vcc-p33', fromComponentId: 'vcc-1', fromPinId: 'out', toComponentId: 'cpu-1', toPinId: 'P33' },
  ];

  return { components, wires };
}

function makeProject(
  id: string,
  name: string,
  description: string,
  source: string,
  components: CircuitComponent[],
  wires: WireConnection[]
): ProjectDocument {
  const now = new Date().toISOString();
  return {
    schemaVersion: PROJECT_SCHEMA_VERSION,
    id,
    name,
    category: 'combined',
    description,
    assemblySource: source,
    circuit: {
      schemaVersion: 1,
      ppiConfig: { ...DEFAULT_PPI_CONFIG },
      components,
      wires,
    },
    createdAt: now,
    updatedAt: now,
  };
}

export const EXAMPLE_LED_ON_OFF_ON_ASM = `; Example 1: Turn an LED ON (Port 0300H)
; Writes 01H to Output Latch at 0300H -> Q0 goes HIGH -> LED ON
ORG 0000H
MOV DX, 0300H
MOV AL, 01H      ; Bit 0 = 1 (LED ON)
OUT DX, AL
HLT
`;

export const EXAMPLE_LED_ON_OFF_OFF_ASM = `; Example 1 (Variation): Turn an LED OFF (Port 0300H)
; Writes 00H to Output Latch at 0300H -> Q0 goes LOW -> LED OFF
ORG 0000H
MOV DX, 0300H
MOV AL, 00H      ; Bit 0 = 0 (LED OFF)
OUT DX, AL
HLT
`;

export const EXAMPLE_LED_BANK_ASM = `; Example 2: 8-Bit LED Bank (Port 0300H)
; Writes FFH (1111_1111b) to Output Latch -> all 8 LEDs ON
ORG 0000H
MOV DX, 0300H
MOV AL, 0FFH     ; All 8 bits HIGH
OUT DX, AL
HLT
`;

export const EXAMPLE_SWITCHES_CONTROL_LEDS_ASM = `; Example 3: Switches Control LEDs
; Reads 8-bit Switch Bank from Input Interface (0300H)
; Mirrors the exact 8-bit value to Output Latch (0301H) -> LED Bank
; Toggle switches on the canvas, then click Restart or Run!
ORG 0000H
MOV DX, 0300H
IN AL, DX        ; Read D0-D7 switch states into AL
MOV DX, 0301H
OUT DX, AL       ; Drive Q0-Q7 LED bank with AL
HLT
`;

export const EXAMPLE_LED_PATTERN_ASM = `; Example 4: 8-Bit LED Pattern Sequence (Port 0300H)
; Walks a single lit bit across D0..D7, then turns all LEDs OFF.
; Select Slow playback speed in the toolbar to observe each step.
ORG 0000H
MOV DX, 0300H
MOV AL, 01H
OUT DX, AL       ; D0
MOV AL, 02H
OUT DX, AL       ; D1
MOV AL, 04H
OUT DX, AL       ; D2
MOV AL, 08H
OUT DX, AL       ; D3
MOV AL, 10H
OUT DX, AL       ; D4
MOV AL, 20H
OUT DX, AL       ; D5
MOV AL, 40H
OUT DX, AL       ; D6
MOV AL, 80H
OUT DX, AL       ; D7
MOV AL, 00H
OUT DX, AL       ; All OFF
HLT
`;

export const EXAMPLE_BUTTON_LED_ASM = `; Example 5: Push Button Controls LED
; Port 0300H -> Input Interface (D0 wired from Push Button)
; Port 0301H -> Output Latch (Q0 wired to LED)
; Hold/toggle the button and click Restart or Run to re-sample.
ORG 0000H
MOV DX, 0300H
IN AL, DX        ; Sample button state
AND AL, 01H      ; Isolate D0
JZ BUTTON_OFF
MOV AL, 01H      ; Pressed -> LED ON
JMP DRIVE_LED
BUTTON_OFF:
MOV AL, 00H      ; Released -> LED OFF
DRIVE_LED:
MOV DX, 0301H
OUT DX, AL
HLT
`;

export const EXAMPLE_SEVEN_SEG_ASM = `; Example 6: Seven-Segment Display (Common Cathode, Port 0300H)
; Bit mapping: Bit0=A, Bit1=B, Bit2=C, Bit3=D, Bit4=E, Bit5=F, Bit6=G, Bit7=DP
; Select Slow playback speed to watch digits 0 through 9 appear in order.
ORG 0000H
MOV DX, 0300H
MOV AL, 3FH      ; 0
OUT DX, AL
MOV AL, 06H      ; 1
OUT DX, AL
MOV AL, 5BH      ; 2
OUT DX, AL
MOV AL, 4FH      ; 3
OUT DX, AL
MOV AL, 66H      ; 4
OUT DX, AL
MOV AL, 6DH      ; 5
OUT DX, AL
MOV AL, 7DH      ; 6
OUT DX, AL
MOV AL, 07H      ; 7
OUT DX, AL
MOV AL, 7FH      ; 8
OUT DX, AL
MOV AL, 6FH      ; 9
OUT DX, AL
HLT
`;

export const EXAMPLE_TRAFFIC_LIGHT_ASM = `; Example 7: Traffic Light Controller (Port 0300H)
; Bit 0 (01H) = Red LED
; Bit 1 (02H) = Yellow LED
; Bit 2 (04H) = Green LED
; Select Slow playback speed to observe each real CPU-driven state.
ORG 0000H
MOV DX, 0300H
MOV AL, 01H      ; RED
OUT DX, AL
MOV AL, 03H      ; RED + YELLOW
OUT DX, AL
MOV AL, 04H      ; GREEN
OUT DX, AL
MOV AL, 02H      ; YELLOW
OUT DX, AL
MOV AL, 01H      ; RED
OUT DX, AL
HLT
`;

export const HARDWARE_EXAMPLES: HardwareExample[] = [
  {
    id: 'example-led-on-off',
    title: 'Turn an LED ON/OFF',
    category: 'Basic Output',
    difficulty: 'Beginner',
    description:
      'Drive a single lime LED using an 8-bit Output Latch mapped at port 0300H. Includes both ON (01H) and OFF (00H) variations.',
    hardwareExplanation:
      'CPU1 writes AL to port 0300H. The I/O Address Decoder activates CS0 for 0300H, latching bit 0 onto Q0 which directly drives the LED.',
    expectedBehavior: 'LED turns ON when 01H is written (or OFF when running the 00H variation).',
    requiredComponents: ['Intel 8086', 'I/O Address Decoder', '8-Bit Output Latch', 'LED Indicator'],
    ioMapSummary: '0300H → Output Latch (Q0 → LED)',
    variations: [
      {
        id: 'on',
        label: 'LED ON (01H)',
        description: 'Writes 01H to port 0300H to light the LED.',
        assemblySource: EXAMPLE_LED_ON_OFF_ON_ASM,
      },
      {
        id: 'off',
        label: 'LED OFF (00H)',
        description: 'Writes 00H to port 0300H to turn the LED off.',
        assemblySource: EXAMPLE_LED_ON_OFF_OFF_ASM,
      },
    ],
    build: (id, name, variationId) => {
      const source =
        variationId === 'off' ? EXAMPLE_LED_ON_OFF_OFF_ASM : EXAMPLE_LED_ON_OFF_ON_ASM;
      const base = makeBaseCpuSystem(source);
      const components: CircuitComponent[] = [
        ...base.components,
        {
          id: 'latch-1',
          type: 'output-latch-8',
          label: 'LATCH1',
          position: { x: 600, y: 120 },
          rotation: 0,
          properties: { ioAddress: 0x0300 },
        },
        {
          id: 'led-0',
          type: 'led',
          label: 'LED0',
          position: { x: 800, y: 120 },
          rotation: 0,
          properties: { color: 'lime', activeLow: false },
        },
      ];
      const wires: WireConnection[] = [
        ...base.wires,
        { id: 'w-cs0', fromComponentId: 'dec-1', fromPinId: 'CS0', toComponentId: 'latch-1', toPinId: 'CS' },
        { id: 'w-q0-led', fromComponentId: 'latch-1', fromPinId: 'Q0', toComponentId: 'led-0', toPinId: 'in' },
      ];
      return makeProject(
        id,
        name ?? 'Turn an LED ON/OFF',
        'Single LED driven by an 8086 OUT DX, AL write to port 0300H.',
        source,
        components,
        wires
      );
    },
  },
  {
    id: 'example-led-bank-8',
    title: '8-Bit LED Bank',
    category: 'Basic Output',
    difficulty: 'Beginner',
    description:
      'Output the byte FFH to drive all eight indicators of an 8-Bit LED Bank simultaneously.',
    hardwareExplanation:
      'Q0–Q7 of the Output Latch (0300H) connect directly to D0–D7 of the 8-Bit LED Bank.',
    expectedBehavior: 'All 8 LEDs illuminate together when OUT DX, AL writes FFH.',
    requiredComponents: ['Intel 8086', 'I/O Address Decoder', '8-Bit Output Latch', '8-Bit LED Bank'],
    ioMapSummary: '0300H → Output Latch (Q0–Q7 → LED Bank)',
    build: (id, name) => {
      const base = makeBaseCpuSystem(EXAMPLE_LED_BANK_ASM);
      const components: CircuitComponent[] = [
        ...base.components,
        {
          id: 'latch-1',
          type: 'output-latch-8',
          label: 'LATCH1',
          position: { x: 600, y: 120 },
          rotation: 0,
          properties: { ioAddress: 0x0300 },
        },
        {
          id: 'leds-1',
          type: 'led-bank-8',
          label: 'LEDBANK1',
          position: { x: 800, y: 120 },
          rotation: 0,
          properties: { color: 'lime', activeLow: false },
        },
      ];
      const wires: WireConnection[] = [
        ...base.wires,
        { id: 'w-cs0', fromComponentId: 'dec-1', fromPinId: 'CS0', toComponentId: 'latch-1', toPinId: 'CS' },
        ...Array.from({ length: 8 }, (_, i) => ({
          id: `w-q${i}`,
          fromComponentId: 'latch-1',
          fromPinId: `Q${i}`,
          toComponentId: 'leds-1',
          toPinId: `D${i}`,
        })),
      ];
      return makeProject(
        id,
        name ?? '8-Bit LED Bank',
        'Writes FFH to port 0300H to light all 8 bits of the LED Bank.',
        EXAMPLE_LED_BANK_ASM,
        components,
        wires
      );
    },
  },
  {
    id: 'example-switches-leds',
    title: 'Switches Control LEDs',
    category: 'Digital Input',
    difficulty: 'Beginner',
    description:
      'Toggle any combination of the 8-Bit Switch Bank and let the 8086 read them via IN AL, DX and mirror them onto the LED Bank.',
    hardwareExplanation:
      'Switch Bank D0–D7 feed the 8-Bit Input Interface at 0300H (CS0). CPU1 reads 0300H into AL, then writes AL to the Output Latch at 0301H (CS1) driving the LED Bank.',
    expectedBehavior: 'LED Bank exactly mirrors the binary switch pattern (starts with 1010_0101b = A5H).',
    requiredComponents: [
      'Intel 8086',
      'I/O Address Decoder',
      '8-Bit Switch Bank',
      '8-Bit Input Interface',
      '8-Bit Output Latch',
      '8-Bit LED Bank',
    ],
    ioMapSummary: '0300H ← Input Interface | 0301H → Output Latch',
    build: (id, name) => {
      const base = makeBaseCpuSystem(EXAMPLE_SWITCHES_CONTROL_LEDS_ASM);
      const components: CircuitComponent[] = [
        ...base.components,
        {
          id: 'swbank-1',
          type: 'input-switch-bank-8',
          label: 'SWBANK1',
          position: { x: 400, y: 280 },
          rotation: 0,
          properties: {
            switchStates: [true, false, true, false, false, true, false, true],
          },
        },
        {
          id: 'in-1',
          type: 'input-interface-8',
          label: 'IN1',
          position: { x: 560, y: 280 },
          rotation: 0,
          properties: { ioAddress: 0x0300 },
        },
        {
          id: 'latch-1',
          type: 'output-latch-8',
          label: 'LATCH1',
          position: { x: 600, y: 40 },
          rotation: 0,
          properties: { ioAddress: 0x0301 },
        },
        {
          id: 'leds-1',
          type: 'led-bank-8',
          label: 'LEDBANK1',
          position: { x: 800, y: 40 },
          rotation: 0,
          properties: { color: 'lime', activeLow: false },
        },
      ];
      const wires: WireConnection[] = [
        ...base.wires,
        { id: 'w-cs0-in', fromComponentId: 'dec-1', fromPinId: 'CS0', toComponentId: 'in-1', toPinId: 'CS' },
        { id: 'w-cs1-out', fromComponentId: 'dec-1', fromPinId: 'CS1', toComponentId: 'latch-1', toPinId: 'CS' },
        ...Array.from({ length: 8 }, (_, i) => ({
          id: `w-sw${i}`,
          fromComponentId: 'swbank-1',
          fromPinId: `D${i}`,
          toComponentId: 'in-1',
          toPinId: `D${i}`,
        })),
        ...Array.from({ length: 8 }, (_, i) => ({
          id: `w-q${i}`,
          fromComponentId: 'latch-1',
          fromPinId: `Q${i}`,
          toComponentId: 'leds-1',
          toPinId: `D${i}`,
        })),
      ];
      return makeProject(
        id,
        name ?? 'Switches Control LEDs',
        'Reads 8-bit switches from 0300H and writes the value to LEDs at 0301H.',
        EXAMPLE_SWITCHES_CONTROL_LEDS_ASM,
        components,
        wires
      );
    },
  },
  {
    id: 'example-led-pattern',
    title: 'LED Pattern Sequence',
    category: 'Sequences',
    difficulty: 'Beginner',
    description:
      'Steps a single lit LED through 01H, 02H, 04H, 08H, 10H, 20H, 40H, 80H, and 00H using real CPU OUT instructions.',
    hardwareExplanation:
      'Each OUT DX, AL updates the Output Latch at 0300H. Use Slow playback speed (or Step) to inspect every intermediate bit pattern.',
    expectedBehavior: 'A glowing dot travels smoothly from D0 to D7 before turning OFF.',
    requiredComponents: ['Intel 8086', 'I/O Address Decoder', '8-Bit Output Latch', '8-Bit LED Bank'],
    ioMapSummary: '0300H → Output Latch (Q0–Q7 → LED Bank)',
    recommendedSpeed: 'slow',
    build: (id, name) => {
      const base = makeBaseCpuSystem(EXAMPLE_LED_PATTERN_ASM);
      const components: CircuitComponent[] = [
        ...base.components,
        {
          id: 'latch-1',
          type: 'output-latch-8',
          label: 'LATCH1',
          position: { x: 600, y: 120 },
          rotation: 0,
          properties: { ioAddress: 0x0300 },
        },
        {
          id: 'leds-1',
          type: 'led-bank-8',
          label: 'LEDBANK1',
          position: { x: 800, y: 120 },
          rotation: 0,
          properties: { color: 'lime', activeLow: false },
        },
      ];
      const wires: WireConnection[] = [
        ...base.wires,
        { id: 'w-cs0', fromComponentId: 'dec-1', fromPinId: 'CS0', toComponentId: 'latch-1', toPinId: 'CS' },
        ...Array.from({ length: 8 }, (_, i) => ({
          id: `w-q${i}`,
          fromComponentId: 'latch-1',
          fromPinId: `Q${i}`,
          toComponentId: 'leds-1',
          toPinId: `D${i}`,
        })),
      ];
      return makeProject(
        id,
        name ?? 'LED Pattern Sequence',
        'Sequential chase pattern across an 8-bit LED Bank driven by CPU OUT instructions.',
        EXAMPLE_LED_PATTERN_ASM,
        components,
        wires
      );
    },
  },
  {
    id: 'example-button-led',
    title: 'Push Button Controls LED',
    category: 'Digital Input',
    difficulty: 'Intermediate',
    description:
      'Reads a momentary Push Button via port 0300H, branches with AND/JZ, and drives an LED via port 0301H.',
    hardwareExplanation:
      'The Push Button (configured pull-down) feeds Input Interface D0 at 0300H. CPU1 masks bit 0, branches to BUTTON_OFF if LOW, and writes 01H or 00H to Output Latch 0301H.',
    expectedBehavior: 'LED turns ON when the button is pressed during sampling, and OFF when released.',
    requiredComponents: [
      'Intel 8086',
      'I/O Address Decoder',
      'Push Button',
      '8-Bit Input Interface',
      '8-Bit Output Latch',
      'LED Indicator',
    ],
    ioMapSummary: '0300H ← Button (D0) | 0301H → LED (Q0)',
    build: (id, name) => {
      const base = makeBaseCpuSystem(EXAMPLE_BUTTON_LED_ASM);
      const components: CircuitComponent[] = [
        ...base.components,
        {
          id: 'btn-1',
          type: 'button',
          label: 'BTN1',
          position: { x: 400, y: 300 },
          rotation: 0,
          properties: { active: true, pullMode: 'pull-down' },
        },
        {
          id: 'in-1',
          type: 'input-interface-8',
          label: 'IN1',
          position: { x: 540, y: 280 },
          rotation: 0,
          properties: { ioAddress: 0x0300 },
        },
        {
          id: 'latch-1',
          type: 'output-latch-8',
          label: 'LATCH1',
          position: { x: 600, y: 40 },
          rotation: 0,
          properties: { ioAddress: 0x0301 },
        },
        {
          id: 'led-0',
          type: 'led',
          label: 'LED0',
          position: { x: 800, y: 60 },
          rotation: 0,
          properties: { color: 'lime', activeLow: false },
        },
      ];
      const wires: WireConnection[] = [
        ...base.wires,
        { id: 'w-cs0', fromComponentId: 'dec-1', fromPinId: 'CS0', toComponentId: 'in-1', toPinId: 'CS' },
        { id: 'w-cs1', fromComponentId: 'dec-1', fromPinId: 'CS1', toComponentId: 'latch-1', toPinId: 'CS' },
        { id: 'w-btn-d0', fromComponentId: 'btn-1', fromPinId: 'out', toComponentId: 'in-1', toPinId: 'D0' },
        { id: 'w-q0-led', fromComponentId: 'latch-1', fromPinId: 'Q0', toComponentId: 'led-0', toPinId: 'in' },
      ];
      return makeProject(
        id,
        name ?? 'Push Button Controls LED',
        'Reads a push button through 0300H and controls an LED at 0301H using conditional branching.',
        EXAMPLE_BUTTON_LED_ASM,
        components,
        wires
      );
    },
  },
  {
    id: 'example-seven-seg',
    title: 'Seven-Segment Display',
    category: 'Displays',
    difficulty: 'Intermediate',
    description:
      'Drives a common-cathode 7-Segment Display (A–G + DP) with standard hexadecimal digit codes 0 through 9.',
    hardwareExplanation:
      'Output Latch Q0–Q7 map directly to segments A–G and DP (bit 0=A, bit 1=B, bit 2=C, bit 3=D, bit 4=E, bit 5=F, bit 6=G, bit 7=DP). Switch to Common Anode in the Properties panel if desired.',
    expectedBehavior: 'Display counts cleanly through digits 0, 1, 2, 3, 4, 5, 6, 7, 8, 9.',
    requiredComponents: [
      'Intel 8086',
      'I/O Address Decoder',
      '8-Bit Output Latch',
      '7-Segment Display',
    ],
    ioMapSummary: '0300H → Latch (Q0–Q6 → A–G, Q7 → DP)',
    recommendedSpeed: 'slow',
    build: (id, name) => {
      const base = makeBaseCpuSystem(EXAMPLE_SEVEN_SEG_ASM);
      const segs = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'dp'];
      const components: CircuitComponent[] = [
        ...base.components,
        {
          id: 'latch-1',
          type: 'output-latch-8',
          label: 'LATCH1',
          position: { x: 600, y: 120 },
          rotation: 0,
          properties: { ioAddress: 0x0300 },
        },
        {
          id: 'disp-1',
          type: 'seven-seg',
          label: 'DISP1',
          position: { x: 800, y: 120 },
          rotation: 0,
          properties: { activeLow: false },
        },
      ];
      const wires: WireConnection[] = [
        ...base.wires,
        { id: 'w-cs0', fromComponentId: 'dec-1', fromPinId: 'CS0', toComponentId: 'latch-1', toPinId: 'CS' },
        ...segs.map((seg, i) => ({
          id: `w-seg-${seg}`,
          fromComponentId: 'latch-1',
          fromPinId: `Q${i}`,
          toComponentId: 'disp-1',
          toPinId: seg,
        })),
      ];
      return makeProject(
        id,
        name ?? 'Seven-Segment Display',
        'Drives digits 0–9 on a 7-segment display via an 8-bit Output Latch at 0300H.',
        EXAMPLE_SEVEN_SEG_ASM,
        components,
        wires
      );
    },
  },
  {
    id: 'example-traffic-light',
    title: 'Traffic Light Controller',
    category: 'Systems',
    difficulty: 'Intermediate',
    description:
      'Controls Red, Yellow, and Green signal LEDs through a real 8086 state sequence written to port 0300H.',
    hardwareExplanation:
      'Output Latch bits Q0, Q1, and Q2 drive the Red, Yellow, and Green LEDs respectively. Run at Slow playback speed to observe each transition.',
    expectedBehavior: 'Cycles through RED (01H) → RED+YELLOW (03H) → GREEN (04H) → YELLOW (02H) → RED (01H).',
    requiredComponents: [
      'Intel 8086',
      'I/O Address Decoder',
      '8-Bit Output Latch',
      'LED Indicator (Red)',
      'LED Indicator (Yellow)',
      'LED Indicator (Green)',
    ],
    ioMapSummary: '0300H → Q0=Red, Q1=Yellow, Q2=Green',
    recommendedSpeed: 'slow',
    build: (id, name) => {
      const base = makeBaseCpuSystem(EXAMPLE_TRAFFIC_LIGHT_ASM);
      const components: CircuitComponent[] = [
        ...base.components,
        {
          id: 'latch-1',
          type: 'output-latch-8',
          label: 'LATCH1',
          position: { x: 600, y: 120 },
          rotation: 0,
          properties: { ioAddress: 0x0300 },
        },
        {
          id: 'led-red',
          type: 'led',
          label: 'RED',
          position: { x: 800, y: 100 },
          rotation: 0,
          properties: { color: 'red', activeLow: false },
        },
        {
          id: 'led-yellow',
          type: 'led',
          label: 'YELLOW',
          position: { x: 800, y: 160 },
          rotation: 0,
          properties: { color: 'yellow', activeLow: false },
        },
        {
          id: 'led-green',
          type: 'led',
          label: 'GREEN',
          position: { x: 800, y: 220 },
          rotation: 0,
          properties: { color: 'green', activeLow: false },
        },
      ];
      const wires: WireConnection[] = [
        ...base.wires,
        { id: 'w-cs0', fromComponentId: 'dec-1', fromPinId: 'CS0', toComponentId: 'latch-1', toPinId: 'CS' },
        { id: 'w-red', fromComponentId: 'latch-1', fromPinId: 'Q0', toComponentId: 'led-red', toPinId: 'in' },
        { id: 'w-yellow', fromComponentId: 'latch-1', fromPinId: 'Q1', toComponentId: 'led-yellow', toPinId: 'in' },
        { id: 'w-green', fromComponentId: 'latch-1', fromPinId: 'Q2', toComponentId: 'led-green', toPinId: 'in' },
      ];
      return makeProject(
        id,
        name ?? 'Traffic Light Controller',
        'CPU-sequenced Red, Yellow, and Green LED traffic controller at port 0300H.',
        EXAMPLE_TRAFFIC_LIGHT_ASM,
        components,
        wires
      );
    },
  },
];

export const EXAMPLE_CATEGORIES: ExampleCategory[] = [
  'Basic Output',
  'Digital Input',
  'Displays',
  'Sequences',
  'Systems',
];
