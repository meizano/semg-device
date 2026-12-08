// Diagnostic log: keeps the last lines in memory and shows them in the page.
const MAX = 800;
const lines = [];
let listener = null;

function add(level, scope, msg, extra) {
  const time = new Date().toISOString().slice(11, 23);
  const line = `${time} ${level.padEnd(5)} ${scope}: ${msg}${extra !== undefined ? ' ' + JSON.stringify(extra) : ''}`;
  lines.push(line);
  if (lines.length > MAX) lines.shift();
  if (listener) listener(line);
  (level === 'error' ? console.error : console.log)(line);
}

export const log = {
  info: (scope, msg, extra) => add('info', scope, msg, extra),
  warn: (scope, msg, extra) => add('warn', scope, msg, extra),
  error: (scope, msg, extra) => add('error', scope, msg, extra),
};

export function errInfo(e) {
  return e ? { name: e.name, message: e.message } : undefined;
}

export function logText() { return lines.join('\n'); }
export function onLogLine(fn) { listener = fn; }

export function clearLog() { lines.length = 0; if (listener) listener(''); }
