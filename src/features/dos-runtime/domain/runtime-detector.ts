import type { AssembleResult } from '@/features/assembler/domain/types';

export type ProgramRuntimeMode = 'dos' | 'hardware' | 'mixed' | 'compute';

export interface RuntimeRequirements {
  usesInt21: boolean;
  usesInt10: boolean;
  usesInt20: boolean;
  usesHardwareIo: boolean;
  needsDosTerminal: boolean;
  mode: ProgramRuntimeMode;
}

const EMPTY_REQUIREMENTS: RuntimeRequirements = {
  usesInt21: false,
  usesInt10: false,
  usesInt20: false,
  usesHardwareIo: false,
  needsDosTerminal: false,
  mode: 'compute',
};

/**
 * Inspects actual assembled machine-code instruction bytes (via `sourceMap`) rather than
 * fragile source-text regexes, so comments/strings mentioning `INT 21h` never trigger false positives.
 *
 * Detects:
 *   - INT 21h (`CD 21`) — DOS console/file/time services
 *   - INT 10h (`CD 10`) — BIOS video services
 *   - INT 20h (`CD 20`) — DOS program terminate
 *   - Hardware I/O opcodes:
 *       IN AL/AX, imm8 (`E4`, `E5`), OUT imm8, AL/AX (`E6`, `E7`)
 *       IN AL/AX, DX (`EC`, `ED`),   OUT DX, AL/AX (`EE`, `EF`)
 */
export function detectRuntimeRequirements(
  assembled: AssembleResult | null
): RuntimeRequirements {
  if (!assembled || !assembled.success) {
    return { ...EMPTY_REQUIREMENTS };
  }

  let usesInt21 = false;
  let usesInt10 = false;
  let usesInt20 = false;
  let usesHardwareIo = false;

  const inspectInstruction = (bytes: number[]) => {
    if (bytes.length === 0) return;
    let idx = 0;
    // Skip segment/lock/rep prefixes
    while (
      idx < bytes.length &&
      (bytes[idx] === 0x26 ||
        bytes[idx] === 0x2e ||
        bytes[idx] === 0x36 ||
        bytes[idx] === 0x3e ||
        bytes[idx] === 0xf0 ||
        bytes[idx] === 0xf2 ||
        bytes[idx] === 0xf3)
    ) {
      idx += 1;
    }
    if (idx >= bytes.length) return;
    const op = bytes[idx];
    if (op === 0xcd && idx + 1 < bytes.length) {
      const vec = bytes[idx + 1];
      if (vec === 0x21) usesInt21 = true;
      else if (vec === 0x10) usesInt10 = true;
      else if (vec === 0x20) usesInt20 = true;
    } else if (
      op === 0xe4 ||
      op === 0xe5 ||
      op === 0xe6 ||
      op === 0xe7 ||
      op === 0xec ||
      op === 0xed ||
      op === 0xee ||
      op === 0xef
    ) {
      usesHardwareIo = true;
    }
  };

  if (assembled.sourceMap.length > 0) {
    for (const entry of assembled.sourceMap) {
      // Skip pure data declarations (DW/DB/DD/RESB/etc.) when inspecting opcodes
      const trimmed = entry.source.trim().toUpperCase();
      if (/^(?:[A-Z_][A-Z0-9_]*\s+)?(?:DB|DW|DD|DQ|DT|RESB|RESW)\b/.test(trimmed)) {
        continue;
      }
      inspectInstruction(entry.bytes);
    }
  } else {
    // Fallback linear scan if sourceMap is unavailable
    const code = assembled.programImage?.codeBytes ?? assembled.bytes;
    for (let i = 0; i < code.length; i++) {
      if (code[i] === 0xcd && i + 1 < code.length) {
        if (code[i + 1] === 0x21) usesInt21 = true;
        if (code[i + 1] === 0x10) usesInt10 = true;
        if (code[i + 1] === 0x20) usesInt20 = true;
        i += 1;
      }
    }
  }

  const needsDosTerminal = usesInt21 || usesInt10 || usesInt20;
  let mode: ProgramRuntimeMode = 'compute';
  if (needsDosTerminal && usesHardwareIo) mode = 'mixed';
  else if (needsDosTerminal) mode = 'dos';
  else if (usesHardwareIo) mode = 'hardware';

  return {
    usesInt21,
    usesInt10,
    usesInt20,
    usesHardwareIo,
    needsDosTerminal,
    mode,
  };
}
