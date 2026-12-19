import { z } from 'zod';
import { COMPONENT_CATALOG } from '@/features/circuit-designer/domain/catalog';
import type { CircuitDocument, ComponentType } from '@/features/circuit-designer/domain/types';

export const PROJECT_SCHEMA_VERSION = 1;
export const MAX_IMPORT_BYTES = 2 * 1024 * 1024; // 2 MB boundary check

export const ProjectCategorySchema = z.enum(['cpu', 'circuit', 'combined']);
export type ProjectCategory = z.infer<typeof ProjectCategorySchema>;

export const ComponentTypeSchema = z.enum([
  'cpu-8086',
  'switch',
  'button',
  'input-switch-bank-8',
  'led',
  'led-array',
  'led-bank-8',
  'seven-seg',
  'io-decoder',
  'output-latch-8',
  'input-interface-8',
  'gate-and',
  'gate-or',
  'gate-not',
  'gate-nand',
  'gate-nor',
  'gate-xor',
  'gate-xnor',
  'vcc',
  'gnd',
  'ppi-8255',
]);

export const PpiPortConfigSchema = z.object({
  portA: z.number().int().min(0).max(255),
  portB: z.number().int().min(0).max(255),
  portC: z.number().int().min(0).max(255),
  control: z.number().int().min(0).max(255),
});

export const CpuComponentConfigSchema = z.object({
  assemblySource: z.string().max(64_000),
  ioMap: PpiPortConfigSchema,
  operatingMode: z.enum(['minimum', 'maximum']).optional(),
  targetPpiId: z.string().min(1).max(80).optional(),
  targetDecoderId: z.string().min(1).max(80).optional(),
  codeSegment: z.number().int().min(0).max(0xffff).optional(),
  originOffset: z.number().int().min(0).max(0xffff).optional(),
});

export const CircuitComponentSchema = z.object({
  id: z.string().min(1).max(80),
  type: ComponentTypeSchema,
  label: z.string().min(1).max(60),
  position: z.object({
    x: z.number().finite().min(-4000).max(4000),
    y: z.number().finite().min(-4000).max(4000),
  }),
  rotation: z.union([z.literal(0), z.literal(90), z.literal(180), z.literal(270)]),
  properties: z.object({
    active: z.boolean().optional(),
    color: z.string().max(24).optional(),
    activeLow: z.boolean().optional(),
    pullMode: z.enum(['none', 'pull-up', 'pull-down']).optional(),
    ioAddress: z.number().int().min(0).max(0xffff).optional(),
    ioAddressEnd: z.number().int().min(0).max(0xffff).optional(),
    switchStates: z.array(z.boolean()).max(8).optional(),
    cpuConfig: CpuComponentConfigSchema.optional(),
  }),
});

export const WireConnectionSchema = z.object({
  id: z.string().min(1).max(80),
  fromComponentId: z.string().min(1).max(80),
  fromPinId: z.string().min(1).max(20),
  toComponentId: z.string().min(1).max(80),
  toPinId: z.string().min(1).max(20),
});

export const CircuitDocumentSchema = z
  .object({
    schemaVersion: z.literal(1),
    components: z.array(CircuitComponentSchema).max(200),
    wires: z.array(WireConnectionSchema).max(500),
    ppiConfig: PpiPortConfigSchema,
  })
  .superRefine((doc, ctx) => {
    const ids = new Map<string, ComponentType>();
    for (const comp of doc.components) {
      if (ids.has(comp.id)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Duplicate component id: ${comp.id}`,
        });
      }
      ids.set(comp.id, comp.type);
    }

    for (const wire of doc.wires) {
      const fromType = ids.get(wire.fromComponentId);
      const toType = ids.get(wire.toComponentId);
      if (!fromType || !toType) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Wire ${wire.id} references missing component`,
        });
        continue;
      }
      const hasFrom = COMPONENT_CATALOG[fromType].pins.some(
        (p) => p.id === wire.fromPinId
      );
      const hasTo = COMPONENT_CATALOG[toType].pins.some(
        (p) => p.id === wire.toPinId
      );
      if (!hasFrom || !hasTo) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Wire ${wire.id} references unknown pin`,
        });
      }
    }
  });

export const ProjectDocumentSchema = z.object({
  schemaVersion: z.literal(1),
  id: z.string().min(1).max(100),
  name: z.string().trim().min(1, 'Project name is required').max(80),
  category: ProjectCategorySchema,
  description: z.string().max(300),
  assemblySource: z.string().max(64_000),
  circuit: CircuitDocumentSchema,
  updatedAt: z.string(),
  createdAt: z.string(),
});

export type ProjectDocument = z.infer<typeof ProjectDocumentSchema>;

export interface ImportValidationResult {
  ok: boolean;
  project?: ProjectDocument;
  error?: string;
}

function migrateLegacyCpu8086Circuit(candidate: Record<string, unknown>): Record<string, unknown> {
  const rawCircuit = candidate.circuit;
  if (typeof rawCircuit !== 'object' || rawCircuit === null) return candidate;
  const circuit = rawCircuit as {
    components?: Array<Record<string, unknown>>;
    wires?: Array<Record<string, unknown>>;
    [key: string]: unknown;
  };
  if (!Array.isArray(circuit.components) || !Array.isArray(circuit.wires)) return candidate;

  const cpuIds = new Set(
    circuit.components.filter((c) => c.type === 'cpu-8086' && typeof c.id === 'string').map((c) => c.id as string)
  );
  if (cpuIds.size === 0) return candidate;

  const targetPpiByCpu = new Map<string, string>();
  const legacyPinMap: Record<string, string> = {
    RESET: 'P21',
    CLK: 'P19',
    READY: 'P22',
  };

  const nextWires: Array<Record<string, unknown>> = [];
  for (const wire of circuit.wires) {
    const fromId = String(wire.fromComponentId ?? '');
    const toId = String(wire.toComponentId ?? '');
    const fromPin = String(wire.fromPinId ?? '');
    const toPin = String(wire.toPinId ?? '');

    if ((cpuIds.has(fromId) && fromPin === 'IO_BUS') || (cpuIds.has(toId) && toPin === 'IO_BUS')) {
      const cpuId = cpuIds.has(fromId) && fromPin === 'IO_BUS' ? fromId : toId;
      const peerId = cpuId === fromId ? toId : fromId;
      if (!targetPpiByCpu.has(cpuId)) {
        targetPpiByCpu.set(cpuId, peerId);
      }
      continue;
    }

    nextWires.push({
      ...wire,
      fromPinId: cpuIds.has(fromId) && legacyPinMap[fromPin] ? legacyPinMap[fromPin] : fromPin,
      toPinId: cpuIds.has(toId) && legacyPinMap[toPin] ? legacyPinMap[toPin] : toPin,
    });
  }

  const nextComponents = circuit.components.map((comp) => {
    if (comp.type !== 'cpu-8086' || typeof comp.id !== 'string') return comp;
    const props = (comp.properties ?? {}) as Record<string, unknown>;
    const cfg = (props.cpuConfig ?? {}) as Record<string, unknown>;
    const inferredPpi = targetPpiByCpu.get(comp.id);
    return {
      ...comp,
      properties: {
        ...props,
        cpuConfig: {
          ...cfg,
          operatingMode: cfg.operatingMode === 'maximum' ? 'maximum' : 'minimum',
          ...(cfg.targetPpiId || !inferredPpi ? {} : { targetPpiId: inferredPpi }),
        },
      },
    };
  });

  return {
    ...candidate,
    circuit: {
      ...circuit,
      components: nextComponents,
      wires: nextWires,
    },
  };
}

export function validateAndMigrateProjectJson(rawJson: string): ImportValidationResult {
  if (rawJson.length > MAX_IMPORT_BYTES) {
    return {
      ok: false,
      error: `Import file exceeds maximum allowed size (${Math.round(MAX_IMPORT_BYTES / 1024)} KB).`,
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return { ok: false, error: 'File is not valid JSON.' };
  }

  if (typeof parsed !== 'object' || parsed === null) {
    return { ok: false, error: 'Imported JSON must be a project object.' };
  }

  const candidate = parsed as Record<string, unknown>;
  if (
    candidate.schemaVersion !== undefined &&
    candidate.schemaVersion !== PROJECT_SCHEMA_VERSION
  ) {
    return {
      ok: false,
      error: `Unsupported project schema version: ${String(candidate.schemaVersion)}. Expected version ${PROJECT_SCHEMA_VERSION}.`,
    };
  }

  const migrated = migrateLegacyCpu8086Circuit(candidate);
  const normalized = {
    ...migrated,
    schemaVersion: PROJECT_SCHEMA_VERSION,
    description: typeof migrated.description === 'string' ? migrated.description : '',
  };

  const result = ProjectDocumentSchema.safeParse(normalized);
  if (!result.success) {
    const first = result.error.issues[0];
    return {
      ok: false,
      error: first
        ? `Invalid project data: ${first.message}`
        : 'Project failed schema validation.',
    };
  }

  return { ok: true, project: result.data };
}

export function serializeProjectForExport(project: ProjectDocument): string {
  const safeCircuit: CircuitDocument = project.circuit;
  return JSON.stringify({ ...project, circuit: safeCircuit }, null, 2);
}
