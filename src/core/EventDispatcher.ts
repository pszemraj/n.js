export interface BaseEvent {
  type: string;
  target?: unknown;
  [key: string]: unknown;
}

export type EventListener<T extends BaseEvent = BaseEvent> = (event: T) => void;

/**
 * Lightweight event dispatcher matching THREE.EventDispatcher semantics.
 */
export class EventDispatcher {
  private listeners: Map<string, Set<EventListener>> = new Map();

  addEventListener<T extends BaseEvent = BaseEvent>(type: string, listener: EventListener<T>): void {
    let set = this.listeners.get(type);
    if (!set) {
      set = new Set();
      this.listeners.set(type, set);
    }
    set.add(listener as EventListener);
  }

  hasEventListener<T extends BaseEvent = BaseEvent>(type: string, listener: EventListener<T>): boolean {
    const set = this.listeners.get(type);
    return set ? set.has(listener as EventListener) : false;
  }

  removeEventListener<T extends BaseEvent = BaseEvent>(type: string, listener: EventListener<T>): void {
    const set = this.listeners.get(type);
    if (set) {
      set.delete(listener as EventListener);
    }
  }

  dispatchEvent(event: BaseEvent): void {
    const set = this.listeners.get(event.type);
    if (!set || set.size === 0) return;
    event.target = this;
    for (const listener of [...set]) {
      listener(event);
    }
  }
}
