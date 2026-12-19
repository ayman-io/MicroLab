import { HARDWARE_EXAMPLES } from '@/features/examples/domain/examples';
import {
  DEFAULT_PPI_CONFIG,
  createEmptyCircuit,
} from '@/features/circuit-designer/domain/operations';
import {
  PROJECT_SCHEMA_VERSION,
  type ProjectCategory,
  type ProjectDocument,
} from './project-schema';

export interface ProjectTemplate {
  id: string;
  name: string;
  category: ProjectCategory;
  description: string;
  build: (id: string, name?: string) => ProjectDocument;
}

const ledExample = HARDWARE_EXAMPLES.find((e) => e.id === 'example-led-on-off')!;
const switchesExample = HARDWARE_EXAMPLES.find((e) => e.id === 'example-switches-leds')!;
const sevenSegExample = HARDWARE_EXAMPLES.find((e) => e.id === 'example-seven-seg')!;
const trafficExample = HARDWARE_EXAMPLES.find((e) => e.id === 'example-traffic-light')!;

export const STARTER_TEMPLATES: ProjectTemplate[] = [
  {
    id: ledExample.id,
    name: ledExample.title,
    category: 'combined',
    description: ledExample.description,
    build: (id, name) => ledExample.build(id, name),
  },
  {
    id: switchesExample.id,
    name: switchesExample.title,
    category: 'combined',
    description: switchesExample.description,
    build: (id, name) => switchesExample.build(id, name),
  },
  {
    id: sevenSegExample.id,
    name: sevenSegExample.title,
    category: 'combined',
    description: sevenSegExample.description,
    build: (id, name) => sevenSegExample.build(id, name),
  },
  {
    id: trafficExample.id,
    name: trafficExample.title,
    category: 'combined',
    description: trafficExample.description,
    build: (id, name) => trafficExample.build(id, name),
  },
  {
    id: 'logic-gate-bench',
    name: 'Logic Gate Truth Bench',
    category: 'circuit',
    description:
      'Interactive switches wired into AND, OR, and XOR gates with live LED outputs.',
    build: (id, name) => {
      const now = new Date().toISOString();
      return {
        schemaVersion: PROJECT_SCHEMA_VERSION,
        id,
        name: name ?? 'Logic Gate Truth Bench',
        category: 'circuit',
        description:
          'Toggle inputs A and B directly on the canvas to verify AND, OR, and XOR gate behavior.',
        assemblySource: `; Pure digital circuit project
; Toggle switches A and B on the canvas to test gates.
NOP
HLT
`,
        circuit: {
          schemaVersion: 1,
          ppiConfig: { ...DEFAULT_PPI_CONFIG },
          components: [
            {
              id: 'sw-a',
              type: 'switch',
              label: 'A',
              position: { x: 40, y: 80 },
              rotation: 0,
              properties: { active: true },
            },
            {
              id: 'sw-b',
              type: 'switch',
              label: 'B',
              position: { x: 40, y: 180 },
              rotation: 0,
              properties: { active: false },
            },
            {
              id: 'g-and',
              type: 'gate-and',
              label: 'AND',
              position: { x: 220, y: 60 },
              rotation: 0,
              properties: {},
            },
            {
              id: 'g-or',
              type: 'gate-or',
              label: 'OR',
              position: { x: 220, y: 140 },
              rotation: 0,
              properties: {},
            },
            {
              id: 'g-xor',
              type: 'gate-xor',
              label: 'XOR',
              position: { x: 220, y: 220 },
              rotation: 0,
              properties: {},
            },
            {
              id: 'l-and',
              type: 'led',
              label: 'A·B',
              position: { x: 400, y: 60 },
              rotation: 0,
              properties: { color: 'lime' },
            },
            {
              id: 'l-or',
              type: 'led',
              label: 'A+B',
              position: { x: 400, y: 140 },
              rotation: 0,
              properties: { color: 'lime' },
            },
            {
              id: 'l-xor',
              type: 'led',
              label: 'A⊕B',
              position: { x: 400, y: 220 },
              rotation: 0,
              properties: { color: 'lime' },
            },
          ],
          wires: [
            { id: 'wa1', fromComponentId: 'sw-a', fromPinId: 'out', toComponentId: 'g-and', toPinId: 'a' },
            { id: 'wb1', fromComponentId: 'sw-b', fromPinId: 'out', toComponentId: 'g-and', toPinId: 'b' },
            { id: 'wa2', fromComponentId: 'sw-a', fromPinId: 'out', toComponentId: 'g-or', toPinId: 'a' },
            { id: 'wb2', fromComponentId: 'sw-b', fromPinId: 'out', toComponentId: 'g-or', toPinId: 'b' },
            { id: 'wa3', fromComponentId: 'sw-a', fromPinId: 'out', toComponentId: 'g-xor', toPinId: 'a' },
            { id: 'wb3', fromComponentId: 'sw-b', fromPinId: 'out', toComponentId: 'g-xor', toPinId: 'b' },
            { id: 'wo1', fromComponentId: 'g-and', fromPinId: 'out', toComponentId: 'l-and', toPinId: 'in' },
            { id: 'wo2', fromComponentId: 'g-or', fromPinId: 'out', toComponentId: 'l-or', toPinId: 'in' },
            { id: 'wo3', fromComponentId: 'g-xor', fromPinId: 'out', toComponentId: 'l-xor', toPinId: 'in' },
          ],
        },
        createdAt: now,
        updatedAt: now,
      };
    },
  },
  {
    id: 'cpu-alu-stack-lab',
    name: '8086 ALU & Stack Lab',
    category: 'cpu',
    description:
      'Explores 8-bit carry/zero flags, LOOP accumulation, PUSH/POP stack frames, and memory writes.',
    build: (id, name) => {
      const now = new Date().toISOString();
      const aluSource = `; 8086 ALU Flags & Stack Lab
ORG 0000H

; Acceptance vector: 0FFH + 01H -> AL=00H, CF=1, ZF=1, PF=1, AF=1
MOV AL, 0FFH
ADD AL, 01H

; Push and pop a 16-bit value on SS:SP
MOV BX, 1234H
PUSH BX
POP DX

; Accumulate 1+2+3+4+5 in AX
MOV AX, 0000H
MOV CX, 0005H
SUM_LOOP:
ADD AX, CX
LOOP SUM_LOOP

; Store result to DS:0010H (little-endian)
MOV BX, 0010H
MOV [BX], AX
HLT
`;
      return {
        schemaVersion: PROJECT_SCHEMA_VERSION,
        id,
        name: name ?? '8086 ALU & Stack Lab',
        category: 'cpu',
        description:
          'Demonstrates FFH + 01H flag behavior, CX loop counting, and little-endian stack push/pop.',
        assemblySource: aluSource,
        circuit: {
          schemaVersion: 1,
          ppiConfig: { ...DEFAULT_PPI_CONFIG },
          components: [
            {
              id: 'vcc-1',
              type: 'vcc',
              label: '+5V',
              position: { x: 420, y: 60 },
              rotation: 0,
              properties: {},
            },
            {
              id: 'gnd-1',
              type: 'gnd',
              label: 'GND',
              position: { x: 40, y: 60 },
              rotation: 0,
              properties: {},
            },
            {
              id: 'cpu-1',
              type: 'cpu-8086',
              label: 'CPU1',
              position: { x: 160, y: 40 },
              rotation: 0,
              properties: {
                cpuConfig: {
                  assemblySource: aluSource,
                  ioMap: { ...DEFAULT_PPI_CONFIG },
                  operatingMode: 'minimum',
                  codeSegment: 0,
                  originOffset: 0,
                },
              },
            },
          ],
          wires: [
            {
              id: 'w-gnd-p1',
              fromComponentId: 'gnd-1',
              fromPinId: 'out',
              toComponentId: 'cpu-1',
              toPinId: 'P1',
            },
            {
              id: 'w-gnd-p20',
              fromComponentId: 'gnd-1',
              fromPinId: 'out',
              toComponentId: 'cpu-1',
              toPinId: 'P20',
            },
            {
              id: 'w-vcc-p40',
              fromComponentId: 'vcc-1',
              fromPinId: 'out',
              toComponentId: 'cpu-1',
              toPinId: 'P40',
            },
            {
              id: 'w-vcc-mnmx',
              fromComponentId: 'vcc-1',
              fromPinId: 'out',
              toComponentId: 'cpu-1',
              toPinId: 'P33',
            },
          ],
        },
        createdAt: now,
        updatedAt: now,
      };
    },
  },
];

export function createBlankProject(
  id: string,
  name: string,
  category: ProjectCategory
): ProjectDocument {
  const now = new Date().toISOString();
  return {
    schemaVersion: PROJECT_SCHEMA_VERSION,
    id,
    name: name.trim(),
    category,
    description:
      category === 'cpu'
        ? 'Blank Intel 8086 assembly and debugging workspace.'
        : category === 'circuit'
          ? 'Blank digital logic schematic workspace.'
          : 'Blank combined Intel 8086 + generic I/O + digital circuit project.',
    assemblySource:
      category === 'circuit'
        ? '; Add digital components on the canvas.\nNOP\nHLT\n'
        : '; MicroLab 8086 Starter Program\nORG 0000H\nMOV DX, 0300H\nMOV AL, 01H\nOUT DX, AL\nHLT\n',
    circuit: createEmptyCircuit(),
    createdAt: now,
    updatedAt: now,
  };
}
