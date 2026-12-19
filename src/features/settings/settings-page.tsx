import { useEffect, useState } from 'react';
import { Database, Moon, Palette, ScrollText, Sun, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { DEFAULT_PPI_CONFIG } from '@/features/circuit-designer/domain/operations';
import { DesignSystemView } from '@/features/design-system/design-system-view';
import { PromptPackView } from '@/features/prompt-pack/prompt-pack-view';
import { useProjectStore } from '@/stores/project-store';
import { useThemeStore } from '@/stores/theme-store';
import { cn } from '@/lib/utils';

type SettingsTab = 'general' | 'design-system' | 'prompts';

function hex2(value: number): string {
  return `${value.toString(16).toUpperCase().padStart(2, '0')}H`;
}

export function SettingsPage() {
  const [activeTab, setActiveTab] = useState<SettingsTab>('general');
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const [clearing, setClearing] = useState(false);

  const theme = useThemeStore((s) => s.theme);
  const setTheme = useThemeStore((s) => s.setTheme);

  const projects = useProjectStore((s) => s.projects);
  const loaded = useProjectStore((s) => s.loaded);
  const loadProjects = useProjectStore((s) => s.loadProjects);
  const deleteProject = useProjectStore((s) => s.deleteProject);

  useEffect(() => {
    if (!loaded) {
      void loadProjects();
    }
  }, [loaded, loadProjects]);

  const handleResetWorkspace = async () => {
    setClearing(true);
    try {
      for (const project of projects) {
        await deleteProject(project.id);
      }
      await loadProjects();
      setConfirmClearOpen(false);
    } finally {
      setClearing(false);
    }
  };

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex flex-col gap-4 border-b border-border pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-heading text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
            Settings
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Manage workspace appearance, local browser storage, default I/O mapping, and developer resources.
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Settings sections"
          className="inline-flex w-fit items-center rounded-md border border-border bg-muted/40 p-1"
        >
          {(
            [
              { id: 'general', label: 'Preferences' },
              { id: 'design-system', label: 'Design System' },
              { id: 'prompts', label: 'Prompt Pack' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={cn(
                'whitespace-nowrap rounded-sm px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer',
                activeTab === tab.id
                  ? 'bg-background text-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {activeTab === 'general' && (
        <div className="grid gap-6 md:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                {theme === 'dark' ? (
                  <Moon className="size-4 text-primary" />
                ) : (
                  <Sun className="size-4 text-primary" />
                )}
                Appearance
              </CardTitle>
              <CardDescription>
                Choose the color theme applied across MicroLab 8086. Saved in your browser.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex items-center gap-3">
              <Button
                variant={theme === 'dark' ? 'default' : 'outline'}
                size="sm"
                onClick={() => setTheme('dark')}
              >
                <Moon className="size-3.5" />
                Dark
              </Button>
              <Button
                variant={theme === 'light' ? 'default' : 'outline'}
                size="sm"
                onClick={() => setTheme('light')}
              >
                <Sun className="size-3.5" />
                Light
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Database className="size-4 text-primary" />
                Local Storage
              </CardTitle>
              <CardDescription>
                Projects are stored offline inside IndexedDB. No backend or account is required.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="text-sm text-muted-foreground">
                Saved projects:{' '}
                <span className="font-mono font-semibold text-foreground tabular-nums">
                  {projects.length}
                </span>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setConfirmClearOpen(true)}
                disabled={projects.length === 0}
              >
                <Trash2 className="size-3.5" />
                Reset to Starters
              </Button>
            </CardContent>
          </Card>

          <Card className="md:col-span-2">
            <CardHeader>
              <CardTitle className="text-base">Legacy 8255 PPI I/O Map (Backward Compatibility)</CardTitle>
              <CardDescription>
                New hardware examples use generic 8086 I/O addresses (0300H–0303H) via Address Decoder, Output Latch, and Input Interface components. These defaults are preserved only when opening older saved projects that contain an Intel 8255 PPI.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {[
                  { label: 'Port A', value: DEFAULT_PPI_CONFIG.portA },
                  { label: 'Port B', value: DEFAULT_PPI_CONFIG.portB },
                  { label: 'Port C', value: DEFAULT_PPI_CONFIG.portC },
                  { label: 'Control Register', value: DEFAULT_PPI_CONFIG.control },
                ].map((entry) => (
                  <div
                    key={entry.label}
                    className="rounded-md border border-border bg-muted/20 px-3 py-2.5"
                  >
                    <p className="text-xs text-muted-foreground">{entry.label}</p>
                    <p className="mt-0.5 font-mono text-sm font-semibold text-foreground tabular-nums">
                      {hex2(entry.value)}
                    </p>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          <Card className="md:col-span-2">
            <CardHeader>
              <CardTitle className="text-base">Workspace Documentation & Foundations</CardTitle>
              <CardDescription>
                Moved here from primary navigation to keep the main app focused on Home, Dashboard, Workspace, and Instruction Reference.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-wrap gap-3">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setActiveTab('design-system')}
              >
                <Palette className="size-3.5" />
                Open Design System
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setActiveTab('prompts')}
              >
                <ScrollText className="size-3.5" />
                Open Prompt Pack
              </Button>
            </CardContent>
          </Card>
        </div>
      )}

      {activeTab === 'design-system' && (
        <div className="rounded-lg border border-border bg-background">
          <DesignSystemView />
        </div>
      )}

      {activeTab === 'prompts' && (
        <div className="rounded-lg border border-border bg-background">
          <PromptPackView />
        </div>
      )}

      <Dialog open={confirmClearOpen} onOpenChange={setConfirmClearOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Reset local projects?</DialogTitle>
            <DialogDescription>
              This deletes your {projects.length} saved browser project
              {projects.length === 1 ? '' : 's'} from IndexedDB and restores the default starter templates. Export any work you want to keep first.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setConfirmClearOpen(false)}
              disabled={clearing}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => void handleResetWorkspace()}
              disabled={clearing}
            >
              {clearing ? 'Resetting…' : 'Reset Projects'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
