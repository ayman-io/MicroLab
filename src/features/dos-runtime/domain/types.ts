export type RuntimeStatus =
  | 'idle'
  | 'running'
  | 'paused'
  | 'waiting-for-input'
  | 'completed'
  | 'stopped'
  | 'error';

export type PendingInputKind = 'char-echo' | 'char-no-echo' | 'buffered';

export interface PendingInputRequest {
  kind: PendingInputKind;
  bufferSegment?: number;
  bufferOffset?: number;
  maxLength?: number;
  currentText: string;
}

export interface VirtualConsoleSnapshot {
  cols: number;
  rows: number;
  cursorRow: number;
  cursorCol: number;
  videoMode: number;
  lines: string[];
  outputVersion: number;
  hasOutput: boolean;
}

export interface DosRuntimeSnapshot {
  status: RuntimeStatus;
  exitCode: number | null;
  errorMessage: string | null;
  pendingInput: PendingInputRequest | null;
  console: VirtualConsoleSnapshot;
  virtualDate: string | null;
}
