import type { EventMap, EventName } from '@project-esports/shared';

type Handler<K extends EventName> = (data: EventMap[K]) => void;
type AnyHandler = <K extends EventName>(name: K, data: EventMap[K]) => void;

/** One-shot events (e.g. "play this transition now"). State changes go through the store instead. */
export class EventBus {
  #handlers = new Map<EventName, Set<Handler<EventName>>>();
  #any = new Set<AnyHandler>();

  on<K extends EventName>(name: K, handler: Handler<K>): () => void {
    let set = this.#handlers.get(name);
    if (!set) this.#handlers.set(name, (set = new Set()));
    set.add(handler as Handler<EventName>);
    return () => set.delete(handler as Handler<EventName>);
  }

  onAny(handler: AnyHandler): () => void {
    this.#any.add(handler);
    return () => this.#any.delete(handler);
  }

  emit<K extends EventName>(name: K, data: EventMap[K]): void {
    const call = (fn: () => void) => {
      try {
        fn();
      } catch (err) {
        console.error(`[events] handler for "${name}" failed`, err);
      }
    };
    this.#handlers.get(name)?.forEach((h) => call(() => h(data)));
    this.#any.forEach((h) => call(() => h(name, data)));
  }
}
