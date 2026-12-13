const ACCESS_LINE_REGEX = /^((?:access\s*\/\s*pets|gate\s*code|lockbox|access\s*notes|entry\s*code)\s*:)\s*(.+)$/gim;

export function maskCompletedAccessNotes(text, status) {
  if (!text || typeof text !== 'string') return text || '';
  if (String(status || '').toLowerCase() !== 'completed') {
    return text;
  }
  return text.replace(ACCESS_LINE_REGEX, '$1 [Masked after completion]');
}
