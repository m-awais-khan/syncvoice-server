export interface Command {
  id: string; label: string; keys?: string[]; enabled?: () => boolean;
  run: (value?: unknown) => void | Promise<void>; release?: () => void;
  repeatMs?: number; scope?: 'chat';
  allowInChat?:boolean;
}
export interface BindingStorage { getItem(key: string): string | null; setItem(key: string, value: string): void }
const STORAGE_KEY = 'syncvoice.bindings.v1';
const validChord = (value: unknown): value is string => typeof value === 'string' && value.length <= 60 &&
  /^(?:(?:Ctrl|Alt|Shift|Meta)\+)*(?:[a-z0-9?,.\[\]]|Space|Left|Right|Up|Down|Enter|Escape|F(?:[1-9]|1[0-2]))$/.test(value);
const reserved = new Set(['F5', 'F12', 'Ctrl+r', 'Ctrl+Shift+r', 'Ctrl+Shift+i', 'Ctrl+Shift+j', 'Shift+F10', 'Escape']);

export function keyboardChord(event: KeyboardEvent): string {
  const names: Record<string, string> = { ' ': 'Space', ArrowLeft: 'Left', ArrowRight: 'Right', ArrowUp: 'Up', ArrowDown: 'Down' };
  const key = names[event.key] ?? (event.key.length === 1 ? event.key.toLowerCase() : event.key);
  return [event.ctrlKey && 'Ctrl', event.altKey && 'Alt', event.shiftKey && key !== '?' && 'Shift', event.metaKey && 'Meta', key].filter(Boolean).join('+');
}
export function isEditable(target: EventTarget | null): boolean {
  return target instanceof Element && !!target.closest('input,textarea,select,[contenteditable]:not([contenteditable="false"]),[role="textbox"],[role="slider"]');
}

/** Commands run synchronously until their first await, preserving file/audio gestures. */
export class CommandRegistry {
  private overrides: Record<string, string[]> = {};
  constructor(private list: () => Command[], private storage?: BindingStorage, private onError: (message: string) => void = () => {}) {
    try {
      const raw = storage?.getItem(STORAGE_KEY);
      if (raw && raw.length <= 16384) {
        const saved: unknown = JSON.parse(raw);
        if (saved && typeof saved === 'object' && !Array.isArray(saved)) {
          for (const [id, keys] of Object.entries(saved)) {
            if (id.length <= 256 && Array.isArray(keys) && keys.length <= 4 && keys.every(validChord) && !keys.some(key => reserved.has(key))) this.overrides[id] = [...keys];
          }
        }
      }
    } catch { /* Unavailable/corrupt preferences never prevent startup. */ }
  }
  commands(): Command[] { return this.list(); }
  keys(command: Command): string[] { return this.overrides[command.id] ?? command.keys ?? []; }
  execute(id: string, value?: unknown): boolean {
    const command = this.list().find(item => item.id === id);
    if (!command || command.enabled?.() === false) return false;
    try { Promise.resolve(command.run(value)).catch(() => this.onError(`Could not complete “${command.label}”. Try again.`)); }
    catch { this.onError(`Could not complete “${command.label}”. Try again.`); }
    return true;
  }
  bind(id: string, keys: string[]): string | null {
    if (!this.list().some(c => c.id === id) || keys.length > 4 || !keys.every(validChord) || keys.some(key => reserved.has(key))) return 'Choose a supported key combination. Browser, Escape and context-menu keys are reserved.';
    for (const command of this.list()) {
      if (command.id !== id && this.keys(command).some(key => keys.includes(key))) return `Already assigned to ${command.label}. Clear that binding first.`;
    }
    this.overrides[id] = [...new Set(keys)];
    return this.persist();
  }
  reset(): string | null { this.overrides = {}; return this.persist(); }
  private persist(): string | null {
    if (!this.storage) return 'Applied for this session, but this device could not save shortcut settings.';
    try { this.storage?.setItem(STORAGE_KEY, JSON.stringify(this.overrides)); return null; }
    catch { return 'Applied for this session, but this device could not save shortcut settings.'; }
  }
  attach(target: Window, active: () => boolean, overlayOpen: () => boolean, releaseAll: () => void): () => void {
    let held: { code: string; release: () => void } | null = null;
    const repeats = new Map<string, number>();
    const release = () => { held?.release(); held = null; releaseAll(); repeats.clear(); };
    const down = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || event.keyCode === 229 || !active() || overlayOpen()) return;
      const editable = isEditable(event.target);
      const chat = event.target instanceof Element && event.target.matches('[data-chat-input]');
      const inChat = event.target instanceof Element && !!event.target.closest('.chat-sidebar');
      // Buttons/menus retain Enter, Space and arrow navigation.
      if (!editable && event.target instanceof Element && event.target.closest('button,a,[role="menu"],[role="dialog"]') && ['Enter',' ','ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key)) return;
      const chord = keyboardChord(event);
      const command = this.list().find(c => this.keys(c).includes(chord) && (editable ? chat && (c.scope === 'chat'||c.allowInChat) : inChat ? c.scope==='chat'||c.allowInChat : c.scope !== 'chat'));
      if (!command || command.enabled?.() === false) return;
      event.preventDefault();
      if (event.repeat && (!command.repeatMs || performance.now() - (repeats.get(command.id) ?? 0) < command.repeatMs)) return;
      if (command.release) {
        if (held) return;
        held = { code: event.code || event.key, release: command.release };
      }
      repeats.set(command.id, performance.now()); this.execute(command.id);
    };
    const up = (event: KeyboardEvent) => {
      if (held && held.code === (event.code || event.key)) { held.release(); held = null; }
    };
    const visibility = () => { if (document.hidden) release(); };
    target.addEventListener('keydown', down); target.addEventListener('keyup', up);
    target.addEventListener('blur', release); target.addEventListener('pagehide', release);
    document.addEventListener('visibilitychange', visibility);
    return () => {
      release(); target.removeEventListener('keydown', down); target.removeEventListener('keyup', up);
      target.removeEventListener('blur', release); target.removeEventListener('pagehide', release);
      document.removeEventListener('visibilitychange', visibility);
    };
  }
}
