import { unsafeWindow } from '$';
import { options } from '@/core/options';
import logger from '@/utils/logger';
import { Signal } from '@preact/signals';
import {
  Extension,
  ExtensionConstructor,
  InterceptorRequest,
  InterceptorResponse,
  InterceptorResponseHead,
} from './extension';

declare global {
  interface Window {
    $R?: { tsr?: unknown };
  }
}

type SsrResult = { kind: /* Ok */ 0; value: string } | { kind: /* Err */ 1; error: unknown };
type SsrMessage =
  | { kind: /* Started */ 0; requestId: number; key: string; name: string }
  | { kind: /* Completed */ 1; requestId: number; key: string; result: SsrResult };

function isSsrMessage(value: unknown): value is SsrMessage {
  return typeof value === 'object' && value !== null && 'kind' in value && 'requestId' in value;
}

/**
 * Global object reference. In some cases, the `unsafeWindow` is not available.
 */
const globalObject = unsafeWindow ?? window ?? globalThis;

/**
 * The original XHR method backup.
 */
const xhrOpen = globalObject.XMLHttpRequest.prototype.open;

const fetchOriginal = globalObject.fetch;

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
    this.installSsrHook();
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

  /**
   * Here we hooks the browser's XHR method to intercept Twitter's Web API calls.
   * This need to be done before any XHR request is made.
   */
  private installHttpHooks() {
    // eslint-disable-next-line @typescript-eslint/no-this-alias
    const manager = this;

    globalObject.XMLHttpRequest.prototype.open = function (method: string, url: string) {
      if (manager.debugEnabled) {
        logger.debug(`XHR initialized`, { method, url });
      }

      // When the request is done, we call all registered interceptors.
      this.addEventListener('load', () => {
        if (manager.debugEnabled) {
          logger.debug(`XHR finished`, { method, url });
        }

        const request = { method, url };
        const extensions = manager.getAcceptingExtensions(request, {
          status: this.status,
          contentType: this.getResponseHeader('content-type') ?? '',
        });
        manager.runInterceptors(extensions, request, this);
      });

      // @ts-expect-error it's fine.
      // eslint-disable-next-line prefer-rest-params
      xhrOpen.apply(this, arguments);
    };

    logger.debug('Hooked into XMLHttpRequest');

    globalObject.fetch = function (this: unknown, input: RequestInfo | URL, init?: RequestInit) {
      const promise = fetchOriginal.call(this, input, init);
      const url = input instanceof Request ? input.url : String(input);
      const method = init?.method ?? (input instanceof Request ? input.method : 'GET');
      const request = { method, url };

      return promise.then((res) => {
        const extensions = manager.getAcceptingExtensions(request, {
          status: res.status,
          contentType: res.headers.get('content-type') ?? '',
        });
        if (!extensions.length) {
          return res;
        }

        // Only read the body when some extension wants it.
        res
          .clone()
          .text()
          .then((text) => {
            if (manager.debugEnabled) {
              logger.debug(`Fetch finished`, request);
            }

            manager.runInterceptors(extensions, request, {
              status: res.status,
              responseText: text,
            });
          })
          .catch((err) => logger.debug('Failed to read fetch response', url, err));

        return res;
      });
    };

    logger.debug('Hooked into fetch');

    // Check for current execution context.
    // The `webpackChunk_twitter_responsive_web` is injected by the Twitter website.
    // See: https://violentmonkey.github.io/posts/inject-into-context/
    setTimeout(() => {
      if (
        !('webpackChunk_twitter_responsive_web' in globalObject) &&
        !('__INITIAL_DATA__' in globalObject)
      ) {
        logger.error(
          'Error: Wrong execution context detected.\n  ' +
            'This script needs to be injected into "page" context rather than "content" context.\n  ' +
            'The XMLHttpRequest hook will not work properly.\n  ' +
            'See: https://github.com/prinsss/twitter-web-exporter/issues/19',
        );
      }
    }, 1000);
  }

  /**
   * The new web app uses server-rendered data embedded in the HTML for the initial page load.
   * This needs to be done before the page's first inline script assigns `self.$R.tsr`.
   */
  private installSsrHook() {
    const names = new Map<number, string>();

    const onMessage = (msg: unknown) => {
      if (!isSsrMessage(msg)) {
        return;
      }

      // There is no result yet for this request, just store the operation name.
      if (msg.kind === /* Started */ 0) {
        names.set(msg.requestId, msg.name);
        return;
      }

      const name = names.get(msg.requestId);
      if (!name || msg.result.kind !== /* Ok */ 0) {
        return;
      }

      // Construct request/response objects from the SSR data for interceptors.
      const url = `https://api.x.com/graphql/${msg.key.split('{')[0]}/${name}`;
      const request = { method: 'GET', url };

      if (this.debugEnabled) {
        logger.debug(`SSR data received`, request);
      }

      const extensions = this.getAcceptingExtensions(request, {
        status: 200,
        contentType: 'application/json',
      });
      this.runInterceptors(extensions, request, { status: 200, responseText: msg.result.value });
    };

    const wrap = (value: unknown) => {
      if (!Array.isArray(value)) {
        return value;
      }

      return new Proxy(value, {
        set(target, key, item) {
          try {
            onMessage(item);
          } catch (err) {
            logger.error('Failed to read SSR data', err);
          }
          return Reflect.set(target, key, item);
        },
      });
    };

    // The inline script in HTML writes serialized responses into `self.$R.tsr` array.
    const root = (globalObject.$R ??= {});
    let refs = root.tsr;
    Object.defineProperty(root, 'tsr', {
      configurable: true,
      enumerable: true,
      get: () => refs,
      set: (value) => {
        refs = wrap(value);
      },
    });

    logger.debug('Hooked into SSR data');
  }

  private getAcceptingExtensions(request: InterceptorRequest, head: InterceptorResponseHead) {
    return this.getExtensions().filter((ext) => {
      if (!ext.enabled) {
        return false;
      }

      try {
        return ext.accepts(request, head);
      } catch (err) {
        logger.error(`Extension accepts check failed: ${ext.name}`, err);
        return false;
      }
    });
  }

  private runInterceptors(
    extensions: Extension[],
    request: InterceptorRequest,
    response: InterceptorResponse,
  ) {
    for (const ext of extensions) {
      try {
        ext.intercept()?.(request, response, ext);
      } catch (err) {
        logger.error(`Extension intercept failed: ${ext.name}`, err);
      }
    }
  }
}
