import type { VirtualConsoleSnapshot } from './types';

export const DOS_CONSOLE_COLS = 80;
export const DOS_CONSOLE_ROWS = 25;

/**
 * Pure 80x25 BIOS/DOS text-mode virtual console device.
 * Completely independent of React, DOM, and CPU execution internals.
 */
export class VirtualConsole {
  readonly cols = DOS_CONSOLE_COLS;
  readonly rows = DOS_CONSOLE_ROWS;
  private buffer: string[] = [];
  private cursorRow = 0;
  private cursorCol = 0;
  private videoMode = 0x03;
  private outputVersion = 0;
  private hasOutput = false;

  constructor() {
    this.resetBuffer();
  }

  private createBlankRow(): string {
    return ' '.repeat(this.cols);
  }

  private resetBuffer(): void {
    this.buffer = Array.from({ length: this.rows }, () => this.createBlankRow());
    this.cursorRow = 0;
    this.cursorCol = 0;
  }

  setVideoMode(mode: number): void {
    this.videoMode = mode & 0xff;
    this.clearScreen();
    this.hasOutput = true;
  }

  clearScreen(): void {
    this.resetBuffer();
    this.outputVersion++;
  }

  setCursorPosition(row: number, col: number): void {
    this.cursorRow = Math.max(0, Math.min(this.rows - 1, row | 0));
    this.cursorCol = Math.max(0, Math.min(this.cols - 1, col | 0));
    this.outputVersion++;
  }

  getCursorPosition(): { row: number; col: number } {
    return { row: this.cursorRow, col: this.cursorCol };
  }

  scrollUp(lines = 1): void {
    const count = Math.max(0, Math.min(this.rows, lines | 0));
    if (count === 0) {
      this.clearScreen();
      return;
    }
    for (let i = 0; i < count; i++) {
      this.buffer.shift();
      this.buffer.push(this.createBlankRow());
    }
    this.cursorRow = Math.max(0, this.cursorRow - count);
    this.outputVersion++;
  }

  writeCharCode(code: number): void {
    const b = code & 0xff;
    this.hasOutput = true;

    if (b === 0x0d) {
      // Carriage return (CR)
      this.cursorCol = 0;
      this.outputVersion++;
      return;
    }
    if (b === 0x0a) {
      // Line feed (LF)
      if (this.cursorRow < this.rows - 1) {
        this.cursorRow++;
      } else {
        this.buffer.shift();
        this.buffer.push(this.createBlankRow());
      }
      this.outputVersion++;
      return;
    }
    if (b === 0x08) {
      // Backspace (BS)
      if (this.cursorCol > 0) {
        this.cursorCol--;
      } else if (this.cursorRow > 0) {
        this.cursorRow--;
        this.cursorCol = this.cols - 1;
      }
      this.outputVersion++;
      return;
    }
    if (b === 0x09) {
      // Tab stops every 8 columns
      const nextStop = Math.min(this.cols - 1, ((this.cursorCol >> 3) + 1) << 3);
      while (this.cursorCol < nextStop) {
        this.putPrintable(' ');
      }
      return;
    }
    if (b === 0x07) {
      // Bell - ignore silently without printing garbage
      return;
    }
    if (b === 0x00) {
      return;
    }

    const ch = b >= 0x20 && b <= 0x7e ? String.fromCharCode(b) : this.mapCp437(b);
    this.putPrintable(ch);
  }

  private mapCp437(b: number): string {
    // Common CP437 box-drawing & symbol glyphs used in DOS menus/splashes
    const map: Record<number, string> = {
      0xb0: '░',
      0xb1: '▒',
      0xb2: '▓',
      0xb3: '│',
      0xba: '║',
      0xbb: '╗',
      0xbc: '╝',
      0xbf: '┐',
      0xc0: '└',
      0xc4: '─',
      0xc8: '╚',
      0xc9: '╔',
      0xcd: '═',
      0xd9: '┘',
      0xda: '┌',
      0xdb: '█',
      0xdc: '▄',
      0xdf: '▀',
      0xfe: '■',
    };
    return map[b] ?? '.';
  }

  private putPrintable(ch: string): void {
    const row = this.buffer[this.cursorRow];
    this.buffer[this.cursorRow] =
      row.slice(0, this.cursorCol) + ch + row.slice(this.cursorCol + 1);
    this.cursorCol++;
    if (this.cursorCol >= this.cols) {
      this.cursorCol = 0;
      if (this.cursorRow < this.rows - 1) {
        this.cursorRow++;
      } else {
        this.buffer.shift();
        this.buffer.push(this.createBlankRow());
      }
    }
    this.outputVersion++;
  }

  writeChar(ch: string): void {
    if (!ch) return;
    this.writeCharCode(ch.charCodeAt(0));
  }

  writeString(text: string): void {
    for (let i = 0; i < text.length; i++) {
      this.writeCharCode(text.charCodeAt(i));
    }
  }

  erasePreviousChar(): void {
    this.writeCharCode(0x08);
    this.putPrintable(' ');
    this.writeCharCode(0x08);
  }

  reset(): void {
    this.videoMode = 0x03;
    this.hasOutput = false;
    this.clearScreen();
  }

  getSnapshot(): VirtualConsoleSnapshot {
    return {
      cols: this.cols,
      rows: this.rows,
      cursorRow: this.cursorRow,
      cursorCol: this.cursorCol,
      videoMode: this.videoMode,
      lines: [...this.buffer],
      outputVersion: this.outputVersion,
      hasOutput: this.hasOutput,
    };
  }
}
