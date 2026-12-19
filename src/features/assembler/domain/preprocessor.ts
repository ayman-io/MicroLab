import type { AssemblerDiagnostic } from './types';

export interface ExpandedLine {
  lineNumber: number; // Original source line (invocation site if macro-expanded)
  text: string;
  macroOrigin?: string;
}

export interface PreprocessResult {
  lines: ExpandedLine[];
  diagnostics: AssemblerDiagnostic[];
  macrosDefined: string[];
}

interface MacroDefinition {
  name: string;
  params: string[];
  body: string[];
  definedLine: number;
}

const MAX_EXPANSION_DEPTH = 16;
const MAX_EXPANDED_LINES = 50_000;

export function stripAsmComment(line: string): string {
  let inSingle = false;
  let inDouble = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === "'" && !inDouble) {
      inSingle = !inSingle;
    } else if (ch === '"' && !inSingle) {
      inDouble = !inDouble;
    } else if (ch === ';' && !inSingle && !inDouble) {
      return line.slice(0, i);
    }
  }
  return line;
}

function splitMacroParams(raw: string): string[] {
  const trimmed = raw.trim();
  if (!trimmed) return [];
  return trimmed
    .split(',')
    .map((p) => p.trim())
    .filter((p) => p.length > 0);
}

/**
 * Splits comma-separated macro invocation arguments while respecting
 * single/double quotes and MASM angle-bracket escapes `<...>`.
 */
function splitMacroArgs(raw: string): string[] {
  const args: string[] = [];
  let current = '';
  let inSingle = false;
  let inDouble = false;
  let angleDepth = 0;

  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch === "'" && !inDouble && angleDepth === 0) {
      inSingle = !inSingle;
      current += ch;
      continue;
    }
    if (ch === '"' && !inSingle && angleDepth === 0) {
      inDouble = !inDouble;
      current += ch;
      continue;
    }
    if (!inSingle && !inDouble) {
      if (ch === '<') {
        angleDepth++;
        current += ch;
        continue;
      }
      if (ch === '>' && angleDepth > 0) {
        angleDepth--;
        current += ch;
        continue;
      }
      if (ch === ',' && angleDepth === 0) {
        args.push(unwrapAngleBrackets(current.trim()));
        current = '';
        continue;
      }
    }
    current += ch;
  }

  const tail = current.trim();
  if (tail.length > 0 || args.length > 0) {
    args.push(unwrapAngleBrackets(tail));
  }
  return args;
}

function unwrapAngleBrackets(arg: string): string {
  if (arg.startsWith('<') && arg.endsWith('>') && arg.length >= 2) {
    let depth = 0;
    let wrapsEntire = true;
    for (let i = 0; i < arg.length; i++) {
      if (arg[i] === '<') depth++;
      else if (arg[i] === '>') depth--;
      if (depth === 0 && i < arg.length - 1) {
        wrapsEntire = false;
        break;
      }
    }
    if (wrapsEntire) {
      return arg.slice(1, -1);
    }
  }
  return arg;
}

function substituteTokens(
  line: string,
  replacements: Map<string, string>,
): string {
  if (replacements.size === 0) return line;

  // Handle explicit MASM token pasting with &param& first, even inside strings
  let work = line.replace(/&([A-Za-z_@?$][A-Za-z0-9_@?$]*)&?/g, (match, id: string) => {
    const upper = id.toUpperCase();
    return replacements.has(upper) ? replacements.get(upper)! : match;
  });

  // Replace standalone identifiers outside quoted strings
  let result = '';
  let inSingle = false;
  let inDouble = false;
  let i = 0;

  while (i < work.length) {
    const ch = work[i];
    if (ch === "'" && !inDouble) {
      inSingle = !inSingle;
      result += ch;
      i++;
      continue;
    }
    if (ch === '"' && !inSingle) {
      inDouble = !inDouble;
      result += ch;
      i++;
      continue;
    }
    if (inSingle || inDouble) {
      result += ch;
      i++;
      continue;
    }
    if (/[A-Za-z_@?$]/.test(ch)) {
      let end = i + 1;
      while (end < work.length && /[A-Za-z0-9_@?$]/.test(work[end])) {
        end++;
      }
      const ident = work.slice(i, end);
      const upper = ident.toUpperCase();
      result += replacements.has(upper) ? replacements.get(upper)! : ident;
      i = end;
      continue;
    }
    result += ch;
    i++;
  }

  return result;
}

const RESERVED_HEADER_WORDS = new Set([
  'IF', 'IFDEF', 'IFNDEF', 'REPEAT', 'REPT', 'IRP', 'IRPC', 'WHILE',
  'PROC', 'SEGMENT', 'STRUC', 'STRUCT', 'UNION', 'RECORD', 'DB', 'DW', 'DD',
]);

/**
 * Reusable MASM-compatible macro preprocessor.
 * Supports:
 *  - `NAME MACRO [p1, p2, ...]` ... `ENDM`
 *  - Zero-argument macros
 *  - `LOCAL lbl1, lbl2, ...` with unique per-expansion label mangling
 *  - Quoted and `<...>` escaped arguments
 *  - Nested macro calls with recursion limit
 *  - Source line tracking & diagnostics
 */
export function preprocessMasmMacros(source: string): PreprocessResult {
  const rawLines = source.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  const diagnostics: AssemblerDiagnostic[] = [];
  const macros = new Map<string, MacroDefinition>();
  let localCounter = 0;

  // Pass 1: extract macro definitions and keep non-macro lines
  const passLines: ExpandedLine[] = [];
  let i = 0;

  while (i < rawLines.length) {
    const raw = rawLines[i];
    const clean = stripAsmComment(raw).trim();
    const macroMatch = clean.match(/^([A-Za-z_@?$][A-Za-z0-9_@?$]*)\s+MACRO\b(.*)$/i);

    if (macroMatch) {
      const name = macroMatch[1].toUpperCase();
      const params = splitMacroParams(macroMatch[2] ?? '');
      const definedLine = i + 1;
      const body: string[] = [];
      let nesting = 1;
      i++;

      while (i < rawLines.length && nesting > 0) {
        const bodyRaw = rawLines[i];
        const bodyClean = stripAsmComment(bodyRaw).trim();
        if (/^[A-Za-z_@?$][A-Za-z0-9_@?$]*\s+MACRO\b/i.test(bodyClean) || /^(REPT|REPEAT|IRP|IRPC|WHILE)\b/i.test(bodyClean)) {
          nesting++;
        } else if (/^ENDM\b/i.test(bodyClean)) {
          nesting--;
          if (nesting === 0) {
            i++;
            break;
          }
        }
        body.push(bodyRaw);
        i++;
      }

      if (nesting !== 0) {
        diagnostics.push({
          line: definedLine,
          column: 1,
          severity: 'error',
          message: `Unclosed MACRO definition: ${name} (missing ENDM)`,
        });
      } else {
        if (macros.has(name)) {
          diagnostics.push({
            line: definedLine,
            column: 1,
            severity: 'warning',
            message: `Macro ${name} redefined`,
          });
        }
        macros.set(name, { name, params, body, definedLine });
      }
      continue;
    }

    if (/^ENDM\b/i.test(clean)) {
      diagnostics.push({
        line: i + 1,
        column: 1,
        severity: 'error',
        message: 'Unexpected ENDM without matching MACRO',
      });
      i++;
      continue;
    }

    passLines.push({ lineNumber: i + 1, text: raw });
    i++;
  }

  // Pass 2: recursively expand macro invocations
  const output: ExpandedLine[] = [];

  const expandLines = (
    lines: ExpandedLine[],
    depth: number,
    callOrigin?: string,
  ): void => {
    for (const entry of lines) {
      if (output.length >= MAX_EXPANDED_LINES) {
        diagnostics.push({
          line: entry.lineNumber,
          column: 1,
          severity: 'error',
          message: `Macro expansion exceeded ${MAX_EXPANDED_LINES} lines (possible infinite recursion)`,
        });
        return;
      }

      const clean = stripAsmComment(entry.text).trim();
      if (!clean) continue;

      // Handle optional label prefix on a macro invocation line: `start: print_msg foo`
      let labelPrefix = '';
      let rest = clean;
      const colonIdx = rest.indexOf(':');
      if (colonIdx !== -1) {
        const before = rest.slice(0, colonIdx).trim();
        if (/^[A-Za-z_@?$][A-Za-z0-9_@?$]*$/.test(before)) {
          labelPrefix = `${before}:`;
          rest = rest.slice(colonIdx + 1).trim();
        }
      }

      if (!rest) {
        if (labelPrefix) {
          output.push({
            lineNumber: entry.lineNumber,
            text: labelPrefix,
            macroOrigin: callOrigin ?? entry.macroOrigin,
          });
        }
        continue;
      }

      const firstSpace = rest.search(/\s/);
      const firstToken = (firstSpace === -1 ? rest : rest.slice(0, firstSpace)).toUpperCase();
      const argText = firstSpace === -1 ? '' : rest.slice(firstSpace + 1).trim();

      const macro = !RESERVED_HEADER_WORDS.has(firstToken) ? macros.get(firstToken) : undefined;
      if (!macro) {
        output.push({
          lineNumber: entry.lineNumber,
          text: entry.text,
          macroOrigin: callOrigin ?? entry.macroOrigin,
        });
        continue;
      }

      if (depth >= MAX_EXPANSION_DEPTH) {
        diagnostics.push({
          line: entry.lineNumber,
          column: 1,
          severity: 'error',
          message: `Macro expansion depth exceeded (${MAX_EXPANSION_DEPTH}) while expanding ${macro.name}`,
        });
        return;
      }

      if (labelPrefix) {
        output.push({
          lineNumber: entry.lineNumber,
          text: labelPrefix,
          macroOrigin: callOrigin ?? entry.macroOrigin,
        });
      }

      const args = argText ? splitMacroArgs(argText) : [];
      const replacements = new Map<string, string>();
      for (let p = 0; p < macro.params.length; p++) {
        const paramName = macro.params[p].toUpperCase();
        replacements.set(paramName, args[p] ?? '');
      }

      const expandedBody: ExpandedLine[] = [];
      const originLabel = callOrigin
        ? `${callOrigin} -> ${macro.name}`
        : `${macro.name} (line ${entry.lineNumber})`;

      for (const bodyLine of macro.body) {
        const bodyClean = stripAsmComment(bodyLine).trim();
        if (!bodyClean) continue;

        // Collect LOCAL labels declared inside this macro body
        const localMatch = bodyClean.match(/^LOCAL\s+(.+)$/i);
        if (localMatch) {
          const locals = splitMacroParams(localMatch[1]);
          for (const localName of locals) {
            localCounter++;
            const unique = `??ML${localCounter.toString(16).padStart(4, '0').toUpperCase()}`;
            replacements.set(localName.toUpperCase(), unique);
          }
          continue;
        }

        const substituted = substituteTokens(stripAsmComment(bodyLine), replacements);
        expandedBody.push({
          lineNumber: entry.lineNumber,
          text: substituted,
          macroOrigin: originLabel,
        });
      }

      expandLines(expandedBody, depth + 1, originLabel);
    }
  };

  expandLines(passLines, 0);

  return {
    lines: output,
    diagnostics,
    macrosDefined: Array.from(macros.keys()),
  };
}
