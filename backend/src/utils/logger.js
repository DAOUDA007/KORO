// Logger minimal : JSON en production, lisible en développement, silencieux en test.
const levels = { debug: 10, info: 20, warn: 30, error: 40 };
const isProd = process.env.NODE_ENV === 'production';
const isTest = process.env.NODE_ENV === 'test';
const threshold = levels[process.env.LOG_LEVEL] ?? (isTest ? levels.error : isProd ? levels.info : levels.debug);

function write(level, msg, meta) {
  if (levels[level] < threshold) return;
  const out = level === 'error' || level === 'warn' ? console.error : console.log;
  if (isProd) {
    out(JSON.stringify({ level, time: new Date().toISOString(), msg, ...meta }));
  } else {
    const extra = meta && Object.keys(meta).length ? ` ${JSON.stringify(meta)}` : '';
    out(`[${level}] ${msg}${extra}`);
  }
}

export const logger = {
  debug: (msg, meta) => write('debug', msg, meta),
  info: (msg, meta) => write('info', msg, meta),
  warn: (msg, meta) => write('warn', msg, meta),
  error: (msg, meta) => write('error', msg, meta),
};
