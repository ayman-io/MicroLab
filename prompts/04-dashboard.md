# Prompt 04 — Engineering Dashboard (Phase 0C)

## Prerequisites

Read `prompts/00-project-context.md` and `prompts/01-gemini-workflow.md`. Reuse the completed brand/design system and landing page conventions.

## Objective

Build the MicroLab 8086 dashboard as the user's starting point for local engineering projects.

## Required layout and content

- Application header with logo, navigation, theme toggle, and user-preference area (do not invent authentication).
- Welcome heading and concise project-oriented description.
- Primary **Create New Project** action.
- Recent Projects section.
- Project categories: CPU Simulation, Circuit Design, and Combined Project.
- Search and sort controls.
- Quick Start Templates.
- Recent Activity.
- Learning Resources / Instruction Reference shortcuts.
- Empty state for a first-time user.

## Project cards

Each project card should show a project name, project type, last modified label, and a clear open action. Use realistic mock data stored separately from components. Mark mock data as temporary and keep it replaceable by the future project repository.

## Interactions

- Create Project dialog with name and project type.
- Form validation for required fields.
- Search projects.
- Sort projects by name or last modified.
- Filter by project type.
- Open an existing local route or a clear placeholder state if the workspace route is not yet implemented.
- Theme switching and responsive navigation.

Do not create backend authentication, cloud sync, or fake server activity.

## Architecture expectations

- Keep page composition separate from project-card components and dialogs.
- Keep mock data outside presentation components.
- Use Zustand only for shared UI/project-list state that genuinely needs it.
- Do not create persistence prematurely if the repository layer has not yet been introduced; keep the data source replaceable.

## Acceptance criteria

- Dashboard is visually consistent with the landing page and design system.
- Create Project, search, filtering, and sorting work at UI level.
- Empty, loading (if applicable), and error states are considered.
- Responsive behavior works at desktop, tablet, and mobile widths.
- No server/API dependency is introduced.
