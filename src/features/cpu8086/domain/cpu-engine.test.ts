import { describe, expect, it } from 'vitest';
import { assemble8086 } from '@/features/assembler/domain/assembler';
import { Cpu8086Engine } from './cpu-engine';
import { toPhysicalAddress } from './memory';

describe('Intel 8086 CPU Engine', () => {
  it('calculates 20-bit real-mode physical addresses with 1 MB wrap', () => {
    expect(toPhysicalAddress(0x1000, 0x001a)).toBe(0x1001a);
    expect(toPhysicalAddress(0xffff, 0x0010)).toBe(0x00000);
  });

  it('maintains 8-bit register aliases synced with 16-bit registers', () => {
    const cpu = new Cpu8086Engine();
    cpu.setReg16('AX', 0x1234);
    expect(cpu.getReg8('AH')).toBe(0x12);
    expect(cpu.getReg8('AL')).toBe(0x34);
    cpu.setReg8('AL', 0xab);
    expect(cpu.getReg16('AX')).toBe(0x12ab);
    cpu.setReg8('AH', 0xcd);
    expect(cpu.getReg16('AX')).toBe(0xcdab);
  });

  it('passes acceptance vector: MOV AL, 0FFH / ADD AL, 01H', () => {
    const asm = assemble8086('MOV AL, 0FFH\nADD AL, 01H\nHLT');
    expect(asm.success).toBe(true);
    const cpu = new Cpu8086Engine();
    cpu.loadProgram(asm.bytes, 0x1000, 0);
    cpu.run(10);
    const snap = cpu.getSnapshot();
    expect(snap.registers.AX & 0xff).toBe(0x00);
    expect(snap.flags.CF).toBe(true);
    expect(snap.flags.ZF).toBe(true);
    expect(snap.flags.PF).toBe(true);
    expect(snap.flags.AF).toBe(true);
    expect(snap.flags.SF).toBe(false);
    expect(snap.flags.OF).toBe(false);
    expect(snap.halted).toBe(true);
  });

  it('preserves CF on INC and DEC', () => {
    const asm = assemble8086('STC\nINC CX\nDEC CX\nHLT');
    const cpu = new Cpu8086Engine();
    cpu.loadProgram(asm.bytes);
    cpu.run(10);
    expect(cpu.getSnapshot().flags.CF).toBe(true);
  });

  it('supports little-endian memory and PUSH/POP stack semantics', () => {
    const asm = assemble8086(`
      MOV BX, 1234H
      PUSH BX
      POP DX
      MOV SI, 0010H
      MOV [SI], BX
      HLT
    `);
    const cpu = new Cpu8086Engine();
    cpu.loadProgram(asm.bytes);
    cpu.run(20);
    const snap = cpu.getSnapshot();
    expect(snap.registers.DX).toBe(0x1234);
    expect(snap.registers.SP).toBe(0xfffe);
    const phys = toPhysicalAddress(snap.registers.DS, 0x0010);
    expect(cpu.memory.readByte(phys)).toBe(0x34);
    expect(cpu.memory.readByte(phys + 1)).toBe(0x12);
  });

  it('executes LOOP, CALL, and RET accurately', () => {
    const asm = assemble8086(`
      MOV AX, 0000H
      MOV CX, 0005H
      SUM:
      CALL ADD_ONE
      LOOP SUM
      HLT
      ADD_ONE:
      ADD AX, CX
      RET
    `);
    expect(asm.success).toBe(true);
    const cpu = new Cpu8086Engine();
    cpu.loadProgram(asm.bytes);
    cpu.run(100);
    expect(cpu.getSnapshot().registers.AX).toBe(15);
    expect(cpu.getSnapshot().registers.CX).toBe(0);
    expect(cpu.getSnapshot().halted).toBe(true);
  });

  it('reports explicit fault on unsupported opcode', () => {
    const cpu = new Cpu8086Engine();
    cpu.loadProgram([0x0f]); // Invalid/unsupported 8086 opcode
    const evt = cpu.step();
    expect(evt?.fault).toContain('Unsupported opcode');
    expect(cpu.getSnapshot().fault).toBeTruthy();
  });

  it('faults on division by zero', () => {
    const asm = assemble8086('MOV AX, 10\nMOV BL, 0\nDIV BL');
    const cpu = new Cpu8086Engine();
    cpu.loadProgram(asm.bytes);
    cpu.run(10);
    expect(cpu.getSnapshot().fault).toBe('Division by zero');
  });
});
