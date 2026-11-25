type LogMethod = (...args: unknown[]) => void;

export interface Logger {
  debug: LogMethod;
  info: LogMethod;
  warn: LogMethod;
  error: LogMethod;
}

const isDev = (): boolean => {
  try {
    return import.meta.env?.DEV === true;
  } catch {
    return true;
  }
};

const write = (level: 'debug' | 'info' | 'warn' | 'error', scope: string, args: unknown[]): void => {
  if (level === 'debug' && !isDev()) return;
  const method = console[level] ?? console.log;
  method(`[${scope}]`, ...args);
};

export function createLogger(scope: string): Logger {
  return {
    debug: (...args) => write('debug', scope, args),
    info: (...args) => write('info', scope, args),
    warn: (...args) => write('warn', scope, args),
    error: (...args) => write('error', scope, args),
  };
}
