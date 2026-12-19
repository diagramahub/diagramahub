/**
 * Mermaid syntax check with the same `mermaid` build that renders the
 * diagrams (loaded on demand). The server can only do a structural check for
 * Mermaid, so the real validation of AI-generated code happens here.
 */
export async function mermaidSyntaxError(code: string): Promise<string | null> {
  try {
    const { default: mermaid } = await import('mermaid');
    await mermaid.parse(code);
    return null;
  } catch (error) {
    const message = String((error as { message?: string })?.message ?? error);
    return message.split('\n').slice(0, 3).join(' ').trim().slice(0, 400) || 'Syntax error';
  }
}

/**
 * Leading markers of an automatic-fix request. The text is persisted as a user
 * message (the model reads it), so the chat recognizes it by this prefix and
 * shows it as a system event instead of a user bubble. Don't change them:
 * messages saved by earlier versions use the same prefixes.
 */
export const AUTO_FIX_MARKERS = {
  es: '🔧 Corrección automática:',
  en: '🔧 Automatic fix:',
} as const;

/** The chat message that asks the model to fix code that doesn't render. */
export function autoFixRequest(code: string, error: string, language: 'es' | 'en'): string {
  return language === 'en'
    ? `${AUTO_FIX_MARKERS.en} the diagram you generated doesn't render. Error: ${error}\n\nCode:\n\`\`\`mermaid\n${code}\n\`\`\`\n\nFix only what causes the error and return the complete diagram.`
    : `${AUTO_FIX_MARKERS.es} el diagrama que generaste no se puede renderizar. Error: ${error}\n\nCódigo:\n\`\`\`mermaid\n${code}\n\`\`\`\n\nCorrige solo lo que causa el error y devuelve el diagrama completo.`;
}

export interface AutoFixDetails {
  /** The syntax error that triggered the fix. */
  error: string;
  /** The code that failed to render. */
  code: string;
}

/** True when a chat message is an automatic-fix request (see `autoFixRequest`). */
export function isAutoFixRequest(content: string): boolean {
  const text = content.trimStart();
  return text.startsWith(AUTO_FIX_MARKERS.es) || text.startsWith(AUTO_FIX_MARKERS.en);
}

/** Extract the error and the failing code of an automatic-fix request; null for other messages. */
export function parseAutoFixRequest(content: string): AutoFixDetails | null {
  if (!isAutoFixRequest(content)) return null;
  const error = content.match(/Error:\s*([\s\S]*?)\n\n/)?.[1]?.trim() ?? '';
  const code = content.match(/```\w*\n([\s\S]*?)\n```/)?.[1] ?? '';
  return { error, code };
}
