import { create } from 'zustand';
import type { ProjectCategory, ProjectDocument } from '@/shared/infrastructure/storage/project-schema';
import {
  loadOrSeedProjects,
  projectRepository,
} from '@/shared/infrastructure/storage/project-repository';
import {
  STARTER_TEMPLATES,
  createBlankProject,
} from '@/shared/infrastructure/storage/templates';

interface ProjectStoreState {
  projects: ProjectDocument[];
  activeProjectId: string | null;
  loaded: boolean;
  loading: boolean;
  error: string | null;
  loadProjects: () => Promise<void>;
  setActiveProject: (id: string) => void;
  createProject: (name: string, category: ProjectCategory) => Promise<ProjectDocument>;
  createFromTemplate: (templateId: string, customName?: string) => Promise<ProjectDocument>;
  saveProject: (project: ProjectDocument) => Promise<void>;
  deleteProject: (id: string) => Promise<void>;
  duplicateProject: (id: string) => Promise<ProjectDocument | null>;
  importProject: (project: ProjectDocument) => Promise<ProjectDocument>;
}

function makeProjectId(): string {
  return `proj-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export const useProjectStore = create<ProjectStoreState>((set, get) => ({
  projects: [],
  activeProjectId: null,
  loaded: false,
  loading: false,
  error: null,

  loadProjects: async () => {
    if (get().loading) return;
    set({ loading: true, error: null });
    try {
      const list = await loadOrSeedProjects();
      set({
        projects: list,
        activeProjectId: get().activeProjectId ?? list[0]?.id ?? null,
        loaded: true,
        loading: false,
      });
    } catch (err) {
      set({
        error: err instanceof Error ? err.message : 'Could not load projects.',
        loading: false,
        loaded: true,
      });
    }
  },

  setActiveProject: (id) => set({ activeProjectId: id }),

  createProject: async (name, category) => {
    const project = createBlankProject(makeProjectId(), name, category);
    await projectRepository.save(project);
    set((s) => ({
      projects: [project, ...s.projects],
      activeProjectId: project.id,
    }));
    return project;
  },

  createFromTemplate: async (templateId, customName) => {
    const tpl =
      STARTER_TEMPLATES.find((t) => t.id === templateId) ?? STARTER_TEMPLATES[0];
    const project = tpl.build(makeProjectId(), customName);
    await projectRepository.save(project);
    set((s) => ({
      projects: [project, ...s.projects],
      activeProjectId: project.id,
    }));
    return project;
  },

  saveProject: async (project) => {
    const updated: ProjectDocument = {
      ...project,
      updatedAt: new Date().toISOString(),
    };
    await projectRepository.save(updated);
    set((s) => {
      const exists = s.projects.some((p) => p.id === updated.id);
      const next = exists
        ? s.projects.map((p) => (p.id === updated.id ? updated : p))
        : [updated, ...s.projects];
      next.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      return { projects: next };
    });
  },

  deleteProject: async (id) => {
    await projectRepository.delete(id);
    set((s) => {
      const remaining = s.projects.filter((p) => p.id !== id);
      return {
        projects: remaining,
        activeProjectId:
          s.activeProjectId === id ? remaining[0]?.id ?? null : s.activeProjectId,
      };
    });
  },

  duplicateProject: async (id) => {
    const src = get().projects.find((p) => p.id === id);
    if (!src) return null;
    const now = new Date().toISOString();
    const copy: ProjectDocument = {
      ...src,
      id: makeProjectId(),
      name: `${src.name} (Copy)`,
      createdAt: now,
      updatedAt: now,
    };
    await projectRepository.save(copy);
    set((s) => ({ projects: [copy, ...s.projects] }));
    return copy;
  },

  importProject: async (project) => {
    const now = new Date().toISOString();
    const fresh: ProjectDocument = {
      ...project,
      id: makeProjectId(),
      updatedAt: now,
    };
    await projectRepository.save(fresh);
    set((s) => ({
      projects: [fresh, ...s.projects],
      activeProjectId: fresh.id,
    }));
    return fresh;
  },
}));
