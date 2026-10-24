import type { AppState, ServerMessage } from '@project-esports/shared';

export interface ConnectionHandlers {
  onSnapshot?(state: AppState): void;
  onMessage(msg: ServerMessage): void;
  onStatus?(connected: boolean): void;
}

/**
 * Read-only connection from an overlay page to the app. Reconnects forever (the app may start after OBS),
 * waiting a little longer each time, up to 3 s.
 */
export function connect(role: string, handlers: ConnectionHandlers): void {
  let wait = 250;
  const open = () => {
    const ws = new WebSocket(`ws://${location.host}/ws?role=${encodeURIComponent(role)}`);
    ws.onopen = () => {
      wait = 250;
      handlers.onStatus?.(true);
    };
    ws.onmessage = (e) => {
      let msg: ServerMessage;
      try {
        msg = JSON.parse(e.data as string) as ServerMessage;
      } catch {
        return;
      }
      if (msg.type === 'snapshot') handlers.onSnapshot?.(msg.state);
      handlers.onMessage(msg);
    };
    ws.onclose = () => {
      handlers.onStatus?.(false);
      setTimeout(open, wait);
      wait = Math.min(wait * 2, 3000);
    };
  };
  open();
}
