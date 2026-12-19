import { describe, expect, it } from 'vitest';
import {
  HistoryStack,
  addComponent,
  addWire,
  createEmptyCircuit,
  removeComponent,
  rotateComponent,
  updateComponent,
} from '@/features/circuit-designer/domain/operations';
import type { CircuitDocument } from '@/features/circuit-designer/domain/types';
import { DigitalCircuitSimulator } from './simulator';

describe('Circuit Designer & Digital Simulator', () => {
  it('validates invalid wires and supports undo/redo history', () => {
    let doc = createEmptyCircuit();
    const history = new HistoryStack<CircuitDocument>(10);

    const sw1 = addComponent(doc, 'switch', 0, 0, 'SW1', 'sw1');
    doc = sw1.doc;
    const sw2 = addComponent(doc, 'switch', 0, 80, 'SW2', 'sw2');
    doc = sw2.doc;
    const led = addComponent(doc, 'led', 160, 0, 'LED1', 'led1');
    doc = led.doc;

    // Cannot connect two outputs
    const invalid = addWire(doc, 'sw1', 'out', 'sw2', 'out');
    expect(invalid.error).toBeTruthy();

    history.push(doc);
    const valid = addWire(doc, 'sw1', 'out', 'led1', 'in', 'w1');
    expect(valid.error).toBeUndefined();
    doc = valid.doc;
    expect(doc.wires).toHaveLength(1);

    // Undo restores previous state
    const undone = history.undo(doc);
    expect(undone?.wires).toHaveLength(0);
    const redone = history.redo(undone!);
    expect(redone?.wires).toHaveLength(1);

    // Rotate & remove cascading wires
    doc = rotateComponent(doc, 'led1');
    expect(doc.components.find((c) => c.id === 'led1')?.rotation).toBe(90);
    doc = removeComponent(doc, 'sw1');
    expect(doc.wires).toHaveLength(0);
  });

  it('evaluates gate truth tables and drives LEDs deterministically', () => {
    let doc = createEmptyCircuit();
    doc = addComponent(doc, 'switch', 0, 0, 'A', 'a').doc;
    doc = addComponent(doc, 'switch', 0, 60, 'B', 'b').doc;
    doc = addComponent(doc, 'gate-and', 120, 20, 'AND', 'and').doc;
    doc = addComponent(doc, 'gate-xor', 120, 100, 'XOR', 'xor').doc;
    doc = addComponent(doc, 'led', 260, 20, 'L_AND', 'l1').doc;
    doc = addComponent(doc, 'led', 260, 100, 'L_XOR', 'l2').doc;

    doc = addWire(doc, 'a', 'out', 'and', 'a').doc;
    doc = addWire(doc, 'b', 'out', 'and', 'b').doc;
    doc = addWire(doc, 'a', 'out', 'xor', 'a').doc;
    doc = addWire(doc, 'b', 'out', 'xor', 'b').doc;
    doc = addWire(doc, 'and', 'out', 'l1', 'in').doc;
    doc = addWire(doc, 'xor', 'out', 'l2', 'in').doc;

    const sim = new DigitalCircuitSimulator();

    // A=1, B=0 -> AND=0, XOR=1
    doc = updateComponent(doc, 'a', { properties: { active: true } });
    doc = updateComponent(doc, 'b', { properties: { active: false } });
    let snap = sim.evaluate(doc);
    expect(snap.leds.l1.lit).toBe(false);
    expect(snap.leds.l2.lit).toBe(true);

    // A=1, B=1 -> AND=1, XOR=0
    doc = updateComponent(doc, 'b', { properties: { active: true } });
    snap = sim.evaluate(doc);
    expect(snap.leds.l1.lit).toBe(true);
    expect(snap.leds.l2.lit).toBe(false);
  });

  it('decodes 7-segment display inputs', () => {
    let doc = createEmptyCircuit();
    doc = addComponent(doc, 'vcc', 0, 0, 'VCC', 'vcc').doc;
    doc = addComponent(doc, 'seven-seg', 120, 0, 'SEG', 'seg').doc;
    doc = addWire(doc, 'vcc', 'out', 'seg', 'a').doc;
    doc = addWire(doc, 'vcc', 'out', 'seg', 'b').doc;

    const snap = new DigitalCircuitSimulator().evaluate(doc);
    expect(snap.sevenSegs.seg.segments.a).toBe(true);
    expect(snap.sevenSegs.seg.segments.b).toBe(true);
    expect(snap.sevenSegs.seg.segments.c).toBe(false);
  });
});
