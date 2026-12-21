/**
 * Strips raw markdown / special formatting symbols from AI replies, notes,
 * and chat messages so every response reads cleanly like natural speech/text.
 */
export function cleanAiText(text: string | undefined | null): string {
  if (!text) return '';
  return text
    .replace(/\r\n/g, '\n')
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/__(.*?)__/g, '$1')
    .replace(/(^|\s)\*([^*\n]+)\*(?=\s|[.,!?:;]|$)/g, '$1$2')
    .replace(/```[a-zA-Z0-9_-]*\n?/g, '')
    .replace(/`/g, '')
    .replace(/^\s*#{1,6}\s+/gm, '')
    .replace(/^\s*[-*•]\s*\[\s*[xX ]?\s*\]\s*/gm, '')
    .replace(/^\s*[-*]\s+/gm, '')
    .replace(/\*\*|###|##/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
