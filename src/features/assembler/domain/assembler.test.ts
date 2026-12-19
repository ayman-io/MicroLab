import { describe, expect, it } from 'vitest';
import { assemble8086, clearAssemblerCache } from './assembler';

describe('8086 Assembler', () => {
  it('encodes trusted Intel 8086 machine-code test vectors', () => {
    clearAssemblerCache();
    const res = assemble8086(`
      mov al, 80h
      out 06h, al
      mov al, 01h
      out 00h, al
      hlt
    `);
    expect(res.success).toBe(true);
    expect(Array.from(res.bytes)).toEqual([
      0xb0, 0x80, // MOV AL, 80H
      0xe6, 0x06, // OUT 06H, AL
      0xb0, 0x01, // MOV AL, 01H
      0xe6, 0x00, // OUT 00H, AL
      0xf4, // HLT
    ]);
    expect(res.sourceMap).toHaveLength(5);
    expect(res.sourceMap[0].address).toBe(0);
    expect(res.sourceMap[4].address).toBe(8);
  });

  it('caches identical source assemblies', () => {
    clearAssemblerCache();
    const src = 'NOP\nHLT';
    const first = assemble8086(src);
    const second = assemble8086(src);
    expect(first.cacheHit).toBe(false);
    expect(second.cacheHit).toBe(true);
  });

  it('supports binary, hex, decimal, and char literals plus DB/DW', () => {
    const res = assemble8086(`
      ORG 0000H
      MOV AL, 0101B
      MOV BL, 0x0F
      MOV CL, 10
      DB 0AAH, 055H
      DW 1234H
    `);
    expect(res.success).toBe(true);
    expect(Array.from(res.bytes)).toEqual([
      0xb0, 0x05,
      0xb3, 0x0f,
      0xb1, 0x0a,
      0xaa, 0x55,
      0x34, 0x12,
    ]);
  });

  it('reports actionable diagnostics for duplicate labels and undefined targets', () => {
    const dup = assemble8086('START:\nNOP\nSTART:\nHLT');
    expect(dup.success).toBe(false);
    expect(dup.diagnostics[0].message).toContain('Duplicate label');

    const undef = assemble8086('JMP MISSING_LABEL');
    expect(undef.success).toBe(false);
    expect(undef.diagnostics[0].message).toContain('Undefined label');
  });
});
