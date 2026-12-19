# Prompt 13 — Optional AI Learning Assistant (Phase 6)

## Objective

Add an optional educational assistant that helps students understand Assembly, execution traces, and circuit behavior without becoming part of the trusted simulation engine.

## Capabilities

- Explain supported Assembly instructions.
- Explain the current execution trace and register values.
- Help interpret assembler diagnostics.
- Suggest debugging steps.
- Explain digital circuit behavior using actual circuit simulation state/events.
- Generate small educational examples within the implemented instruction subset.

## Grounding and correctness

- Provide the assistant with explicit, selected application context rather than unrestricted application memory.
- Clearly distinguish verified simulator facts from AI explanations or suggestions.
- Never invent CPU register values, flags, machine code, circuit signal values, or execution outcomes.
- When data is unavailable, say so.
- Do not allow model output to execute directly as Assembly or mutate CPU/circuit state without explicit user review and normal parser/validation paths.
- Validate any generated code using the real assembler before presenting it as runnable.

## No-backend and key security constraints

The core product must work without AI. Do not put secret API keys in frontend source code or environment variables bundled into the browser. Do not claim that a key embedded in a client application is secret.

Prefer an optional local/browser-compatible model integration when feasible, or a clearly documented user-configured provider workflow that explains the exposure and limitations of browser API calls. Do not introduce a backend proxy because the project is frontend-only.

If secure provider access is not possible under the no-backend constraint, implement a small offline rule-based help system for supported instructions and common diagnostics instead. Keep the provider behind an interface so it can be replaced.

## UX

- Assistant panel or dock.
- Suggested questions based on current selection/context.
- Clear loading, error, offline, and no-context states.
- Copyable explanations and code snippets.
- User confirmation before applying suggested code to the editor.

## Acceptance criteria

- Core simulator works when AI is disabled or unavailable.
- AI answers are grounded in actual provided application state.
- Generated Assembly is validated by the real assembler.
- No secret API key is shipped in the application.
- Assistant failures do not break CPU/circuit functionality.
