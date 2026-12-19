import { preprocessMasmMacros, stripAsmComment } from './preprocessor';
import type {
  AssembleResult,
  AssemblerDiagnostic,
  ProgramImage,
  SegmentRelocation,
  SourceMapEntry,
} from './types';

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

const SEG_PREFIX: Record<string, number> = {
  ES: 0x26,
  CS: 0x2e,
  SS: 0x36,
  DS: 0x3e,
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
  CLC: 0xf8,
  STC: 0xf9,
  CMC: 0xf5,
  CLI: 0xfa,
  STI: 0xfb,
  CLD: 0xfc,
  STD: 0xfd,
  CBW: 0x98,
  CWD: 0x99,
  PUSHF: 0x9c,
  POPF: 0x9d,
  SAHF: 0x9e,
  LAHF: 0x9f,
  IRET: 0xcf,
  MOVSB: 0xa4,
  MOVSW: 0xa5,
  CMPSB: 0xa6,
  CMPSW: 0xa7,
  STOSB: 0xaa,
  STOSW: 0xab,
  LODSB: 0xac,
  LODSW: 0xad,
  SCASB: 0xae,
  SCASW: 0xaf,
};

const REP_PREFIXES: Record<string, number> = {
  REP: 0xf3,
  REPE: 0xf3,
  REPZ: 0xf3,
  REPNE: 0xf2,
  REPNZ: 0xf2,
};

type Section = 'none' | 'data' | 'code' | 'stack';

interface MemOperand {
  kind: 'mem';
  mod: number;
  rm: number;
  dispBytes: number[];
  sizeHint: 1 | 2 | null;
  segPrefix?: number;
  directOffset?: number;
}

type MasmOperand =
  | { kind: 'reg8'; name: string; code: number }
  | { kind: 'reg16'; name: string; code: number }
  | { kind: 'seg'; name: string; code: number }
  | { kind: 'imm'; value: number; isDataReloc?: boolean; explicitSize?: 1 | 2 | null }
  | { kind: 'label'; name: string; isShort?: boolean }
  | MemOperand;

interface ParsedStatement {
  lineNumber: number;
  raw: string;
  macroOrigin?: string;
  label?: string;
  mnemonic?: string;
  operands: string[];
  prefix?: number;
}

interface SymbolContext {
  equates: Record<string, number>;
  dataSymbols: Record<string, number>;
  dataSymbolSizes: Record<string, 1 | 2>;
  codeSymbols: Record<string, number>;
  currentPc: number;
}

function encodeWordLE(value: number): number[] {
  return [value & 0xff, (value >> 8) & 0xff];
}

function encodeModRm(mod: number, reg: number, rm: number): number {
  return ((mod & 3) << 6) | ((reg & 7) << 3) | (rm & 7);
}

function parseLiteral(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;

  // Character literal: 'A' or "A" (1 char)
  if (
    s.length === 3 &&
    ((s.startsWith("'") && s.endsWith("'")) || (s.startsWith('"') && s.endsWith('"')))
  ) {
    return s.charCodeAt(1) & 0xff;
  }

  let sign = 1;
  let body = s;
  if (body.startsWith('-')) {
    sign = -1;
    body = body.slice(1).trim();
  } else if (body.startsWith('+')) {
    body = body.slice(1).trim();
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

function splitTopLevelCommas(rest: string): string[] {
  const result: string[] = [];
  let current = '';
  let inSingle = false;
  let inDouble = false;
  let parenDepth = 0;

  for (let i = 0; i < rest.length; i++) {
    const ch = rest[i];
    if (ch === "'" && !inDouble) {
      inSingle = !inSingle;
      current += ch;
      continue;
    }
    if (ch === '"' && !inSingle) {
      inDouble = !inDouble;
      current += ch;
      continue;
    }
    if (!inSingle && !inDouble) {
      if (ch === '(') parenDepth++;
      else if (ch === ')' && parenDepth > 0) parenDepth--;
      else if (ch === ',' && parenDepth === 0) {
        const trimmed = current.trim();
        if (trimmed.length > 0) result.push(trimmed);
        current = '';
        continue;
      }
    }
    current += ch;
  }
  const tail = current.trim();
  if (tail.length > 0) result.push(tail);
  return result;
}

/**
 * Safe recursive-descent arithmetic expression evaluator for MASM constants.
 * Zero eval() / new Function().
 */
function evalConstExpr(
  expr: string,
  ctx: SymbolContext,
  allowUndefinedZero: boolean,
): number | null {
  const tokens: Array<{ type: 'num' | 'op' | 'lp' | 'rp'; val: string | number }> = [];
  let i = 0;
  const s = expr.trim();

  while (i < s.length) {
    const ch = s[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (ch === "'" || ch === '"') {
      const quote = ch;
      let j = i + 1;
      while (j < s.length && s[j] !== quote) j++;
      if (j >= s.length || j - i !== 2) return null;
      tokens.push({ type: 'num', val: s.charCodeAt(i + 1) & 0xff });
      i = j + 1;
      continue;
    }
    if (ch === '(') {
      tokens.push({ type: 'lp', val: '(' });
      i++;
      continue;
    }
    if (ch === ')') {
      tokens.push({ type: 'rp', val: ')' });
      i++;
      continue;
    }
    if ('+-*/'.includes(ch)) {
      tokens.push({ type: 'op', val: ch });
      i++;
      continue;
    }
    if (ch === '$') {
      tokens.push({ type: 'num', val: ctx.currentPc });
      i++;
      continue;
    }
    if (/[0-9A-Za-z_@?$]/.test(ch)) {
      let j = i + 1;
      while (j < s.length && /[0-9A-Za-z_@?$]/.test(s[j])) j++;
      const word = s.slice(i, j);
      const upper = word.toUpperCase();
      if (upper === 'OFFSET') {
        i = j;
        while (i < s.length && /\s/.test(s[i])) i++;
        let k = i;
        while (k < s.length && /[0-9A-Za-z_@?$]/.test(s[k])) k++;
        const sym = s.slice(i, k).toUpperCase();
        if (sym in ctx.dataSymbols) {
          tokens.push({ type: 'num', val: ctx.dataSymbols[sym] });
        } else if (sym in ctx.codeSymbols) {
          tokens.push({ type: 'num', val: ctx.codeSymbols[sym] });
        } else if (allowUndefinedZero) {
          tokens.push({ type: 'num', val: 0 });
        } else {
          return null;
        }
        i = k;
        continue;
      }
      const lit = parseLiteral(word);
      if (lit !== null) {
        tokens.push({ type: 'num', val: lit });
      } else if (upper in ctx.equates) {
        tokens.push({ type: 'num', val: ctx.equates[upper] });
      } else if (upper in ctx.dataSymbols) {
        tokens.push({ type: 'num', val: ctx.dataSymbols[upper] });
      } else if (upper in ctx.codeSymbols) {
        tokens.push({ type: 'num', val: ctx.codeSymbols[upper] });
      } else if (allowUndefinedZero) {
        tokens.push({ type: 'num', val: 0 });
      } else {
        return null;
      }
      i = j;
      continue;
    }
    return null;
  }

  if (tokens.length === 0) return null;
  let pos = 0;

  const parseAddSub = (): number | null => {
    let left = parseMulDiv();
    if (left === null) return null;
    while (pos < tokens.length && tokens[pos].type === 'op' && (tokens[pos].val === '+' || tokens[pos].val === '-')) {
      const op = tokens[pos++].val;
      const right = parseMulDiv();
      if (right === null) return null;
      left = op === '+' ? left + right : left - right;
    }
    return left;
  };

  const parseMulDiv = (): number | null => {
    let left = parseUnary();
    if (left === null) return null;
    while (pos < tokens.length && tokens[pos].type === 'op' && (tokens[pos].val === '*' || tokens[pos].val === '/')) {
      const op = tokens[pos++].val;
      const right = parseUnary();
      if (right === null) return null;
      if (op === '/' && right === 0) return null;
      left = op === '*' ? left * right : Math.trunc(left / right);
    }
    return left;
  };

  const parseUnary = (): number | null => {
    if (pos < tokens.length && tokens[pos].type === 'op' && (tokens[pos].val === '+' || tokens[pos].val === '-')) {
      const op = tokens[pos++].val;
      const v = parseUnary();
      if (v === null) return null;
      return op === '-' ? -v : v;
    }
    if (pos < tokens.length && tokens[pos].type === 'lp') {
      pos++;
      const v = parseAddSub();
      if (v === null || pos >= tokens.length || tokens[pos].type !== 'rp') return null;
      pos++;
      return v;
    }
    if (pos < tokens.length && tokens[pos].type === 'num') {
      return tokens[pos++].val as number;
    }
    return null;
  };

  const result = parseAddSub();
  if (result === null || pos !== tokens.length || !Number.isFinite(result)) {
    return null;
  }
  return Math.trunc(result);
}

function encodeDataItems(
  operands: string[],
  width: 1 | 2,
  ctx: SymbolContext,
  pass: 1 | 2,
): { bytes: number[]; error?: string } {
  const out: number[] = [];

  for (const rawOp of operands) {
    const op = rawOp.trim();
    if (!op) continue;

    // Handle `N dup(...)` (supports nested dup)
    const dupMatch = op.match(/^(.+?)\s+DUP\s*\(([\s\S]*)\)$/i);
    if (dupMatch) {
      const count = evalConstExpr(dupMatch[1], ctx, pass === 1);
      if (count === null || count < 0 || count > 65536) {
        return { bytes: [], error: `Invalid DUP count: ${dupMatch[1]}` };
      }
      const innerItems = splitTopLevelCommas(dupMatch[2]);
      const innerEncoded = encodeDataItems(innerItems, width, ctx, pass);
      if (innerEncoded.error) return innerEncoded;
      if (count * innerEncoded.bytes.length > 65536) {
        return { bytes: [], error: 'DUP expansion exceeds 64 KB data segment limit' };
      }
      for (let c = 0; c < count; c++) {
        out.push(...innerEncoded.bytes);
      }
      continue;
    }

    // Uninitialized '?'
    if (op === '?') {
      if (width === 1) out.push(0);
      else out.push(0, 0);
      continue;
    }

    // Quoted string literal
    if (
      (op.startsWith("'") && op.endsWith("'") && op.length >= 2) ||
      (op.startsWith('"') && op.endsWith('"') && op.length >= 2)
    ) {
      const content = op.slice(1, -1);
      if (width === 1) {
        for (let i = 0; i < content.length; i++) {
          out.push(content.charCodeAt(i) & 0xff);
        }
      } else {
        if (content.length === 1) {
          out.push(...encodeWordLE(content.charCodeAt(0) & 0xff));
        } else {
          for (let i = 0; i < content.length; i += 2) {
            const lo = content.charCodeAt(i) & 0xff;
            const hi = i + 1 < content.length ? content.charCodeAt(i + 1) & 0xff : 0;
            out.push(lo, hi);
          }
        }
      }
      continue;
    }

    // Symbol reference or constant expression
    const val = evalConstExpr(op, ctx, pass === 1);
    if (val === null) {
      return { bytes: [], error: `Invalid ${width === 1 ? 'DB' : 'DW'} value: ${op}` };
    }
    if (width === 1) out.push(val & 0xff);
    else out.push(...encodeWordLE(val));
  }

  return { bytes: out };
}

function parseStatements(
  lines: Array<{ lineNumber: number; text: string; macroOrigin?: string }>,
): ParsedStatement[] {
  const statements: ParsedStatement[] = [];

  for (const entry of lines) {
    const clean = stripAsmComment(entry.text).trim();
    if (!clean) continue;

    let work = clean;
    let label: string | undefined;

    // Recognize `NAME PROC [NEAR|FAR]` / `NAME ENDP`
    const procMatch = work.match(/^([A-Za-z_@?$][A-Za-z0-9_@?$]*)\s+(PROC|ENDP|EQU)\b(.*)$/i);
    if (procMatch) {
      const name = procMatch[1].toUpperCase();
      const kw = procMatch[2].toUpperCase();
      const rest = (procMatch[3] ?? '').trim();
      statements.push({
        lineNumber: entry.lineNumber,
        raw: entry.text.trim(),
        macroOrigin: entry.macroOrigin,
        label: name,
        mnemonic: kw,
        operands: rest ? [rest] : [],
      });
      continue;
    }

    // Recognize `NAME DB/DW ...` or `NAME = expr` (never match `MOV BYTE PTR ...`)
    const dataDeclMatch = work.match(/^([A-Za-z_@?$][A-Za-z0-9_@?$]*)\s+(DB|DW|BYTE|WORD|=)\s+(.+)$/i);
    if (dataDeclMatch && !dataDeclMatch[1].includes(':')) {
      const firstUpper = dataDeclMatch[1].toUpperCase();
      const kwUpper = dataDeclMatch[2].toUpperCase();
      const restTrimmed = dataDeclMatch[3].trim();
      const isPtrOperand = (kwUpper === 'BYTE' || kwUpper === 'WORD') && /^PTR\b/i.test(restTrimmed);
      const isInstruction =
        firstUpper in ALU_INDEX ||
        firstUpper in SHIFT_EXT ||
        firstUpper in SIMPLE_OPCODES ||
        firstUpper in REP_PREFIXES ||
        firstUpper === 'MOV' ||
        firstUpper === 'TEST' ||
        firstUpper === 'XCHG' ||
        firstUpper === 'INC' ||
        firstUpper === 'DEC' ||
        firstUpper === 'NOT' ||
        firstUpper === 'NEG' ||
        firstUpper === 'MUL' ||
        firstUpper === 'IMUL' ||
        firstUpper === 'DIV' ||
        firstUpper === 'IDIV' ||
        firstUpper === 'PUSH' ||
        firstUpper === 'POP' ||
        firstUpper === 'LEA' ||
        firstUpper === 'JMP' ||
        firstUpper === 'CALL';
      if (
        !isPtrOperand &&
        !isInstruction &&
        !(firstUpper in REG8_CODE) &&
        !(firstUpper in REG16_CODE)
      ) {
        statements.push({
          lineNumber: entry.lineNumber,
          raw: entry.text.trim(),
          macroOrigin: entry.macroOrigin,
          label: firstUpper,
          mnemonic: kwUpper === 'BYTE' ? 'DB' : kwUpper === 'WORD' ? 'DW' : kwUpper,
          operands: kwUpper === '=' ? [restTrimmed] : splitTopLevelCommas(restTrimmed),
        });
        continue;
      }
    }

    // Standard `label: ...` (avoid treating `ES:[DI]` as a label)
    const colonIdx = work.indexOf(':');
    if (colonIdx !== -1) {
      const candidate = work.slice(0, colonIdx).trim();
      const upperCand = candidate.toUpperCase();
      if (
        /^[A-Za-z_@?$][A-Za-z0-9_@?$]*$/.test(candidate) &&
        !(upperCand in SEG_PREFIX)
      ) {
        label = upperCand;
        work = work.slice(colonIdx + 1).trim();
      }
    }

    if (!work) {
      statements.push({
        lineNumber: entry.lineNumber,
        raw: entry.text.trim(),
        macroOrigin: entry.macroOrigin,
        label,
        operands: [],
      });
      continue;
    }

    // Check optional REP/REPE/REPNE prefix
    let prefix: number | undefined;
    const prefixMatch = work.match(/^(REP|REPE|REPZ|REPNE|REPNZ)\s+(.+)$/i);
    if (prefixMatch) {
      prefix = REP_PREFIXES[prefixMatch[1].toUpperCase()];
      work = prefixMatch[2].trim();
    }

    const firstSpace = work.search(/\s/);
    if (firstSpace === -1) {
      const mn = work.toUpperCase();
      statements.push({
        lineNumber: entry.lineNumber,
        raw: entry.text.trim(),
        macroOrigin: entry.macroOrigin,
        label,
        mnemonic: mn === 'BYTE' ? 'DB' : mn === 'WORD' ? 'DW' : mn,
        operands: [],
        prefix,
      });
    } else {
      const mn = work.slice(0, firstSpace).toUpperCase();
      const rest = work.slice(firstSpace + 1).trim();
      statements.push({
        lineNumber: entry.lineNumber,
        raw: entry.text.trim(),
        macroOrigin: entry.macroOrigin,
        label,
        mnemonic: mn === 'BYTE' ? 'DB' : mn === 'WORD' ? 'DW' : mn,
        operands: splitTopLevelCommas(rest),
        prefix,
      });
    }
  }

  return statements;
}

function parseMemoryExpr(
  rawExpr: string,
  sizeHint: 1 | 2 | null,
  segPrefix: number | undefined,
  ctx: SymbolContext,
  allowUndefinedZero: boolean,
): MemOperand | null {
  let expr = rawExpr.trim();
  // Support `sym[bx+si]`, `sym + 2[bx]`, `[bx]`, `sym+1`, `[sym+bx]`
  let outerPrefix = '';
  let bracketParts: string[] = [];

  let i = 0;
  let inBracket = false;
  let buf = '';
  while (i < expr.length) {
    const ch = expr[i];
    if (ch === '[') {
      if (buf.trim()) {
        outerPrefix += (outerPrefix ? '+' : '') + buf.trim();
      }
      buf = '';
      inBracket = true;
    } else if (ch === ']') {
      if (buf.trim()) bracketParts.push(buf.trim());
      buf = '';
      inBracket = false;
    } else {
      buf += ch;
    }
    i++;
  }
  if (buf.trim()) {
    if (inBracket) return null;
    outerPrefix += (outerPrefix ? '+' : '') + buf.trim();
  }

  const combinedTerms: string[] = [];
  if (outerPrefix) combinedTerms.push(outerPrefix);
  combinedTerms.push(...bracketParts);
  const full = combinedTerms.join('+').replace(/\+\s*\+/g, '+').replace(/\+\s*-/g, '-');

  // Tokenize by + / - at top level while collecting base/index regs and constant displacement expression
  const regs: string[] = [];
  const dispParts: string[] = [];
  let inferredSize: 1 | 2 | null = sizeHint;

  let cur = '';
  let sign = '+';
  let parenDepth = 0;
  const flush = () => {
    const t = cur.trim();
    if (!t) return;
    const upper = t.toUpperCase();
    if (upper === 'BX' || upper === 'BP' || upper === 'SI' || upper === 'DI') {
      if (sign === '-') return; // invalid negative register
      regs.push(upper);
    } else {
      if (inferredSize === null && upper in ctx.dataSymbolSizes) {
        inferredSize = ctx.dataSymbolSizes[upper];
      }
      dispParts.push(sign === '-' ? `-(${t})` : `+(${t})`);
    }
    cur = '';
  };

  for (let p = 0; p < full.length; p++) {
    const ch = full[p];
    if (ch === '(') parenDepth++;
    else if (ch === ')') parenDepth--;
    if (parenDepth === 0 && (ch === '+' || ch === '-')) {
      if (cur.trim()) flush();
      sign = ch;
    } else {
      cur += ch;
    }
  }
  if (cur.trim()) flush();

  let disp = 0;
  if (dispParts.length > 0) {
    const dispExpr = dispParts.join('');
    const evaluated = evalConstExpr(dispExpr, ctx, allowUndefinedZero);
    if (evaluated === null) return null;
    disp = evaluated;
  }

  // Direct addressing (no base/index registers)
  if (regs.length === 0) {
    const addr = disp & 0xffff;
    return {
      kind: 'mem',
      mod: 0,
      rm: 6,
      dispBytes: encodeWordLE(addr),
      sizeHint: inferredSize,
      segPrefix,
      directOffset: addr,
    };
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
    return { kind: 'mem', mod: 0, rm, dispBytes: [], sizeHint: inferredSize, segPrefix };
  }
  if (disp >= -128 && disp <= 127) {
    return { kind: 'mem', mod: 1, rm, dispBytes: [disp & 0xff], sizeHint: inferredSize, segPrefix };
  }
  return { kind: 'mem', mod: 2, rm, dispBytes: encodeWordLE(disp), sizeHint: inferredSize, segPrefix };
}

function parseMasmOperand(
  raw: string,
  ctx: SymbolContext,
  pass: 1 | 2,
): MasmOperand | null {
  let s = raw.trim();
  if (!s) return null;

  let sizeHint: 1 | 2 | null = null;
  let isShort = false;
  let segPrefix: number | undefined;

  // Strip `SHORT`, `NEAR PTR`, `FAR PTR`, `BYTE PTR`, `WORD PTR`
  const shortMatch = s.match(/^SHORT\s+(.+)$/i);
  if (shortMatch) {
    isShort = true;
    s = shortMatch[1].trim();
  }
  const ptrMatch = s.match(/^(BYTE|WORD|NEAR|FAR)\s+PTR\s+(.+)$/i);
  if (ptrMatch) {
    const kind = ptrMatch[1].toUpperCase();
    if (kind === 'BYTE') sizeHint = 1;
    else if (kind === 'WORD') sizeHint = 2;
    s = ptrMatch[2].trim();
  }

  // Strip optional segment override e.g. `ES:[DI]` or `DS:foo[bx]`
  const segMatch = s.match(/^(ES|CS|SS|DS)\s*:\s*(.+)$/i);
  if (segMatch) {
    segPrefix = SEG_PREFIX[segMatch[1].toUpperCase()];
    s = segMatch[2].trim();
  }

  const upper = s.toUpperCase();

  // @DATA special symbol -> relocated data segment immediate
  if (upper === '@DATA') {
    return { kind: 'imm', value: 0, isDataReloc: true, explicitSize: 2 };
  }

  // Registers
  if (upper in REG8_CODE && !segPrefix) return { kind: 'reg8', name: upper, code: REG8_CODE[upper] };
  if (upper in REG16_CODE && !segPrefix) return { kind: 'reg16', name: upper, code: REG16_CODE[upper] };
  if (upper in SEG_CODE && !segPrefix) return { kind: 'seg', name: upper, code: SEG_CODE[upper] };

  // `OFFSET sym`
  const offsetMatch = s.match(/^OFFSET\s+(.+)$/i);
  if (offsetMatch) {
    const expr = offsetMatch[1].trim();
    const val = evalConstExpr(expr, ctx, pass === 1);
    if (val === null) return null;
    return { kind: 'imm', value: val & 0xffff, explicitSize: 2 };
  }

  // Bracketed or indexed memory operand: `[...]`, `sym[bx]`, `ES:sym`
  if (s.includes('[') || segPrefix !== undefined) {
    return parseMemoryExpr(s, sizeHint, segPrefix, ctx, pass === 1);
  }

  // Direct symbol (data variable vs equate vs code label)
  if (/^[A-Za-z_@?$][A-Za-z0-9_@?$]*$/.test(s)) {
    if (upper in ctx.equates) {
      return { kind: 'imm', value: ctx.equates[upper], explicitSize: sizeHint };
    }
    if (upper in ctx.dataSymbols) {
      return {
        kind: 'mem',
        mod: 0,
        rm: 6,
        dispBytes: encodeWordLE(ctx.dataSymbols[upper]),
        sizeHint: sizeHint ?? ctx.dataSymbolSizes[upper] ?? null,
        directOffset: ctx.dataSymbols[upper],
      };
    }
    if (upper in ctx.codeSymbols) {
      return { kind: 'label', name: upper, isShort };
    }
    if (pass === 1) {
      // Forward reference: could be label or data var; assume label for control flow
      return { kind: 'label', name: upper, isShort };
    }
    return null;
  }

  // Data symbol with arithmetic offset e.g. `inbuf+1`, `inbuf + 2`
  if (/[+\-*/]/.test(s)) {
    const mentionsData = Object.keys(ctx.dataSymbols).some((sym) =>
      new RegExp(`\\b${sym.replace(/[?$]/g, '\\$&')}\\b`, 'i').test(s),
    );
    const val = evalConstExpr(s, ctx, pass === 1);
    if (val === null) return null;
    if (mentionsData && sizeHint !== null) {
      return {
        kind: 'mem',
        mod: 0,
        rm: 6,
        dispBytes: encodeWordLE(val & 0xffff),
        sizeHint,
        directOffset: val & 0xffff,
      };
    }
    if (mentionsData) {
      return {
        kind: 'mem',
        mod: 0,
        rm: 6,
        dispBytes: encodeWordLE(val & 0xffff),
        sizeHint: null,
        directOffset: val & 0xffff,
      };
    }
    return { kind: 'imm', value: val, explicitSize: sizeHint };
  }

  // Plain numeric / char literal
  const lit = parseLiteral(s);
  if (lit !== null) {
    return { kind: 'imm', value: lit, explicitSize: sizeHint };
  }

  return null;
}

function encodeCodeStatement(
  stmt: ParsedStatement,
  pc: number,
  ctx: SymbolContext,
  pass: 1 | 2,
): { bytes: number[]; relocOffsets?: Array<{ offset: number; target: 'data' }>; error?: string } {
  const m = stmt.mnemonic;
  if (!m) return { bytes: [] };

  const prefixBytes: number[] = [];
  if (stmt.prefix !== undefined) prefixBytes.push(stmt.prefix);

  const withPrefix = (
    body: number[],
    segPrefix?: number,
    relocs?: Array<{ offset: number; target: 'data' }>,
  ) => {
    const out: number[] = [...prefixBytes];
    if (segPrefix !== undefined) out.push(segPrefix);
    const baseOffset = out.length;
    out.push(...body);
    return {
      bytes: out,
      relocOffsets: relocs?.map((r) => ({ offset: r.offset + baseOffset, target: r.target })),
    };
  };

  if (m in SIMPLE_OPCODES) {
    if (stmt.operands.length !== 0) {
      return { bytes: [], error: `${m} takes no operands` };
    }
    return withPrefix([SIMPLE_OPCODES[m]]);
  }

  if (m === 'RET') {
    if (stmt.operands.length === 0) return withPrefix([0xc3]);
    if (stmt.operands.length === 1) {
      const val = evalConstExpr(stmt.operands[0], ctx, pass === 1);
      if (val === null) return { bytes: [], error: `Invalid RET immediate: ${stmt.operands[0]}` };
      return withPrefix([0xc2, ...encodeWordLE(val)]);
    }
    return { bytes: [], error: 'RET accepts at most one immediate operand' };
  }

  if (m === 'INT') {
    if (stmt.operands.length !== 1) return { bytes: [], error: 'INT expects an interrupt number' };
    const val = evalConstExpr(stmt.operands[0], ctx, pass === 1);
    if (val === null || val < 0 || val > 255) {
      return { bytes: [], error: `Invalid INT vector: ${stmt.operands[0]}` };
    }
    return withPrefix([0xcd, val & 0xff]);
  }

  const resolveCodeTarget = (raw: string): number | null => {
    const trimmed = raw.trim().replace(/^SHORT\s+/i, '').trim();
    const upper = trimmed.toUpperCase();
    if (upper in ctx.codeSymbols) return ctx.codeSymbols[upper];
    const lit = parseLiteral(trimmed);
    if (lit !== null) return lit;
    return pass === 1 ? pc : null;
  };

  if (m in JCC_OPCODE || m === 'LOOP' || m === 'LOOPE' || m === 'LOOPZ' || m === 'LOOPNE' || m === 'LOOPNZ' || m === 'JCXZ') {
    if (stmt.operands.length !== 1) return { bytes: [], error: `${m} expects one target label` };
    const target = resolveCodeTarget(stmt.operands[0]);
    if (target === null) return { bytes: [], error: `Undefined jump label: ${stmt.operands[0]}` };
    const rel = pass === 1 ? 0 : target - (pc + prefixBytes.length + 2);
    if (pass === 2 && (rel < -128 || rel > 127)) {
      return { bytes: [], error: `Jump target "${stmt.operands[0]}" out of 8-bit short range (${rel} bytes)` };
    }
    const opcode =
      m === 'JCXZ'
        ? 0xe3
        : m === 'LOOP'
          ? 0xe2
          : m === 'LOOPE' || m === 'LOOPZ'
            ? 0xe1
            : m === 'LOOPNE' || m === 'LOOPNZ'
              ? 0xe0
              : JCC_OPCODE[m];
    return withPrefix([opcode, rel & 0xff]);
  }

  if (m === 'JMP' || m === 'CALL') {
    if (stmt.operands.length !== 1) return { bytes: [], error: `${m} expects one target operand` };
    const op = parseMasmOperand(stmt.operands[0], ctx, pass);
    if (!op) return { bytes: [], error: `Invalid target for ${m}: ${stmt.operands[0]}` };
    if (op.kind === 'reg16') {
      return withPrefix([0xff, encodeModRm(3, m === 'CALL' ? 2 : 4, op.code)]);
    }
    if (op.kind === 'mem') {
      return withPrefix([0xff, encodeModRm(op.mod, m === 'CALL' ? 2 : 4, op.rm), ...op.dispBytes], op.segPrefix);
    }
    const target = resolveCodeTarget(stmt.operands[0]);
    if (target === null) return { bytes: [], error: `Undefined target for ${m}: ${stmt.operands[0]}` };
    if (m === 'JMP' && op.kind === 'label' && op.isShort) {
      const rel = pass === 1 ? 0 : target - (pc + prefixBytes.length + 2);
      if (pass === 2 && (rel < -128 || rel > 127)) {
        return { bytes: [], error: `SHORT jump target out of range (${rel} bytes)` };
      }
      return withPrefix([0xeb, rel & 0xff]);
    }
    const rel = pass === 1 ? 0 : target - (pc + prefixBytes.length + 3);
    return withPrefix([m === 'JMP' ? 0xe9 : 0xe8, ...encodeWordLE(rel)]);
  }

  if (m === 'PUSH' || m === 'POP') {
    if (stmt.operands.length !== 1) return { bytes: [], error: `${m} expects one operand` };
    const op = parseMasmOperand(stmt.operands[0], ctx, pass);
    if (!op) return { bytes: [], error: `Invalid operand for ${m}: ${stmt.operands[0]}` };
    if (op.kind === 'reg16') return withPrefix([(m === 'PUSH' ? 0x50 : 0x58) + op.code]);
    if (op.kind === 'seg') {
      if (m === 'POP' && op.name === 'CS') return { bytes: [], error: 'POP CS is invalid on Intel 8086' };
      return withPrefix([op.code * 8 + (m === 'PUSH' ? 0x06 : 0x07)]);
    }
    if (op.kind === 'mem') {
      return m === 'PUSH'
        ? withPrefix([0xff, encodeModRm(op.mod, 6, op.rm), ...op.dispBytes], op.segPrefix)
        : withPrefix([0x8f, encodeModRm(op.mod, 0, op.rm), ...op.dispBytes], op.segPrefix);
    }
    return { bytes: [], error: `Unsupported operand for ${m}: ${stmt.operands[0]}` };
  }

  if (m === 'INC' || m === 'DEC') {
    if (stmt.operands.length !== 1) return { bytes: [], error: `${m} expects one operand` };
    const op = parseMasmOperand(stmt.operands[0], ctx, pass);
    if (!op) return { bytes: [], error: `Invalid operand for ${m}: ${stmt.operands[0]}` };
    const ext = m === 'INC' ? 0 : 1;
    if (op.kind === 'reg16') return withPrefix([(m === 'INC' ? 0x40 : 0x48) + op.code]);
    if (op.kind === 'reg8') return withPrefix([0xfe, encodeModRm(3, ext, op.code)]);
    if (op.kind === 'mem') {
      const size = op.sizeHint ?? 1;
      return withPrefix([size === 2 ? 0xff : 0xfe, encodeModRm(op.mod, ext, op.rm), ...op.dispBytes], op.segPrefix);
    }
    return { bytes: [], error: `Unsupported operand for ${m}: ${stmt.operands[0]}` };
  }

  if (m === 'NOT' || m === 'NEG' || m === 'MUL' || m === 'IMUL' || m === 'DIV' || m === 'IDIV') {
    if (stmt.operands.length !== 1) return { bytes: [], error: `${m} expects one operand` };
    const extMap: Record<string, number> = { NOT: 2, NEG: 3, MUL: 4, IMUL: 5, DIV: 6, IDIV: 7 };
    const op = parseMasmOperand(stmt.operands[0], ctx, pass);
    if (!op) return { bytes: [], error: `Invalid operand for ${m}: ${stmt.operands[0]}` };
    if (op.kind === 'reg8') return withPrefix([0xf6, encodeModRm(3, extMap[m], op.code)]);
    if (op.kind === 'reg16') return withPrefix([0xf7, encodeModRm(3, extMap[m], op.code)]);
    if (op.kind === 'mem') {
      const size = op.sizeHint ?? 1;
      return withPrefix([size === 2 ? 0xf7 : 0xf6, encodeModRm(op.mod, extMap[m], op.rm), ...op.dispBytes], op.segPrefix);
    }
    return { bytes: [], error: `Unsupported operand for ${m}: ${stmt.operands[0]}` };
  }

  if (m in SHIFT_EXT) {
    if (stmt.operands.length !== 2) return { bytes: [], error: `${m} expects destination and count (1 or CL)` };
    const dst = parseMasmOperand(stmt.operands[0], ctx, pass);
    const cnt = parseMasmOperand(stmt.operands[1], ctx, pass);
    const ext = SHIFT_EXT[m];
    if (!dst || !cnt) return { bytes: [], error: `Invalid ${m} operands` };
    if (dst.kind !== 'reg8' && dst.kind !== 'reg16' && dst.kind !== 'mem') {
      return { bytes: [], error: `Unsupported destination for ${m}` };
    }
    const isWord = dst.kind === 'reg16' || (dst.kind === 'mem' && dst.sizeHint === 2);
    const mod = dst.kind === 'mem' ? dst.mod : 3;
    const rm = dst.kind === 'mem' ? dst.rm : dst.code;
    const disp = dst.kind === 'mem' ? dst.dispBytes : [];
    const seg = dst.kind === 'mem' ? dst.segPrefix : undefined;
    if (cnt.kind === 'imm' && cnt.value === 1) {
      return withPrefix([isWord ? 0xd1 : 0xd0, encodeModRm(mod, ext, rm), ...disp], seg);
    }
    if (cnt.kind === 'reg8' && cnt.name === 'CL') {
      return withPrefix([isWord ? 0xd3 : 0xd2, encodeModRm(mod, ext, rm), ...disp], seg);
    }
    return { bytes: [], error: `${m} shift count must be 1 or CL on Intel 8086` };
  }

  if (m === 'LEA') {
    if (stmt.operands.length !== 2) return { bytes: [], error: 'LEA expects a 16-bit register and memory operand' };
    const dst = parseMasmOperand(stmt.operands[0], ctx, pass);
    const src = parseMasmOperand(stmt.operands[1], ctx, pass);
    if (dst?.kind === 'reg16' && src?.kind === 'mem') {
      return withPrefix([0x8d, encodeModRm(src.mod, dst.code, src.rm), ...src.dispBytes], src.segPrefix);
    }
    if (dst?.kind === 'reg16' && src?.kind === 'label') {
      // Forward reference to data symbol during pass 1
      return withPrefix([0x8d, encodeModRm(0, dst.code, 6), 0, 0]);
    }
    return { bytes: [], error: `Invalid LEA operands: ${stmt.operands.join(', ')}` };
  }

  if (m === 'XCHG') {
    if (stmt.operands.length !== 2) return { bytes: [], error: 'XCHG expects two operands' };
    const a = parseMasmOperand(stmt.operands[0], ctx, pass);
    const b = parseMasmOperand(stmt.operands[1], ctx, pass);
    if (a?.kind === 'reg16' && b?.kind === 'reg16') {
      if (a.name === 'AX') return withPrefix([0x90 + b.code]);
      if (b.name === 'AX') return withPrefix([0x90 + a.code]);
      return withPrefix([0x87, encodeModRm(3, b.code, a.code)]);
    }
    if (a?.kind === 'reg8' && b?.kind === 'reg8') return withPrefix([0x86, encodeModRm(3, b.code, a.code)]);
    if (a?.kind === 'reg8' && b?.kind === 'mem') return withPrefix([0x86, encodeModRm(b.mod, a.code, b.rm), ...b.dispBytes], b.segPrefix);
    if (a?.kind === 'mem' && b?.kind === 'reg8') return withPrefix([0x86, encodeModRm(a.mod, b.code, a.rm), ...a.dispBytes], a.segPrefix);
    if (a?.kind === 'reg16' && b?.kind === 'mem') return withPrefix([0x87, encodeModRm(b.mod, a.code, b.rm), ...b.dispBytes], b.segPrefix);
    if (a?.kind === 'mem' && b?.kind === 'reg16') return withPrefix([0x87, encodeModRm(a.mod, b.code, a.rm), ...a.dispBytes], a.segPrefix);
    return { bytes: [], error: `Unsupported XCHG operands: ${stmt.operands.join(', ')}` };
  }

  if (m === 'IN' || m === 'OUT') {
    if (stmt.operands.length !== 2) return { bytes: [], error: `${m} expects two operands` };
    const a = parseMasmOperand(stmt.operands[0], ctx, pass);
    const b = parseMasmOperand(stmt.operands[1], ctx, pass);
    if (m === 'IN') {
      if (a?.kind === 'reg8' && a.name === 'AL' && b?.kind === 'imm') return withPrefix([0xe4, b.value & 0xff]);
      if (a?.kind === 'reg16' && a.name === 'AX' && b?.kind === 'imm') return withPrefix([0xe5, b.value & 0xff]);
      if (a?.kind === 'reg8' && a.name === 'AL' && b?.kind === 'reg16' && b.name === 'DX') return withPrefix([0xec]);
      if (a?.kind === 'reg16' && a.name === 'AX' && b?.kind === 'reg16' && b.name === 'DX') return withPrefix([0xed]);
      return { bytes: [], error: 'IN supports AL/AX with imm8 or DX' };
    }
    if (b?.kind === 'reg8' && b.name === 'AL' && a?.kind === 'imm') return withPrefix([0xe6, a.value & 0xff]);
    if (b?.kind === 'reg16' && b.name === 'AX' && a?.kind === 'imm') return withPrefix([0xe7, a.value & 0xff]);
    if (b?.kind === 'reg8' && b.name === 'AL' && a?.kind === 'reg16' && a.name === 'DX') return withPrefix([0xee]);
    if (b?.kind === 'reg16' && b.name === 'AX' && a?.kind === 'reg16' && a.name === 'DX') return withPrefix([0xef]);
    return { bytes: [], error: 'OUT supports imm8 or DX with AL/AX' };
  }

  if (m === 'MOV') {
    if (stmt.operands.length !== 2) return { bytes: [], error: 'MOV expects two operands' };
    const dst = parseMasmOperand(stmt.operands[0], ctx, pass);
    const src = parseMasmOperand(stmt.operands[1], ctx, pass);
    if (!dst || !src) return { bytes: [], error: `Invalid MOV operands: ${stmt.operands.join(', ')}` };

    if (dst.kind === 'reg8' && src.kind === 'imm') {
      return withPrefix([0xb0 + dst.code, src.value & 0xff]);
    }
    if (dst.kind === 'reg16' && src.kind === 'imm') {
      const relocs = src.isDataReloc ? [{ offset: 1, target: 'data' as const }] : undefined;
      return withPrefix([0xb8 + dst.code, ...encodeWordLE(src.value)], undefined, relocs);
    }
    if (dst.kind === 'reg16' && src.kind === 'label') {
      const addr = pass === 1 ? 0 : (ctx.codeSymbols[src.name] ?? ctx.dataSymbols[src.name]);
      if (addr === undefined) return { bytes: [], error: `Undefined symbol: ${src.name}` };
      return withPrefix([0xb8 + dst.code, ...encodeWordLE(addr)]);
    }
    if (dst.kind === 'reg8' && src.kind === 'reg8') {
      return withPrefix([0x88, encodeModRm(3, src.code, dst.code)]);
    }
    if (dst.kind === 'reg16' && src.kind === 'reg16') {
      return withPrefix([0x89, encodeModRm(3, src.code, dst.code)]);
    }
    if (dst.kind === 'reg8' && src.kind === 'mem') {
      return withPrefix([0x8a, encodeModRm(src.mod, dst.code, src.rm), ...src.dispBytes], src.segPrefix);
    }
    if (dst.kind === 'reg16' && src.kind === 'mem') {
      return withPrefix([0x8b, encodeModRm(src.mod, dst.code, src.rm), ...src.dispBytes], src.segPrefix);
    }
    if (dst.kind === 'mem' && src.kind === 'reg8') {
      return withPrefix([0x88, encodeModRm(dst.mod, src.code, dst.rm), ...dst.dispBytes], dst.segPrefix);
    }
    if (dst.kind === 'mem' && src.kind === 'reg16') {
      return withPrefix([0x89, encodeModRm(dst.mod, src.code, dst.rm), ...dst.dispBytes], dst.segPrefix);
    }
    if (dst.kind === 'mem' && src.kind === 'imm') {
      const size = dst.sizeHint ?? src.explicitSize ?? 1;
      if (size === 2) {
        return withPrefix([0xc7, encodeModRm(dst.mod, 0, dst.rm), ...dst.dispBytes, ...encodeWordLE(src.value)], dst.segPrefix);
      }
      return withPrefix([0xc6, encodeModRm(dst.mod, 0, dst.rm), ...dst.dispBytes, src.value & 0xff], dst.segPrefix);
    }
    if (dst.kind === 'seg' && src.kind === 'reg16') {
      if (dst.name === 'CS') return { bytes: [], error: 'Cannot MOV into CS' };
      return withPrefix([0x8e, encodeModRm(3, dst.code, src.code)]);
    }
    if (dst.kind === 'reg16' && src.kind === 'seg') {
      return withPrefix([0x8c, encodeModRm(3, src.code, dst.code)]);
    }
    if (dst.kind === 'seg' && src.kind === 'mem') {
      if (dst.name === 'CS') return { bytes: [], error: 'Cannot MOV into CS' };
      return withPrefix([0x8e, encodeModRm(src.mod, dst.code, src.rm), ...src.dispBytes], src.segPrefix);
    }
    if (dst.kind === 'mem' && src.kind === 'seg') {
      return withPrefix([0x8c, encodeModRm(dst.mod, src.code, dst.rm), ...dst.dispBytes], dst.segPrefix);
    }
    return { bytes: [], error: `Unsupported MOV operands: ${stmt.operands.join(', ')}` };
  }

  if (m === 'TEST') {
    if (stmt.operands.length !== 2) return { bytes: [], error: 'TEST expects two operands' };
    const dst = parseMasmOperand(stmt.operands[0], ctx, pass);
    const src = parseMasmOperand(stmt.operands[1], ctx, pass);
    if (!dst || !src) return { bytes: [], error: `Invalid TEST operands: ${stmt.operands.join(', ')}` };
    if (dst.kind === 'reg8' && src.kind === 'reg8') return withPrefix([0x84, encodeModRm(3, src.code, dst.code)]);
    if (dst.kind === 'reg16' && src.kind === 'reg16') return withPrefix([0x85, encodeModRm(3, src.code, dst.code)]);
    if (dst.kind === 'reg8' && src.kind === 'mem') return withPrefix([0x84, encodeModRm(src.mod, dst.code, src.rm), ...src.dispBytes], src.segPrefix);
    if (dst.kind === 'reg16' && src.kind === 'mem') return withPrefix([0x85, encodeModRm(src.mod, dst.code, src.rm), ...src.dispBytes], src.segPrefix);
    if (dst.kind === 'mem' && src.kind === 'reg8') return withPrefix([0x84, encodeModRm(dst.mod, src.code, dst.rm), ...dst.dispBytes], dst.segPrefix);
    if (dst.kind === 'mem' && src.kind === 'reg16') return withPrefix([0x85, encodeModRm(dst.mod, src.code, dst.rm), ...dst.dispBytes], dst.segPrefix);
    if (dst.kind === 'reg8' && dst.name === 'AL' && src.kind === 'imm') return withPrefix([0xa8, src.value & 0xff]);
    if (dst.kind === 'reg16' && dst.name === 'AX' && src.kind === 'imm') return withPrefix([0xa9, ...encodeWordLE(src.value)]);
    if (dst.kind === 'reg8' && src.kind === 'imm') return withPrefix([0xf6, encodeModRm(3, 0, dst.code), src.value & 0xff]);
    if (dst.kind === 'reg16' && src.kind === 'imm') return withPrefix([0xf7, encodeModRm(3, 0, dst.code), ...encodeWordLE(src.value)]);
    if (dst.kind === 'mem' && src.kind === 'imm') {
      const size = dst.sizeHint ?? 1;
      if (size === 2) return withPrefix([0xf7, encodeModRm(dst.mod, 0, dst.rm), ...dst.dispBytes, ...encodeWordLE(src.value)], dst.segPrefix);
      return withPrefix([0xf6, encodeModRm(dst.mod, 0, dst.rm), ...dst.dispBytes, src.value & 0xff], dst.segPrefix);
    }
    return { bytes: [], error: `Unsupported TEST operands: ${stmt.operands.join(', ')}` };
  }

  if (m in ALU_INDEX) {
    if (stmt.operands.length !== 2) return { bytes: [], error: `${m} expects two operands` };
    const opIdx = ALU_INDEX[m];
    const dst = parseMasmOperand(stmt.operands[0], ctx, pass);
    const src = parseMasmOperand(stmt.operands[1], ctx, pass);
    if (!dst || !src) return { bytes: [], error: `Invalid ${m} operands: ${stmt.operands.join(', ')}` };
    if (dst.kind === 'reg8' && src.kind === 'reg8') return withPrefix([opIdx * 8, encodeModRm(3, src.code, dst.code)]);
    if (dst.kind === 'reg16' && src.kind === 'reg16') return withPrefix([opIdx * 8 + 1, encodeModRm(3, src.code, dst.code)]);
    if (dst.kind === 'reg8' && src.kind === 'mem') return withPrefix([opIdx * 8 + 2, encodeModRm(src.mod, dst.code, src.rm), ...src.dispBytes], src.segPrefix);
    if (dst.kind === 'reg16' && src.kind === 'mem') return withPrefix([opIdx * 8 + 3, encodeModRm(src.mod, dst.code, src.rm), ...src.dispBytes], src.segPrefix);
    if (dst.kind === 'mem' && src.kind === 'reg8') return withPrefix([opIdx * 8, encodeModRm(dst.mod, src.code, dst.rm), ...dst.dispBytes], dst.segPrefix);
    if (dst.kind === 'mem' && src.kind === 'reg16') return withPrefix([opIdx * 8 + 1, encodeModRm(dst.mod, src.code, dst.rm), ...dst.dispBytes], dst.segPrefix);
    if (dst.kind === 'reg8' && src.kind === 'imm') {
      if (dst.name === 'AL') return withPrefix([opIdx * 8 + 4, src.value & 0xff]);
      return withPrefix([0x80, encodeModRm(3, opIdx, dst.code), src.value & 0xff]);
    }
    if (dst.kind === 'reg16' && src.kind === 'imm') {
      if (dst.name === 'AX') return withPrefix([opIdx * 8 + 5, ...encodeWordLE(src.value)]);
      return withPrefix([0x81, encodeModRm(3, opIdx, dst.code), ...encodeWordLE(src.value)]);
    }
    if (dst.kind === 'mem' && src.kind === 'imm') {
      const size = dst.sizeHint ?? 1;
      if (size === 2) {
        return withPrefix([0x81, encodeModRm(dst.mod, opIdx, dst.rm), ...dst.dispBytes, ...encodeWordLE(src.value)], dst.segPrefix);
      }
      return withPrefix([0x80, encodeModRm(dst.mod, opIdx, dst.rm), ...dst.dispBytes, src.value & 0xff], dst.segPrefix);
    }
    return { bytes: [], error: `Unsupported ${m} operands: ${stmt.operands.join(', ')}` };
  }

  return { bytes: [], error: `Unsupported or unknown mnemonic: ${m}` };
}

export function isMasmSmallModelSource(source: string): boolean {
  return /^\s*(\.model|\.stack|\.data|\.code|end\s+\w+|.*\bmacro\b|.*\bproc\b|.*\bequ\b|.*@data\b|.*\bdup\s*\()/im.test(
    source,
  );
}

/**
 * Two-pass MASM/Emu8086 small-model assembler producing a relocatable `ProgramImage`.
 */
export function assembleMasmSmall(source: string): AssembleResult {
  const pre = preprocessMasmMacros(source);
  const diagnostics: AssemblerDiagnostic[] = [...pre.diagnostics];
  const statements = parseStatements(pre.lines);

  const ctx: SymbolContext = {
    equates: {},
    dataSymbols: {},
    dataSymbolSizes: {},
    codeSymbols: {},
    currentPc: 0,
  };

  let section: Section = 'none';
  let stackSize = 0x0200;
  let entryLabel: string | undefined;

  // First pass: collect EQU, data symbols & dataBytes, code symbols & code size
  let dataPc = 0;
  let codePc = 0;
  const dataPass1Bytes: number[] = [];
  const dataStatements: Array<{ stmt: ParsedStatement; offset: number }> = [];
  const codeStatements: Array<{ stmt: ParsedStatement; offset: number }> = [];

  for (const stmt of statements) {
    const mn = stmt.mnemonic;

    if (mn === '.MODEL' || mn === 'TITLE' || mn === 'PAGE' || mn === 'NAME' || mn === 'ASSUME' || mn === 'ENDP') {
      continue;
    }

    if (mn === '.STACK') {
      section = 'stack';
      if (stmt.operands.length > 0) {
        const val = evalConstExpr(stmt.operands[0], ctx, false);
        if (val === null || val <= 0 || val > 0xfff0) {
          diagnostics.push({
            line: stmt.lineNumber,
            column: 1,
            severity: 'error',
            message: `Invalid .STACK size: ${stmt.operands[0]}`,
          });
        } else {
          stackSize = (val + 1) & ~1;
        }
      }
      continue;
    }

    if (mn === '.DATA') {
      section = 'data';
      continue;
    }

    if (mn === '.CODE') {
      section = 'code';
      continue;
    }

    if (mn === 'END') {
      if (stmt.operands[0]) {
        entryLabel = stmt.operands[0].trim().toUpperCase();
      }
      break;
    }

    if (mn === 'EQU' || mn === '=') {
      if (!stmt.label) {
        diagnostics.push({
          line: stmt.lineNumber,
          column: 1,
          severity: 'error',
          message: `${mn} requires a constant name`,
        });
        continue;
      }
      ctx.currentPc = section === 'data' ? dataPc : codePc;
      const expr = stmt.operands.join(', ');
      const val = evalConstExpr(expr, ctx, false);
      if (val === null) {
        diagnostics.push({
          line: stmt.lineNumber,
          column: 1,
          severity: 'error',
          message: `Cannot evaluate constant ${stmt.label} ${mn} ${expr}`,
        });
      } else {
        ctx.equates[stmt.label] = val;
      }
      continue;
    }

    if (section === 'data' || mn === 'DB' || mn === 'DW') {
      if (section === 'data' && stmt.label) {
        ctx.dataSymbols[stmt.label] = dataPc;
        if (mn === 'DB') ctx.dataSymbolSizes[stmt.label] = 1;
        else if (mn === 'DW') ctx.dataSymbolSizes[stmt.label] = 2;
      } else if (section === 'code' && stmt.label) {
        ctx.codeSymbols[stmt.label] = codePc;
      }

      if (mn === 'DB' || mn === 'DW') {
        const width: 1 | 2 = mn === 'DW' ? 2 : 1;
        if (section === 'data') {
          ctx.currentPc = dataPc;
          const enc = encodeDataItems(stmt.operands, width, ctx, 1);
          if (enc.error) {
            diagnostics.push({
              line: stmt.lineNumber,
              column: 1,
              severity: 'error',
              message: enc.error,
            });
          } else {
            dataStatements.push({ stmt, offset: dataPc });
            dataPass1Bytes.push(...enc.bytes);
            dataPc += enc.bytes.length;
          }
        } else {
          // Inline DB/DW inside code section
          ctx.currentPc = codePc;
          const enc = encodeDataItems(stmt.operands, width, ctx, 1);
          if (enc.error) {
            diagnostics.push({
              line: stmt.lineNumber,
              column: 1,
              severity: 'error',
              message: enc.error,
            });
          } else {
            codeStatements.push({ stmt, offset: codePc });
            codePc += enc.bytes.length;
          }
        }
      }
      continue;
    }

    // Code section (or default section if omitted)
    if (section === 'none') {
      section = 'code';
    }

    if (stmt.label) {
      if (stmt.label in ctx.codeSymbols) {
        diagnostics.push({
          line: stmt.lineNumber,
          column: 1,
          severity: 'error',
          message: `Duplicate label: ${stmt.label}`,
        });
      } else {
        ctx.codeSymbols[stmt.label] = codePc;
      }
    }

    if (!mn || mn === 'PROC') continue;

    if (mn === 'ORG') {
      const val = stmt.operands[0] ? evalConstExpr(stmt.operands[0], ctx, false) : null;
      if (val === null) {
        diagnostics.push({
          line: stmt.lineNumber,
          column: 1,
          severity: 'error',
          message: `Invalid ORG value: ${stmt.operands[0] ?? ''}`,
        });
      } else {
        codePc = val & 0xffff;
      }
      continue;
    }

    ctx.currentPc = codePc;
    const encoded = encodeCodeStatement(stmt, codePc, ctx, 1);
    if (encoded.error) {
      diagnostics.push({
        line: stmt.lineNumber,
        column: 1,
        severity: 'error',
        message: encoded.error,
      });
    } else {
      codeStatements.push({ stmt, offset: codePc });
      codePc = (codePc + encoded.bytes.length) & 0xffff;
    }
  }

  // Pass 2: finalize data segment bytes (resolves pointer tables like `dw q1, q2, q3`)
  const dataBytes: number[] = [];
  for (const item of dataStatements) {
    const width: 1 | 2 = item.stmt.mnemonic === 'DW' ? 2 : 1;
    ctx.currentPc = item.offset;
    const enc = encodeDataItems(item.stmt.operands, width, ctx, 2);
    if (enc.error) {
      diagnostics.push({
        line: item.stmt.lineNumber,
        column: 1,
        severity: 'error',
        message: enc.error,
      });
    } else {
      dataBytes.push(...enc.bytes);
    }
  }

  // Pass 2: finalize code segment bytes, relocations, and source map
  const codeBytes: number[] = [];
  const sourceMap: SourceMapEntry[] = [];
  const relocations: SegmentRelocation[] = [];

  if (!diagnostics.some((d) => d.severity === 'error')) {
    for (const item of codeStatements) {
      const { stmt, offset } = item;
      ctx.currentPc = offset;

      if (stmt.mnemonic === 'DB' || stmt.mnemonic === 'DW') {
        const width: 1 | 2 = stmt.mnemonic === 'DW' ? 2 : 1;
        const enc = encodeDataItems(stmt.operands, width, ctx, 2);
        if (enc.error) {
          diagnostics.push({
            line: stmt.lineNumber,
            column: 1,
            severity: 'error',
            message: enc.error,
          });
          continue;
        }
        codeBytes.push(...enc.bytes);
        sourceMap.push({
          line: stmt.lineNumber,
          address: offset,
          length: enc.bytes.length,
          bytes: enc.bytes,
          source: stmt.raw,
          macroOrigin: stmt.macroOrigin,
        });
        continue;
      }

      const encoded = encodeCodeStatement(stmt, offset, ctx, 2);
      if (encoded.error) {
        diagnostics.push({
          line: stmt.lineNumber,
          column: 1,
          severity: 'error',
          message: encoded.error,
        });
        continue;
      }

      if (encoded.relocOffsets) {
        for (const r of encoded.relocOffsets) {
          relocations.push({
            inSegment: 'code',
            offset: offset + r.offset,
            target: r.target,
          });
        }
      }

      codeBytes.push(...encoded.bytes);
      sourceMap.push({
        line: stmt.lineNumber,
        address: offset,
        length: encoded.bytes.length,
        bytes: encoded.bytes,
        source: stmt.raw,
        macroOrigin: stmt.macroOrigin,
      });
    }
  }

  let entryOffset = 0;
  if (entryLabel) {
    if (entryLabel in ctx.codeSymbols) {
      entryOffset = ctx.codeSymbols[entryLabel];
    } else {
      diagnostics.push({
        line: 1,
        column: 1,
        severity: 'error',
        message: `Entry point label not found: ${entryLabel}`,
      });
    }
  }

  const codeParagraphs = Math.max(16, Math.ceil((codeBytes.length + 16) / 16));
  const dataParagraphs = Math.max(16, Math.ceil((Math.max(dataBytes.length, dataPass1Bytes.length) + 16) / 16));
  const codeSegment = 0x1000;
  const dataSegment = codeSegment + codeParagraphs;
  const stackSegment = dataSegment + dataParagraphs;

  const success = diagnostics.every((d) => d.severity !== 'error');
  const programImage: ProgramImage | undefined = success
    ? {
        model: 'small',
        codeBytes: new Uint8Array(codeBytes),
        dataBytes: new Uint8Array(dataBytes),
        codeSegment,
        dataSegment,
        stackSegment,
        stackSize,
        initialSp: stackSize,
        entryOffset,
        dataSymbols: { ...ctx.dataSymbols },
        codeSymbols: { ...ctx.codeSymbols },
        relocations,
      }
    : undefined;

  return {
    success,
    bytes: new Uint8Array(codeBytes),
    origin: entryOffset,
    labels: { ...ctx.codeSymbols, ...ctx.dataSymbols },
    sourceMap,
    diagnostics,
    cacheHit: false,
    isMasmModel: true,
    entryOffset,
    expandedLineCount: pre.lines.length,
    programImage,
  };
}
