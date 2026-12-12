import { ComponentType } from 'preact';
import type { ExtensionManager } from './manager';

export interface ExtensionConstructor {
  new (manager: ExtensionManager): Extension;
}

/**
 * Extension UI component type.
 */
export type ExtensionUIComponentType = ComponentType<{ extension: Extension }> | null;

export type InterceptorRequest = Pick<Request, 'method' | 'url'>;

export type InterceptorResponse = Pick<XMLHttpRequest, 'status' | 'responseText'>;

export interface InterceptorResponseHead {
  status: number;
  contentType: string;
}

/**
 * HTTP response interceptor.
 */
export type Interceptor = (
  request: InterceptorRequest,
  response: InterceptorResponse,
  extension: Extension,
) => void;

/**
 * Wether the extension works on tweets or users.
 */
export enum ExtensionType {
  TWEET = 'tweet',
  USER = 'user',
  CUSTOM = 'custom',
  NONE = 'none',
}

/**
 * The base class for all extensions.
 */
export abstract class Extension {
  public name: string = '';
  public enabled = true;
  public type: ExtensionType = ExtensionType.NONE;

  protected manager: ExtensionManager;

  constructor(manager: ExtensionManager) {
    this.manager = manager;
  }

  /**
   * Optionally run side effects when enabled.
   */
  public setup(): void {
    // noop
  }

  /**
   * Optionally clear side effects when disabled.
   */
  public dispose(): void {
    // noop
  }

  /**
   * Whether the module should intercept this request. Use to skip unnecessary response body reads.
   */
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  public accepts(request: InterceptorRequest, head: InterceptorResponseHead): boolean {
    return request.url.includes('/graphql/');
  }

  /**
   * Intercept HTTP responses.
   */
  public intercept(): Interceptor | null {
    return null;
  }

  /**
   * Render extension UI.
   */
  public render(): ExtensionUIComponentType {
    return null;
  }
}
