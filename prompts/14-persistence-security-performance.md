# Prompt 14 — Browser Persistence, Security, Caching, and Performance (Cross-Cutting Phase)

## Objective

Harden the browser-only application and make project saving/loading reliable, safe, and performant. Apply these requirements across all features; avoid duplicating infrastructure.

## Persistence architecture

- Define repository interfaces at the appropriate domain/application boundary.
- Implement browser storage adapters in the data/infrastructure layer.
- Use IndexedDB for project documents, circuit graphs, and larger structured data.
- Use LocalStorage only for small preferences such as theme or simple UI settings.
- Add schema versioning and migration strategy for saved project formats.
- Add JSON import/export.
- Validate imported JSON with Zod before use or persistence.
- Handle corrupted files, unsupported versions, quota errors, and interrupted writes gracefully.
- Do not persist huge CPU runtime snapshots on every instruction.
- Keep domain models independent of browser storage APIs.

## Security

- Never ship secret API keys in frontend code.
- Never use `eval()` or `new Function()`.
- Parse Assembly using the controlled assembler grammar.
- Validate imported file size and structure before parsing.
- Validate component types, IDs, pin references, and connection graph integrity.
- Treat imported project content and AI responses as untrusted input.
- Avoid unsafe HTML rendering and unnecessary `dangerouslySetInnerHTML`.
- Never execute AI-generated code automatically.
- Handle storage and worker messages through typed, validated boundaries.
- Add deployment-appropriate Content Security Policy guidance. Do not promise a policy can be enforced solely by application JavaScript.
- Check dependency vulnerabilities using the package manager's available audit tooling.

## Caching

- Use browser caching for static assets through the deployment platform and/or an appropriate PWA service worker.
- Cache assembled outputs only with a bounded cache key that includes source text, assembler version, and relevant options.
- Invalidate caches when the assembler or input changes.
- Memoize expensive derived view data only where measurement or clear cost justifies it.
- Do not add TanStack Query or server-state caching without a real server data requirement.

## Performance

- Use Web Workers for CPU/circuit workloads that could block the UI.
- Keep worker protocol typed and versionable.
- Batch high-frequency events before updating React UI.
- Use Zustand selectors and memoization appropriately.
- Lazy-load Monaco, circuit editor, and heavy reference pages.
- Virtualize large memory/waveform lists.
- Avoid unnecessary React Konva redraws.
- Bound execution history, waveform buffers, and caches.
- Ensure worker lifecycle cleanup and error handling.
- Provide cancellation/pause mechanisms for long-running work.

## Acceptance criteria

- Save/load/import/export works for supported project schemas.
- Invalid imports are rejected safely with useful errors.
- Data format is versioned.
- Storage failures do not crash the application.
- Heavy computation does not freeze the UI during normal use.
- Caches are bounded and invalidated correctly.
- No backend or secret browser API key is introduced.
- Document known browser compatibility and storage limits.
