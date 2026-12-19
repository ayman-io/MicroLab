import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  ArrowLeft,
  Copy,
  Cpu,
  Download,
  FlaskConical,
  LayoutGrid,
  Maximize2,
  MessageSquare,
  Minimize2,
  PanelLeft,
  PanelRight,
  Pause,
  Play,
  Redo2,
  RotateCw,
  Save,
  Search,
  Settings,
  Square,
  StepForward,
  Terminal,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import { ThemeToggle } from '@/components/theme-toggle';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import {
  COMPONENT_CATALOG,
  LIBRARY_CATEGORIES,
  LIBRARY_COMPONENTS,
} from '@/features/circuit-designer/domain/catalog';
import {
  addComponent,
  addWire,
  duplicateComponent,
  HistoryStack,
  moveComponent,
  removeComponent,
  removeWire,
  rotateComponent,
  setCpuOperatingMode,
  updateComponent,
} from '@/features/circuit-designer/domain/operations';
import type {
  ButtonPullMode,
  CircuitDocument,
  ComponentType,
  PpiPortConfig,
} from '@/features/circuit-designer/domain/types';
import { formatHex } from '@/features/cpu8086/domain/types';
import { ExamplesGallery } from '@/features/examples/components/examples-gallery';
import type { HardwareExample } from '@/features/examples/domain/examples';
import {
  ensureUnifiedCpuComponent,
  HardwareIntegrationService,
} from '@/features/hardware-integration/application/hardware-integration-service';
import type { UnifiedHardwareSnapshot } from '@/features/hardware-integration/domain/types';
import {
  LAYOUT_BOUNDS,
  useWorkspaceUiStore,
} from '@/features/hardware-integration/presentation/stores/workspace-ui-store';
import { INSTRUCTION_REFERENCE } from '@/features/instruction-reference/data/instructions';
import {
  serializeProjectForExport,
  type ProjectDocument,
} from '@/shared/infrastructure/storage/project-schema';
import { useProjectStore } from '@/stores/project-store';
import type { AppRoute } from '@/app/routes';
import { AssistantPanel } from './components/assistant-panel';
import { BottomDock } from './components/bottom-dock';
import { CircuitCanvas, type CanvasFocusTarget } from './components/circuit-canvas';
import { CpuProgrammerPanel } from './components/cpu-programmer-panel';
import { DOSRuntimeWindow } from './components/dos-runtime-window';
import { Intel8086PinInspector } from './components/intel8086-pin-inspector';
import { ResizeHandle } from './components/resize-handle';
import { cn } from '@/lib/utils';

interface WorkspacePageProps {
  onNavigate: (route: AppRoute) => void;
}

export function WorkspacePage({ onNavigate }: WorkspacePageProps) {
  const projects = useProjectStore((s) => s.projects);
  const activeProjectId = useProjectStore((s) => s.activeProjectId);
  const loaded = useProjectStore((s) => s.loaded);
  const loadProjects = useProjectStore((s) => s.loadProjects);
  const saveProject = useProjectStore((s) => s.saveProject);

  useEffect(() => {
    if (!loaded) {
      void loadProjects();
    }
  }, [loaded, loadProjects]);

  const activeProject: ProjectDocument | undefined = useMemo(
    () => projects.find((p) => p.id === activeProjectId) ?? projects[0],
    [projects, activeProjectId]
  );

  if (!loaded) {
    return (
      <div className="flex h-screen items-center justify-center bg-background text-sm text-muted-foreground">
        Loading unified simulation workspace...
      </div>
    );
  }

  if (!activeProject) {
    return (
      <div className="mx-auto flex max-w-lg flex-col items-center gap-4 px-6 py-20 text-center">
        <h1 className="font-heading text-2xl font-bold text-foreground">
          No project selected
        </h1>
        <p className="text-sm text-muted-foreground">
          Create or choose a project on the dashboard to open the unified simulation workspace.
        </p>
        <Button onClick={() => onNavigate('dashboard')}>Go to Dashboard</Button>
      </div>
    );
  }

  return (
    <WorkspaceInner
      key={activeProject.id}
      initialProject={activeProject}
      onSave={saveProject}
      onNavigate={onNavigate}
    />
  );
}

function WorkspaceInner({
  initialProject,
  onSave,
  onNavigate,
}: {
  initialProject: ProjectDocument;
  onSave: (project: ProjectDocument) => Promise<void>;
  onNavigate: (route: AppRoute) => void;
}) {
  const initialCircuit = useMemo(() => {
    if (initialProject.category === 'circuit') return initialProject.circuit;
    return ensureUnifiedCpuComponent(
      initialProject.circuit,
      initialProject.assemblySource
    );
  }, [initialProject]);

  const [title, setTitle] = useState(initialProject.name);
  const [circuit, setCircuit] = useState<CircuitDocument>(initialCircuit);
  const [saveLabel, setSaveLabel] = useState<'Saved' | 'Unsaved' | 'Saving...'>('Saved');
  const [wireNotice, setWireNotice] = useState<string | null>(null);
  const [partSearch, setPartSearch] = useState('');
  const [partCategory, setPartCategory] = useState<string>('All');
  const [selectedPin, setSelectedPin] = useState<{ componentId: string; pinId: string } | null>(
    null
  );
  const [focusTarget, setFocusTarget] = useState<CanvasFocusTarget | null>(null);
  const [fitNonce, setFitNonce] = useState(0);
  const [runningCpuId, setRunningCpuId] = useState<string | null>(null);
  const [breakpointsByCpu, setBreakpointsByCpu] = useState<Record<string, Set<number>>>({});
  const [mobileDrawer, setMobileDrawer] = useState<'left' | 'right' | null>(null);

  // Persisted UI-only layout & selection Zustand selectors
  const selectedCompId = useWorkspaceUiStore((s) => s.selectedComponentId);
  const selectedCompIds = useWorkspaceUiStore((s) => s.selectedComponentIds);
  const selectedWireId = useWorkspaceUiStore((s) => s.selectedWireId);
  const selectedCpuId = useWorkspaceUiStore((s) => s.selectedCpuId);
  const cpuPanelOpen = useWorkspaceUiStore((s) => s.cpuPanelOpen);
  const cpuPanelMode = useWorkspaceUiStore((s) => s.cpuPanelMode);
  const cpuPanelMinimized = useWorkspaceUiStore((s) => s.cpuPanelMinimized);
  const cpuPanelMaximized = useWorkspaceUiStore((s) => s.cpuPanelMaximized);
  const cpuPanelRect = useWorkspaceUiStore((s) => s.cpuPanelRect);

  const terminalMode = useWorkspaceUiStore((s) => s.terminalMode);
  const terminalMinimized = useWorkspaceUiStore((s) => s.terminalMinimized);
  const terminalMaximized = useWorkspaceUiStore((s) => s.terminalMaximized);
  const terminalRect = useWorkspaceUiStore((s) => s.terminalRect);

  const leftOpen = useWorkspaceUiStore((s) => s.leftOpen);
  const rightOpen = useWorkspaceUiStore((s) => s.rightOpen);
  const dockOpen = useWorkspaceUiStore((s) => s.dockOpen);
  const leftWidth = useWorkspaceUiStore((s) => s.leftWidth);
  const rightWidth = useWorkspaceUiStore((s) => s.rightWidth);
  const dockHeight = useWorkspaceUiStore((s) => s.dockHeight);
  const leftTab = useWorkspaceUiStore((s) => s.leftTab);
  const rightTab = useWorkspaceUiStore((s) => s.rightTab);
  const dockTab = useWorkspaceUiStore((s) => s.dockTab);
  const gridVisible = useWorkspaceUiStore((s) => s.gridVisible);
  const snapToGrid = useWorkspaceUiStore((s) => s.snapToGrid);
  const canvasMaximized = useWorkspaceUiStore((s) => s.canvasMaximized);

  const selectComponent = useWorkspaceUiStore((s) => s.selectComponent);
  const toggleComponentSelection = useWorkspaceUiStore((s) => s.toggleComponentSelection);
  const selectWire = useWorkspaceUiStore((s) => s.selectWire);
  const selectCpu = useWorkspaceUiStore((s) => s.selectCpu);
  const setCpuPanelOpen = useWorkspaceUiStore((s) => s.setCpuPanelOpen);
  const setCpuPanelMode = useWorkspaceUiStore((s) => s.setCpuPanelMode);
  const setCpuPanelMinimized = useWorkspaceUiStore((s) => s.setCpuPanelMinimized);
  const setCpuPanelMaximized = useWorkspaceUiStore((s) => s.setCpuPanelMaximized);
  const setCpuPanelRect = useWorkspaceUiStore((s) => s.setCpuPanelRect);
  const setTerminalMode = useWorkspaceUiStore((s) => s.setTerminalMode);
  const setTerminalMinimized = useWorkspaceUiStore((s) => s.setTerminalMinimized);
  const setTerminalMaximized = useWorkspaceUiStore((s) => s.setTerminalMaximized);
  const setTerminalRect = useWorkspaceUiStore((s) => s.setTerminalRect);
  const setLeftOpen = useWorkspaceUiStore((s) => s.setLeftOpen);
  const setRightOpen = useWorkspaceUiStore((s) => s.setRightOpen);
  const setDockOpen = useWorkspaceUiStore((s) => s.setDockOpen);
  const setLeftWidth = useWorkspaceUiStore((s) => s.setLeftWidth);
  const setRightWidth = useWorkspaceUiStore((s) => s.setRightWidth);
  const setDockHeight = useWorkspaceUiStore((s) => s.setDockHeight);
  const setLeftTab = useWorkspaceUiStore((s) => s.setLeftTab);
  const setRightTab = useWorkspaceUiStore((s) => s.setRightTab);
  const setDockTab = useWorkspaceUiStore((s) => s.setDockTab);
  const setGridVisible = useWorkspaceUiStore((s) => s.setGridVisible);
  const setSnapToGrid = useWorkspaceUiStore((s) => s.setSnapToGrid);
  const toggleCanvasMaximized = useWorkspaceUiStore((s) => s.toggleCanvasMaximized);
  const resetLayout = useWorkspaceUiStore((s) => s.resetLayout);
  const resetSelection = useWorkspaceUiStore((s) => s.resetSelection);

  const historyRef = useRef(new HistoryStack<CircuitDocument>(40));
  const dragBeforeRef = useRef<CircuitDocument | null>(null);
  const serviceRef = useRef<HardwareIntegrationService | null>(null);
  if (!serviceRef.current) {
    const svc = new HardwareIntegrationService(initialCircuit);
    for (const id of svc.getCpuIds()) {
      svc.assembleAndLoadCpu(id);
    }
    serviceRef.current = svc;
  }

  const [snapshot, setSnapshot] = useState<UnifiedHardwareSnapshot>(() =>
    serviceRef.current!.getSnapshot()
  );

  // Initialize selection cleanly when switching projects
  useEffect(() => {
    const cpuIds = serviceRef.current?.getCpuIds() ?? [];
    if (cpuIds.length > 0) {
      selectCpu(cpuIds[0]);
      if (initialProject.category === 'circuit') {
        setCpuPanelOpen(false);
      }
    } else {
      resetSelection();
    }
    return () => {
      setRunningCpuId(null);
    };
  }, [initialProject.id, initialProject.category, selectCpu, setCpuPanelOpen, resetSelection]);

  const syncState = useCallback(() => {
    setSnapshot(serviceRef.current!.getSnapshot());
  }, []);

  const commitCircuit = useCallback(
    (next: CircuitDocument, recordHistory = true) => {
      if (recordHistory) {
        historyRef.current.push(circuit);
      }
      setCircuit(next);
      setSaveLabel('Unsaved');
      serviceRef.current!.reconcileTopology(next);
      syncState();
    },
    [circuit, syncState]
  );

  const allCpus = useMemo(() => Object.values(snapshot.cpus), [snapshot.cpus]);
  const activeCpu = useMemo(() => {
    if (selectedCpuId && snapshot.cpus[selectedCpuId]) {
      return snapshot.cpus[selectedCpuId];
    }
    return allCpus[0] ?? null;
  }, [selectedCpuId, snapshot.cpus, allCpus]);

  const activeCpuId = activeCpu?.id ?? null;
  const activeMemory = activeCpuId
    ? serviceRef.current?.getCpuEngine(activeCpuId)?.memory ?? null
    : null;

  const activePpiId = useMemo(() => {
    if (selectedCompId && snapshot.ppis[selectedCompId]) return selectedCompId;
    if (activeCpu?.connectedPpiIds[0] && snapshot.ppis[activeCpu.connectedPpiIds[0]]) {
      return activeCpu.connectedPpiIds[0];
    }
    return Object.keys(snapshot.ppis)[0] ?? null;
  }, [selectedCompId, activeCpu, snapshot.ppis]);

  const activePpi = activePpiId ? snapshot.ppis[activePpiId] ?? null : null;

  const activeBreakpoints = useMemo(
    () => (activeCpuId ? breakpointsByCpu[activeCpuId] ?? new Set<number>() : new Set<number>()),
    [activeCpuId, breakpointsByCpu]
  );

  useEffect(() => {
    if (activeCpuId) {
      serviceRef.current?.setCpuBreakpoints(activeCpuId, activeBreakpoints);
    }
  }, [activeCpuId, activeBreakpoints]);

  const importProject = useProjectStore((s) => s.importProject);
  const [examplesOpen, setExamplesOpen] = useState(false);
  const [playbackSpeed, setPlaybackSpeed] = useState<'slow' | 'medium' | 'fast'>('fast');
  const lastAutoOpenedOutputRef = useRef<Record<string, number>>({});

  // Run loop targeting the selected CPU instance with user-selectable playback speed
  useEffect(() => {
    if (!runningCpuId) return;
    let rafId = 0;
    let timerId = 0;
    let cancelled = false;

    const tick = () => {
      if (cancelled) return;
      const svc = serviceRef.current!;
      const batchSize = playbackSpeed === 'fast' ? 250 : 1;
      const events = svc.runCpuBatch(runningCpuId, batchSize);
      syncState();
      const cpuSnap = svc.getSnapshot().cpus[runningCpuId];
      if (!cpuSnap) {
        setRunningCpuId(null);
        return;
      }
      // Auto-open DOS runtime window once per run when real DOS/BIOS output or input occurs
      if (terminalMode === 'hidden') {
        const autoKey = lastAutoOpenedOutputRef.current[runningCpuId] ?? 0;
        const needsOpen =
          (autoKey < 1 && cpuSnap.dos.console.hasOutput) ||
          (autoKey < 2 && cpuSnap.dos.status === 'waiting-for-input');
        if (needsOpen) {
          lastAutoOpenedOutputRef.current[runningCpuId] =
            cpuSnap.dos.status === 'waiting-for-input' ? 2 : 1;
          setTerminalMode('floating');
        }
      }
      if (
        events.length === 0 ||
        cpuSnap.cpu.halted ||
        cpuSnap.cpu.fault ||
        cpuSnap.cpu.waitingForInput ||
        cpuSnap.dos.status === 'waiting-for-input' ||
        cpuSnap.dos.status === 'paused' ||
        cpuSnap.dos.status === 'stopped' ||
        cpuSnap.dos.status === 'completed' ||
        cpuSnap.dos.status === 'error'
      ) {
        setRunningCpuId(null);
        return;
      }
      if (playbackSpeed === 'slow') {
        timerId = window.setTimeout(tick, 450);
      } else if (playbackSpeed === 'medium') {
        timerId = window.setTimeout(tick, 140);
      } else {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    if (playbackSpeed === 'slow') {
      timerId = window.setTimeout(tick, 120);
    } else if (playbackSpeed === 'medium') {
      timerId = window.setTimeout(tick, 60);
    } else {
      rafId = window.requestAnimationFrame(tick);
    }

    return () => {
      cancelled = true;
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(timerId);
    };
  }, [runningCpuId, playbackSpeed, syncState, terminalMode, setTerminalMode]);

  const handleCpuSourceChange = useCallback(
    (cpuId: string, nextSource: string) => {
      serviceRef.current!.updateCpuSource(cpuId, nextSource);
      setCircuit((prev) => ({
        ...prev,
        components: prev.components.map((c) =>
          c.id === cpuId && c.properties.cpuConfig
            ? {
                ...c,
                properties: {
                  ...c.properties,
                  cpuConfig: {
                    ...c.properties.cpuConfig,
                    assemblySource: nextSource,
                  },
                },
              }
            : c
        ),
      }));
      setSaveLabel('Unsaved');
      syncState();
    },
    [syncState]
  );

  const handleCpuIoMapUpdate = useCallback(
    (cpuId: string, nextMap: PpiPortConfig) => {
      serviceRef.current!.updateCpuIoMap(cpuId, nextMap);
      setCircuit((prev) => ({
        ...prev,
        components: prev.components.map((c) =>
          c.id === cpuId && c.properties.cpuConfig
            ? {
                ...c,
                properties: {
                  ...c.properties,
                  cpuConfig: {
                    ...c.properties.cpuConfig,
                    ioMap: { ...nextMap },
                  },
                },
              }
            : c
        ),
      }));
      setSaveLabel('Unsaved');
      syncState();
    },
    [syncState]
  );

  const handleCpuModeChange = useCallback(
    (cpuId: string, mode: 'minimum' | 'maximum') => {
      historyRef.current.push(circuit);
      const next = setCpuOperatingMode(circuit, cpuId, mode);
      setCircuit(next);
      serviceRef.current!.setCpuOperatingMode(cpuId, mode);
      serviceRef.current!.reconcileTopology(next);
      setSaveLabel('Unsaved');
      syncState();
    },
    [circuit, syncState]
  );

  const handleCpuTargetPpiChange = useCallback(
    (cpuId: string, ppiId: string | null) => {
      serviceRef.current!.setCpuTargetPpi(cpuId, ppiId);
      setCircuit((prev) => ({
        ...prev,
        components: prev.components.map((c) => {
          if (c.id !== cpuId || !c.properties.cpuConfig) return c;
          const nextCfg = { ...c.properties.cpuConfig };
          if (ppiId) nextCfg.targetPpiId = ppiId;
          else delete nextCfg.targetPpiId;
          return {
            ...c,
            properties: {
              ...c.properties,
              cpuConfig: nextCfg,
            },
          };
        }),
      }));
      setSaveLabel('Unsaved');
      syncState();
    },
    [syncState]
  );

  const handleSelectPin = useCallback(
    (componentId: string, pinId: string, focusCanvas = false) => {
      setSelectedPin({ componentId, pinId });
      const comp = circuit.components.find((c) => c.id === componentId);
      if (comp?.type === 'cpu-8086') {
        selectCpu(componentId);
        setRightOpen(true);
        setRightTab('dip40');
      } else {
        selectComponent(componentId, false);
        setRightOpen(true);
        setRightTab('pins');
      }
      if (focusCanvas) {
        setFocusTarget({ componentId, pinId, nonce: Date.now() });
      }
    },
    [circuit.components, selectCpu, selectComponent, setRightOpen, setRightTab]
  );

  const handleAssembleCpu = useCallback(
    (cpuId: string) => {
      setRunningCpuId((curr) => (curr === cpuId ? null : curr));
      serviceRef.current!.assembleCpu(cpuId);
      syncState();
    },
    [syncState]
  );

  const handleLoadCpu = useCallback(
    (cpuId: string) => {
      setRunningCpuId((curr) => (curr === cpuId ? null : curr));
      serviceRef.current!.loadProgramIntoCpu(cpuId);
      syncState();
    },
    [syncState]
  );

  const handleStepCpu = useCallback(
    (cpuId: string) => {
      serviceRef.current!.stepCpu(cpuId);
      syncState();
    },
    [syncState]
  );

  const handleRunToggle = useCallback(
    (cpuId: string) => {
      if (runningCpuId === cpuId) {
        setRunningCpuId(null);
        serviceRef.current!.pauseCpu(cpuId);
        syncState();
        return;
      }
      const svc = serviceRef.current!;
      const snap = svc.getSnapshot().cpus[cpuId];
      if (!snap) return;
      if (snap.dos.status === 'waiting-for-input') {
        if (terminalMode === 'hidden') setTerminalMode('floating');
        else setTerminalMinimized(false);
        return;
      }
      let freshRun = false;
      if (snap.cpu.halted || snap.cpu.fault || snap.dos.status === 'completed') {
        svc.resetCpu(cpuId);
        lastAutoOpenedOutputRef.current[cpuId] = 0;
        freshRun = true;
      } else if (snap.programStatus !== 'loaded') {
        const res = svc.assembleAndLoadCpu(cpuId);
        if (!res?.success) {
          syncState();
          return;
        }
        lastAutoOpenedOutputRef.current[cpuId] = 0;
        freshRun = true;
      } else {
        svc.resumeCpu(cpuId);
      }
      // Automatic DOS runtime detection from actual assembled machine code bytes
      const refreshed = svc.getSnapshot().cpus[cpuId];
      if (refreshed?.runtimeRequirements.needsDosTerminal) {
        if (freshRun || terminalMode === 'hidden') {
          lastAutoOpenedOutputRef.current[cpuId] = 1;
          if (terminalMode === 'hidden') setTerminalMode('floating');
          else setTerminalMinimized(false);
        }
      }
      syncState();
      setRunningCpuId(cpuId);
    },
    [runningCpuId, syncState, terminalMode, setTerminalMode, setTerminalMinimized]
  );

  const handleToggleTerminal = useCallback(() => {
    if (terminalMode === 'hidden') {
      setTerminalMode('floating');
    } else if (terminalMinimized) {
      setTerminalMinimized(false);
    } else {
      setTerminalMode('hidden');
    }
  }, [terminalMode, terminalMinimized, setTerminalMode, setTerminalMinimized]);

  const handleTerminalKeyInput = useCallback(
    (cpuId: string, key: string) => {
      const svc = serviceRef.current!;
      const resumed = svc.submitTerminalKey(cpuId, key);
      syncState();
      if (resumed) {
        setRunningCpuId(cpuId);
      }
    },
    [syncState]
  );

  const handleClearDos = useCallback(
    (cpuId: string) => {
      serviceRef.current!.clearTerminal(cpuId);
      syncState();
    },
    [syncState]
  );

  const handleRestartDos = useCallback(
    (cpuId: string) => {
      const svc = serviceRef.current!;
      lastAutoOpenedOutputRef.current[cpuId] = 0;
      if (svc.restartCpu(cpuId)) {
        const refreshed = svc.getSnapshot().cpus[cpuId];
        if (refreshed?.runtimeRequirements.needsDosTerminal && terminalMode === 'hidden') {
          lastAutoOpenedOutputRef.current[cpuId] = 1;
          setTerminalMode('floating');
        }
        setRunningCpuId(cpuId);
      }
      syncState();
    },
    [syncState, terminalMode, setTerminalMode]
  );

  const handleOpenExample = useCallback(
    async (example: HardwareExample, variationId?: string) => {
      const variation = variationId
        ? example.variations?.find((v) => v.id === variationId)
        : undefined;
      const projectName = variation ? `${example.title} — ${variation.label}` : example.title;
      const doc = example.build(
        `proj-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        projectName,
        variationId
      );
      if (example.recommendedSpeed) {
        setPlaybackSpeed(example.recommendedSpeed);
      } else {
        setPlaybackSpeed('fast');
      }
      setExamplesOpen(false);
      await importProject(doc);
    },
    [importProject]
  );

  const handleStopCpu = useCallback(
    (cpuId: string) => {
      setRunningCpuId(null);
      serviceRef.current!.stopCpu(cpuId);
      syncState();
    },
    [syncState]
  );

  const handleResetCpu = useCallback(
    (cpuId: string) => {
      setRunningCpuId(null);
      lastAutoOpenedOutputRef.current[cpuId] = 0;
      serviceRef.current!.resetCpu(cpuId);
      syncState();
    },
    [syncState]
  );

  const handleImportAsm = useCallback(
    (cpuId: string, fileName: string, content: string) => {
      setRunningCpuId((curr) => (curr === cpuId ? null : curr));
      handleCpuSourceChange(cpuId, content);
      if (fileName.trim()) {
        setTitle(fileName.replace(/\.(asm|txt|inc)$/i, ''));
      }
      serviceRef.current!.assembleCpu(cpuId, content);
      syncState();
    },
    [handleCpuSourceChange, syncState]
  );

  const handleToggleBreakpointLine = useCallback((cpuId: string, line: number) => {
    setBreakpointsByCpu((prev) => {
      const next = new Set(prev[cpuId] ?? []);
      if (next.has(line)) next.delete(line);
      else next.add(line);
      return { ...prev, [cpuId]: next };
    });
  }, []);

  const buildPersistableProject = useCallback((): ProjectDocument => {
    const primarySource =
      activeCpu?.source ??
      allCpus[0]?.source ??
      initialProject.assemblySource;
    return {
      ...initialProject,
      name: title.trim() || initialProject.name,
      assemblySource: primarySource,
      circuit,
      updatedAt: new Date().toISOString(),
    };
  }, [initialProject, title, circuit, activeCpu, allCpus]);

  const handleSave = useCallback(async () => {
    setSaveLabel('Saving...');
    await onSave(buildPersistableProject());
    setSaveLabel('Saved');
  }, [buildPersistableProject, onSave]);

  const handleExport = () => {
    const project = buildPersistableProject();
    const blob = new Blob([serializeProjectForExport(project)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${project.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'microlab-project'}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleAddComponent = (type: ComponentType) => {
    const offset = (circuit.components.length % 6) * 30;
    const res = addComponent(circuit, type, 100 + offset, 80 + offset);
    commitCircuit(res.doc, true);
    if (type === 'cpu-8086') {
      serviceRef.current!.assembleAndLoadCpu(res.component.id);
      syncState();
      selectComponent(res.component.id, true);
    } else {
      selectComponent(res.component.id, false);
    }
    setMobileDrawer(null);
  };

  const handleMoveComponents = (
    moves: { id: string; x: number; y: number }[],
    commit: boolean
  ) => {
    if (!commit && !dragBeforeRef.current) {
      dragBeforeRef.current = circuit;
    }
    let next = circuit;
    for (const m of moves) {
      next = moveComponent(next, m.id, m.x, m.y);
    }
    if (commit && dragBeforeRef.current) {
      historyRef.current.push(dragBeforeRef.current);
      dragBeforeRef.current = null;
      setSaveLabel('Unsaved');
    }
    setCircuit(next);
    serviceRef.current!.reconcileTopology(next);
    syncState();
  };

  const handleConnectPins = (
    fromCompId: string,
    fromPinId: string,
    toCompId: string,
    toPinId: string
  ) => {
    const res = addWire(circuit, fromCompId, fromPinId, toCompId, toPinId);
    if (res.error) {
      setWireNotice(res.error);
      window.setTimeout(() => setWireNotice(null), 2800);
      return;
    }
    setWireNotice(null);
    commitCircuit(res.doc, true);
  };

  const handleDeleteComponentById = useCallback(
    (id: string) => {
      if (runningCpuId === id) setRunningCpuId(null);
      commitCircuit(removeComponent(circuit, id), true);
      if (selectedCpuId === id) {
        const remainingCpu = circuit.components.find(
          (c) => c.type === 'cpu-8086' && c.id !== id
        );
        selectCpu(remainingCpu?.id ?? null);
      } else {
        selectComponent(null, false);
      }
    },
    [circuit, runningCpuId, selectedCpuId, commitCircuit, selectCpu, selectComponent]
  );

  const handleDeleteWireById = useCallback(
    (id: string) => {
      commitCircuit(removeWire(circuit, id), true);
      selectWire(null);
    },
    [circuit, commitCircuit, selectWire]
  );

  const handleDeleteSelected = useCallback(() => {
    if (selectedWireId) {
      handleDeleteWireById(selectedWireId);
    } else if (selectedCompIds.length > 1) {
      let next = circuit;
      for (const id of selectedCompIds) {
        if (runningCpuId === id) setRunningCpuId(null);
        next = removeComponent(next, id);
      }
      commitCircuit(next, true);
      selectComponent(null, false);
    } else if (selectedCompId) {
      handleDeleteComponentById(selectedCompId);
    }
  }, [
    circuit,
    selectedCompId,
    selectedCompIds,
    selectedWireId,
    runningCpuId,
    commitCircuit,
    selectComponent,
    handleDeleteComponentById,
    handleDeleteWireById,
  ]);

  const handleDuplicateById = useCallback(
    (id: string) => {
      const res = duplicateComponent(circuit, id);
      commitCircuit(res.doc, true);
      if (res.component) {
        if (res.component.type === 'cpu-8086') {
          serviceRef.current!.assembleAndLoadCpu(res.component.id);
          syncState();
          selectComponent(res.component.id, true);
        } else {
          selectComponent(res.component.id, false);
        }
      }
    },
    [circuit, commitCircuit, syncState, selectComponent]
  );

  const handleUndo = useCallback(() => {
    const prev = historyRef.current.undo(circuit);
    if (prev) {
      setCircuit(prev);
      serviceRef.current!.reconcileTopology(prev);
      syncState();
      setSaveLabel('Unsaved');
    }
  }, [circuit, syncState]);

  const handleRedo = useCallback(() => {
    const next = historyRef.current.redo(circuit);
    if (next) {
      setCircuit(next);
      serviceRef.current!.reconcileTopology(next);
      syncState();
      setSaveLabel('Unsaved');
    }
  }, [circuit, syncState]);

  // Global workspace keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.getAttribute('role') === 'region');
      if (inInput) return;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }
      if (e.key.toLowerCase() === 'f' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        setFitNonce((n) => n + 1);
        return;
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedCompId || selectedWireId || selectedCompIds.length > 0) {
          e.preventDefault();
          handleDeleteSelected();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedCompId, selectedCompIds, selectedWireId, handleDeleteSelected, handleUndo, handleRedo]);

  const selectedComp = circuit.components.find((c) => c.id === selectedCompId) ?? null;
  const selectedWire = circuit.wires.find((w) => w.id === selectedWireId) ?? null;

  const filteredCatalog = useMemo(() => {
    const q = partSearch.trim().toLowerCase();
    return LIBRARY_COMPONENTS.filter((def) => {
      if (partCategory !== 'All' && def.category !== partCategory) return false;
      if (!q) return true;
      return (
        def.name.toLowerCase().includes(q) ||
        def.description.toLowerCase().includes(q) ||
        def.category.toLowerCase().includes(q)
      );
    });
  }, [partSearch, partCategory]);

  // Shared sidebar contents (rendered in desktop resizable sidebars & mobile drawers)
  const renderLeftContent = () => (
    <>
      <div className="flex shrink-0 items-center border-b border-border bg-muted/30 p-1">
        {(
          [
            ['library', 'Parts', Cpu],
            ['reference', 'Ref', BookOpen],
            ['assistant', 'Guide', MessageSquare],
          ] as const
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            onClick={() => setLeftTab(id)}
            className={cn(
              'flex flex-1 items-center justify-center gap-1 rounded py-1.5 text-xs font-medium whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50',
              leftTab === id
                ? 'bg-background text-foreground shadow-xs dark:bg-card'
                : 'text-muted-foreground hover:text-foreground'
            )}
          >
            <Icon className="size-3.5" />
            {label}
          </button>
        ))}
      </div>

      {leftTab === 'library' && (
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="flex shrink-0 flex-col gap-1.5 border-b border-border/60 p-2.5">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={partSearch}
                onChange={(e) => setPartSearch(e.target.value)}
                placeholder="Search components..."
                aria-label="Search component library"
                className="h-7 pl-7 text-xs"
              />
            </div>
            <div className="flex gap-1 overflow-x-auto pb-0.5">
              {['All', ...LIBRARY_CATEGORIES].map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setPartCategory(cat)}
                  className={cn(
                    'shrink-0 rounded px-2 py-0.5 text-[10.5px] font-medium whitespace-nowrap transition-colors cursor-pointer',
                    partCategory === cat
                      ? 'bg-primary/15 text-foreground'
                      : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                  )}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-3 text-xs">
            <p className="mb-3 text-[11px] text-muted-foreground">
              Click any component to place it on the canvas. Use an I/O Address Decoder with Output Latches and Input Interfaces to connect the 8086 to LEDs, switches, and displays.
            </p>
            {LIBRARY_CATEGORIES.map((category) => {
              const items = filteredCatalog.filter((def) => def.category === category);
              if (items.length === 0) return null;
              return (
                <div key={category} className="mb-4">
                  <div className="mb-1.5 text-[11px] font-semibold text-foreground">
                    {category}
                  </div>
                  <div className="flex flex-col gap-1">
                    {items.map((def) => (
                      <button
                        key={def.type}
                        type="button"
                        onClick={() => handleAddComponent(def.type)}
                        className="flex flex-col rounded-md border border-border bg-background/60 px-2.5 py-2 text-left transition-colors hover:border-primary/60 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
                      >
                        <span className="font-medium text-foreground">{def.name}</span>
                        <span className="line-clamp-1 text-[10px] text-muted-foreground">
                          {def.description}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
            {filteredCatalog.length === 0 && (
              <p className="py-6 text-center text-[11px] text-muted-foreground">
                No components match &quot;{partSearch}&quot;.
              </p>
            )}
          </div>
        </div>
      )}

      {leftTab === 'reference' && (
        <div className="flex-1 overflow-y-auto p-3 text-xs">
          <div className="flex flex-col gap-2">
            {INSTRUCTION_REFERENCE.map((item) => (
              <div
                key={item.mnemonic}
                className="rounded-md border border-border bg-background/50 p-2"
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono font-semibold text-foreground">
                    {item.mnemonic}
                  </span>
                  <span
                    className={
                      item.supported
                        ? 'text-[10px] text-primary'
                        : 'text-[10px] text-muted-foreground'
                    }
                  >
                    {item.supported ? 'OK' : 'N/A'}
                  </span>
                </div>
                <p className="mt-1 text-[11px] text-muted-foreground">{item.syntax}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {leftTab === 'assistant' && (
        <AssistantPanel
          assemblySource={activeCpu?.source ?? ''}
          activeCpu={activeCpu}
          activePpi={activePpi}
          onApplyCode={(code) => {
            if (!activeCpuId) return;
            handleCpuSourceChange(activeCpuId, code);
            serviceRef.current!.assembleAndLoadCpu(activeCpuId, code);
            syncState();
          }}
        />
      )}
    </>
  );

  const renderRightContent = () => (
    <>
      <div className="flex shrink-0 items-center border-b border-border bg-muted/30 p-1">
        {(
          [
            ['dip40', 'DIP-40'],
            ['properties', 'Props'],
            ['pins', 'Pins'],
            ...(Object.keys(snapshot.ppis).length > 0
              ? ([['ppi', 'Legacy 8255']] as const)
              : []),
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setRightTab(id)}
            className={cn(
              'flex-1 rounded py-1.5 text-[11px] font-medium whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50',
              rightTab === id
                ? 'bg-background text-foreground shadow-xs dark:bg-card'
                : 'text-muted-foreground hover:text-foreground'
            )}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="flex-1 overflow-y-auto p-3 text-xs">
        {rightTab === 'dip40' &&
          (activeCpu ? (
            <Intel8086PinInspector
              cpu={activeCpu}
              circuit={circuit}
              diagnostics={snapshot.electricalDiagnostics}
              selectedPinId={
                selectedPin?.componentId === activeCpu.id ? selectedPin.pinId : null
              }
              onSelectPin={(pinId, focusCanvas) =>
                handleSelectPin(activeCpu.id, pinId, focusCanvas)
              }
              onChangeMode={(mode) => handleCpuModeChange(activeCpu.id, mode)}
            />
          ) : (
            <p className="text-muted-foreground">
              Add an Intel 8086 (DIP-40) from the Parts library to inspect its 40 physical pins and switch between Minimum and Maximum modes.
            </p>
          ))}

        {rightTab === 'properties' &&
          (selectedComp ? (
            <div className="flex flex-col gap-3">
              <div>
                <div className="text-[11px] text-muted-foreground">
                  {COMPONENT_CATALOG[selectedComp.type].name}
                </div>
                <label className="mt-2 block text-[11px] font-medium text-foreground">
                  Label
                </label>
                <Input
                  value={selectedComp.label}
                  onChange={(e) =>
                    commitCircuit(
                      updateComponent(circuit, selectedComp.id, {
                        label: e.target.value,
                      }),
                      false
                    )
                  }
                  className="mt-1 h-8 text-xs"
                />
              </div>
              <div className="grid grid-cols-2 gap-2 font-mono text-[11px] text-muted-foreground tabular-nums">
                <div>X: {selectedComp.position.x}</div>
                <div>Y: {selectedComp.position.y}</div>
                <div>Rot: {selectedComp.rotation}°</div>
                <div>ID: {selectedComp.id}</div>
              </div>
              {selectedComp.type === 'cpu-8086' && (
                <Button
                  size="sm"
                  onClick={() => selectComponent(selectedComp.id, true)}
                  className="h-7 text-xs"
                >
                  <Cpu className="size-3.5" />
                  Open CPU Programmer
                </Button>
              )}

              {(selectedComp.type === 'output-latch-8' ||
                selectedComp.type === 'input-interface-8' ||
                selectedComp.type === 'io-decoder') && (
                <div className="space-y-2 rounded-md border border-border bg-muted/20 p-2.5">
                  <div className="text-[11px] font-medium text-foreground">
                    16-Bit I/O Port Address (Hex)
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="flex flex-col gap-1">
                      <span className="text-[10px] text-muted-foreground">
                        {selectedComp.type === 'io-decoder' ? 'Start Port' : 'Port'}
                      </span>
                      <Input
                        key={`${selectedComp.id}-addr`}
                        defaultValue={formatHex(selectedComp.properties.ioAddress ?? 0x0300, 4)}
                        onBlur={(e) => {
                          const v = parseInt(e.target.value.replace(/[^0-9a-fA-F]/g, ''), 16);
                          if (Number.isFinite(v) && v >= 0 && v <= 0xffff) {
                            commitCircuit(
                              updateComponent(circuit, selectedComp.id, {
                                properties: { ioAddress: v },
                              }),
                              true
                            );
                          }
                        }}
                        className="h-7 font-mono text-xs"
                      />
                    </label>
                    {selectedComp.type === 'io-decoder' && (
                      <label className="flex flex-col gap-1">
                        <span className="text-[10px] text-muted-foreground">End Port</span>
                        <Input
                          key={`${selectedComp.id}-end`}
                          defaultValue={formatHex(
                            selectedComp.properties.ioAddressEnd ??
                              (selectedComp.properties.ioAddress ?? 0x0300) + 3,
                            4
                          )}
                          onBlur={(e) => {
                            const v = parseInt(e.target.value.replace(/[^0-9a-fA-F]/g, ''), 16);
                            if (Number.isFinite(v) && v >= 0 && v <= 0xffff) {
                              commitCircuit(
                                updateComponent(circuit, selectedComp.id, {
                                  properties: { ioAddressEnd: v },
                                }),
                                true
                              );
                            }
                          }}
                          className="h-7 font-mono text-xs"
                        />
                      </label>
                    )}
                  </div>
                  {snapshot.ioConflicts.some((c) => c.componentIds.includes(selectedComp.id)) && (
                    <p className="text-[10px] text-destructive">
                      {snapshot.ioConflicts.find((c) => c.componentIds.includes(selectedComp.id))?.message}
                    </p>
                  )}
                </div>
              )}

              {(selectedComp.type === 'led' ||
                selectedComp.type === 'led-array' ||
                selectedComp.type === 'led-bank-8') && (
                <div className="space-y-2 rounded-md border border-border bg-muted/20 p-2.5">
                  <label className="flex flex-col gap-1">
                    <span className="text-[10px] text-muted-foreground">LED Color</span>
                    <select
                      value={selectedComp.properties.color ?? 'lime'}
                      onChange={(e) =>
                        commitCircuit(
                          updateComponent(circuit, selectedComp.id, {
                            properties: { color: e.target.value },
                          }),
                          true
                        )
                      }
                      className="h-7 rounded border border-border bg-background px-2 text-xs text-foreground"
                    >
                      <option value="lime">Lime</option>
                      <option value="red">Red</option>
                      <option value="yellow">Yellow</option>
                      <option value="amber">Amber</option>
                      <option value="green">Green</option>
                    </select>
                  </label>
                  <label className="inline-flex items-center gap-2 text-[11px] text-foreground cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(selectedComp.properties.activeLow)}
                      onChange={(e) =>
                        commitCircuit(
                          updateComponent(circuit, selectedComp.id, {
                            properties: { activeLow: e.target.checked },
                          }),
                          true
                        )
                      }
                      className="accent-primary"
                    />
                    Active-low polarity
                  </label>
                </div>
              )}

              {selectedComp.type === 'seven-seg' && (
                <label className="inline-flex items-center gap-2 rounded-md border border-border bg-muted/20 p-2.5 text-[11px] text-foreground cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(selectedComp.properties.activeLow)}
                    onChange={(e) =>
                      commitCircuit(
                        updateComponent(circuit, selectedComp.id, {
                          properties: { activeLow: e.target.checked },
                        }),
                        true
                      )
                    }
                    className="accent-primary"
                  />
                  Common Anode (active-low)
                </label>
              )}

              {selectedComp.type === 'button' && (
                <label className="flex flex-col gap-1 rounded-md border border-border bg-muted/20 p-2.5">
                  <span className="text-[10px] text-muted-foreground">Pull Configuration</span>
                  <select
                    value={selectedComp.properties.pullMode ?? 'pull-down'}
                    onChange={(e) =>
                      commitCircuit(
                        updateComponent(circuit, selectedComp.id, {
                          properties: { pullMode: e.target.value as ButtonPullMode },
                        }),
                        true
                      )
                    }
                    className="h-7 rounded border border-border bg-background px-2 text-xs text-foreground"
                  >
                    <option value="pull-down">Pull-down (idle LOW, press HIGH)</option>
                    <option value="pull-up">Pull-up (idle HIGH, press LOW)</option>
                    <option value="none">Direct (idle LOW, press HIGH)</option>
                  </select>
                </label>
              )}
              <div className="flex flex-wrap gap-1.5 pt-1">
                <Button
                  variant="outline"
                  size="sm"
                  className="h-7 text-xs"
                  onClick={() =>
                    commitCircuit(rotateComponent(circuit, selectedComp.id), true)
                  }
                >
                  <RotateCw className="size-3.5" />
                  Rotate
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-7 text-xs"
                  onClick={() => handleDuplicateById(selectedComp.id)}
                >
                  <Copy className="size-3.5" />
                  Clone
                </Button>
                <Button
                  variant="destructive"
                  size="sm"
                  className="h-7 text-xs"
                  onClick={handleDeleteSelected}
                >
                  <Trash2 className="size-3.5" />
                  Delete
                </Button>
              </div>
            </div>
          ) : selectedWire ? (
            <div className="flex flex-col gap-3">
              <div className="text-[11px] font-semibold text-foreground">
                Wire Properties
              </div>
              <div className="divide-y divide-border/50 rounded-md border border-border bg-muted/20 px-2.5 font-mono text-[11px]">
                <div className="flex justify-between py-1.5">
                  <span className="text-muted-foreground">ID</span>
                  <span className="text-foreground">{selectedWire.id}</span>
                </div>
                <div className="flex justify-between py-1.5">
                  <span className="text-muted-foreground">From</span>
                  <span className="text-foreground">
                    {selectedWire.fromComponentId}:{selectedWire.fromPinId}
                  </span>
                </div>
                <div className="flex justify-between py-1.5">
                  <span className="text-muted-foreground">To</span>
                  <span className="text-foreground">
                    {selectedWire.toComponentId}:{selectedWire.toPinId}
                  </span>
                </div>
                <div className="flex justify-between py-1.5">
                  <span className="text-muted-foreground">Signal</span>
                  <span
                    className={
                      snapshot.circuit.wireValues[selectedWire.id] === 'HIGH'
                        ? 'font-semibold text-primary'
                        : 'text-foreground'
                    }
                  >
                    {snapshot.circuit.wireValues[selectedWire.id] ?? 'UNKNOWN'}
                  </span>
                </div>
              </div>
              <Button
                variant="destructive"
                size="sm"
                className="h-7 text-xs"
                onClick={handleDeleteSelected}
              >
                <Trash2 className="size-3.5" />
                Remove Wire
              </Button>
            </div>
          ) : (
            <p className="text-muted-foreground">
              Select any component or wire on the canvas to edit its properties. Click an Intel 8086 IC to open its Assembly programmer.
            </p>
          ))}

        {rightTab === 'pins' &&
          (selectedComp ? (
            selectedComp.type === 'cpu-8086' && snapshot.cpus[selectedComp.id] ? (
              <Intel8086PinInspector
                cpu={snapshot.cpus[selectedComp.id]}
                circuit={circuit}
                diagnostics={snapshot.electricalDiagnostics}
                selectedPinId={
                  selectedPin?.componentId === selectedComp.id
                    ? selectedPin.pinId
                    : null
                }
                onSelectPin={(pinId, focusCanvas) =>
                  handleSelectPin(selectedComp.id, pinId, focusCanvas)
                }
                onChangeMode={(mode) => handleCpuModeChange(selectedComp.id, mode)}
              />
            ) : (
              <div className="flex flex-col gap-1.5 font-mono text-[11px]">
                {COMPONENT_CATALOG[selectedComp.type].pins.map((pin) => {
                  const val =
                    pin.direction === 'bus'
                      ? 'BUS'
                      : snapshot.circuit.pinValues[`${selectedComp.id}:${pin.id}`] ??
                        'UNKNOWN';
                  return (
                    <button
                      key={pin.id}
                      type="button"
                      onClick={() => handleSelectPin(selectedComp.id, pin.id, true)}
                      className="flex items-center justify-between border-b border-border/50 py-1 text-left hover:bg-muted/40 cursor-pointer"
                    >
                      <span>
                        {pin.label}{' '}
                        <span className="text-muted-foreground">
                          ({pin.direction[0].toUpperCase()})
                        </span>
                      </span>
                      <span
                        className={
                          val === 'HIGH' || val === 'BUS'
                            ? 'font-semibold text-primary'
                            : val === 'UNKNOWN'
                              ? 'text-amber-600 dark:text-amber-300'
                              : 'text-muted-foreground'
                        }
                      >
                        {val}
                      </span>
                    </button>
                  );
                })}
              </div>
            )
          ) : (
            <p className="text-muted-foreground">
              Select a component to inspect its live digital pin states.
            </p>
          ))}

        {rightTab === 'ppi' &&
          (activePpi ? (
            <div className="flex flex-col gap-2.5 font-mono text-[11px] tabular-nums">
              <div className="font-sans text-[11px] text-muted-foreground">
                Inspecting <span className="font-mono text-foreground">{activePpiId}</span>
              </div>
              <div className="flex justify-between border-b border-border/50 py-1">
                <span className="text-muted-foreground">
                  Control ({formatHex(activePpi.config.control, 2)}H)
                </span>
                <span className="font-semibold text-foreground">
                  {formatHex(activePpi.controlWord, 2)}H
                </span>
              </div>
              <div className="flex justify-between border-b border-border/50 py-1">
                <span className="text-muted-foreground">Port A ({activePpi.portADir})</span>
                <span className="font-semibold text-primary">
                  {formatHex(
                    activePpi.portADir === 'output'
                      ? activePpi.portAOut
                      : activePpi.portAIn,
                    2
                  )}
                  H
                </span>
              </div>
              <div className="flex justify-between border-b border-border/50 py-1">
                <span className="text-muted-foreground">Port B ({activePpi.portBDir})</span>
                <span className="font-semibold text-primary">
                  {formatHex(
                    activePpi.portBDir === 'output'
                      ? activePpi.portBOut
                      : activePpi.portBIn,
                    2
                  )}
                  H
                </span>
              </div>
              <div className="flex justify-between border-b border-border/50 py-1">
                <span className="text-muted-foreground">
                  Port C (U:{activePpi.portCUpperDir} L:{activePpi.portCLowerDir})
                </span>
                <span className="font-semibold text-foreground">
                  {formatHex(activePpi.portCOut, 2)}H
                </span>
              </div>
              {activePpi.diagnostics.length > 0 && (
                <div className="rounded border border-amber-500/40 bg-amber-500/10 p-2 font-sans text-[11px] text-amber-600 dark:text-amber-300">
                  {activePpi.diagnostics[0]}
                </div>
              )}
            </div>
          ) : (
            <p className="text-muted-foreground">
              This project does not contain any legacy Intel 8255 PPI component. Use generic I/O Address Decoders, Output Latches, and Input Interfaces.
            </p>
          ))}
      </div>
    </>
  );

  const showFloatingCpu = cpuPanelOpen && activeCpu && cpuPanelMode === 'floating';
  const showDockedCpu = cpuPanelOpen && activeCpu && cpuPanelMode === 'docked';

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-background text-foreground">
      {/* Top IDE toolbar */}
      <header className="flex h-12 shrink-0 items-center justify-between gap-2 border-b border-border bg-card px-2.5 sm:px-3">
        <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={() => onNavigate('dashboard')}
            aria-label="Back to Dashboard"
          >
            <ArrowLeft className="size-4" />
          </Button>
          <input
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              setSaveLabel('Unsaved');
            }}
            aria-label="Project title"
            className="w-28 truncate rounded bg-transparent px-1.5 py-0.5 text-sm font-semibold text-foreground outline-none focus-visible:bg-muted focus-visible:ring-1 focus-visible:ring-primary/50 sm:w-44"
          />
          <span className="hidden text-xs text-muted-foreground md:inline">
            {saveLabel}
          </span>
        </div>

        {/* Active CPU quick transport */}
        <div className="flex items-center gap-1">
          {activeCpu && (
            <>
              <span className="mr-1 hidden font-mono text-[11px] text-muted-foreground lg:inline">
                {activeCpu.label}
              </span>
              <Button
                size="sm"
                variant={runningCpuId === activeCpu.id ? 'secondary' : 'default'}
                onClick={() => handleRunToggle(activeCpu.id)}
                className="h-8 px-2.5 text-xs whitespace-nowrap sm:px-3"
              >
                {runningCpuId === activeCpu.id ? (
                  <Pause className="size-3.5" />
                ) : (
                  <Play className="size-3.5" />
                )}
                <span className="hidden sm:inline">
                  {runningCpuId === activeCpu.id ? 'Pause' : 'Run'}
                </span>
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => handleStepCpu(activeCpu.id)}
                disabled={runningCpuId !== null}
                className="h-8 px-2 text-xs whitespace-nowrap sm:px-2.5"
                title={`Step ${activeCpu.label}`}
              >
                <StepForward className="size-3.5" />
                <span className="hidden sm:inline">Step</span>
              </Button>
              <Button
                size="icon-sm"
                variant="outline"
                onClick={() => handleResetCpu(activeCpu.id)}
                className="h-8 w-8"
                aria-label="Restart selected CPU and reset outputs"
                title={`Restart ${activeCpu.label}`}
              >
                <Square className="size-3.5" />
              </Button>
              <select
                value={playbackSpeed}
                onChange={(e) => setPlaybackSpeed(e.target.value as 'slow' | 'medium' | 'fast')}
                aria-label="Execution playback speed"
                title="Playback speed (use Slow to watch LED sequences)"
                className="hidden h-8 rounded-md border border-border bg-background px-1.5 font-mono text-[11px] text-foreground sm:inline-block"
              >
                <option value="slow">Slow</option>
                <option value="medium">Med</option>
                <option value="fast">Fast</option>
              </select>
              <div className="mx-1 hidden h-5 w-px bg-border sm:block" />
            </>
          )}

          <Button
            size="icon-sm"
            variant="ghost"
            onClick={handleUndo}
            disabled={!historyRef.current.canUndo()}
            aria-label="Undo circuit edit"
            title="Undo (Ctrl+Z)"
            className="hidden h-8 w-8 sm:inline-flex"
          >
            <Undo2 className="size-3.5" />
          </Button>
          <Button
            size="icon-sm"
            variant="ghost"
            onClick={handleRedo}
            disabled={!historyRef.current.canRedo()}
            aria-label="Redo circuit edit"
            title="Redo (Ctrl+Shift+Z)"
            className="hidden h-8 w-8 sm:inline-flex"
          >
            <Redo2 className="size-3.5" />
          </Button>
        </div>

        {/* Utilities */}
        <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setExamplesOpen(true)}
            className="hidden h-8 px-2.5 text-xs whitespace-nowrap md:inline-flex"
            title="Browse ready-to-run 8086 hardware examples"
          >
            <FlaskConical className="size-3.5" />
            Examples
          </Button>
          {activeCpu && (
            <>
              {activeCpu.dos.status === 'waiting-for-input' && terminalMode === 'hidden' && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setTerminalMode('floating')}
                  className="h-8 border-amber-500/60 px-2 text-xs text-amber-600 hover:bg-amber-500/10 dark:text-amber-300 whitespace-nowrap"
                >
                  <Terminal className="size-3.5" />
                  <span className="hidden sm:inline">Input required</span>
                </Button>
              )}
              <Button
                variant={cpuPanelOpen ? 'secondary' : 'outline'}
                size="sm"
                onClick={() => setCpuPanelOpen(!cpuPanelOpen)}
                className="h-8 px-2 text-xs whitespace-nowrap sm:px-2.5"
                title="Toggle CPU Programmer Panel"
              >
                <Cpu className="size-3.5" />
                <span className="hidden md:inline">
                  {cpuPanelOpen ? 'Hide CPU' : 'Program CPU'}
                </span>
              </Button>
            </>
          )}
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={resetLayout}
            aria-label="Reset workspace layout"
            title="Reset workspace layout"
            className="hidden h-8 w-8 md:inline-flex"
          >
            <LayoutGrid className="size-3.5" />
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => void handleSave()}
            className="hidden h-8 px-2.5 text-xs whitespace-nowrap sm:inline-flex"
          >
            <Save className="size-3.5" />
            Save
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={handleExport}
            aria-label="Export project JSON"
            title="Export project JSON"
            className="hidden h-8 w-8 lg:inline-flex"
          >
            <Download className="size-3.5" />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={() => onNavigate('settings')}
            aria-label="App settings"
            className="h-8 w-8"
          >
            <Settings className="size-3.5" />
          </Button>
          <ThemeToggle />
        </div>
      </header>

      {/* Main unified workspace body */}
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        {/* Desktop Resizable Left Sidebar */}
        {leftOpen && (
          <>
            <aside
              style={{ width: `${leftWidth}px` }}
              aria-label="Components library sidebar"
              className="hidden shrink-0 flex-col border-r border-border bg-card md:flex"
            >
              {renderLeftContent()}
            </aside>
            <ResizeHandle
              orientation="vertical"
              label="Resize left components sidebar"
              value={leftWidth}
              min={LAYOUT_BOUNDS.leftWidth.min}
              max={LAYOUT_BOUNDS.leftWidth.max}
              onResize={setLeftWidth}
              onDoubleClick={() => setLeftWidth(LAYOUT_BOUNDS.leftWidth.default)}
              className="hidden md:block"
            />
          </>
        )}

        {/* Center unified canvas + optional docked CPU panel + resizable bottom dock */}
        <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
          <div className="flex h-8 shrink-0 items-center justify-between border-b border-border bg-muted/20 px-2 text-xs">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setLeftOpen(!leftOpen)}
                className="hidden items-center gap-1 rounded px-2 py-0.5 text-muted-foreground hover:text-foreground md:inline-flex cursor-pointer"
              >
                <PanelLeft className="size-3.5" />
                {leftOpen ? 'Hide Parts' : 'Parts'}
              </button>
              <button
                type="button"
                onClick={() => setMobileDrawer('left')}
                className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-muted-foreground hover:text-foreground md:hidden cursor-pointer"
              >
                <PanelLeft className="size-3.5" />
                Parts
              </button>
            </div>

            <div className="flex items-center gap-2 truncate font-mono text-[11px] text-muted-foreground tabular-nums">
              {activeCpu ? (
                <>
                  <span className="text-foreground">{activeCpu.label}</span>
                  <span>
                    {formatHex(activeCpu.cpu.registers.CS)}:{formatHex(activeCpu.cpu.registers.IP)}H
                  </span>
                </>
              ) : (
                <span>No 8086 CPU</span>
              )}
              {activePpi && (
                <>
                  <span aria-hidden="true" className="hidden sm:inline">
                    ·
                  </span>
                  <span className="hidden sm:inline">
                    PA {formatHex(activePpi.portAOut, 2)}H
                  </span>
                </>
              )}
              {activeCpu?.cpu.halted && (
                <span className="font-semibold text-primary">HALTED</span>
              )}
              {activeCpu?.cpu.fault && (
                <span className="font-semibold text-destructive">FAULT</span>
              )}
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={toggleCanvasMaximized}
                className="hidden items-center gap-1 rounded px-2 py-0.5 text-muted-foreground hover:text-foreground md:inline-flex cursor-pointer"
                title={canvasMaximized ? 'Restore workspace panels' : 'Maximize canvas'}
              >
                {canvasMaximized ? (
                  <Minimize2 className="size-3" />
                ) : (
                  <Maximize2 className="size-3" />
                )}
              </button>
              <button
                type="button"
                onClick={() => setRightOpen(!rightOpen)}
                className="hidden items-center gap-1 rounded px-2 py-0.5 text-muted-foreground hover:text-foreground md:inline-flex cursor-pointer"
              >
                {rightOpen ? 'Hide Inspector' : 'Inspector'}
                <PanelRight className="size-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setMobileDrawer('right')}
                className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-muted-foreground hover:text-foreground md:hidden cursor-pointer"
              >
                Inspector
                <PanelRight className="size-3.5" />
              </button>
            </div>
          </div>

          <div
            className={cn(
              'grid min-h-0 flex-1 overflow-hidden',
              showDockedCpu
                ? 'grid-cols-1 lg:grid-cols-[minmax(320px,0.92fr)_minmax(0,1.28fr)]'
                : 'grid-cols-1'
            )}
          >
            {showDockedCpu && (
              <CpuProgrammerPanel
                cpu={activeCpu}
                allCpus={allCpus}
                ppis={snapshot.ppis}
                memory={activeMemory}
                isRunning={runningCpuId === activeCpu.id}
                breakpointLines={activeBreakpoints}
                mode="docked"
                minimized={cpuPanelMinimized}
                maximized={cpuPanelMaximized}
                rect={cpuPanelRect}
                onModeChange={setCpuPanelMode}
                onMinimizeToggle={setCpuPanelMinimized}
                onMaximizeToggle={setCpuPanelMaximized}
                onRectChange={setCpuPanelRect}
                onSelectCpu={(id) => selectCpu(id)}
                onClose={() => setCpuPanelOpen(false)}
                onSourceChange={(src) => handleCpuSourceChange(activeCpu.id, src)}
                onAssemble={() => handleAssembleCpu(activeCpu.id)}
                onLoadProgram={() => handleLoadCpu(activeCpu.id)}
                onRunToggle={() => handleRunToggle(activeCpu.id)}
                onStop={() => handleStopCpu(activeCpu.id)}
                onStep={() => handleStepCpu(activeCpu.id)}
                onReset={() => handleResetCpu(activeCpu.id)}
                onToggleBreakpointLine={(line) =>
                  handleToggleBreakpointLine(activeCpu.id, line)
                }
                onUpdateIoMap={(map) => handleCpuIoMapUpdate(activeCpu.id, map)}
                onSelectTargetPpi={(ppiId) => handleCpuTargetPpiChange(activeCpu.id, ppiId)}
                terminalOpen={terminalMode !== 'hidden'}
                onToggleTerminal={handleToggleTerminal}
                onImportAsm={(name, content) => handleImportAsm(activeCpu.id, name, content)}
              />
            )}

            <div className="min-h-0 overflow-hidden">
              <CircuitCanvas
                circuit={circuit}
                snapshot={snapshot.circuit}
                electricalDiagnostics={snapshot.electricalDiagnostics}
                cpus={snapshot.cpus}
                ppis={snapshot.ppis}
                outputLatches={snapshot.outputLatches}
                inputInterfaces={snapshot.inputInterfaces}
                ioDecoders={snapshot.ioDecoders}
                lastIoEvent={snapshot.lastIoEvent}
                selectedComponentId={selectedCompId}
                selectedComponentIds={selectedCompIds}
                selectedCpuId={activeCpuId}
                selectedPin={selectedPin}
                selectedWireId={selectedWireId}
                wireNotice={wireNotice}
                gridVisible={gridVisible}
                snapToGrid={snapToGrid}
                canvasMaximized={canvasMaximized}
                focusTarget={focusTarget}
                fitNonce={fitNonce}
                onToggleGrid={() => setGridVisible(!gridVisible)}
                onToggleSnap={() => setSnapToGrid(!snapToGrid)}
                onToggleMaximize={toggleCanvasMaximized}
                onSelectComponent={selectComponent}
                onToggleSelectComponent={toggleComponentSelection}
                onSelectPin={(compId, pinId) => handleSelectPin(compId, pinId, false)}
                onSelectWire={selectWire}
                onMoveComponents={handleMoveComponents}
                onConnectPins={handleConnectPins}
                onToggleSwitch={(id) => {
                  const comp = circuit.components.find((c) => c.id === id);
                  if (!comp) return;
                  commitCircuit(
                    updateComponent(circuit, id, {
                      properties: { active: !comp.properties.active },
                    }),
                    false
                  );
                }}
                onToggleSwitchBankBit={(id, bit) => {
                  const comp = circuit.components.find((c) => c.id === id);
                  if (!comp) return;
                  const next = Array.from({ length: 8 }, (_, i) =>
                    Boolean(comp.properties.switchStates?.[i])
                  );
                  next[bit] = !next[bit];
                  commitCircuit(
                    updateComponent(circuit, id, {
                      properties: { switchStates: next },
                    }),
                    false
                  );
                }}
                onSetButton={(id, active) => {
                  commitCircuit(
                    updateComponent(circuit, id, {
                      properties: { active },
                    }),
                    false
                  );
                }}
                onRotateComponent={(id) =>
                  commitCircuit(rotateComponent(circuit, id), true)
                }
                onDuplicateComponent={handleDuplicateById}
                onDeleteComponent={handleDeleteComponentById}
                onDeleteWire={handleDeleteWireById}
                onOpenCpuProgrammer={(id) => selectComponent(id, true)}
                onInspectPins={(id) => {
                  const comp = circuit.components.find((c) => c.id === id);
                  if (comp?.type === 'cpu-8086') {
                    selectCpu(id);
                    setRightOpen(true);
                    setRightTab('dip40');
                  } else {
                    selectComponent(id, false);
                    setRightOpen(true);
                    setRightTab('pins');
                  }
                }}
              />
            </div>
          </div>

          {/* Horizontal resize divider above BottomDock */}
          {dockOpen && (
            <ResizeHandle
              orientation="horizontal"
              label="Resize bottom inspection dock"
              value={dockHeight}
              min={LAYOUT_BOUNDS.dockHeight.min}
              max={LAYOUT_BOUNDS.dockHeight.max}
              invert
              onResize={setDockHeight}
              onDoubleClick={() => setDockHeight(LAYOUT_BOUNDS.dockHeight.default)}
            />
          )}

          <BottomDock
            snapshot={snapshot}
            activeCpu={activeCpu}
            memory={activeMemory}
            isRunning={activeCpu ? runningCpuId === activeCpu.id : false}
            activeTab={dockTab}
            onTabChange={setDockTab}
            open={dockOpen}
            height={dockHeight}
            onToggleOpen={() => setDockOpen(!dockOpen)}
            onTerminalKeyInput={(key) => {
              if (activeCpu) handleTerminalKeyInput(activeCpu.id, key);
            }}
            onPopOutTerminal={() => setTerminalMode('floating')}
          />
        </div>

        {/* Desktop Resizable Right Inspector Sidebar */}
        {rightOpen && (
          <>
            <ResizeHandle
              orientation="vertical"
              label="Resize right inspector sidebar"
              value={rightWidth}
              min={LAYOUT_BOUNDS.rightWidth.min}
              max={LAYOUT_BOUNDS.rightWidth.max}
              invert
              onResize={setRightWidth}
              onDoubleClick={() => setRightWidth(LAYOUT_BOUNDS.rightWidth.default)}
              className="hidden md:block"
            />
            <aside
              style={{ width: `${rightWidth}px` }}
              aria-label="Component and pin inspector sidebar"
              className="hidden shrink-0 flex-col border-l border-border bg-card md:flex"
            >
              {renderRightContent()}
            </aside>
          </>
        )}

        {/* Mobile / Narrow-screen slide-over drawers */}
        {mobileDrawer && (
          <div className="fixed inset-0 z-40 flex md:hidden">
            <div
              className="fixed inset-0 bg-background/70 backdrop-blur-xs"
              onClick={() => setMobileDrawer(null)}
            />
            <aside
              className={cn(
                'relative z-50 flex h-full w-[82vw] max-w-xs flex-col border-border bg-card shadow-xl',
                mobileDrawer === 'left' ? 'border-r' : 'ml-auto border-l'
              )}
            >
              <div className="flex h-10 shrink-0 items-center justify-between border-b border-border px-3 text-xs font-semibold">
                <span>
                  {mobileDrawer === 'left' ? 'Components & Guide' : 'Inspector'}
                </span>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  className="h-7 w-7"
                  onClick={() => setMobileDrawer(null)}
                  aria-label="Close drawer"
                >
                  <X className="size-4" />
                </Button>
              </div>
              {mobileDrawer === 'left' ? renderLeftContent() : renderRightContent()}
            </aside>
          </div>
        )}
      </div>

      {/* Floating, draggable, resizable CPU Programming Panel */}
      {showFloatingCpu && (
        <CpuProgrammerPanel
          cpu={activeCpu}
          allCpus={allCpus}
          ppis={snapshot.ppis}
          memory={activeMemory}
          isRunning={runningCpuId === activeCpu.id}
          breakpointLines={activeBreakpoints}
          mode="floating"
          minimized={cpuPanelMinimized}
          maximized={cpuPanelMaximized}
          rect={cpuPanelRect}
          onModeChange={setCpuPanelMode}
          onMinimizeToggle={setCpuPanelMinimized}
          onMaximizeToggle={setCpuPanelMaximized}
          onRectChange={setCpuPanelRect}
          onSelectCpu={(id) => selectCpu(id)}
          onClose={() => setCpuPanelOpen(false)}
          onSourceChange={(src) => handleCpuSourceChange(activeCpu.id, src)}
          onAssemble={() => handleAssembleCpu(activeCpu.id)}
          onLoadProgram={() => handleLoadCpu(activeCpu.id)}
          onRunToggle={() => handleRunToggle(activeCpu.id)}
          onStop={() => handleStopCpu(activeCpu.id)}
          onStep={() => handleStepCpu(activeCpu.id)}
          onReset={() => handleResetCpu(activeCpu.id)}
          onToggleBreakpointLine={(line) =>
            handleToggleBreakpointLine(activeCpu.id, line)
          }
          onUpdateIoMap={(map) => handleCpuIoMapUpdate(activeCpu.id, map)}
          onSelectTargetPpi={(ppiId) => handleCpuTargetPpiChange(activeCpu.id, ppiId)}
          terminalOpen={terminalMode !== 'hidden'}
          onToggleTerminal={handleToggleTerminal}
          onImportAsm={(name, content) => handleImportAsm(activeCpu.id, name, content)}
        />
      )}

      {/* Floating, draggable, resizable DOS Runtime Window */}
      {terminalMode === 'floating' && activeCpu && (
        <DOSRuntimeWindow
          programName={title.trim() || activeCpu.label}
          dos={activeCpu.dos}
          isRunning={runningCpuId === activeCpu.id}
          minimized={terminalMinimized}
          maximized={terminalMaximized}
          rect={terminalRect}
          onMinimizeToggle={setTerminalMinimized}
          onMaximizeToggle={setTerminalMaximized}
          onDockToBottom={() => setTerminalMode('docked')}
          onClose={() => setTerminalMode('hidden')}
          onRectChange={setTerminalRect}
          onKeyInput={(key) => handleTerminalKeyInput(activeCpu.id, key)}
          onClear={() => handleClearDos(activeCpu.id)}
          onRestart={() => handleRestartDos(activeCpu.id)}
          onPauseToggle={() => handleRunToggle(activeCpu.id)}
          onStop={() => handleStopCpu(activeCpu.id)}
        />
      )}

      {/* Hardware Examples Gallery Dialog */}
      <Dialog open={examplesOpen} onOpenChange={setExamplesOpen}>
        <DialogContent className="max-w-4xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>8086 Hardware Examples</DialogTitle>
            <DialogDescription>
              Open any ready-to-run Intel 8086 circuit with real 16-bit I/O decoding, LEDs, switches, buttons, and 7-segment displays.
            </DialogDescription>
          </DialogHeader>
          <ExamplesGallery
            compact
            onOpenExample={(ex, variationId) => void handleOpenExample(ex, variationId)}
          />
        </DialogContent>
      </Dialog>
    </div>
  );
}
