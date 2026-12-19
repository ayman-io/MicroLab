export interface CompatibilityItem {
  category: string;
  items: string[];
  notes?: string;
}

export const DOS_COMPATIBILITY_REPORT: {
  supported: CompatibilityItem[];
  unsupported: CompatibilityItem[];
} = {
  supported: [
    {
      category: 'MASM / Emu8086 Directives',
      items: [
        '.model small',
        '.stack',
        '.data',
        '.code',
        'proc / endp',
        'end [entry]',
        'equ',
        'db / dw',
        'dup(...)',
        'offset',
        'byte ptr / word ptr',
        '@data',
        'macro / endm / local',
      ],
    },
    {
      category: 'Addressing Modes',
      items: [
        'sym[bx] / sym[si] / sym[di] / sym[bp]',
        '[bx+si+disp]',
        'sym+offset',
        'direct [imm16]',
        'ES: / CS: / SS: / DS: overrides',
      ],
    },
    {
      category: '8086 Instructions',
      items: [
        'MOV (reg/mem/imm/seg/moffs)',
        'LEA',
        'PUSH / POP / PUSHF / POPF',
        'CALL / RET / RET imm16',
        'JMP / Jcc / JCXZ / LOOP / LOOPE / LOOPNE',
        'ADD / ADC / SUB / SBB / CMP / INC / DEC / NEG',
        'AND / OR / XOR / NOT / TEST',
        'MUL / IMUL / DIV / IDIV / CBW / CWD',
        'SHL / SAL / SHR / SAR / ROL / ROR (1 or CL)',
        'CLC / STC / CMC / CLI / STI / CLD / STD',
        'REP / REPE / REPNE',
        'MOVSB / MOVSW / STOSB / STOSW / LODSB / LODSW / CMPSB / CMPSW / SCASB / SCASW',
        'INT / IRET',
        'IN / OUT / XCHG / LAHF / SAHF / NOP / HLT',
      ],
    },
    {
      category: 'DOS Services (INT 21h)',
      items: [
        'AH=01h (read char with echo)',
        'AH=02h (write char)',
        'AH=06h (direct console I/O)',
        'AH=07h / 08h (read char without echo)',
        'AH=09h (display $-terminated string)',
        'AH=0Ah (buffered keyboard input)',
        'AH=2Ah (get system date)',
        'AH=2Ch (get system time)',
        'AH=4Ch (terminate process with exit code)',
      ],
    },
    {
      category: 'BIOS Services (INT 10h)',
      items: [
        'AH=00h AL=03h (80×25 text mode clear)',
        'AH=02h (set cursor position)',
        'AH=03h (get cursor position)',
        'AH=06h (scroll/clear window)',
        'AH=0Eh (teletype output)',
      ],
    },
  ],
  unsupported: [
    {
      category: 'Not Yet Implemented',
      items: [
        'DOS file I/O (INT 21h AH=3Ch–42h)',
        'Graphics video modes (mode 13h, VGA)',
        'Far calls / multi-segment large memory model',
        'Cycle-accurate bus timing & hardware IRQ PIC',
        'Floating-point 8087 coprocessor instructions',
      ],
      notes:
        'Unsupported DOS/BIOS interrupt functions report an explicit runtime error rather than silently succeeding.',
    },
  ],
};
