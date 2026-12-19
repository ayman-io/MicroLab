import { describe, expect, it } from 'vitest';
import { offlineEducationalAssistant } from '@/features/ai-assistant/domain/assistant';
import {
  addComponent,
  addWire,
  createEmptyCircuit,
} from '@/features/circuit-designer/domain/operations';
import { SimulationCoordinator } from './coordinator';
import {
  PROJECT_SCHEMA_VERSION,
  validateAndMigrateProjectJson,
  type ProjectDocument,
} from '@/shared/infrastructure/storage/project-schema';
import { STARTER_TEMPLATES } from '@/shared/infrastructure/storage/templates';

function buildLegacyLedPatternProject(id: string): ProjectDocument {
  let doc = createEmptyCircuit();
  doc = addComponent(doc, 'ppi-8255', 120, 80, 'PPI1', 'ppi-1').doc;
  doc = addComponent(doc, 'led', 360, 40, 'D0', 'led-0').doc;
  doc = addComponent(doc, 'led', 360, 100, 'D1', 'led-1').doc;
  doc = addComponent(doc, 'led', 360, 160, 'D2', 'led-2').doc;
  doc = addComponent(doc, 'led', 360, 220, 'D3', 'led-3').doc;
  doc = addWire(doc, 'ppi-1', 'PA0', 'led-0', 'in').doc;
  doc = addWire(doc, 'ppi-1', 'PA1', 'led-1', 'in').doc;
  doc = addWire(doc, 'ppi-1', 'PA2', 'led-2', 'in').doc;
  doc = addWire(doc, 'ppi-1', 'PA3', 'led-3', 'in').doc;
  const assemblySource = 'ORG 0000H\nMOV AL, 80H\nOUT 06H, AL\nMOV AL, 05H\nOUT 00H, AL\nHLT\n';
  const now = new Date().toISOString();
  return {
    schemaVersion: PROJECT_SCHEMA_VERSION,
    id,
    name: 'Legacy 8255 LED Pattern',
    category: 'combined',
    description: 'Legacy saved 8255 fixture for backward-compatibility testing.',
    assemblySource,
    circuit: doc,
    createdAt: now,
    updatedAt: now,
  };
}

function buildLegacySwitchMirrorProject(id: string): ProjectDocument {
  let doc = createEmptyCircuit();
  doc = addComponent(doc, 'switch', 40, 80, 'SW0', 'sw-0').doc;
  doc = addComponent(doc, 'switch', 40, 150, 'SW1', 'sw-1').doc;
  doc = addComponent(doc, 'ppi-8255', 220, 80, 'PPI1', 'ppi-1').doc;
  doc = addComponent(doc, 'led', 440, 80, 'D0', 'led-0').doc;
  doc = addComponent(doc, 'led', 440, 150, 'D1', 'led-1').doc;
  doc = {
    ...doc,
    components: doc.components.map((c) =>
      c.id === 'sw-0' ? { ...c, properties: { ...c.properties, active: true } } : c
    ),
  };
  doc = addWire(doc, 'sw-0', 'out', 'ppi-1', 'PB0').doc;
  doc = addWire(doc, 'sw-1', 'out', 'ppi-1', 'PB1').doc;
  doc = addWire(doc, 'ppi-1', 'PA0', 'led-0', 'in').doc;
  doc = addWire(doc, 'ppi-1', 'PA1', 'led-1', 'in').doc;
  const assemblySource =
    'ORG 0000H\nMOV AL, 82H\nOUT 06H, AL\nIN AL, 02H\nOUT 00H, AL\nHLT\n';
  const now = new Date().toISOString();
  return {
    schemaVersion: PROJECT_SCHEMA_VERSION,
    id,
    name: 'Legacy 8255 Switch Mirror',
    category: 'combined',
    description: 'Legacy saved 8255 fixture for backward-compatibility testing.',
    assemblySource,
    circuit: doc,
    createdAt: now,
    updatedAt: now,
  };
}

describe('8086 ↔ 8255 PPI ↔ Circuit Integration', () => {
  it('drives LEDs from CPU OUT instructions via 8255 Mode 0', () => {
    const project = buildLegacyLedPatternProject('test-led');
    const coord = new SimulationCoordinator(project.circuit);
    const res = coord.assembleAndLoad(project.assemblySource);
    expect(res.success).toBe(true);

    coord.runCpuBatch(20);
    const state = coord.getState();
    expect(state.ppi.portADir).toBe('output');
    expect(state.ppi.portAOut).toBe(0x05);
    expect(state.circuit.leds['led-0'].lit).toBe(true);
    expect(state.circuit.leds['led-1'].lit).toBe(false);
    expect(state.circuit.leds['led-2'].lit).toBe(true);
    expect(state.circuit.leds['led-3'].lit).toBe(false);
    expect(state.busEvents.some((e) => e.operation === 'IOW')).toBe(true);
  });

  it('samples circuit switches into CPU IN AL, 02H and mirrors to Port A LEDs', () => {
    const project = buildLegacySwitchMirrorProject('test-mirror');
    const coord = new SimulationCoordinator(project.circuit);
    coord.assembleAndLoad(project.assemblySource);
    coord.runCpuBatch(20);
    const state = coord.getState();
    // SW0=true, SW1=false -> Port B = 01H -> Port A = 01H
    expect(state.cpu.registers.AX & 0xff).toBe(0x01);
    expect(state.circuit.leds['led-0'].lit).toBe(true);
    expect(state.circuit.leds['led-1'].lit).toBe(false);
  });

  it('validates imported project JSON and rejects corrupted/unsupported schemas', () => {
    const project = STARTER_TEMPLATES[0].build('valid-id');
    const valid = validateAndMigrateProjectJson(JSON.stringify(project));
    expect(valid.ok).toBe(true);

    const badVersion = validateAndMigrateProjectJson(
      JSON.stringify({ ...project, schemaVersion: 99 })
    );
    expect(badVersion.ok).toBe(false);

    const badJson = validateAndMigrateProjectJson('{broken');
    expect(badJson.ok).toBe(false);
  });

  it('grounds offline educational assistant replies in real simulator state', () => {
    const project = buildLegacyLedPatternProject('assistant-test');
    const coord = new SimulationCoordinator(project.circuit);
    coord.assembleAndLoad(project.assemblySource);
    coord.runCpuBatch(10);
    const st = coord.getState();
    const reply = offlineEducationalAssistant.ask('Explain 8255 PPI state', {
      assemblySource: project.assemblySource,
      cpu: st.cpu,
      ppi: st.ppi,
      assembled: st.assembled,
    });
    expect(reply.facts.some((f) => f.includes('OUT=05H'))).toBe(true);
    expect(reply.suggestedCode?.verified).toBe(true);
  });
});
