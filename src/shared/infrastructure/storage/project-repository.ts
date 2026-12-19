import {
  ProjectDocumentSchema,
  type ProjectDocument,
} from './project-schema';
import { STARTER_TEMPLATES } from './templates';

const DB_NAME = 'microlab-8086-db';
const DB_VERSION = 1;
const STORE_NAME = 'projects';
const FALLBACK_KEY = 'microlab-8086-projects-fallback';

export interface ProjectRepository {
  list(): Promise<ProjectDocument[]>;
  get(id: string): Promise<ProjectDocument | null>;
  save(project: ProjectDocument): Promise<void>;
  delete(id: string): Promise<void>;
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is unavailable in this environment.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () =>
      reject(req.error ?? new Error('Failed to open IndexedDB.'));
  });
}

function readLocalFallback(): ProjectDocument[] {
  try {
    const raw = window.localStorage.getItem(FALLBACK_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((item) => ProjectDocumentSchema.safeParse(item))
      .filter((r) => r.success)
      .map((r) => r.data);
  } catch {
    return [];
  }
}

function writeLocalFallback(projects: ProjectDocument[]): void {
  try {
    window.localStorage.setItem(FALLBACK_KEY, JSON.stringify(projects));
  } catch {
    // Ignore quota errors gracefully.
  }
}

class IndexedDbProjectRepository implements ProjectRepository {
  async list(): Promise<ProjectDocument[]> {
    try {
      const db = await openDatabase();
      const rows = await new Promise<unknown[]>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const store = tx.objectStore(STORE_NAME);
        const req = store.getAll();
        req.onsuccess = () => resolve(req.result ?? []);
        req.onerror = () => reject(req.error);
      });
      const valid = rows
        .map((item) => ProjectDocumentSchema.safeParse(item))
        .filter((r) => r.success)
        .map((r) => r.data);

      return valid.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    } catch {
      return readLocalFallback().sort((a, b) =>
        b.updatedAt.localeCompare(a.updatedAt)
      );
    }
  }

  async get(id: string): Promise<ProjectDocument | null> {
    const all = await this.list();
    return all.find((p) => p.id === id) ?? null;
  }

  async save(project: ProjectDocument): Promise<void> {
    const validated = ProjectDocumentSchema.parse(project);
    try {
      const db = await openDatabase();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).put(validated);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch {
      const existing = readLocalFallback().filter((p) => p.id !== validated.id);
      writeLocalFallback([validated, ...existing]);
    }
  }

  async delete(id: string): Promise<void> {
    try {
      const db = await openDatabase();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).delete(id);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch {
      const existing = readLocalFallback().filter((p) => p.id !== id);
      writeLocalFallback(existing);
    }
  }
}

export const projectRepository: ProjectRepository =
  new IndexedDbProjectRepository();

export async function loadOrSeedProjects(): Promise<ProjectDocument[]> {
  const existing = await projectRepository.list();
  if (existing.length > 0) return existing;

  const seeded = STARTER_TEMPLATES.map((tpl) => tpl.build(`tpl-${tpl.id}`));
  for (const project of seeded) {
    await projectRepository.save(project);
  }
  return seeded;
}
