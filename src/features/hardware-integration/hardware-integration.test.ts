import { describe, expect, it } from 'vitest';
import {
  addComponent,
  addWire,
  createEmptyCircuit,
  updateComponent,
} from '@/features/circuit-designer/domain/operations';
import {
  ensureUnifiedCpuComponent,
  HardwareIntegrationService,
} from './application/hardware-integration-service';
import { validateAndMigrateProjectJson } from '@/shared/infrastructure/storage/project-schema';
import { STARTER_TEMPLATES } from '@/shared/infrastructure/storage/templates';

function linkCpuToPpi(
  doc: ReturnType<typeof createEmptyCircuit>,
  cpuId: string,
  ppiId: string
) {
  const cpu = doc.components.find((c) => c.id === cpuId)!;
  return updateComponent(doc, cpuId, {
    properties: {
      ...cpu.properties,
      cpuConfig: {
        ...cpu.properties.cpuConfig!,
        targetPpiId: ppiId,
      },
    },
  });
}

describe('HardwareIntegrationService (Unified DIP-40 CPU + 8255 PPI + Circuit)', () => {
  it('runs the full flow: add 8086 -> link PPI -> wire LED -> assemble -> load -> OUT Port A -> LED lit', () => {
    let doc = createEmptyCircuit();
    const cpuAdd = addComponent(doc, 'cpu-8086', 40, 40);
    doc = cpuAdd.doc;
    const ppiAdd = addComponent(doc, 'ppi-8255', 320, 120);
    doc = ppiAdd.doc;
    const led0Add = addComponent(doc, 'led', 560, 120);
    doc = led0Add.doc;
    const led1Add = addComponent(doc, 'led', 560, 180);
    doc = led1Add.doc;

    doc = linkCpuToPpi(doc, cpuAdd.component.id, ppiAdd.component.id);

    const pa0Wire = addWire(doc, ppiAdd.component.id, 'PA0', led0Add.component.id, 'in');
    expect(pa0Wire.error).toBeUndefined();
    doc = pa0Wire.doc;

    const pa1Wire = addWire(doc, ppiAdd.component.id, 'PA1', led1Add.component.id, 'in');
    expect(pa1Wire.error).toBeUndefined();
    doc = pa1Wire.doc;

    const service = new HardwareIntegrationService(doc);
    const program = `
      MOV AL, 80H
      OUT 06H, AL
      MOV AL, 01H
      OUT 00H, AL
      HLT
    `;

    const assembled = service.assembleCpu(cpuAdd.component.id, program);
    expect(assembled?.success).toBe(true);

    const loaded = service.loadProgramIntoCpu(cpuAdd.component.id);
    expect(loaded).toBe(true);

    service.runCpuBatch(cpuAdd.component.id, 20);
    const snap = service.getSnapshot();

    const ppiSnap = snap.ppis[ppiAdd.component.id];
    expect(ppiSnap.controlWord).toBe(0x80);
    expect(ppiSnap.portADir).toBe('output');
    expect(ppiSnap.portAOut).toBe(0x01);

    const pa0WireId = doc.wires.find((w) => w.fromPinId === 'PA0')!.id;
    const pa1WireId = doc.wires.find((w) => w.fromPinId === 'PA1')!.id;
    expect(snap.circuit.wireValues[pa0WireId]).toBe('HIGH');
    expect(snap.circuit.wireValues[pa1WireId]).toBe('LOW');

    expect(snap.circuit.leds[led0Add.component.id]?.lit).toBe(true);
    expect(snap.circuit.leds[led1Add.component.id]?.lit).toBe(false);

    const cpuSnap = snap.cpus[cpuAdd.component.id];
    expect(cpuSnap.executionStatus).toBe('halted');
    expect(cpuSnap.programStatus).toBe('loaded');

    const outPortAEvent = snap.ioEvents.find(
      (e) => e.operation === 'OUT' && e.port === 0x00 && e.value === 0x01
    );
    expect(outPortAEvent).toBeDefined();
    expect(outPortAEvent?.ppiId).toBe(ppiAdd.component.id);
    expect(outPortAEvent?.target).toBe('Port A');
  });

  it('isolates multiple independent Intel 8086 DIP-40 instances and their PPIs', () => {
    let doc = createEmptyCircuit();
    const cpu1 = addComponent(doc, 'cpu-8086', 40, 40);
    doc = cpu1.doc;
    const ppi1 = addComponent(doc, 'ppi-8255', 300, 60);
    doc = ppi1.doc;
    const led1 = addComponent(doc, 'led', 520, 60);
    doc = led1.doc;

    const cpu2 = addComponent(doc, 'cpu-8086', 40, 560);
    doc = cpu2.doc;
    const ppi2 = addComponent(doc, 'ppi-8255', 300, 560);
    doc = ppi2.doc;
    const led2 = addComponent(doc, 'led', 520, 560);
    doc = led2.doc;

    doc = linkCpuToPpi(doc, cpu1.component.id, ppi1.component.id);
    doc = addWire(doc, ppi1.component.id, 'PA0', led1.component.id, 'in').doc;

    doc = linkCpuToPpi(doc, cpu2.component.id, ppi2.component.id);
    doc = addWire(doc, ppi2.component.id, 'PA0', led2.component.id, 'in').doc;

    const service = new HardwareIntegrationService(doc);
    service.assembleAndLoadCpu(
      cpu1.component.id,
      'MOV BX, 1111H\nMOV AL, 80H\nOUT 06H, AL\nMOV AL, 01H\nOUT 00H, AL\nHLT'
    );
    service.assembleAndLoadCpu(
      cpu2.component.id,
      'MOV BX, 2222H\nMOV AL, 80H\nOUT 06H, AL\nMOV AL, 00H\nOUT 00H, AL\nHLT'
    );

    service.runCpuBatch(cpu1.component.id, 20);
    service.runCpuBatch(cpu2.component.id, 20);

    const snap = service.getSnapshot();
    expect(snap.cpus[cpu1.component.id].cpu.registers.BX).toBe(0x1111);
    expect(snap.cpus[cpu2.component.id].cpu.registers.BX).toBe(0x2222);
    expect(snap.ppis[ppi1.component.id].portAOut).toBe(0x01);
    expect(snap.ppis[ppi2.component.id].portAOut).toBe(0x00);
    expect(snap.circuit.leds[led1.component.id]?.lit).toBe(true);
    expect(snap.circuit.leds[led2.component.id]?.lit).toBe(false);
  });

  it('supports custom per-CPU I/O port mappings', () => {
    let doc = createEmptyCircuit();
    const cpu = addComponent(doc, 'cpu-8086', 40, 40);
    doc = cpu.doc;
    const ppi = addComponent(doc, 'ppi-8255', 300, 60);
    doc = ppi.doc;
    const led = addComponent(doc, 'led', 520, 60);
    doc = led.doc;

    doc = linkCpuToPpi(doc, cpu.component.id, ppi.component.id);
    doc = addWire(doc, ppi.component.id, 'PA0', led.component.id, 'in').doc;

    const service = new HardwareIntegrationService(doc);
    service.updateCpuIoMap(cpu.component.id, {
      portA: 0x10,
      portB: 0x12,
      portC: 0x14,
      control: 0x16,
    });
    service.assembleAndLoadCpu(
      cpu.component.id,
      'MOV AL, 80H\nOUT 16H, AL\nMOV AL, 01H\nOUT 10H, AL\nHLT'
    );
    service.runCpuBatch(cpu.component.id, 20);

    const snap = service.getSnapshot();
    expect(snap.ppis[ppi.component.id].portAOut).toBe(0x01);
    expect(snap.circuit.leds[led.component.id]?.lit).toBe(true);
  });

  it('resets CPU and connected PPI cleanly and supports program replacement', () => {
    let doc = createEmptyCircuit();
    const cpu = addComponent(doc, 'cpu-8086', 40, 40);
    doc = cpu.doc;
    const ppi = addComponent(doc, 'ppi-8255', 300, 60);
    doc = ppi.doc;
    const led = addComponent(doc, 'led', 520, 60);
    doc = led.doc;

    doc = linkCpuToPpi(doc, cpu.component.id, ppi.component.id);
    doc = addWire(doc, ppi.component.id, 'PA0', led.component.id, 'in').doc;

    const service = new HardwareIntegrationService(doc);
    service.assembleAndLoadCpu(
      cpu.component.id,
      'MOV AL, 80H\nOUT 06H, AL\nMOV AL, 01H\nOUT 00H, AL\nHLT'
    );
    service.runCpuBatch(cpu.component.id, 20);
    expect(service.getSnapshot().circuit.leds[led.component.id]?.lit).toBe(true);

    service.resetCpu(cpu.component.id);
    const afterReset = service.getSnapshot();
    expect(afterReset.cpus[cpu.component.id].cpu.registers.IP).toBe(0);
    expect(afterReset.cpus[cpu.component.id].executionStatus).toBe('ready');
    expect(afterReset.ppis[ppi.component.id].portAOut).toBe(0);

    service.assembleAndLoadCpu(
      cpu.component.id,
      'MOV AL, 80H\nOUT 06H, AL\nMOV AL, 00H\nOUT 00H, AL\nHLT'
    );
    service.runCpuBatch(cpu.component.id, 20);
    expect(service.getSnapshot().ppis[ppi.component.id].portAOut).toBe(0x00);
    expect(service.getSnapshot().circuit.leds[led.component.id]?.lit).toBe(false);
  });

  it('rejects invalid bus-to-logic wire connections on peripheral BUS pins', () => {
    let doc = createEmptyCircuit();
    const ppi = addComponent(doc, 'ppi-8255', 40, 80);
    doc = ppi.doc;
    const led = addComponent(doc, 'led', 280, 80);
    doc = led.doc;

    const invalid = addWire(doc, ppi.component.id, 'BUS', led.component.id, 'in');
    expect(invalid.error).toBeTruthy();
    expect(invalid.doc.wires).toHaveLength(0);
  });

  it('logs warnings for disconnected IN/OUT operations without throwing', () => {
    let doc = createEmptyCircuit();
    const cpu = addComponent(doc, 'cpu-8086', 40, 40);
    doc = cpu.doc;

    const service = new HardwareIntegrationService(doc);
    service.assembleAndLoadCpu(cpu.component.id, 'OUT 00H, AL\nIN AL, 02H\nHLT');
    service.runCpuBatch(cpu.component.id, 10);

    const snap = service.getSnapshot();
    expect(snap.cpus[cpu.component.id].executionStatus).toBe('halted');
    expect(snap.cpus[cpu.component.id].cpu.registers.AX & 0xff).toBe(0xff);
    expect(snap.ioEvents.some((e) => e.target === 'Unmapped')).toBe(true);
    expect(snap.logs.some((l) => l.level === 'warning' && l.source === 'bus')).toBe(true);
  });

  it('migrates legacy projects via targetPpiId and validates DIP-40 starter templates with Zod', () => {
    const legacy = createEmptyCircuit();
    const ppi = addComponent(legacy, 'ppi-8255', 80, 60);
    const migrated = ensureUnifiedCpuComponent(ppi.doc, 'MOV AL, 80H\nOUT 06H, AL\nHLT');
    const cpuComp = migrated.components.find((c) => c.type === 'cpu-8086');
    expect(cpuComp).toBeDefined();
    expect(cpuComp?.properties.cpuConfig?.targetPpiId).toBe(ppi.component.id);
    expect(cpuComp?.properties.cpuConfig?.operatingMode).toBe('minimum');

    for (const tpl of STARTER_TEMPLATES) {
      const proj = tpl.build(`test-${tpl.id}`);
      const validated = validateAndMigrateProjectJson(JSON.stringify(proj));
      expect(validated.ok).toBe(true);
    }
  });
});
