export type PromptDocStatus = 'context' | 'active' | 'planned';

export interface PromptDoc {
  id: string;
  path: string;
  label: string;
  title: string;
  order: string;
  status: PromptDocStatus;
  content: string;
}

const rootDocs = import.meta.glob<string>(['/README.md', '/GEMINI.md'], {
  query: '?raw',
  import: 'default',
  eager: true,
});

const promptDocs = import.meta.glob<string>('/prompts/*.md', {
  query: '?raw',
  import: 'default',
  eager: true,
});

function extractHeading(content: string, fallback: string): string {
  const match = content.match(/^#\s+(.+)$/m);
  return match ? match[1].trim() : fallback;
}

function deriveStatus(path: string): PromptDocStatus {
  if (
    path === '/README.md' ||
    path === '/GEMINI.md' ||
    path.includes('00-project-context') ||
    path.includes('01-gemini-workflow')
  ) {
    return 'context';
  }
  if (/prompts\/(0[2-9]|1[0-5])-/.test(path)) {
    return 'active';
  }
  return 'planned';
}

function buildDocs(): PromptDoc[] {
  const items: PromptDoc[] = [];

  for (const [path, content] of Object.entries(rootDocs)) {
    const fileName = path.replace(/^\//, '');
    items.push({
      id: fileName,
      path: fileName,
      label: fileName,
      title: extractHeading(content, fileName),
      order: fileName === 'README.md' ? 'DOC' : 'RULE',
      status: deriveStatus(path),
      content,
    });
  }

  const sortedPrompts = Object.entries(promptDocs).sort(([a], [b]) =>
    a.localeCompare(b)
  );

  for (const [path, content] of sortedPrompts) {
    const fileName = path.replace(/^\/prompts\//, '');
    const match = fileName.match(/^(\d+)-(.+)\.md$/);
    const order = match ? match[1] : '--';
    const niceName = match
      ? match[2]
          .split('-')
          .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
          .join(' ')
      : fileName;

    items.push({
      id: `prompts/${fileName}`,
      path: `prompts/${fileName}`,
      label: niceName,
      title: extractHeading(content, niceName),
      order,
      status: deriveStatus(path),
      content,
    });
  }

  return items;
}

export const PROMPT_PACK_DOCS: PromptDoc[] = buildDocs();
