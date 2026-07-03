const DEFAULT_MAX = 100;

export function truncateText(text: string, max: number = DEFAULT_MAX): string {
  if (text.length <= max) return text;
  return text.slice(0, max) + '…';
}
