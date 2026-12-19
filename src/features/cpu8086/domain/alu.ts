import { FlagBit } from './types';

const PARITY_TABLE = new Uint8Array(256);
for (let i = 0; i < 256; i++) {
  let ones = 0;
  let v = i;
  while (v > 0) {
    ones += v & 1;
    v >>= 1;
  }
  // PF = 1 when the least-significant byte has an even number of 1 bits.
  PARITY_TABLE[i] = ones % 2 === 0 ? 1 : 0;
}

export function setFlag(flags: number, bit: FlagBit, value: boolean): number {
  return value ? flags | (1 << bit) : flags & ~(1 << bit);
}

export function getFlag(flags: number, bit: FlagBit): boolean {
  return (flags & (1 << bit)) !== 0;
}

function updateSzp(flags: number, result: number, width: 8 | 16): number {
  const mask = width === 8 ? 0xff : 0xffff;
  const signBit = width === 8 ? 0x80 : 0x8000;
  const masked = result & mask;
  let next = flags;
  next = setFlag(next, FlagBit.ZF, masked === 0);
  next = setFlag(next, FlagBit.SF, (masked & signBit) !== 0);
  next = setFlag(next, FlagBit.PF, PARITY_TABLE[masked & 0xff] === 1);
  return next;
}

export interface AluResult {
  value: number;
  flags: number;
}

export function aluAdd(
  a: number,
  b: number,
  flags: number,
  width: 8 | 16,
  withCarry = false
): AluResult {
  const mask = width === 8 ? 0xff : 0xffff;
  const signBit = width === 8 ? 0x80 : 0x8000;
  const carryIn = withCarry && getFlag(flags, FlagBit.CF) ? 1 : 0;
  const av = a & mask;
  const bv = b & mask;
  const sum = av + bv + carryIn;
  const result = sum & mask;

  let next = updateSzp(flags, result, width);
  next = setFlag(next, FlagBit.CF, sum > mask);
  next = setFlag(next, FlagBit.AF, ((av ^ bv ^ result) & 0x10) !== 0);
  next = setFlag(
    next,
    FlagBit.OF,
    ((~(av ^ bv) & (av ^ result)) & signBit) !== 0
  );
  return { value: result, flags: next };
}

export function aluSub(
  a: number,
  b: number,
  flags: number,
  width: 8 | 16,
  withBorrow = false
): AluResult {
  const mask = width === 8 ? 0xff : 0xffff;
  const signBit = width === 8 ? 0x80 : 0x8000;
  const borrowIn = withBorrow && getFlag(flags, FlagBit.CF) ? 1 : 0;
  const av = a & mask;
  const bv = b & mask;
  const diff = av - bv - borrowIn;
  const result = diff & mask;

  let next = updateSzp(flags, result, width);
  next = setFlag(next, FlagBit.CF, diff < 0);
  next = setFlag(next, FlagBit.AF, ((av ^ bv ^ result) & 0x10) !== 0);
  next = setFlag(
    next,
    FlagBit.OF,
    (((av ^ bv) & (av ^ result)) & signBit) !== 0
  );
  return { value: result, flags: next };
}

export function aluInc(a: number, flags: number, width: 8 | 16): AluResult {
  // INC preserves CF on Intel 8086.
  const preservedCf = getFlag(flags, FlagBit.CF);
  const res = aluAdd(a, 1, flags, width, false);
  return {
    value: res.value,
    flags: setFlag(res.flags, FlagBit.CF, preservedCf),
  };
}

export function aluDec(a: number, flags: number, width: 8 | 16): AluResult {
  // DEC preserves CF on Intel 8086.
  const preservedCf = getFlag(flags, FlagBit.CF);
  const res = aluSub(a, 1, flags, width, false);
  return {
    value: res.value,
    flags: setFlag(res.flags, FlagBit.CF, preservedCf),
  };
}

export function aluLogic(
  op: 'AND' | 'OR' | 'XOR',
  a: number,
  b: number,
  flags: number,
  width: 8 | 16
): AluResult {
  const mask = width === 8 ? 0xff : 0xffff;
  const av = a & mask;
  const bv = b & mask;
  const result = op === 'AND' ? av & bv : op === 'OR' ? av | bv : av ^ bv;

  let next = updateSzp(flags, result, width);
  next = setFlag(next, FlagBit.CF, false);
  next = setFlag(next, FlagBit.OF, false);
  next = setFlag(next, FlagBit.AF, false);
  return { value: result, flags: next };
}

export function aluShift(
  op: 'SHL' | 'SHR' | 'SAR' | 'ROL' | 'ROR',
  value: number,
  count: number,
  flags: number,
  width: 8 | 16
): AluResult {
  const mask = width === 8 ? 0xff : 0xffff;
  const signBit = width === 8 ? 0x80 : 0x8000;
  const shiftCount = count & 0x1f;
  let result = value & mask;
  let next = flags;

  if (shiftCount === 0) {
    return { value: result, flags: next };
  }

  let lastBitOut = false;

  if (op === 'SHL') {
    for (let i = 0; i < shiftCount; i++) {
      lastBitOut = (result & signBit) !== 0;
      result = (result << 1) & mask;
    }
    next = updateSzp(next, result, width);
    next = setFlag(next, FlagBit.CF, lastBitOut);
    if (shiftCount === 1) {
      next = setFlag(next, FlagBit.OF, ((result & signBit) !== 0) !== lastBitOut);
    }
  } else if (op === 'SHR') {
    const origSign = (result & signBit) !== 0;
    for (let i = 0; i < shiftCount; i++) {
      lastBitOut = (result & 1) !== 0;
      result = result >>> 1;
    }
    next = updateSzp(next, result, width);
    next = setFlag(next, FlagBit.CF, lastBitOut);
    if (shiftCount === 1) {
      next = setFlag(next, FlagBit.OF, origSign);
    }
  } else if (op === 'SAR') {
    const sign = result & signBit;
    for (let i = 0; i < shiftCount; i++) {
      lastBitOut = (result & 1) !== 0;
      result = (result >>> 1) | sign;
    }
    next = updateSzp(next, result, width);
    next = setFlag(next, FlagBit.CF, lastBitOut);
    if (shiftCount === 1) {
      next = setFlag(next, FlagBit.OF, false);
    }
  } else if (op === 'ROL') {
    for (let i = 0; i < shiftCount; i++) {
      const msb = (result & signBit) !== 0 ? 1 : 0;
      result = ((result << 1) | msb) & mask;
      lastBitOut = msb === 1;
    }
    next = setFlag(next, FlagBit.CF, lastBitOut);
    if (shiftCount === 1) {
      next = setFlag(next, FlagBit.OF, ((result & signBit) !== 0) !== lastBitOut);
    }
  } else {
    for (let i = 0; i < shiftCount; i++) {
      const lsb = result & 1;
      result = (result >>> 1) | (lsb ? signBit : 0);
      lastBitOut = lsb === 1;
    }
    next = setFlag(next, FlagBit.CF, lastBitOut);
    if (shiftCount === 1) {
      const msb = (result & signBit) !== 0;
      const secondMsb = (result & (signBit >>> 1)) !== 0;
      next = setFlag(next, FlagBit.OF, msb !== secondMsb);
    }
  }

  return { value: result, flags: next };
}
