import type { IHttpConnectionOptions } from '@microsoft/signalr';

export interface Options {
  /** The domain name or IP address of the server exposing the hub. */
  host: string;
  /** @default 443 */
  port: number;
  /** @default true */
  tls: boolean;
  /**
   * Path of the SignalR hub, for example: api/flagd
   *
   * @default "flagd"
   */
  hubPath: string;
  /**
   * Maximum delay between connection retries in ms.
   *
   * @default 60000
   */
  maxDelay: number;
  /**
   * Maximum number of connection retries. 0 means unlimited, a negative number means no retries.
   *
   * @default 0
   */
  maxRetries: number;
  /** Passed to SignalR: accessTokenFactory, headers, transport, withCredentials... */
  connectionOptions?: IHttpConnectionOptions;
}

export type FlagdSignalRProviderOptions = Partial<Options> & Pick<Options, 'host'>;

export const DEFAULT_MAX_DELAY = 60000;

export function getOptions(options: FlagdSignalRProviderOptions): Options {
  return {
    port: 443,
    tls: true,
    hubPath: 'flagd',
    maxRetries: 0,
    maxDelay: DEFAULT_MAX_DELAY,
    ...options,
  };
}

export function getHubUrl({ host, port, tls, hubPath }: Options): string {
  return `${tls ? 'https' : 'http'}://${host}:${port}/${hubPath.replace(/^\/+/u, '')}`;
}
