import { Fragment } from 'preact';
import { useEffect } from 'preact/hooks';
import { Signal, useSignal } from '@preact/signals';
import { options } from '@/core/options';
import { LogLine, logLinesSignal } from '@/utils/logger';

const colors = {
  info: 'text-base-content',
  warn: 'text-warning',
  error: 'text-error',
  debug: 'text-base-content opacity-50',
};

type LogsProps = {
  lines: Signal<LogLine[]>;
};

function Logs({ lines }: LogsProps) {
  const showDebug = useSignal(options.get('debug'));

  useEffect(
    () =>
      options.signal.subscribe(() => {
        showDebug.value = options.get('debug');
      }),
    [],
  );

  const visible = lines.value.filter((line) => showDebug.value || line.type !== 'debug');

  return (
    <pre class="leading-none text-xs max-h-48 bg-base-200 overflow-y-scroll m-0 px-1 py-2.5 no-scrollbar rounded-box-half">
      {visible
        .map((line, index) => (
          <span class={colors[line.type]} key={index}>
            #{index} {line.line}
            {'\n'}
          </span>
        ))
        .reverse()}
    </pre>
  );
}

export function RuntimeLogsPanel() {
  return (
    <Fragment>
      <div class="divider mt-0 mb-1"></div>
      <Logs lines={logLinesSignal} />
    </Fragment>
  );
}
