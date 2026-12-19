import { describe, expect, it } from 'vitest';
import { assemble8086 } from '@/features/assembler/domain/assembler';
import {
  COMPONENT_CATALOG,
  LIBRARY_CATEGORIES,
  LIBRARY_COMPONENTS,
} from '@/features/circuit-designer/domain/catalog';
import {
  addComponent,
  addWire,
  createEmptyCircuit,
  DEFAULT_PPI_CONFIG,
} from '@/features/circuit-designer/domain/operations';
import { DigitalCircuitSimulator } from '@/features/circuit-simulation/domain/simulator';
import { detectRuntimeRequirements } from '@/features/dos-runtime/domain/runtime-detector';
import { HardwareIntegrationService } from '@/features/hardware-integration/application/hardware-integration-service';
import { detectIoPortConflicts } from '@/features/hardware-integration/domain/generic-io';
import {
  PROJECT_SCHEMA_VERSION,
  validateAndMigrateProjectJson,
} from '@/shared/infrastructure/storage/project-schema';
import { STARTER_TEMPLATES } from '@/shared/infrastructure/storage/templates';
import { HARDWARE_EXAMPLES } from './domain/examples';

describe('8255 removal & backward compatibility', () => {
  it('excludes ppi-8255 from user-facing component library, categories, and starter templates', () => {
    expect(LIBRARY_COMPONENTS.some((c) => c.type === 'ppi-8255')).toBe(false);
    expect(LIBRARY_CATEGORIES).not.toContain('Legacy');
    expect(LIBRARY_CATEGORIES).not.toContain('Peripherals');
    expect(COMPONENT_CATALOG['ppi-8255'].hiddenFromLibrary).toBe(true);

    for (const tpl of STARTER_TEMPLATES) {
      const doc = tpl.build(`tpl-${tpl.id}`);
      expect(doc.circuit.components.some((c) => c.type === 'ppi-8255')).toBe(false);
    }
  });

  it('still loads and executes a legacy saved project containing ppi-8255', () => {
    const legacy = {
      schemaVersion: PROJECT_SCHEMA_VERSION,
      id: 'legacy-proj',
      name: 'Saved Legacy 8255 Project',
      category: 'combined',
      description: 'Saved before 8255 removal',
      assemblySource: 'ORG 0000H\nMOV AL, 80H\nOUT 06H, AL\nMOV AL, 01H\nOUT 00H, AL\nHLT\n',
      circuit: {
        schemaVersion: 1,
        ppiConfig: { ...DEFAULT_PPI_CONFIG },
        components: [
          {
            id: 'cpu-1',
            type: 'cpu-8086',
            label: 'CPU1',
            position: { x: 40, y: 40 },
            rotation: 0,
            properties: {
              cpuConfig: {
                assemblySource: 'ORG 0000H\nMOV AL, 80H\nOUT 06H, AL\nMOV AL, 01H\nOUT 00H, AL\nHLT\n',
                ioMap: { ...DEFAULT_PPI_CONFIG },
                operatingMode: 'minimum',
                targetPpiId: 'ppi-1',
                codeSegment: 0,
                originOffset: 0,
              },
            },
          },
          {
            id: 'ppi-1',
            type: 'ppi-8255',
            label: 'PPI1',
            position: { x: 320, y: 40 },
            rotation: 0,
            properties: {},
          },
          {
            id: 'led-0',
            type: 'led',
            label: 'D0',
            position: { x: 560, y: 40 },
            rotation: 0,
            properties: { color: 'lime' },
          },
        ],
        wires: [
          {
            id: 'w1',
            fromComponentId: 'ppi-1',
            fromPinId: 'PA0',
            toComponentId: 'led-0',
            toPinId: 'in',
          },
        ],
      },
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const validated = validateAndMigrateProjectJson(JSON.stringify(legacy));
    expect(validated.ok).toBe(true);
    const svc = new HardwareIntegrationService(validated.project!.circuit);
    svc.assembleAndLoadCpu('cpu-1');
    svc.runCpuBatch('cpu-1', 20);
    expect(svc.getSnapshot().circuit.leds['led-0'].lit).toBe(true);
  });
});

describe('Generic 16-bit I/O peripherals & simulator features', () => {
  it('detects conflicting output port assignments and overlapping decoder ranges', () => {
    let doc = createEmptyCircuit();
    doc = addComponent(doc, 'output-latch-8', 0, 0, 'L1', 'l1').doc;
    doc = addComponent(doc, 'output-latch-8', 200, 0, 'L2', 'l2').doc;
    doc = addComponent(doc, 'io-decoder', 0, 240, 'D1', 'd1').doc;
    doc = addComponent(doc, 'io-decoder', 200, 240, 'D2', 'd2').doc;

    const conflicts = detectIoPortConflicts(doc);
    expect(conflicts.some((c) => c.port === 0x0300 && c.componentIds.includes('l1'))).toBe(true);
    expect(conflicts.some((c) => c.componentIds.includes('d1') && c.componentIds.includes('d2'))).toBe(true);
  });

  it('supports button pull-down and pull-up modes and active-low LED polarity', () => {
    let doc = createEmptyCircuit();
    doc = addComponent(doc, 'button', 0, 0, 'BTN', 'b1').doc;
    doc = addComponent(doc, 'led', 160, 0, 'LED', 'l1').doc;
    doc = addWire(doc, 'b1', 'out', 'l1', 'in').doc;

    const sim = new DigitalCircuitSimulator();
    // Default pull-down + active-high: idle LOW -> off
    expect(sim.evaluate(doc).leds['l1'].lit).toBe(false);

    // Pull-up + active-high: idle HIGH -> lit
    doc = {
      ...doc,
      components: doc.components.map((c) =>
        c.id === 'b1' ? { ...c, properties: { active: false, pullMode: 'pull-up' } } : c
      ),
    };
    expect(sim.evaluate(doc).leds['l1'].lit).toBe(true);

    // Active-low LED with HIGH signal -> off; pressed pull-up (LOW) -> lit
    doc = {
      ...doc,
      components: doc.components.map((c) =>
        c.id === 'l1' ? { ...c, properties: { activeLow: true } } : c
      ),
    };
    expect(sim.evaluate(doc).leds['l1'].lit).toBe(false);
    doc = {
      ...doc,
      components: doc.components.map((c) =>
        c.id === 'b1' ? { ...c, properties: { active: true, pullMode: 'pull-up' } } : c
      ),
    };
    expect(sim.evaluate(doc).leds['l1'].lit).toBe(true);
  });

  it('isolates multiple CPUs bound to separate decoders with the same port address', () => {
    let doc = createEmptyCircuit();
    doc = addComponent(doc, 'cpu-8086', 0, 0, 'CPU1', 'cpu1').doc;
    doc = addComponent(doc, 'io-decoder', 260, 0, 'DEC1', 'dec1').doc;
    doc = addComponent(doc, 'output-latch-8', 460, 0, 'L1', 'l1').doc;
    doc = addWire(doc, 'dec1', 'CS0', 'l1', 'CS').doc;

    doc = addComponent(doc, 'cpu-8086', 0, 420, 'CPU2', 'cpu2').doc;
    doc = addComponent(doc, 'io-decoder', 260, 420, 'DEC2', 'dec2').doc;
    doc = addComponent(doc, 'output-latch-8', 460, 420, 'L2', 'l2').doc;
    doc = addWire(doc, 'dec2', 'CS0', 'l2', 'CS').doc;

    doc = {
      ...doc,
      components: doc.components.map((c) => {
        if (c.id === 'cpu1') {
          return {
            ...c,
            properties: {
              cpuConfig: {
                ...c.properties.cpuConfig!,
                targetDecoderId: 'dec1',
                assemblySource: 'ORG 0000H\nMOV DX, 0300H\nMOV AL, 0AAH\nOUT DX, AL\nHLT\n',
              },
            },
          };
        }
        if (c.id === 'cpu2') {
          return {
            ...c,
            properties: {
              cpuConfig: {
                ...c.properties.cpuConfig!,
                targetDecoderId: 'dec2',
                assemblySource: 'ORG 0000H\nMOV DX, 0300H\nMOV AL, 055H\nOUT DX, AL\nHLT\n',
              },
            },
          };
        }
        return c;
      }),
    };

    const svc = new HardwareIntegrationService(doc);
    svc.assembleAndLoadCpu('cpu1');
    svc.assembleAndLoadCpu('cpu2');
    svc.runCpuBatch('cpu1', 20);
    expect(svc.getSnapshot().outputLatches['l1'].value).toBe(0xaa);
    expect(svc.getSnapshot().outputLatches['l2'].value).toBe(0x00);
    svc.runCpuBatch('cpu2', 20);
    expect(svc.getSnapshot().outputLatches['l1'].value).toBe(0xaa);
    expect(svc.getSnapshot().outputLatches['l2'].value).toBe(0x55);
  });
});

describe('Automatic DOS runtime detection from machine code bytes', () => {
  it('classifies DOS, hardware-only, mixed, and pure compute programs accurately without comment false positives', () => {
    const dosRes = assemble8086(
      '.MODEL SMALL\n.STACK 100H\n.DATA\nMSG DB "Hi$"\n.CODE\nMAIN PROC\nMOV AX, @DATA\nMOV DS, AX\nLEA DX, MSG\nMOV AH, 09H\nINT 21H\nMOV AH, 4CH\nINT 21H\nMAIN ENDP\nEND MAIN\n'
    );
    expect(dosRes.success).toBe(true);
    expect(detectRuntimeRequirements(dosRes).mode).toBe('dos');
    expect(detectRuntimeRequirements(dosRes).needsDosTerminal).toBe(true);

    const hwRes = assemble8086(
      '; Comment mentioning INT 21H must NOT trigger terminal!\nORG 0000H\nMOV DX, 0300H\nMOV AL, 01H\nOUT DX, AL\nHLT\n'
    );
    expect(hwRes.success).toBe(true);
    expect(detectRuntimeRequirements(hwRes).mode).toBe('hardware');
    expect(detectRuntimeRequirements(hwRes).needsDosTerminal).toBe(false);

    const mixedRes = assemble8086(
      '.MODEL SMALL\n.STACK 100H\n.CODE\nMAIN PROC\nMOV DX, 0300H\nMOV AL, 01H\nOUT DX, AL\nMOV AH, 02H\nMOV DL, 41H\nINT 21H\nMOV AH, 4CH\nINT 21H\nMAIN ENDP\nEND MAIN\n'
    );
    expect(mixedRes.success).toBe(true);
    expect(detectRuntimeRequirements(mixedRes).mode).toBe('mixed');
    expect(detectRuntimeRequirements(mixedRes).needsDosTerminal).toBe(true);

    const computeRes = assemble8086(
      '; Pure arithmetic, INT 21H mentioned only in comment\nORG 0000H\nMOV AX, 5\nADD AX, 7\nHLT\n'
    );
    expect(computeRes.success).toBe(true);
    expect(detectRuntimeRequirements(computeRes).mode).toBe('compute');
    expect(detectRuntimeRequirements(computeRes).needsDosTerminal).toBe(false);
  });
});

describe('All 7 required 8086 hardware examples', () => {
  it('validates schema, contains zero 8255 components, assembles cleanly, and drives real hardware', () => {
    expect(HARDWARE_EXAMPLES).toHaveLength(7);

    for (const ex of HARDWARE_EXAMPLES) {
      const proj = ex.build(`test-${ex.id}`);
      const validated = validateAndMigrateProjectJson(JSON.stringify(proj));
      expect(validated.ok, `Schema invalid for ${ex.title}: ${validated.error}`).toBe(true);
      expect(
        proj.circuit.components.some((c) => c.type === 'ppi-8255'),
        `${ex.title} must not use 8255`
      ).toBe(false);

      const svc = new HardwareIntegrationService(proj.circuit);
      const asm = svc.assembleAndLoadCpu('cpu-1');
      expect(asm?.success, `Assembly failed for ${ex.title}`).toBe(true);
      expect(svc.getSnapshot().cpus['cpu-1'].runtimeRequirements.needsDosTerminal).toBe(false);
      expect(svc.getSnapshot().ioConflicts).toHaveLength(0);
    }
  });

  it('executes each example end-to-end with exact expected hardware outputs', () => {
    // 1. Turn LED ON & OFF variation
    const ledOn = HARDWARE_EXAMPLES.find((e) => e.id === 'example-led-on-off')!.build('t1', undefined, 'on');
    const svc1 = new HardwareIntegrationService(ledOn.circuit);
    svc1.assembleAndLoadCpu('cpu-1');
    svc1.runCpuBatch('cpu-1', 20);
    expect(svc1.getSnapshot().circuit.leds['led-0'].lit).toBe(true);
    svc1.resetCpu('cpu-1');
    expect(svc1.getSnapshot().circuit.leds['led-0'].lit).toBe(false);

    const ledOff = HARDWARE_EXAMPLES.find((e) => e.id === 'example-led-on-off')!.build('t1b', undefined, 'off');
    const svc1b = new HardwareIntegrationService(ledOff.circuit);
    svc1b.assembleAndLoadCpu('cpu-1');
    svc1b.runCpuBatch('cpu-1', 20);
    expect(svc1b.getSnapshot().circuit.leds['led-0'].lit).toBe(false);

    // 2. 8-Bit LED Bank (FFH)
    const bankProj = HARDWARE_EXAMPLES.find((e) => e.id === 'example-led-bank-8')!.build('t2');
    const svc2 = new HardwareIntegrationService(bankProj.circuit);
    svc2.assembleAndLoadCpu('cpu-1');
    svc2.runCpuBatch('cpu-1', 20);
    expect(svc2.getSnapshot().circuit.ledBanks['leds-1'].value).toBe(0xff);

    // 3. Switches Control LEDs (A5H = 1010_0101b)
    const swProj = HARDWARE_EXAMPLES.find((e) => e.id === 'example-switches-leds')!.build('t3');
    const svc3 = new HardwareIntegrationService(swProj.circuit);
    svc3.assembleAndLoadCpu('cpu-1');
    svc3.runCpuBatch('cpu-1', 20);
    expect(svc3.getSnapshot().circuit.ledBanks['leds-1'].value).toBe(0xa5);

    // 4. LED Pattern Sequence — verify intermediate states via step execution
    const patProj = HARDWARE_EXAMPLES.find((e) => e.id === 'example-led-pattern')!.build('t4');
    const svc4 = new HardwareIntegrationService(patProj.circuit);
    svc4.assembleAndLoadCpu('cpu-1');
    const seen: number[] = [];
    for (let i = 0; i < 25; i++) {
      const evt = svc4.stepCpu('cpu-1');
      if (!evt) break;
      const val = svc4.getSnapshot().outputLatches['latch-1'].value;
      if (evt.mnemonic.toUpperCase().startsWith('OUT')) seen.push(val);
      if (evt.halted) break;
    }
    expect(seen).toEqual([0x01, 0x02, 0x04, 0x08, 0x10, 0x20, 0x40, 0x80, 0x00]);

    // 5. Push Button Controls LED (pressed -> ON, released -> OFF)
    const btnProj = HARDWARE_EXAMPLES.find((e) => e.id === 'example-button-led')!.build('t5');
    const svc5 = new HardwareIntegrationService(btnProj.circuit);
    svc5.assembleAndLoadCpu('cpu-1');
    svc5.runCpuBatch('cpu-1', 20);
    expect(svc5.getSnapshot().circuit.leds['led-0'].lit).toBe(true);

    const btnReleased = {
      ...btnProj.circuit,
      components: btnProj.circuit.components.map((c) =>
        c.id === 'btn-1' ? { ...c, properties: { active: false, pullMode: 'pull-down' as const } } : c
      ),
    };
    svc5.reconcileTopology(btnReleased);
    svc5.resetCpu('cpu-1');
    svc5.runCpuBatch('cpu-1', 20);
    expect(svc5.getSnapshot().circuit.leds['led-0'].lit).toBe(false);

    // 6. Seven-Segment Display (ends on digit 9 = 6FH: A,B,C,D,F,G on, E & DP off)
    const segProj = HARDWARE_EXAMPLES.find((e) => e.id === 'example-seven-seg')!.build('t6');
    const svc6 = new HardwareIntegrationService(segProj.circuit);
    svc6.assembleAndLoadCpu('cpu-1');
    svc6.runCpuBatch('cpu-1', 30);
    const segs = svc6.getSnapshot().circuit.sevenSegs['disp-1'].segments;
    expect(segs.a).toBe(true);
    expect(segs.b).toBe(true);
    expect(segs.c).toBe(true);
    expect(segs.d).toBe(true);
    expect(segs.e).toBe(false);
    expect(segs.f).toBe(true);
    expect(segs.g).toBe(true);
    expect(segs.dp).toBe(false);

    // 7. Traffic Light Controller — verify real sequence Red -> Red+Yellow -> Green -> Yellow -> Red
    const tlProj = HARDWARE_EXAMPLES.find((e) => e.id === 'example-traffic-light')!.build('t7');
    const svc7 = new HardwareIntegrationService(tlProj.circuit);
    svc7.assembleAndLoadCpu('cpu-1');
    const tlStates: number[] = [];
    for (let i = 0; i < 20; i++) {
      const evt = svc7.stepCpu('cpu-1');
      if (!evt) break;
      if (evt.mnemonic.toUpperCase().startsWith('OUT')) {
        tlStates.push(svc7.getSnapshot().outputLatches['latch-1'].value);
      }
      if (evt.halted) break;
    }
    expect(tlStates).toEqual([0x01, 0x03, 0x04, 0x02, 0x01]);
    expect(svc7.getSnapshot().circuit.leds['led-red'].lit).toBe(true);
    expect(svc7.getSnapshot().circuit.leds['led-yellow'].lit).toBe(false);
    expect(svc7.getSnapshot().circuit.leds['led-green'].lit).toBe(false);
  });
});
