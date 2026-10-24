import type { OBSEventTypes, OBSRequestTypes, OBSResponseTypes } from 'obs-websocket-js';

/**
 * The part of obs-websocket-js the core uses. Keeping it small lets tests use a fake OBS.
 */
export interface ObsClient {
  connect(url: string, password?: string): Promise<unknown>;
  disconnect(): Promise<void>;
  call<T extends keyof OBSRequestTypes>(
    requestType: T,
    requestData?: OBSRequestTypes[T],
  ): Promise<OBSResponseTypes[T]>;
  on<E extends keyof OBSEventTypes>(event: E, listener: (data: OBSEventTypes[E]) => void): unknown;
  on(event: 'ConnectionClosed', listener: (err: Error) => void): unknown;
}

export async function createRealObsClient(): Promise<ObsClient> {
  // JSON protocol (readable when debugging). Without "/json" Node picks msgpack.
  const { default: OBSWebSocket } = await import('obs-websocket-js/json');
  return new OBSWebSocket() as unknown as ObsClient;
}
