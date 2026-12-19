export interface AssemblerDiagnostic {
  line: number;
  column: number;
  severity: 'error' | 'warning';
  message: string;
}

export interface SourceMapEntry {
  line: number;
  address: number; // Offset within CS segment
  length: number;
  bytes: number[];
  source: string;
  macroOrigin?: string;
}

export interface SegmentRelocation {
  inSegment: 'code' | 'data';
  offset: number;
  target: 'code' | 'data' | 'stack';
}

export interface ProgramImage {
  model: 'small' | 'flat';
  codeBytes: Uint8Array;
  dataBytes: Uint8Array;
  codeSegment: number;
  dataSegment: number;
  stackSegment: number;
  stackSize: number;
  initialSp: number;
  entryOffset: number;
  dataSymbols: Record<string, number>;
  codeSymbols: Record<string, number>;
  relocations: SegmentRelocation[];
}

export interface AssembleResult {
  success: boolean;
  bytes: Uint8Array;
  origin: number;
  labels: Record<string, number>;
  sourceMap: SourceMapEntry[];
  diagnostics: AssemblerDiagnostic[];
  cacheHit?: boolean;
  isMasmModel?: boolean;
  entryOffset?: number;
  expandedLineCount?: number;
  programImage?: ProgramImage;
}
