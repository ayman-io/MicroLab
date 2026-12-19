import { assemble8086 } from '@/features/assembler/domain/assembler';
import type { AssembleResult } from '@/features/assembler/domain/types';
import type { CpuSnapshot } from '@/features/cpu8086/domain/types';
import { formatHex } from '@/features/cpu8086/domain/types';
import { INSTRUCTION_REFERENCE } from '@/features/instruction-reference/data/instructions';
import type { PpiSnapshot } from '@/features/ppi8255/domain/ppi8255';

export interface AssistantContext {
  assemblySource: string;
  cpu: CpuSnapshot;
  ppi: PpiSnapshot;
  assembled: AssembleResult | null;
}

export interface AssistantReply {
  title: string;
  facts: string[];
  explanation: string;
  suggestedCode?: {
    label: string;
    code: string;
    verified: boolean;
    diagnostics: string[];
  };
  source: 'offline-rule-engine';
}

export interface AssistantProvider {
  id: string;
  name: string;
  ask(question: string, context: AssistantContext): AssistantReply;
}

/**
 * Offline, zero-API-key grounded educational assistant.
 * Reads ONLY the explicit snapshot passed in; verifies any suggested Assembly
 * through the real assembler before returning it.
 */
export const offlineEducationalAssistant: AssistantProvider = {
  id: 'offline-rule-engine',
  name: 'Offline Lab Guide (Local)',

  ask(question: string, ctx: AssistantContext): AssistantReply {
    const q = question.trim().toLowerCase();
    const regs = ctx.cpu.registers;
    const facts = [
      `AX=${formatHex(regs.AX)}H  BX=${formatHex(regs.BX)}H  CX=${formatHex(regs.CX)}H  DX=${formatHex(regs.DX)}H`,
      `CS:IP=${formatHex(regs.CS)}:${formatHex(regs.IP)}H (step ${ctx.cpu.stepCount})`,
      `Flags: CF=${ctx.cpu.flags.CF ? 1 : 0} ZF=${ctx.cpu.flags.ZF ? 1 : 0} SF=${ctx.cpu.flags.SF ? 1 : 0} OF=${ctx.cpu.flags.OF ? 1 : 0} PF=${ctx.cpu.flags.PF ? 1 : 0} AF=${ctx.cpu.flags.AF ? 1 : 0}`,
      `8255 Ctrl=${formatHex(ctx.ppi.controlWord, 2)}H (PA:${ctx.ppi.portADir.toUpperCase()} OUT=${formatHex(ctx.ppi.portAOut, 2)}H, PB:${ctx.ppi.portBDir.toUpperCase()} IN=${formatHex(ctx.ppi.portBIn, 2)}H)`,
    ];

    // 1. Diagnostics explanation
    if (
      q.includes('error') ||
      q.includes('diagnostic') ||
      q.includes('fail') ||
      q.includes('bug')
    ) {
      if (ctx.cpu.fault) {
        return {
          title: 'Active CPU fault detected',
          facts,
          explanation: `Execution stopped because of a CPU fault: "${ctx.cpu.fault}". Reset the simulation, verify your instruction encoding and jump targets, and check for division by zero or unsupported opcodes.`,
          source: 'offline-rule-engine',
        };
      }
      if (ctx.assembled && !ctx.assembled.success) {
        const first = ctx.assembled.diagnostics[0];
        return {
          title: 'Assembler diagnostic explanation',
          facts: [
            ...facts,
            `Errors found: ${ctx.assembled.diagnostics.length}`,
            ...(first ? [`Line ${first.line}: ${first.message}`] : []),
          ],
          explanation:
            'The assembler rejected one or more lines before loading bytes into memory. Check label spelling, operand widths (8-bit vs 16-bit), hexadecimal suffixes (e.g. 0FFH or 0xFF), and make sure the mnemonic is in the supported subset.',
          source: 'offline-rule-engine',
        };
      }
      return {
        title: 'No active errors',
        facts,
        explanation:
          'There are currently no assembler diagnostics or CPU faults reported in the active snapshot. Use Step to watch each instruction modify registers, flags, and 8255 port outputs.',
        source: 'offline-rule-engine',
      };
    }

    // 2. 8255 PPI example & explanation
    if (
      q.includes('8255') ||
      q.includes('ppi') ||
      q.includes('led') ||
      q.includes('port')
    ) {
      const code = `; Validated 8255 Mode 0 LED Output
ORG 0000H
MOV AL, 80H      ; Mode 0: PA/PB/PC outputs
OUT ${formatHex(ctx.ppi.config.control, 2)}H, AL
MOV AL, 0FH      ; Turn on bits 0-3
OUT ${formatHex(ctx.ppi.config.portA, 2)}H, AL
HLT
`;
      const check = assemble8086(code, 0);
      return {
        title: 'Intel 8255 PPI Mode 0 state',
        facts,
        explanation: `Under the current project port mapping (PA=${formatHex(ctx.ppi.config.portA, 2)}H, PB=${formatHex(ctx.ppi.config.portB, 2)}H, PC=${formatHex(ctx.ppi.config.portC, 2)}H, CR=${formatHex(ctx.ppi.config.control, 2)}H), writing bit 7 = 1 to the control register sets Mode 0 directions. Currently Port A is ${ctx.ppi.portADir} and Port B is ${ctx.ppi.portBDir}.`,
        suggestedCode: {
          label: 'Mode 0 LED starter (assembler-verified)',
          code,
          verified: check.success,
          diagnostics: check.diagnostics.map((d) => `Line ${d.line}: ${d.message}`),
        },
        source: 'offline-rule-engine',
      };
    }

    // 3. Instruction lookup
    const matchedInst = INSTRUCTION_REFERENCE.find((entry) => {
      const tokens = entry.mnemonic.split(/[\/,\s]+/).map((t) => t.toLowerCase());
      return tokens.some((t) => t.length >= 2 && new RegExp(`\\b${t}\\b`).test(q));
    });
    if (matchedInst) {
      return {
        title: `${matchedInst.mnemonic} — ${matchedInst.supported ? 'Supported' : 'Not implemented'}`,
        facts,
        explanation: `${matchedInst.syntax}: ${matchedInst.summary} Affected flags: ${matchedInst.flags}.`,
        source: 'offline-rule-engine',
      };
    }

    // 4. Flags / Registers explanation
    if (q.includes('flag') || q.includes('register') || q.includes('state')) {
      return {
        title: 'Current CPU register & flag snapshot',
        facts,
        explanation: `The CPU is at physical address ${formatHex(ctx.cpu.physicalIp, 5)}H (${ctx.cpu.halted ? 'halted' : 'ready'}). ZF=1 means the last ALU result was zero; CF=1 indicates an unsigned carry or borrow; OF=1 indicates signed overflow.`,
        source: 'offline-rule-engine',
      };
    }

    // Default helpful response
    const demoCode = `; ALU Carry & Zero Flag Demo
ORG 0000H
MOV AL, 0FFH
ADD AL, 01H      ; AL=00H, CF=1, ZF=1, PF=1, AF=1
HLT
`;
    const demoCheck = assemble8086(demoCode, 0);
    return {
      title: 'Offline lab guidance',
      facts,
      explanation:
        'Ask about a specific 8086 instruction (e.g. "explain ADD", "explain LOOP"), the current CPU flags/registers, active assembler errors, or the 8255 PPI configuration. This offline guide runs locally with no API keys or external servers.',
      suggestedCode: {
        label: 'ALU flag check example (assembler-verified)',
        code: demoCode,
        verified: demoCheck.success,
        diagnostics: demoCheck.diagnostics.map((d) => `Line ${d.line}: ${d.message}`),
      },
      source: 'offline-rule-engine',
    };
  },
};
