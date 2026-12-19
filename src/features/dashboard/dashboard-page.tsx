import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  ArrowRight,
  Copy,
  Download,
  FolderOpen,
  Plus,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import {
  serializeProjectForExport,
  validateAndMigrateProjectJson,
  type ProjectCategory,
  type ProjectDocument,
} from '@/shared/infrastructure/storage/project-schema';
import { STARTER_TEMPLATES } from '@/shared/infrastructure/storage/templates';
import { ExamplesGallery } from '@/features/examples/components/examples-gallery';
import type { HardwareExample } from '@/features/examples/domain/examples';
import { useProjectStore } from '@/stores/project-store';
import type { AppRoute } from '@/app/routes';
import { cn } from '@/lib/utils';

interface DashboardPageProps {
  onNavigate: (route: AppRoute) => void;
}

const CATEGORY_LABEL: Record<ProjectCategory, string> = {
  cpu: 'CPU Simulation',
  circuit: 'Circuit Design',
  combined: 'Combined Project',
};

function formatRelativeDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Recently';
  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function downloadJson(project: ProjectDocument) {
  const blob = new Blob([serializeProjectForExport(project)], {
    type: 'application/json',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${project.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'microlab-project'}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

export function DashboardPage({ onNavigate }: DashboardPageProps) {
  const projects = useProjectStore((s) => s.projects);
  const loaded = useProjectStore((s) => s.loaded);
  const loading = useProjectStore((s) => s.loading);
  const error = useProjectStore((s) => s.error);
  const loadProjects = useProjectStore((s) => s.loadProjects);
  const setActiveProject = useProjectStore((s) => s.setActiveProject);
  const createProject = useProjectStore((s) => s.createProject);
  const createFromTemplate = useProjectStore((s) => s.createFromTemplate);
  const duplicateProject = useProjectStore((s) => s.duplicateProject);
  const deleteProject = useProjectStore((s) => s.deleteProject);
  const importProject = useProjectStore((s) => s.importProject);

  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | ProjectCategory>('all');
  const [sortBy, setSortBy] = useState<'updated' | 'name'>('updated');
  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newCategory, setNewCategory] = useState<ProjectCategory>('combined');
  const [formError, setFormError] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!loaded) {
      void loadProjects();
    }
  }, [loaded, loadProjects]);

  const filteredProjects = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = projects.filter((p) => {
      if (filter !== 'all' && p.category !== filter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q)
      );
    });
    return [...list].sort((a, b) =>
      sortBy === 'name'
        ? a.name.localeCompare(b.name)
        : b.updatedAt.localeCompare(a.updatedAt)
    );
  }, [projects, query, filter, sortBy]);

  const handleOpenProject = (id: string) => {
    setActiveProject(id);
    onNavigate('workspace');
  };

  const handleCreateSubmit = async () => {
    const trimmed = newName.trim();
    if (!trimmed) {
      setFormError('Project name is required.');
      return;
    }
    setFormError(null);
    await createProject(trimmed, newCategory);
    setNewName('');
    setCreateOpen(false);
    onNavigate('workspace');
  };

  const handleTemplateLaunch = async (templateId: string) => {
    await createFromTemplate(templateId);
    onNavigate('workspace');
  };

  const handleOpenExample = async (example: HardwareExample, variationId?: string) => {
    const variation = variationId
      ? example.variations?.find((v) => v.id === variationId)
      : undefined;
    const projectName = variation ? `${example.title} — ${variation.label}` : example.title;
    const doc = example.build(
      `proj-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      projectName,
      variationId
    );
    await importProject(doc);
    onNavigate('workspace');
  };

  const handleSaveExampleCopy = async (example: HardwareExample, variationId?: string) => {
    const doc = example.build(
      `proj-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      `${example.title} (Copy)`,
      variationId
    );
    await importProject(doc);
  };

  const handleImportFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setImportError(null);
    try {
      const text = await file.text();
      const validated = validateAndMigrateProjectJson(text);
      if (!validated.ok || !validated.project) {
        setImportError(validated.error ?? 'Invalid project JSON file.');
        return;
      }
      await importProject(validated.project);
      onNavigate('workspace');
    } catch {
      setImportError('Failed to read the selected file.');
    }
  };

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-10 px-4 py-8 sm:px-6 lg:px-8 lg:py-10">
      {/* Header row */}
      <section className="flex flex-col justify-between gap-4 border-b border-border pb-6 md:flex-row md:items-end">
        <div className="flex flex-col gap-1.5">
          <h1 className="font-heading text-3xl font-bold tracking-tight text-foreground">
            Engineering Projects
          </h1>
          <p className="max-w-xl text-sm text-muted-foreground sm:text-base">
            Local 8086 assembly and digital circuit workspaces stored privately
            in your browser via IndexedDB.
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2.5">
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={handleImportFile}
            className="hidden"
            aria-label="Import project JSON"
          />
          <Button
            variant="outline"
            onClick={() => fileInputRef.current?.click()}
            className="whitespace-nowrap shrink-0"
          >
            <Upload className="size-4" />
            Import JSON
          </Button>
          <Button
            onClick={() => {
              setFormError(null);
              setCreateOpen(true);
            }}
            className="whitespace-nowrap shrink-0"
          >
            <Plus className="size-4" />
            Create New Project
          </Button>
        </div>
      </section>

      {importError && (
        <div
          role="alert"
          className="rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive"
        >
          {importError}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive"
        >
          {error}
        </div>
      )}

      {/* Search, filter, sort controls */}
      <section className="flex flex-col gap-4">
        <div className="flex flex-col justify-between gap-3 md:flex-row md:items-center">
          <div className="flex flex-wrap items-center gap-1 rounded-lg bg-muted p-1">
            {(
              [
                ['all', 'All'],
                ['combined', 'Combined'],
                ['cpu', 'CPU'],
                ['circuit', 'Circuit'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                className={cn(
                  'rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer',
                  filter === key
                    ? 'bg-background text-foreground shadow-xs dark:bg-card'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative min-w-[200px] flex-1 md:flex-none">
              <Search className="pointer-events-none absolute top-2.5 left-2.5 size-4 text-muted-foreground" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search projects..."
                className="pl-8"
                aria-label="Search projects"
              />
            </div>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as 'updated' | 'name')}
              aria-label="Sort projects"
              className="h-9 rounded-md border border-input bg-background px-3 text-sm text-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30"
            >
              <option value="updated">Sort: Last modified</option>
              <option value="name">Sort: Name</option>
            </select>
          </div>
        </div>

        {/* Project cards */}
        {loading ? (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-44 animate-pulse rounded-xl border border-border bg-muted/40"
              />
            ))}
          </div>
        ) : filteredProjects.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-border bg-card px-6 py-14 text-center">
            <FolderOpen className="size-8 text-muted-foreground" />
            <h2 className="font-heading text-lg font-semibold text-foreground">
              {projects.length === 0
                ? 'No projects yet'
                : 'No matching projects'}
            </h2>
            <p className="max-w-md text-sm text-muted-foreground">
              {projects.length === 0
                ? 'Create a blank project or launch one of the Quick Start templates below to start simulating.'
                : 'Adjust your search term or category filter.'}
            </p>
            <Button size="sm" onClick={() => setCreateOpen(true)}>
              <Plus className="size-4" />
              Create New Project
            </Button>
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {filteredProjects.map((project) => (
              <article
                key={project.id}
                className="flex flex-col justify-between gap-5 rounded-xl border border-border bg-card p-5 transition-colors hover:border-primary/40"
              >
                <div className="flex flex-col gap-2">
                  <div className="text-xs text-muted-foreground">
                    <span>{CATEGORY_LABEL[project.category]}</span>
                    <span className="mx-1.5" aria-hidden="true">
                      ·
                    </span>
                    <span className="tabular-nums">
                      {formatRelativeDate(project.updatedAt)}
                    </span>
                  </div>
                  <h2 className="font-heading text-lg font-semibold tracking-tight text-foreground">
                    {project.name}
                  </h2>
                  <p className="line-clamp-2 text-sm text-muted-foreground">
                    {project.description || 'Local MicroLab 8086 project.'}
                  </p>
                  <div className="pt-1 font-mono text-[11px] text-muted-foreground tabular-nums">
                    {project.circuit.components.length} components
                    <span className="mx-1.5" aria-hidden="true">
                      ·
                    </span>
                    {project.circuit.wires.length} wires
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 border-t border-border pt-3">
                  <Button
                    size="sm"
                    onClick={() => handleOpenProject(project.id)}
                  >
                    Open
                    <ArrowRight className="size-3.5" />
                  </Button>
                  <div className="flex items-center gap-1">
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      onClick={() => void duplicateProject(project.id)}
                      aria-label={`Duplicate ${project.name}`}
                      title="Duplicate"
                    >
                      <Copy className="size-3.5" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      onClick={() => downloadJson(project)}
                      aria-label={`Export ${project.name}`}
                      title="Export JSON"
                    >
                      <Download className="size-3.5" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      onClick={() => void deleteProject(project.id)}
                      aria-label={`Delete ${project.name}`}
                      title="Delete"
                    >
                      <Trash2 className="size-3.5 text-destructive" />
                    </Button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {/* 8086 Hardware Examples Gallery */}
      <section className="flex flex-col gap-4 border-t border-border pt-8">
        <div>
          <h2 className="font-heading text-xl font-semibold tracking-tight text-foreground">
            8086 Hardware Examples
          </h2>
          <p className="text-sm text-muted-foreground">
            Complete ready-to-run circuits with real Intel 8086 execution, generic 16-bit I/O decoding, LEDs, switches, buttons, and 7-segment displays.
          </p>
        </div>
        <ExamplesGallery
          onOpenExample={(ex, variationId) => void handleOpenExample(ex, variationId)}
          onSaveCopy={(ex, variationId) => void handleSaveExampleCopy(ex, variationId)}
        />
      </section>

      {/* Quick Start templates */}
      <section className="flex flex-col gap-4 border-t border-border pt-8">
        <div>
          <h2 className="font-heading text-xl font-semibold tracking-tight text-foreground">
            Quick Start Templates
          </h2>
          <p className="text-sm text-muted-foreground">
            Pre-wired 8086 programs and digital circuits ready to run immediately.
          </p>
        </div>
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {STARTER_TEMPLATES.map((tpl) => (
            <button
              key={tpl.id}
              type="button"
              onClick={() => void handleTemplateLaunch(tpl.id)}
              className="flex flex-col justify-between gap-3 rounded-xl border border-border bg-card p-4 text-left transition-colors hover:border-primary/50 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 cursor-pointer"
            >
              <div className="flex flex-col gap-1.5">
                <span className="text-xs text-primary font-medium">
                  {CATEGORY_LABEL[tpl.category]}
                </span>
                <span className="font-heading text-sm font-semibold text-foreground">
                  {tpl.name}
                </span>
                <span className="text-xs leading-relaxed text-muted-foreground">
                  {tpl.description}
                </span>
              </div>
              <span className="text-xs font-medium text-foreground">
                Launch template →
              </span>
            </button>
          ))}
        </div>
      </section>

      {/* Learning shortcuts */}
      <section className="flex flex-col justify-between gap-4 border-t border-border pt-8 sm:flex-row sm:items-center">
        <div>
          <h2 className="font-heading text-lg font-semibold text-foreground">
            Learning Resources
          </h2>
          <p className="text-sm text-muted-foreground">
            Inspect supported 8086 instructions, 16-bit I/O port interfacing, and workspace settings.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => onNavigate('reference')}>
            Instruction Reference
          </Button>
          <Button variant="ghost" size="sm" onClick={() => onNavigate('settings')}>
            Settings &amp; Docs
          </Button>
        </div>
      </section>

      {/* Create Project dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create New Project</DialogTitle>
            <DialogDescription>
              Projects are saved locally inside your browser using IndexedDB.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-4 py-1">
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="new-project-name"
                className="text-xs font-medium text-foreground"
              >
                Project Name
              </label>
              <Input
                id="new-project-name"
                value={newName}
                onChange={(e) => {
                  setNewName(e.target.value);
                  if (formError) setFormError(null);
                }}
                placeholder="e.g. Traffic Light Controller"
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void handleCreateSubmit();
                }}
              />
              {formError && (
                <p className="text-xs text-destructive">{formError}</p>
              )}
            </div>

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="new-project-category"
                className="text-xs font-medium text-foreground"
              >
                Project Type
              </label>
              <select
                id="new-project-category"
                value={newCategory}
                onChange={(e) =>
                  setNewCategory(e.target.value as ProjectCategory)
                }
                className="h-9 rounded-md border border-input bg-background px-3 text-sm text-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30"
              >
                <option value="combined">Combined Project (8086 + I/O + Circuit)</option>
                <option value="cpu">CPU Simulation (8086 Assembly)</option>
                <option value="circuit">Circuit Design (Digital Logic)</option>
              </select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button onClick={() => void handleCreateSubmit()}>
              Create Project
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
