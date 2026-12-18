export function formatDate(iso) {
  if (!iso) return '-';
  const d = new Date(iso);
  return d.toLocaleDateString() + ' ' + d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function formatTime(iso) {
  if (!iso) return '';
  return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

export function duration(start, end) {
  if (!start || !end) return '-';
  const seconds = Math.round((new Date(end) - new Date(start)) / 1000);
  if (seconds < 60) return seconds + 's';
  return Math.floor(seconds / 60) + 'm ' + (seconds % 60) + 's';
}

export function listToText(list) {
  return (list || []).join(', ');
}

export function textToList(text) {
  return String(text || '').split(',').map((s) => s.trim()).filter(Boolean);
}
