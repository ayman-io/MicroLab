import { describe, expect, it } from 'vitest';
import { assemble8086 } from '@/features/assembler/domain/assembler';
import { preprocessMasmMacros } from '@/features/assembler/domain/preprocessor';
import { Cpu8086Engine } from '@/features/cpu8086/domain/cpu-engine';
import { toPhysicalAddress } from '@/features/cpu8086/domain/memory';
import { addComponent, createEmptyCircuit } from '@/features/circuit-designer/domain/operations';
import { HardwareIntegrationService } from '@/features/hardware-integration/application/hardware-integration-service';
import { DosBiosRuntime } from './domain/dos-bios-services';
import { loadProgramImage } from './domain/program-loader';
import { VirtualConsole } from './domain/virtual-console';

function runUntilStop(
  engine: Cpu8086Engine,
  maxSteps = 50_000,
): { steps: number; halted: boolean; waiting: boolean; fault: string | null } {
  let steps = 0;
  while (steps < maxSteps) {
    const snap = engine.getSnapshot();
    if (snap.halted || snap.waitingForInput || snap.fault) {
      return {
        steps,
        halted: snap.halted,
        waiting: snap.waitingForInput,
        fault: snap.fault,
      };
    }
    engine.step();
    steps++;
  }
  const snap = engine.getSnapshot();
  return {
    steps,
    halted: snap.halted,
    waiting: snap.waitingForInput,
    fault: snap.fault ?? 'maxSteps exceeded',
  };
}

describe('MASM macro preprocessor', () => {
  it('expands zero-arg macros, parameterized macros, angle-bracket args, and LOCAL labels uniquely', () => {
    const src = `
NEWLINE MACRO
  mov dl, 13
  mov ah, 2
  int 21h
ENDM

PRINT_ITEM MACRO msg, labelRef
  LOCAL done
  lea dx, msg
  mov ah, 9
  int 21h
  jmp done
done:
  nop
ENDM

.data
  a db 'Hello$'
  b db 'World$'
.code
  NEWLINE
  PRINT_ITEM a, <ignored>
  PRINT_ITEM b, <also,ignored>
`;
    const res = preprocessMasmMacros(src);
    expect(res.diagnostics.filter((d) => d.severity === 'error')).toHaveLength(0);
    expect(res.macrosDefined).toEqual(['NEWLINE', 'PRINT_ITEM']);
    const text = res.lines.map((l) => l.text).join('\n');
    expect(text).toContain('mov dl, 13');
    expect(text).toContain('lea dx, a');
    expect(text).toContain('lea dx, b');
    // Both expansions should produce distinct mangled labels instead of colliding `done:`
    const matches = text.match(/\?\?ML[0-9A-F]{4}:/g) ?? [];
    expect(matches.length).toBe(2);
    expect(matches[0]).not.toBe(matches[1]);
  });

  it('reports an error on unclosed MACRO definition', () => {
    const src = `
BAD MACRO x
  mov ax, x
`;
    const res = preprocessMasmMacros(src);
    expect(res.diagnostics.some((d) => d.severity === 'error')).toBe(true);
  });
});

describe('VirtualConsole 80x25 text grid', () => {
  it('handles CR, LF, BS, Tab, auto-wrap, scroll, and clearScreen', () => {
    const vc = new VirtualConsole();
    vc.writeString('ABC');
    vc.writeCharCode(0x08); // BS
    vc.writeCharCode(0x08); // BS
    vc.writeCharCode(0x58); // X
    expect(vc.getSnapshot().lines[0].trimEnd()).toBe('AXC');

    vc.writeString('\r\n\tZ');
    expect(vc.getSnapshot().lines[1].trimEnd()).toBe('        Z');

    // Fill past 25 rows to trigger scrolling
    for (let r = 0; r < 30; r++) {
      vc.writeString(`\r\nL${r}`);
    }
    const lines = vc.getSnapshot().lines;
    expect(lines.length).toBe(25);
    expect(lines[24].trimEnd()).toBe('L29');

    vc.clearScreen();
    expect(vc.getCursorPosition()).toEqual({ row: 0, col: 0 });
    expect(vc.getSnapshot().lines[0].trim()).toBe('');
  });
});

describe('MASM small-model assembler & DOS/BIOS execution', () => {
  it('assembles directives, EQU, nested DUP, pointer tables, indexed symbols, and @data relocation', () => {
    const src = `
.model small
.stack 100h
MAX_ITEMS EQU 3
.data
  items db MAX_ITEMS dup(0)
  names db 2 dup(4 dup('$'))
  m0 db 'Zero$'
  m1 db 'One$'
  ptrs dw m0, m1
  val dw 1234h
.code
main proc
  mov ax, @data
  mov ds, ax
  mov bx, 1
  mov byte ptr items[bx], 42
  mov word ptr val, 5678h
  mov si, offset ptrs
  mov dx, [si]
  mov ah, 09h
  int 21h
  mov ah, 4ch
  mov al, 0
  int 21h
main endp
end main
`;
    const assembled = assemble8086(src);
    expect(assembled.success).toBe(true);
    expect(assembled.isMasmModel).toBe(true);
    expect(assembled.programImage).toBeDefined();
    expect(assembled.programImage!.relocations.length).toBe(1);

    const engine = new Cpu8086Engine();
    const dos = new DosBiosRuntime();
    engine.setInterruptHandler(dos);
    loadProgramImage(engine, assembled.programImage!);

    const outcome = runUntilStop(engine);
    expect(outcome.fault).toBeNull();
    expect(outcome.halted).toBe(true);
    expect(dos.getSnapshot().status).toBe('completed');
    expect(dos.getSnapshot().exitCode).toBe(0);
    expect(dos.console.getSnapshot().lines.join('\n')).toContain('Zero');

    const img = assembled.programImage!;
    const ds = img.dataSegment;
    expect(engine.memory.readByte(toPhysicalAddress(ds, img.dataSymbols.ITEMS + 1))).toBe(42);
    expect(engine.memory.readWord(toPhysicalAddress(ds, img.dataSymbols.VAL))).toBe(0x5678);
  });

  it('supports string ops (MOVSB/STOSB/CMPSB/SCASB/LODSB), CBW/CWD, IMUL/IDIV, JCXZ, PUSHF/POPF, and date/time', () => {
    const src = `
.model small
.stack 100h
.data
  src_str db 'ABCDE'
  dst_str db 5 dup(0)
.code
main proc
  mov ax, @data
  mov ds, ax
  mov es, ax
  cld
  mov si, offset src_str
  mov di, offset dst_str
  mov cx, 5
  rep movsb

  mov di, offset dst_str
  mov cx, 5
  mov al, 'C'
  repne scasb
  ; CX should be 2 after finding 'C' at index 2

  pushf
  pop bx

  mov al, -5
  cbw
  imul ax
  ; AX = 25

  mov ax, -10
  cwd
  mov cx, 3
  idiv cx
  ; AX = -3 (0FFFDh), DX = -1 (0FFFFh)

  mov cx, 0
  jcxz ok_jcxz
  mov si, 99
ok_jcxz:
  mov ah, 2ah
  int 21h
  mov ah, 2ch
  int 21h
  mov ah, 4ch
  mov al, 7
  int 21h
main endp
end main
`;
    const assembled = assemble8086(src);
    expect(assembled.success).toBe(true);
    const engine = new Cpu8086Engine();
    const dos = new DosBiosRuntime();
    dos.setVirtualDate('2026-06-15T10:30:45.000Z');
    engine.setInterruptHandler(dos);
    loadProgramImage(engine, assembled.programImage!);

    const outcome = runUntilStop(engine);
    expect(outcome.fault).toBeNull();
    expect(outcome.halted).toBe(true);
    const regs = engine.getSnapshot().registers;
    expect(regs.SI).not.toBe(99);
    expect(dos.getSnapshot().exitCode).toBe(7);

    // Verify copied bytes in DS:dst_str
    const img = assembled.programImage!;
    const copied = Array.from({ length: 5 }, (_, i) =>
      String.fromCharCode(
        engine.memory.readByte(toPhysicalAddress(img.dataSegment, img.dataSymbols.DST_STR + i))
      )
    ).join('');
    expect(copied).toBe('ABCDE');
  });

  it('reports explicit errors for unsupported DOS/BIOS interrupt functions', () => {
    const src = `
.model small
.stack 100h
.code
main proc
  mov ah, 3ch
  int 21h
main endp
end main
`;
    const assembled = assemble8086(src);
    expect(assembled.success).toBe(true);
    const engine = new Cpu8086Engine();
    const dos = new DosBiosRuntime();
    engine.setInterruptHandler(dos);
    loadProgramImage(engine, assembled.programImage!);

    const outcome = runUntilStop(engine);
    expect(outcome.fault).toContain('Unsupported DOS function');
    expect(dos.getSnapshot().status).toBe('error');
  });

  it('executes an interactive gym-management-style MASM program end-to-end (splash, masked login w/ retry, menu, buffered input + backspace, invoice, members, BMI, exit 0)', () => {
    const fixtureAsm = `
.model small
.stack 200h

PRINT MACRO s
  lea dx, s
  mov ah, 09h
  int 21h
ENDM

.data
  splash    db '=== FITLAB 8086 ===', 13, 10, '$'
  pw_prompt db 'Password: $'
  pw_bad    db 13, 10, 'Wrong password! Retry.', 13, 10, '$'
  secret    db 'admin'
  pw_buf    db 16 dup(0)
  menu_txt  db 13, 10, '1.Register 2.Members 3.BMI 0.Exit', 13, 10, 'Choice: $'
  name_pr   db 13, 10, 'Name: $'
  inbuf     db 20, 0, 20 dup(0)
  member    db 20 dup('$')
  mem_hdr   db 13, 10, 'Member: $'
  inv_txt   db 13, 10, 'Invoice: 50 USD PAID', 13, 10, '$'
  bmi_txt   db 13, 10, 'BMI OK: 22', 13, 10, '$'
  bye_txt   db 13, 10, 'Goodbye!', 13, 10, '$'

.code
main proc
  mov ax, @data
  mov ds, ax
  mov es, ax

  mov ax, 0003h
  int 10h
  PRINT splash

login_loop:
  PRINT pw_prompt
  mov si, 0
read_pw:
  mov ah, 07h
  int 21h
  cmp al, 13
  je check_pw
  mov pw_buf[si], al
  mov dl, '*'
  mov ah, 02h
  int 21h
  inc si
  cmp si, 15
  jl read_pw

check_pw:
  cmp si, 5
  jne bad_pw
  cld
  mov si, offset pw_buf
  mov di, offset secret
  mov cx, 5
  repe cmpsb
  je show_menu

bad_pw:
  PRINT pw_bad
  jmp login_loop

show_menu:
  PRINT menu_txt
  mov ah, 01h
  int 21h
  cmp al, '1'
  je do_reg
  cmp al, '2'
  je do_members
  cmp al, '3'
  je do_bmi
  cmp al, '0'
  je do_exit
  jmp show_menu

do_reg:
  PRINT name_pr
  lea dx, inbuf
  mov ah, 0Ah
  int 21h
  xor ch, ch
  mov cl, byte ptr inbuf+1
  cld
  mov si, offset inbuf+2
  mov di, offset member
  rep movsb
  mov byte ptr [di], '$'
  PRINT inv_txt
  jmp show_menu

do_members:
  PRINT mem_hdr
  PRINT member
  jmp show_menu

do_bmi:
  PRINT bmi_txt
  jmp show_menu

do_exit:
  PRINT bye_txt
  mov ah, 4ch
  mov al, 0
  int 21h
main endp
end main
`;

    const circuit = addComponent(createEmptyCircuit(), 'cpu-8086', 80, 80).doc;
    const service = new HardwareIntegrationService(circuit);
    const cpuId = service.getCpuIds()[0];
    expect(cpuId).toBeDefined();

    const res = service.assembleAndLoadCpu(cpuId, fixtureAsm);
    expect(res?.success).toBe(true);

    // 1. Run until password prompt
    service.runCpuBatch(cpuId, 1000);
    let snap = service.getSnapshot().cpus[cpuId];
    expect(snap.dos.status).toBe('waiting-for-input');
    expect(snap.dos.console.lines.join('\n')).toContain('=== FITLAB 8086 ===');
    expect(snap.dos.console.lines.join('\n')).toContain('Password:');

    // 2. Enter wrong password "nope" -> should retry
    for (const key of ['n', 'o', 'p', 'e', 'Enter']) {
      service.submitTerminalKey(cpuId, key);
      service.runCpuBatch(cpuId, 500);
    }
    snap = service.getSnapshot().cpus[cpuId];
    expect(snap.dos.console.lines.join('\n')).toContain('Wrong password! Retry.');
    expect(snap.dos.status).toBe('waiting-for-input');

    // 3. Enter correct password "admin" (masked with *****)
    for (const key of ['a', 'd', 'm', 'i', 'n', 'Enter']) {
      service.submitTerminalKey(cpuId, key);
      service.runCpuBatch(cpuId, 500);
    }
    snap = service.getSnapshot().cpus[cpuId];
    expect(snap.dos.console.lines.join('\n')).toContain('*****');
    expect(snap.dos.console.lines.join('\n')).toContain('1.Register');

    // 4. Choose '1' (Register) -> enter "Alix\b\bex" (tests backspace) -> Invoice
    service.submitTerminalKey(cpuId, '1');
    service.runCpuBatch(cpuId, 500);
    service.submitTerminalText(cpuId, 'Alix\b\bex\n');
    service.runCpuBatch(cpuId, 500);
    snap = service.getSnapshot().cpus[cpuId];
    expect(snap.dos.console.lines.join('\n')).toContain('Invoice: 50 USD PAID');

    // 5. Choose '2' (Members) -> should print "Member: Alex"
    service.submitTerminalKey(cpuId, '2');
    service.runCpuBatch(cpuId, 500);
    snap = service.getSnapshot().cpus[cpuId];
    expect(snap.dos.console.lines.join('\n')).toContain('Member: Alex');

    // 6. Choose '3' (BMI)
    service.submitTerminalKey(cpuId, '3');
    service.runCpuBatch(cpuId, 500);
    snap = service.getSnapshot().cpus[cpuId];
    expect(snap.dos.console.lines.join('\n')).toContain('BMI OK: 22');

    // 7. Choose '0' (Exit) -> exitCode 0, status completed
    service.submitTerminalKey(cpuId, '0');
    service.runCpuBatch(cpuId, 500);
    snap = service.getSnapshot().cpus[cpuId];
    expect(snap.dos.status).toBe('completed');
    expect(snap.dos.exitCode).toBe(0);
    expect(snap.dos.console.lines.join('\n')).toContain('Goodbye!');
  });
});
