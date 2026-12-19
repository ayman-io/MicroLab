import { describe, expect, it } from 'vitest';
import { COMPONENT_CATALOG } from '@/features/circuit-designer/domain/catalog';
import { validateCircuitElectrical } from '@/features/circuit-designer/domain/electrical-validator';
import {
  addComponent,
  addWire,
  createEmptyCircuit,
  setCpuOperatingMode,
} from '@/features/circuit-designer/domain/operations';
import {
  deriveOperatingMode,
  getIntel8086PinById,
  INTEL_8086_DIP40_PINS,
  resolveIntel8086Pins,
} from './dip40-pinout';
import { HardwareIntegrationService } from '@/features/hardware-integration/application/hardware-integration-service';
import { validateAndMigrateProjectJson } from '@/shared/infrastructure/storage/project-schema';
import { STARTER_TEMPLATES } from '@/shared/infrastructure/storage/templates';

describe('Intel 8086 Physical 40-Pin DIP Package', () => {
  it('defines exactly 40 unique physical pins matching the DIP-40 datasheet layout', () => {
    expect(INTEL_8086_DIP40_PINS).toHaveLength(40);
    expect(COMPONENT_CATALOG['cpu-8086'].pins).toHaveLength(40);

    const nums = new Set(INTEL_8086_DIP40_PINS.map((p) => p.number));
    const ids = new Set(INTEL_8086_DIP40_PINS.map((p) => p.pinId));
    expect(nums.size).toBe(40);
    expect(ids.size).toBe(40);

    // Left side top-to-bottom: 1..20
    const left = INTEL_8086_DIP40_PINS.filter((p) => p.side === 'left').sort(
      (a, b) => a.row - b.row
    );
    expect(left.map((p) => p.number)).toEqual(
      Array.from({ length: 20 }, (_, i) => i + 1)
    );

    // Right side top-to-bottom: 40..21
    const right = INTEL_8086_DIP40_PINS.filter((p) => p.side === 'right').sort(
      (a, b) => a.row - b.row
    );
    expect(right.map((p) => p.number)).toEqual(
      Array.from({ length: 20 }, (_, i) => 40 - i)
    );
  });

  it('assigns power rails, AD0-AD15, A16/S3-A19/S6, and BHE#/S7 accurately', () => {
    const min = resolveIntel8086Pins('minimum');
    const byNum = new Map(min.map((p) => [p.number, p]));

    // Power & ground
    expect(byNum.get(1)?.name).toBe('GND');
    expect(byNum.get(1)?.direction).toBe('power');
    expect(byNum.get(20)?.name).toBe('GND');
    expect(byNum.get(20)?.direction).toBe('power');
    expect(byNum.get(40)?.name).toBe('VCC');
    expect(byNum.get(40)?.direction).toBe('power');

    // AD0..AD14 (pins 16..2) and AD15 (pin 39)
    for (let bit = 0; bit <= 14; bit++) {
      const pin = byNum.get(16 - bit);
      expect(pin?.name).toBe(`AD${bit}`);
      expect(pin?.direction).toBe('bidirectional');
      expect(pin?.multiplexed).toBe(true);
    }
    expect(byNum.get(39)?.name).toBe('AD15');
    expect(byNum.get(39)?.direction).toBe('bidirectional');
    expect(byNum.get(39)?.multiplexed).toBe(true);

    // A16/S3..A19/S6 (pins 38..35)
    expect(byNum.get(38)?.name).toBe('A16/S3');
    expect(byNum.get(37)?.name).toBe('A17/S4');
    expect(byNum.get(36)?.name).toBe('A18/S5');
    expect(byNum.get(35)?.name).toBe('A19/S6');
    for (const n of [35, 36, 37, 38]) {
      expect(byNum.get(n)?.multiplexed).toBe(true);
      expect(byNum.get(n)?.direction).toBe('output');
    }

    // BHE#/S7 (pin 34)
    expect(byNum.get(34)?.name).toBe('BHE#/S7');
    expect(byNum.get(34)?.activeLow).toBe(true);
    expect(byNum.get(34)?.multiplexed).toBe(true);

    // Active-low accuracy (do not mark non-active-low control signals true)
    expect(byNum.get(32)?.activeLow).toBe(true); // RD#
    expect(byNum.get(29)?.activeLow).toBe(true); // WR#
    expect(byNum.get(26)?.activeLow).toBe(true); // DEN#
    expect(byNum.get(24)?.activeLow).toBe(true); // INTA#
    expect(byNum.get(25)?.activeLow).toBe(false); // ALE
    expect(byNum.get(28)?.activeLow).toBe(false); // M/IO
    expect(byNum.get(27)?.activeLow).toBe(false); // DT/R
    expect(byNum.get(30)?.activeLow).toBe(false); // HLDA
    expect(byNum.get(31)?.activeLow).toBe(false); // HOLD
    expect(byNum.get(22)?.activeLow).toBe(false); // READY
    expect(byNum.get(21)?.activeLow).toBe(false); // RESET
  });

  it('switches pins 24-31 cleanly between Minimum Mode and Maximum Mode and respects Pin 33', () => {
    expect(deriveOperatingMode('HIGH', 'maximum')).toBe('minimum');
    expect(deriveOperatingMode('LOW', 'minimum')).toBe('maximum');
    expect(deriveOperatingMode('UNKNOWN', 'maximum')).toBe('maximum');

    const minExpected: Record<number, string> = {
      24: 'INTA#',
      25: 'ALE',
      26: 'DEN#',
      27: 'DT/R',
      28: 'M/IO',
      29: 'WR#',
      30: 'HLDA',
      31: 'HOLD',
    };
    const maxExpected: Record<number, string> = {
      24: 'QS1',
      25: 'QS0',
      26: 'S0',
      27: 'S1',
      28: 'S2',
      29: 'LOCK#',
      30: 'RQ/GT1#',
      31: 'RQ/GT0#',
    };

    for (const [num, name] of Object.entries(minExpected)) {
      const p = getIntel8086PinById(`P${num}`, 'minimum');
      expect(p?.name).toBe(name);
      expect(p?.alternateName).toBe(maxExpected[Number(num)]);
    }
    for (const [num, name] of Object.entries(maxExpected)) {
      const p = getIntel8086PinById(`P${num}`, 'maximum');
      expect(p?.name).toBe(name);
      expect(p?.alternateName).toBe(minExpected[Number(num)]);
    }
  });

  it('preserves wire connections when switching operating modes and lets all 40 pins connect', () => {
    let doc = createEmptyCircuit();
    const cpu = addComponent(doc, 'cpu-8086', 200, 40);
    doc = cpu.doc;

    // Wire all 40 physical pins to appropriate external components
    for (const spec of INTEL_8086_DIP40_PINS) {
      const compType =
        spec.number === 1 || spec.number === 20
          ? 'gnd'
          : spec.number === 40
            ? 'vcc'
            : spec.minDirection === 'input'
              ? 'switch'
              : 'led';
      const target = addComponent(doc, compType, 0, spec.row * 20);
      doc = target.doc;
      const targetPin = compType === 'led' ? 'in' : 'out';
      const res = addWire(doc, target.component.id, targetPin, cpu.component.id, spec.pinId);
      expect(res.error).toBeUndefined();
      doc = res.doc;
    }

    expect(doc.wires).toHaveLength(40);
    const maxDoc = setCpuOperatingMode(doc, cpu.component.id, 'maximum');
    expect(maxDoc.wires).toHaveLength(40);
    expect(
      maxDoc.components.find((c) => c.id === cpu.component.id)?.properties.cpuConfig
        ?.operatingMode
    ).toBe('maximum');
  });

  it('detects missing power, power shorts, and output conflicts', () => {
    let doc = createEmptyCircuit();
    const cpu = addComponent(doc, 'cpu-8086', 140, 40);
    doc = cpu.doc;

    // Unpowered CPU yields missing VCC & GND warnings
    const unpowered = validateCircuitElectrical(doc);
    expect(unpowered.some((d) => d.code === 'MISSING_VCC' && d.severity === 'warning')).toBe(true);
    expect(unpowered.some((d) => d.code === 'MISSING_GND' && d.severity === 'warning')).toBe(true);

    // Short VCC to Pin 1 (GND) -> blocking error
    const vcc = addComponent(doc, 'vcc', 20, 40);
    doc = vcc.doc;
    doc = addWire(doc, vcc.component.id, 'out', cpu.component.id, 'P1').doc;
    const shorted = validateCircuitElectrical(doc);
    expect(shorted.some((d) => d.code === 'CPU_GND_SHORTED_VCC' && d.severity === 'error')).toBe(
      true
    );

    // Two outputs wired together -> conflict error
    const g1 = addComponent(doc, 'gate-and', 400, 100);
    doc = g1.doc;
    const g2 = addComponent(doc, 'gate-or', 400, 200);
    doc = g2.doc;
    doc = {
      ...doc,
      wires: [
        ...doc.wires,
        {
          id: 'bad-out-out',
          fromComponentId: g1.component.id,
          fromPinId: 'out',
          toComponentId: g2.component.id,
          toPinId: 'out',
        },
      ],
    };
    const conflict = validateCircuitElectrical(doc);
    expect(conflict.some((d) => d.code === 'OUTPUT_CONFLICT' && d.severity === 'error')).toBe(true);
  });

  it('keeps unmodeled pins honestly UNKNOWN and derives supported bus signals after execution', () => {
    let doc = createEmptyCircuit();
    const vcc = addComponent(doc, 'vcc', 380, 40);
    doc = vcc.doc;
    const gnd = addComponent(doc, 'gnd', 20, 40);
    doc = gnd.doc;
    const cpu = addComponent(doc, 'cpu-8086', 140, 40);
    doc = cpu.doc;

    doc = addWire(doc, gnd.component.id, 'out', cpu.component.id, 'P1').doc;
    doc = addWire(doc, gnd.component.id, 'out', cpu.component.id, 'P20').doc;
    doc = addWire(doc, vcc.component.id, 'out', cpu.component.id, 'P40').doc;
    doc = addWire(doc, vcc.component.id, 'out', cpu.component.id, 'P33').doc;

    const service = new HardwareIntegrationService(doc);
    const before = service.getSnapshot().cpus[cpu.component.id];
    // Before any instruction executes, power rails are live and unmodeled pins stay UNKNOWN
    expect(before.pinStates.P40).toBe('HIGH');
    expect(before.pinStates.P1).toBe('LOW');
    expect(before.pinStates.P25).toBe('UNKNOWN'); // ALE
    expect(before.pinStates.P24).toBe('UNKNOWN'); // INTA#
    expect(before.pinStates.P32).toBe('UNKNOWN'); // RD#

    // Step a real MOV instruction -> bus read/write snapshots update without fabricating ALE/INTA#
    service.assembleAndLoadCpu(cpu.component.id, 'MOV AL, 55H\nMOV BX, 0010H\nMOV [BX], AL\nHLT');
    service.runCpuBatch(cpu.component.id, 10);
    const after = service.getSnapshot().cpus[cpu.component.id];
    expect(after.pinStates.P25).toBe('UNKNOWN'); // ALE remains honestly unmodeled
    expect(after.pinStates.P24).toBe('UNKNOWN'); // INTA# remains honestly unmodeled
    expect(after.lastBusEvent).not.toBeNull();
  });

  it('migrates legacy 4-pin IO_BUS projects cleanly and round-trips DIP-40 starter templates', () => {
    const legacyProject = {
      schemaVersion: 1,
      id: 'legacy-1',
      name: 'Legacy Project',
      category: 'combined',
      description: 'Old 4-pin cpu-8086 project',
      assemblySource: 'NOP\nHLT',
      circuit: {
        schemaVersion: 1,
        ppiConfig: { portA: 0, portB: 2, portC: 4, control: 6 },
        components: [
          {
            id: 'cpu-1',
            type: 'cpu-8086',
            label: 'CPU1',
            position: { x: 40, y: 80 },
            rotation: 0,
            properties: {
              cpuConfig: {
                assemblySource: 'NOP\nHLT',
                ioMap: { portA: 0, portB: 2, portC: 4, control: 6 },
              },
            },
          },
          {
            id: 'ppi-1',
            type: 'ppi-8255',
            label: 'PPI1',
            position: { x: 280, y: 80 },
            rotation: 0,
            properties: {},
          },
        ],
        wires: [
          {
            id: 'w-old-bus',
            fromComponentId: 'cpu-1',
            fromPinId: 'IO_BUS',
            toComponentId: 'ppi-1',
            toPinId: 'BUS',
          },
        ],
      },
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const migrated = validateAndMigrateProjectJson(JSON.stringify(legacyProject));
    expect(migrated.ok).toBe(true);
    expect(migrated.project?.circuit.wires).toHaveLength(0);
    expect(
      migrated.project?.circuit.components.find((c) => c.id === 'cpu-1')?.properties.cpuConfig
        ?.targetPpiId
    ).toBe('ppi-1');

    // Every starter template must validate cleanly and have zero blocking electrical errors
    for (const tpl of STARTER_TEMPLATES) {
      const proj = tpl.build(`test-${tpl.id}`);
      const validated = validateAndMigrateProjectJson(JSON.stringify(proj));
      expect(validated.ok).toBe(true);
      const diags = validateCircuitElectrical(proj.circuit);
      expect(diags.filter((d) => d.severity === 'error')).toHaveLength(0);
    }
  });
});
