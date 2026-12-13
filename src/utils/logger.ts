import { signal } from '@preact/signals';

export interface LogLine {
  type: 'info' | 'warn' | 'error' | 'debug';
  line: string;
  time: number;
  extra: string;
}

export const logLinesSignal = signal<LogLine[]>([]);

const MAX_LOG_LENGTH = 10_000_000;

/**
 * Global logger that writes logs to both screen and console.
 */
class Logger {
  private length = 0;
  private buffer: LogLine[] = [];
  private bufferTimer: number | null = null;

  public info(line: string, ...args: unknown[]) {
    console.info('[twitter-web-exporter]', line, ...args);
    this.log('info', line, args);
  }

  public warn(line: string, ...args: unknown[]) {
    console.warn('[twitter-web-exporter]', line, ...args);
    this.log('warn', line, args);
  }

  public error(line: string, ...args: unknown[]) {
    console.error('[twitter-web-exporter]', line, ...args);
    this.log('error', line, args);
  }

  public errorWithBanner(msg: string, err?: Error, ...args: unknown[]) {
    this.error(
      `${msg} (Message: ${err?.message ?? 'none'})\n` +
        '  This may be a problem caused by Twitter updates.\n  Please file an issue on GitHub:\n' +
        '  https://github.com/prinsss/twitter-web-exporter/issues',
      err,
      ...args,
    );
  }

  public debug(line: string, ...args: unknown[]) {
    console.debug('[twitter-web-exporter]', line, ...args);
    this.log('debug', line, args);
  }

  public dump() {
    return logLinesSignal.value
      .map((log) => `${new Date(log.time).toISOString()} [${log.type}] ${log.line} ${log.extra}`)
      .join('\n');
  }

  private log(type: LogLine['type'], line: string, args: unknown[]) {
    const extra = args
      .map((arg) => {
        if (typeof arg === 'string') return arg;
        if (arg instanceof Error) return arg.stack;
        return JSON.stringify(arg);
      })
      .join(' ');
    this.writeBuffer({ type, line, time: Date.now(), extra });
  }

  /**
   * Buffer log lines to reduce the number of signal and DOM updates.
   */
  private writeBuffer(log: LogLine) {
    this.buffer.push(log);

    if (this.bufferTimer) {
      clearTimeout(this.bufferTimer);
    }

    this.bufferTimer = window.setTimeout(() => {
      this.bufferTimer = null;
      this.flushBuffer();
    }, 0);
  }

  /**
   * Flush buffered log lines and update the UI.
   */
  private flushBuffer() {
    const lines = [...logLinesSignal.value, ...this.buffer];

    for (const log of this.buffer) {
      this.length += log.line.length + log.extra.length;
    }

    while (this.length > MAX_LOG_LENGTH) {
      const log = lines.shift()!;
      this.length -= log.line.length + log.extra.length;
    }

    logLinesSignal.value = lines;
    this.buffer = [];
  }
}

/**
 * Global logger singleton instance.
 */
const logger = new Logger();

export default logger;
