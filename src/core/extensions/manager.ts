import { unsafeWindow } from '$';
import { options } from '@/core/options';
import logger from '@/utils/logger';
import { inferSsrVirtualUrl, X_API_URL_PATTERN } from '@/utils/relay';
import { Signal } from '@preact/signals';
import { Extension, ExtensionConstructor, InterceptedResponse } from './extension';

/**
 * Global object reference. In some cases, the `unsafeWindow` is not available.
 */
const globalObject = unsafeWindow ?? window ?? globalThis;

/**
 * The original XHR and fetch method backups.
 */
const xhrOpen = globalObject.XMLHttpRequest.prototype.open;
const origFetch = typeof globalObject.fetch === 'function' ? globalObject.fetch : null;

/**
 * The registry for all extensions.
 */
export class ExtensionManager {
  private extensions: Map<string, Extension> = new Map();
  private disabledExtensions: Set<string> = new Set();
  private debugEnabled = false;

  /**
   * Signal for subscribing to extension changes.
   */
  public signal = new Signal(1);

  constructor() {
    this.installHttpHooks();
    this.disabledExtensions = new Set(options.get('disabledExtensions', []));

    // Do some extra logging when debug mode is enabled.
    if (options.get('debug')) {
      this.debugEnabled = true;
      logger.info('Debug mode enabled');
    }
  }

  /**
   * Register and instantiate a new extension.
   *
   * @param ctor Extension constructor.
   */
  public add(ctor: ExtensionConstructor) {
    try {
      logger.debug(`Register new extension: ${ctor.name}`);
      const instance = new ctor(this);
      this.extensions.set(instance.name, instance);
    } catch (err) {
      logger.error(`Failed to register extension: ${ctor.name}`, err);
    }
  }

  /**
   * Set up all enabled extensions.
   */
  public start() {
    for (const ext of this.extensions.values()) {
      if (this.disabledExtensions.has(ext.name)) {
        this.disable(ext.name);
      } else {
        this.enable(ext.name);
      }
    }
  }

  public enable(name: string) {
    try {
      this.disabledExtensions.delete(name);
      options.set('disabledExtensions', [...this.disabledExtensions]);

      const ext = this.extensions.get(name)!;
      ext.enabled = true;
      ext.setup();

      logger.debug(`Enabled extension: ${name}`);
      this.signal.value++;
    } catch (err) {
      logger.error(`Failed to enable extension: ${name}`, err);
    }
  }

  public disable(name: string) {
    try {
      this.disabledExtensions.add(name);
      options.set('disabledExtensions', [...this.disabledExtensions]);

      const ext = this.extensions.get(name)!;
      ext.enabled = false;
      ext.dispose();

      logger.debug(`Disabled extension: ${name}`);
      this.signal.value++;
    } catch (err) {
      logger.error(`Failed to disable extension: ${name}`, err);
    }
  }

  public getExtensions() {
    return [...this.extensions.values()];
  }

  private dispatchResponse(req: Pick<Request, 'method' | 'url'>, res: InterceptedResponse) {
    this.getExtensions()
      .filter((ext) => ext.enabled)
      .forEach((ext) => {
        const func = ext.intercept();
        if (func) {
          func(req, res, ext);
        }
      });
  }

  /**
   * Hook browser HTTP APIs (`XMLHttpRequest`, `fetch`) and the new X-Web SSR stream (`self.$R.tsr`)
   * to intercept Twitter/X Web API calls. This needs to run at `document-start`.
   */
  private installHttpHooks() {
    // eslint-disable-next-line @typescript-eslint/no-this-alias
    const manager = this;
    let interceptedCount = 0;

    globalObject.XMLHttpRequest.prototype.open = function (method: string, url: string) {
      interceptedCount++;

      if (manager.debugEnabled) {
        logger.debug(`XHR initialized`, { method, url });
      }

      // When the request is done, we call all registered interceptors.
      this.addEventListener('load', () => {
        if (manager.debugEnabled) {
          logger.debug(`XHR finished`, { method, url });
        }

        manager.dispatchResponse({ method, url }, this);
      });

      // @ts-expect-error it's fine.
      // eslint-disable-next-line prefer-rest-params
      xhrOpen.apply(this, arguments);
    };

    logger.info('Hooked into XMLHttpRequest');

    if (origFetch) {
      globalObject.fetch = function (...args: [input: RequestInfo | URL, init?: RequestInit]) {
        interceptedCount++;
        const [input, init] = args;
        const url =
          typeof input === 'string'
            ? input
            : input instanceof URL
              ? input.href
              : String(input?.url ?? '');
        const method = String(
          init?.method ?? (typeof input === 'object' && 'method' in input ? input.method : 'GET'),
        ).toUpperCase();

        if (manager.debugEnabled) {
          logger.debug(`Fetch initialized`, { method, url });
        }

        return origFetch.apply(globalObject, args).then((response) => {
          const finalUrl = url || response?.url || '';
          if (response && X_API_URL_PATTERN.test(finalUrl)) {
            response
              .clone()
              .text()
              .then((responseText) => {
                if (manager.debugEnabled) {
                  logger.debug(`Fetch finished`, {
                    method,
                    url: finalUrl,
                    status: response.status,
                  });
                }
                manager.dispatchResponse(
                  { method, url: finalUrl },
                  {
                    status: response.status,
                    statusText: response.statusText,
                    responseText,
                    response: responseText,
                    responseURL: response.url || finalUrl,
                  },
                );
              })
              .catch(() => {});
          }
          return response;
        });
      };

      logger.info('Hooked into fetch');
    }

    this.installSsrRelayHook(() => {
      interceptedCount++;
    });

    // Check for current execution context.
    // Classic Twitter injects `webpackChunk_twitter_responsive_web`, whereas new X-Web
    // injects `__INITIAL_DATA__` / `__xClientTextFormatters` and communicates via `fetch`.
    // See: https://violentmonkey.github.io/posts/inject-into-context/
    setTimeout(() => {
      const hasPageContext =
        'webpackChunk_twitter_responsive_web' in globalObject ||
        '__INITIAL_DATA__' in globalObject ||
        '__xClientTextFormatters' in globalObject ||
        interceptedCount > 0;

      if (!hasPageContext) {
        logger.error(
          'Error: Wrong execution context detected.\n  ' +
            'This script needs to be injected into "page" context rather than "content" context.\n  ' +
            'The XMLHttpRequest/fetch hooks will not work properly.\n  ' +
            'See: https://github.com/prinsss/twitter-web-exporter/issues/19',
        );
      }
    }, 3000);
  }

  /**
   * Intercept TanStack Router SSR streamed payloads written to `self.$R["tsr"]`.
   */
  private installSsrRelayHook(onCapture: () => void) {
    const queue: { url: string; responseText: string }[] = [];
    let flushTimer: ReturnType<typeof setTimeout> | null = null;

    const flush = () => {
      flushTimer = null;
      if (this.getExtensions().length === 0) {
        flushTimer = setTimeout(flush, 300);
        return;
      }
      while (queue.length > 0) {
        const { url, responseText } = queue.shift()!;
        this.dispatchResponse(
          { method: 'GET', url },
          { status: 200, statusText: 'OK', responseText, response: responseText, responseURL: url },
        );
      }
    };

    const inspect = (val: unknown) => {
      const rec = val as { kind?: unknown; value?: unknown } | null;
      if (rec?.kind !== 'Result.Ok' || typeof rec.value !== 'string') {
        return;
      }
      const url = inferSsrVirtualUrl(rec.value);
      if (url) {
        onCapture();
        queue.push({ url, responseText: rec.value });
        flushTimer ??= setTimeout(flush, 300);
      }
    };

    const wrap = (arr: unknown) => {
      if (!arr || typeof arr !== 'object') {
        return arr;
      }
      if (Array.isArray(arr)) {
        arr.forEach(inspect);
      }
      return new Proxy(arr as Record<string | symbol, unknown>, {
        set(target, prop, value, receiver) {
          try {
            inspect(value);
          } catch {
            // Never disrupt page hydration.
          }
          return Reflect.set(target, prop, value, receiver);
        },
      });
    };

    try {
      const container = (globalObject.$R = globalObject.$R || {});
      let backing: unknown = container.tsr ? wrap(container.tsr) : undefined;
      Object.defineProperty(container, 'tsr', {
        configurable: true,
        enumerable: true,
        get: () => backing,
        set: (val: unknown) => {
          backing = wrap(val);
        },
      });
      logger.info('Hooked into SSR Relay stream');
    } catch {
      // Ignore if `$R.tsr` is non-configurable.
    }
  }
}
