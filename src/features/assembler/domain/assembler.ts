import { assembleMasmSmall, isMasmSmallModelSource } from './masm-assembler';
import type {
  AssembleResult,
  AssemblerDiagnostic,
  SourceMapEntry,
} from './types';

export const ASSEMBLER_VERSION = '2.0.0';
const MAX_CACHE_ENTRIES = 24;

const REG16_CODE: Record<string, number> = {
  AX: 0,
  CX: 1,
  DX: 2,
  BX: 3,
  SP: 4,
  BP: 5,
  SI: 6,
  DI: 7,
};

const REG8_CODE: Record<string, number> = {
  AL: 0,
  CL: 1,
  DL: 2,
  BL: 3,
  AH: 4,
  CH: 5,
  DH: 6,
  BH: 7,
};

const SEG_CODE: Record<string, number> = {
  ES: 0,
  CS: 1,
  SS: 2,
  DS: 3,
};

const ALU_INDEX: Record<string, number> = {
  ADD: 0,
  OR: 1,
  ADC: 2,
  SBB: 3,
  AND: 4,
  SUB: 5,
  XOR: 6,
  CMP: 7,
};

const JCC_OPCODE: Record<string, number> = {
  JO: 0x70,
  JNO: 0x71,
  JB: 0x72,
  JC: 0x72,
  JNAE: 0x72,
  JAE: 0x73,
  JNC: 0x73,
  JNB: 0x73,
  JE: 0x74,
  JZ: 0x74,
  JNE: 0x75,
  JNZ: 0x75,
  JBE: 0x76,
  JNA: 0x76,
  JA: 0x77,
  JNBE: 0x77,
  JS: 0x78,
  JNS: 0x79,
  JP: 0x7a,
  JPE: 0x7a,
  JNP: 0x7b,
  JPO: 0x7b,
  JL: 0x7c,
  JNGE: 0x7c,
  JGE: 0x7d,
  JNL: 0x7d,
  JLE: 0x7e,
  JNG: 0x7e,
  JG: 0x7f,
  JNLE: 0x7f,
};

const SHIFT_EXT: Record<string, number> = {
  ROL: 0,
  ROR: 1,
  SHL: 4,
  SAL: 4,
  SHR: 5,
  SAR: 7,
};

const SIMPLE_OPCODES: Record<string, number> = {
  NOP: 0x90,
  HLT: 0xf4,
  RET: 0xc3,
  CLC: 0xf8,
  STC: 0xf9,
  CMC: 0xf5,
  CLI: 0xfa,
  STI: 0xfb,
  CLD: 0xfc,
  STD: 0xfd,
};

type ParsedOperand =
  | { kind: 'reg8'; name: string; code: number }
  | { kind: 'reg16'; name: string; code: number }
  | { kind: 'seg'; name: string; code: number }
  | { kind: 'imm'; value: number }
  | { kind: 'label'; name: string }
  | { kind: 'mem'; mod: number; rm: number; dispBytes: number[] };

interface ParsedLine {
  lineNumber: number;
  raw: string;
  label?: string;
  mnemonic?: string;
  operands: string[];
}

function stripComment(line: string): string {
  let inSingle = false;
  let inDouble = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === "'" && !inDouble) inSingle = !inSingle;
    else if (ch === '"' && !inSingle) inDouble = !inDouble;
    else if (ch === ';' && !inSingle && !inDouble) {
      return line.slice(0, i);
    }
  }
  return line;
}

function splitOperands(rest: string): string[] {
  const result: string[] = [];
  let current = '';
  let inSingle = false;
  let inDouble = false;
  for (let i = 0; i < rest.length; i++) {
    const ch = rest[i];
    if (ch === "'" && !inDouble) inSingle = !inSingle;
    else if (ch === '"' && !inSingle) inDouble = !inDouble;
    if (ch === ',' && !inSingle && !inDouble) {
      const trimmed = current.trim();
      if (trimmed) result.push(trimmed);
      current = '';
    } else {
      current += ch;
    }
  }
  const tail = current.trim();
  if (tail) result.push(tail);
  return result;
}

function parseNumberLiteral(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;

  // Character literal e.g. 'A'
  if (s.length === 3 && s.startsWith("'") && s.endsWith("'")) {
    return s.charCodeAt(1);
  }

  let sign = 1;
  let body = s;
  if (body.startsWith('-')) {
    sign = -1;
    body = body.slice(1);
  } else if (body.startsWith('+')) {
    body = body.slice(1);
  }

  const upper = body.toUpperCase();
  let value: number;
  if (/^0X[0-9A-F]+$/.test(upper)) {
    value = parseInt(upper.slice(2), 16);
  } else if (/^[0-9][0-9A-F]*H$/.test(upper)) {
    value = parseInt(upper.slice(0, -1), 16);
  } else if (/^0B[01]+$/.test(upper)) {
    value = parseInt(upper.slice(2), 2);
  } else if (/^[01]+B$/.test(upper)) {
    value = parseInt(upper.slice(0, -1), 2);
  } else if (/^[0-9]+D?$/.test(upper)) {
    value = parseInt(upper.replace(/D$/, ''), 10);
  } else {
    return null;
  }

  if (!Number.isFinite(value)) return null;
  return sign * value;
}

function encodeWordLE(value: number): number[] {
  return [value & 0xff, (value >> 8) & 0xff];
}

function encodeModRm(mod: number, reg: number, rm: number): number {
  return ((mod & 3) << 6) | ((reg & 7) << 3) | (rm & 7);
}

function parseMemoryOperand(expr: string): { mod: number; rm: number; dispBytes: number[] } | null {
  const inner = expr.slice(1, -1).trim().toUpperCase().replace(/\s+/g, '');
  if (!inner) return null;

  // Direct address [1234H] or [0010]
  const direct = parseNumberLiteral(inner);
  if (direct !== null) {
    return { mod: 0, rm: 6, dispBytes: encodeWordLE(direct & 0xffff) };
  }

  // Split by + or - keeping signs
  const tokens = inner.match(/[+-]?[^+-]+/g);
  if (!tokens) return null;

  const regs: string[] = [];
  let disp = 0;
  for (const tok of tokens) {
    const clean = tok.startsWith('+') ? tok.slice(1) : tok;
    if (['BX', 'BP', 'SI', 'DI'].includes(clean)) {
      regs.push(clean);
    } else {
      const n = parseNumberLiteral(tok);
      if (n === null) return null;
      disp += n;
    }
  }

  const key = regs.sort().join('+');
  const rmMap: Record<string, number> = {
    'BX+SI': 0,
    'BX+DI': 1,
    'BP+SI': 2,
    'BP+DI': 3,
    SI: 4,
    DI: 5,
    BP: 6,
    BX: 7,
  };

  if (!(key in rmMap)) return null;
  const rm = rmMap[key];

  if (disp === 0 && rm !== 6) {
    return { mod: 0, rm, dispBytes: [] };
  }
  if (disp >= -128 && disp <= 127) {
    return { mod: 1, rm, dispBytes: [disp & 0xff] };
  }
  return { mod: 2, rm, dispBytes: encodeWordLE(disp & 0xffff) };
}

function parseOperand(raw: string, labels: Record<string, number>): ParsedOperand | null {
  const trimmed = raw.trim();
  const upper = trimmed.toUpperCase();

  if (upper in REG8_CODE) return { kind: 'reg8', name: upper, code: REG8_CODE[upper] };
  if (upper in REG16_CODE) return { kind: 'reg16', name: upper, code: REG16_CODE[upper] };
  if (upper in SEG_CODE) return { kind: 'seg', name: upper, code: SEG_CODE[upper] };

  if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
    const mem = parseMemoryOperand(trimmed);
    if (!mem) return null;
    return { kind: 'mem', ...mem };
  }

  const num = parseNumberLiteral(trimmed);
  if (num !== null) return { kind: 'imm', value: num };

  if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(trimmed)) {
    if (upper in labels) {
      return { kind: 'label', name: upper };
    }
    return { kind: 'label', name: upper };
  }

  return null;
}

function parseLines(source: string): ParsedLine[] {
  const rawLines = source.replace(/\r\n/g, '\n').split('\n');
  const parsed: ParsedLine[] = [];

  for (let i = 0; i < rawLines.length; i++) {
    const stripped = stripComment(rawLines[i]).trim();
    if (!stripped) continue;

    let work = stripped;
    let label: string | undefined;

    const colonIdx = work.indexOf(':');
    if (colonIdx !== -1) {
      const candidate = work.slice(0, colonIdx).trim();
      if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(candidate)) {
        label = candidate.toUpperCase();
        work = work.slice(colonIdx + 1).trim();
      }
    }

    if (!work) {
      parsed.push({ lineNumber: i + 1, raw: rawLines[i], label, operands: [] });
      continue;
    }

    const firstSpace = work.search(/\s/);
    if (firstSpace === -1) {
      parsed.push({
        lineNumber: i + 1,
        raw: rawLines[i],
        label,
        mnemonic: work.toUpperCase(),
        operands: [],
      });
    } else {
      const mnemonic = work.slice(0, firstSpace).toUpperCase();
      const rest = work.slice(firstSpace + 1).trim();
      parsed.push({
        lineNumber: i + 1,
        raw: rawLines[i],
        label,
        mnemonic,
        operands: splitOperands(rest),
      });
    }
  }

  return parsed;
}

function encodeInstruction(
  line: ParsedLine,
  pc: number,
  labels: Record<string, number>,
  pass: 1 | 2
): { bytes: number[]; error?: string } {
  const m = line.mnemonic;
  if (!m) return { bytes: [] };

  if (m === 'DB') {
    const out: number[] = [];
    for (const op of line.operands) {
      if (
        (op.startsWith('"') && op.endsWith('"')) ||
        (op.startsWith("'") && op.endsWith("'") && op.length > 3)
      ) {
        for (let i = 1; i < op.length - 1; i++) {
          out.push(op.charCodeAt(i) & 0xff);
        }
      } else {
        const n = parseNumberLiteral(op);
        if (n === null) return { bytes: [], error: `Invalid DB byte literal: ${op}` };
        out.push(n & 0xff);
      }
    }
    return { bytes: out };
  }

  if (m === 'DW') {
    const out: number[] = [];
    for (const op of line.operands) {
      const n = parseNumberLiteral(op);
      if (n === null) return { bytes: [], error: `Invalid DW word literal: ${op}` };
      out.push(...encodeWordLE(n));
    }
    return { bytes: out };
  }

  if (m in SIMPLE_OPCODES) {
    if (line.operands.length !== 0) {
      return { bytes: [], error: `${m} takes no operands` };
    }
    return { bytes: [SIMPLE_OPCODES[m]] };
  }

  const resolveLabel = (name: string): number | null => {
    if (name in labels) return labels[name];
    return pass === 1 ? pc : null;
  };

  if (m in JCC_OPCODE || m === 'LOOP' || m === 'LOOPE' || m === 'LOOPNE') {
    if (line.operands.length !== 1) {
      return { bytes: [], error: `${m} expects exactly one label operand` };
    }
    const op = parseOperand(line.operands[0], labels);
    if (!op || (op.kind !== 'label' && op.kind !== 'imm')) {
      return { bytes: [], error: `Invalid jump target: ${line.operands[0]}` };
    }
    const target = op.kind === 'label' ? resolveLabel(op.name) : op.value;
    if (target === null) {
      return { bytes: [], error: `Undefined label: ${line.operands[0]}` };
    }
    const rel = pass === 1 ? 0 : target - (pc + 2);
    if (pass === 2 && (rel < -128 || rel > 127)) {
      return { bytes: [], error: `Short jump target out of range (${rel} bytes)` };
    }
    const opcode =
      m === 'LOOP' ? 0xe2 : m === 'LOOPE' ? 0xe1 : m === 'LOOPNE' ? 0xe0 : JCC_OPCODE[m];
    return { bytes: [opcode, rel & 0xff] };
  }

  if (m === 'JMP' || m === 'CALL') {
    if (line.operands.length !== 1) {
      return { bytes: [], error: `${m} expects one target operand` };
    }
    const op = parseOperand(line.operands[0], labels);
    if (!op || (op.kind !== 'label' && op.kind !== 'imm')) {
      return { bytes: [], error: `Invalid target for ${m}: ${line.operands[0]}` };
    }
    const target = op.kind === 'label' ? resolveLabel(op.name) : op.value;
    if (target === null) {
      return { bytes: [], error: `Undefined label: ${line.operands[0]}` };
    }
    const rel = pass === 1 ? 0 : target - (pc + 3);
    const opcode = m === 'JMP' ? 0xe9 : 0xe8;
    return { bytes: [opcode, ...encodeWordLE(rel)] };
  }

  if (m === 'PUSH' || m === 'POP') {
    if (line.operands.length !== 1) {
      return { bytes: [], error: `${m} expects one 16-bit register or segment operand` };
    }
    const op = parseOperand(line.operands[0], labels);
    if (op?.kind === 'reg16') {
      return { bytes: [(m === 'PUSH' ? 0x50 : 0x58) + op.code] };
    }
    if (op?.kind === 'seg') {
      if (m === 'POP' && op.name === 'CS') {
        return { bytes: [], error: 'POP CS is invalid on Intel 8086' };
      }
      const base = op.code * 8 + (m === 'PUSH' ? 0x06 : 0x07);
      return { bytes: [base] };
    }
    return { bytes: [], error: `Unsupported operand for ${m}: ${line.operands[0]}` };
  }

  if (m === 'INC' || m === 'DEC') {
    if (line.operands.length !== 1) {
      return { bytes: [], error: `${m} expects one register operand` };
    }
    const op = parseOperand(line.operands[0], labels);
    if (op?.kind === 'reg16') {
      return { bytes: [(m === 'INC' ? 0x40 : 0x48) + op.code] };
    }
    if (op?.kind === 'reg8') {
      return { bytes: [0xfe, encodeModRm(3, m === 'INC' ? 0 : 1, op.code)] };
    }
    return { bytes: [], error: `Unsupported operand for ${m}: ${line.operands[0]}` };
  }

  if (m === 'NOT' || m === 'NEG' || m === 'MUL' || m === 'DIV') {
    if (line.operands.length !== 1) {
      return { bytes: [], error: `${m} expects one register operand` };
    }
    const extMap: Record<string, number> = { NOT: 2, NEG: 3, MUL: 4, DIV: 6 };
    const op = parseOperand(line.operands[0], labels);
    if (op?.kind === 'reg8') {
      return { bytes: [0xf6, encodeModRm(3, extMap[m], op.code)] };
    }
    if (op?.kind === 'reg16') {
      return { bytes: [0xf7, encodeModRm(3, extMap[m], op.code)] };
    }
    return { bytes: [], error: `Unsupported operand for ${m}: ${line.operands[0]}` };
  }

  if (m === 'IN' || m === 'OUT') {
    if (line.operands.length !== 2) {
      return { bytes: [], error: `${m} expects two operands` };
    }
    const a = parseOperand(line.operands[0], labels);
    const b = parseOperand(line.operands[1], labels);
    if (m === 'IN') {
      if (a?.kind === 'reg8' && a.name === 'AL' && b?.kind === 'imm') {
        return { bytes: [0xe4, b.value & 0xff] };
      }
      if (a?.kind === 'reg16' && a.name === 'AX' && b?.kind === 'imm') {
        return { bytes: [0xe5, b.value & 0xff] };
      }
      if (a?.kind === 'reg8' && a.name === 'AL' && b?.kind === 'reg16' && b.name === 'DX') {
        return { bytes: [0xec] };
      }
      if (a?.kind === 'reg16' && a.name === 'AX' && b?.kind === 'reg16' && b.name === 'DX') {
        return { bytes: [0xed] };
      }
      return { bytes: [], error: 'IN supports AL/AX with imm8 or DX' };
    }
    if (b?.kind === 'reg8' && b.name === 'AL' && a?.kind === 'imm') {
      return { bytes: [0xe6, a.value & 0xff] };
    }
    if (b?.kind === 'reg16' && b.name === 'AX' && a?.kind === 'imm') {
      return { bytes: [0xe7, a.value & 0xff] };
    }
    if (b?.kind === 'reg8' && b.name === 'AL' && a?.kind === 'reg16' && a.name === 'DX') {
      return { bytes: [0xee] };
    }
    if (b?.kind === 'reg16' && b.name === 'AX' && a?.kind === 'reg16' && a.name === 'DX') {
      return { bytes: [0xef] };
    }
    return { bytes: [], error: 'OUT supports imm8 or DX with AL/AX' };
  }

  if (m === 'LEA') {
    if (line.operands.length !== 2) {
      return { bytes: [], error: 'LEA expects a 16-bit register and memory operand' };
    }
    const dst = parseOperand(line.operands[0], labels);
    const src = parseOperand(line.operands[1], labels);
    if (dst?.kind === 'reg16' && src?.kind === 'mem') {
      return { bytes: [0x8d, encodeModRm(src.mod, dst.code, src.rm), ...src.dispBytes] };
    }
    return { bytes: [], error: 'Invalid LEA operands' };
  }

  if (m in SHIFT_EXT) {
    if (line.operands.length !== 2) {
      return { bytes: [], error: `${m} expects destination and shift count (1 or CL)` };
    }
    const dst = parseOperand(line.operands[0], labels);
    const cnt = parseOperand(line.operands[1], labels);
    const ext = SHIFT_EXT[m];
    if (!dst || (dst.kind !== 'reg8' && dst.kind !== 'reg16')) {
      return { bytes: [], error: `Unsupported destination for ${m}` };
    }
    const isWord = dst.kind === 'reg16';
    if (cnt?.kind === 'imm' && cnt.value === 1) {
      return { bytes: [isWord ? 0xd1 : 0xd0, encodeModRm(3, ext, dst.code)] };
    }
    if (cnt?.kind === 'reg8' && cnt.name === 'CL') {
      return { bytes: [isWord ? 0xd3 : 0xd2, encodeModRm(3, ext, dst.code)] };
    }
    return { bytes: [], error: `${m} count must be 1 or CL on Intel 8086` };
  }

  if (m === 'XCHG') {
    if (line.operands.length !== 2) {
      return { bytes: [], error: 'XCHG expects two operands' };
    }
    const a = parseOperand(line.operands[0], labels);
    const b = parseOperand(line.operands[1], labels);
    if (a?.kind === 'reg16' && b?.kind === 'reg16') {
      if (a.name === 'AX') return { bytes: [0x90 + b.code] };
      if (b.name === 'AX') return { bytes: [0x90 + a.code] };
      return { bytes: [0x87, encodeModRm(3, b.code, a.code)] };
    }
    if (a?.kind === 'reg8' && b?.kind === 'reg8') {
      return { bytes: [0x86, encodeModRm(3, b.code, a.code)] };
    }
    return { bytes: [], error: 'Unsupported XCHG operand combination' };
  }

  if (m === 'MOV') {
    if (line.operands.length !== 2) {
      return { bytes: [], error: 'MOV expects two operands' };
    }
    const dst = parseOperand(line.operands[0], labels);
    const src = parseOperand(line.operands[1], labels);
    if (!dst || !src) {
      return { bytes: [], error: `Invalid MOV operands: ${line.operands.join(', ')}` };
    }

    if (dst.kind === 'reg8' && src.kind === 'imm') {
      return { bytes: [0xb0 + dst.code, src.value & 0xff] };
    }
    if (dst.kind === 'reg16' && src.kind === 'imm') {
      return { bytes: [0xb8 + dst.code, ...encodeWordLE(src.value)] };
    }
    if (dst.kind === 'reg16' && src.kind === 'label') {
      const addr = resolveLabel(src.name);
      if (addr === null) return { bytes: [], error: `Undefined label: ${src.name}` };
      return { bytes: [0xb8 + dst.code, ...encodeWordLE(addr)] };
    }
    if (dst.kind === 'reg8' && src.kind === 'reg8') {
      return { bytes: [0x88, encodeModRm(3, src.code, dst.code)] };
    }
    if (dst.kind === 'reg16' && src.kind === 'reg16') {
      return { bytes: [0x89, encodeModRm(3, src.code, dst.code)] };
    }
    if (dst.kind === 'reg8' && src.kind === 'mem') {
      return { bytes: [0x8a, encodeModRm(src.mod, dst.code, src.rm), ...src.dispBytes] };
    }
    if (dst.kind === 'reg16' && src.kind === 'mem') {
      return { bytes: [0x8b, encodeModRm(src.mod, dst.code, src.rm), ...src.dispBytes] };
    }
    if (dst.kind === 'mem' && src.kind === 'reg8') {
      return { bytes: [0x88, encodeModRm(dst.mod, src.code, dst.rm), ...dst.dispBytes] };
    }
    if (dst.kind === 'mem' && src.kind === 'reg16') {
      return { bytes: [0x89, encodeModRm(dst.mod, src.code, dst.rm), ...dst.dispBytes] };
    }
    if (dst.kind === 'seg' && src.kind === 'reg16') {
      if (dst.name === 'CS') return { bytes: [], error: 'Cannot MOV into CS' };
      return { bytes: [0x8e, encodeModRm(3, dst.code, src.code)] };
    }
    if (dst.kind === 'reg16' && src.kind === 'seg') {
      return { bytes: [0x8c, encodeModRm(3, src.code, dst.code)] };
    }
    return { bytes: [], error: `Unsupported MOV operand combination: ${line.operands.join(', ')}` };
  }

  if (m === 'TEST') {
    if (line.operands.length !== 2) {
      return { bytes: [], error: 'TEST expects two operands' };
    }
    const dst = parseOperand(line.operands[0], labels);
    const src = parseOperand(line.operands[1], labels);
    if (dst?.kind === 'reg8' && src?.kind === 'reg8') {
      return { bytes: [0x84, encodeModRm(3, src.code, dst.code)] };
    }
    if (dst?.kind === 'reg16' && src?.kind === 'reg16') {
      return { bytes: [0x85, encodeModRm(3, src.code, dst.code)] };
    }
    if (dst?.kind === 'reg8' && dst.name === 'AL' && src?.kind === 'imm') {
      return { bytes: [0xa8, src.value & 0xff] };
    }
    if (dst?.kind === 'reg16' && dst.name === 'AX' && src?.kind === 'imm') {
      return { bytes: [0xa9, ...encodeWordLE(src.value)] };
    }
    if (dst?.kind === 'reg8' && src?.kind === 'imm') {
      return { bytes: [0xf6, encodeModRm(3, 0, dst.code), src.value & 0xff] };
    }
    if (dst?.kind === 'reg16' && src?.kind === 'imm') {
      return { bytes: [0xf7, encodeModRm(3, 0, dst.code), ...encodeWordLE(src.value)] };
    }
    return { bytes: [], error: `Unsupported TEST operands: ${line.operands.join(', ')}` };
  }

  if (m in ALU_INDEX) {
    if (line.operands.length !== 2) {
      return { bytes: [], error: `${m} expects two operands` };
    }
    const opIdx = ALU_INDEX[m];
    const dst = parseOperand(line.operands[0], labels);
    const src = parseOperand(line.operands[1], labels);
    if (!dst || !src) {
      return { bytes: [], error: `Invalid ${m} operands: ${line.operands.join(', ')}` };
    }
    if (dst.kind === 'reg8' && src.kind === 'reg8') {
      return { bytes: [opIdx * 8, encodeModRm(3, src.code, dst.code)] };
    }
    if (dst.kind === 'reg16' && src.kind === 'reg16') {
      return { bytes: [opIdx * 8 + 1, encodeModRm(3, src.code, dst.code)] };
    }
    if (dst.kind === 'reg8' && src.kind === 'mem') {
      return { bytes: [opIdx * 8 + 2, encodeModRm(src.mod, dst.code, src.rm), ...src.dispBytes] };
    }
    if (dst.kind === 'reg16' && src.kind === 'mem') {
      return { bytes: [opIdx * 8 + 3, encodeModRm(src.mod, dst.code, src.rm), ...src.dispBytes] };
    }
    if (dst.kind === 'mem' && src.kind === 'reg8') {
      return { bytes: [opIdx * 8, encodeModRm(dst.mod, src.code, dst.rm), ...dst.dispBytes] };
    }
    if (dst.kind === 'mem' && src.kind === 'reg16') {
      return { bytes: [opIdx * 8 + 1, encodeModRm(dst.mod, src.code, dst.rm), ...dst.dispBytes] };
    }
    if (dst.kind === 'reg8' && src.kind === 'imm') {
      if (dst.name === 'AL') return { bytes: [opIdx * 8 + 4, src.value & 0xff] };
      return { bytes: [0x80, encodeModRm(3, opIdx, dst.code), src.value & 0xff] };
    }
    if (dst.kind === 'reg16' && src.kind === 'imm') {
      if (dst.name === 'AX') return { bytes: [opIdx * 8 + 5, ...encodeWordLE(src.value)] };
      return { bytes: [0x81, encodeModRm(3, opIdx, dst.code), ...encodeWordLE(src.value)] };
    }
    return { bytes: [], error: `Unsupported ${m} operand combination: ${line.operands.join(', ')}` };
  }

  return { bytes: [], error: `Unsupported or unknown mnemonic: ${m}` };
}

const assemblyCache = new Map<string, AssembleResult>();

export function clearAssemblerCache(): void {
  assemblyCache.clear();
}

export function assemble8086(source: string, initialOrigin = 0): AssembleResult {
  const cacheKey = `${ASSEMBLER_VERSION}:${initialOrigin}:${source}`;
  const cached = assemblyCache.get(cacheKey);
  if (cached) {
    return { ...cached, cacheHit: true };
  }

  if (isMasmSmallModelSource(source)) {
    const result = assembleMasmSmall(source);
    if (assemblyCache.size >= MAX_CACHE_ENTRIES) {
      const oldestKey = assemblyCache.keys().next().value;
      if (oldestKey !== undefined) {
        assemblyCache.delete(oldestKey);
      }
    }
    assemblyCache.set(cacheKey, result);
    return result;
  }

  const lines = parseLines(source);
  const diagnostics: AssemblerDiagnostic[] = [];
  const labels: Record<string, number> = {};

  // Pass 1: collect label addresses and detect syntax errors
  let origin = initialOrigin & 0xffff;
  let pc = origin;
  let originSet = false;

  for (const line of lines) {
    if (line.label) {
      if (line.label in labels) {
        diagnostics.push({
          line: line.lineNumber,
          column: 1,
          severity: 'error',
          message: `Duplicate label: ${line.label}`,
        });
      } else {
        labels[line.label] = pc;
      }
    }

    if (!line.mnemonic) continue;

    if (line.mnemonic === 'ORG') {
      const val = line.operands[0] ? parseNumberLiteral(line.operands[0]) : null;
      if (val === null) {
        diagnostics.push({
          line: line.lineNumber,
          column: 1,
          severity: 'error',
          message: `Invalid ORG directive value: ${line.operands[0] ?? ''}`,
        });
      } else {
        if (!originSet) {
          origin = val & 0xffff;
          originSet = true;
        }
        pc = val & 0xffff;
      }
      continue;
    }

    const encoded = encodeInstruction(line, pc, labels, 1);
    if (encoded.error) {
      diagnostics.push({
        line: line.lineNumber,
        column: 1,
        severity: 'error',
        message: encoded.error,
      });
    } else {
      pc = (pc + encoded.bytes.length) & 0xffff;
    }
  }

  // Pass 2: emit final machine code with resolved labels and source map
  const output: number[] = [];
  const sourceMap: SourceMapEntry[] = [];
  pc = origin;

  if (diagnostics.length === 0) {
    for (const line of lines) {
      if (!line.mnemonic) continue;
      if (line.mnemonic === 'ORG') {
        const val = parseNumberLiteral(line.operands[0]);
        if (val !== null) {
          const target = val & 0xffff;
          while (pc < target) {
            output.push(0);
            pc++;
          }
          pc = target;
        }
        continue;
      }

      const encoded = encodeInstruction(line, pc, labels, 2);
      if (encoded.error) {
        diagnostics.push({
          line: line.lineNumber,
          column: 1,
          severity: 'error',
          message: encoded.error,
        });
        continue;
      }

      sourceMap.push({
        line: line.lineNumber,
        address: pc,
        length: encoded.bytes.length,
        bytes: encoded.bytes,
        source: line.raw.trim(),
      });
      output.push(...encoded.bytes);
      pc = (pc + encoded.bytes.length) & 0xffff;
    }
  }

  const result: AssembleResult = {
    success: diagnostics.every((d) => d.severity !== 'error'),
    bytes: new Uint8Array(output),
    origin,
    labels,
    sourceMap,
    diagnostics,
    cacheHit: false,
  };

  if (assemblyCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = assemblyCache.keys().next().value;
    if (oldestKey !== undefined) {
      assemblyCache.delete(oldestKey);
    }
  }
  assemblyCache.set(cacheKey, result);

  return result;
}
