import { describe, it, expect, vi, afterEach } from 'vitest';
import { CommandRegistry, keyboardChord } from '../src/core/commandRegistry.ts';
const cleanups: Array<() => void> = [];
afterEach(() => { cleanups.splice(0).forEach(fn => fn()); document.body.innerHTML = ''; });
function fixture() {
  const play = vi.fn(), start = vi.fn(), stop = vi.fn(), send = vi.fn(), seek = vi.fn();
  const commands = [{ id: 'play', label: 'Play', keys: ['Space', 'k'], run: play },
    { id: 'talk', label: 'Talk', keys: ['t'], run: start, release: stop },
    { id: 'seek', label: 'Seek', keys: ['Right'], run: seek, repeatMs: 250 },
    { id: 'send', label: 'Send', keys: ['Enter'], run: send, scope: 'chat' as const }];
  const memory = new Map<string, string>();
  const storage = { getItem: (key: string) => memory.get(key) ?? null, setItem: (key: string, value: string) => { memory.set(key, value); } };
  const registry = new CommandRegistry(() => commands, storage);
  cleanups.push(registry.attach(window, () => true, () => false, () => {}));
  return { registry, commands, storage, play, start, stop, send, seek };
}
const key = (target: EventTarget, type: string, props: KeyboardEventInit) => target.dispatchEvent(new KeyboardEvent(type, { bubbles: true, cancelable: true, ...props }));
describe('app command boundaries', () => {
  it('uses one implementation, persists rebindings, rejects conflicts and resets', () => {
    const f = fixture(); f.registry.execute('play'); key(window, 'keydown', { key: 'k' }); expect(f.play).toHaveBeenCalledTimes(2);
    expect(f.registry.bind('play', ['t'])).toContain('Already assigned'); expect(f.registry.bind('play', ['F5'])).toContain('reserved');
    expect(f.registry.bind('play', ['p'])).toBeNull(); key(window, 'keydown', { key: 'k' }); expect(f.play).toHaveBeenCalledTimes(2);
    const restored = new CommandRegistry(() => f.commands, f.storage); expect(restored.keys(f.commands[0])).toEqual(['p']);
    key(window, 'keydown', { key: 'p' }); expect(f.play).toHaveBeenCalledTimes(3);
    f.registry.reset(); expect(f.registry.keys(f.commands[0])).toEqual(['Space', 'k']);
  });
  it('protects editing, selects, buttons, contenteditable and IME while allowing scoped chat', () => {
    const f = fixture();
    for (const markup of ['<input>', '<textarea></textarea>', '<select></select>', '<button>Play</button>', '<div contenteditable="true"></div>', '<input type="range">']) {
      document.body.innerHTML = markup; key(document.body.firstElementChild!, 'keydown', { key: markup.includes('button')?' ':'k' });
    }
    key(window, 'keydown', { key: 'k', isComposing: true }); expect(f.play).not.toHaveBeenCalled();
    document.body.innerHTML = '<input data-chat-input>'; key(document.body.firstElementChild!, 'keydown', { key: 'Enter' }); expect(f.send).toHaveBeenCalledOnce();
    key(document.body.firstElementChild!, 'keydown', { key: 't' }); expect(f.start).not.toHaveBeenCalled();
  });
  it('releases held Talk even after focus/modifier changes and on lifecycle loss', () => {
    const f = fixture(); key(window, 'keydown', { key: 't', code: 'KeyT' }); key(window, 'keydown', { key: 't', code: 'KeyT', repeat: true });
    expect(f.start).toHaveBeenCalledOnce(); document.body.innerHTML = '<input>';
    key(document.body.firstElementChild!, 'keyup', { key: 'T', code: 'KeyT', shiftKey: true }); expect(f.stop).toHaveBeenCalledOnce();
    key(window, 'keydown', { key: 't', code: 'KeyT' }); window.dispatchEvent(new Event('blur')); expect(f.stop).toHaveBeenCalledTimes(2);
    key(window, 'keydown', { key: 't', code: 'KeyT' }); window.dispatchEvent(new Event('pagehide')); expect(f.stop).toHaveBeenCalledTimes(3);
  });
  it('bounds repeated seeks without replaying toggle commands', () => {
    const f = fixture(); key(window, 'keydown', { key: 'ArrowRight' }); key(window, 'keydown', { key: 'ArrowRight', repeat: true }); expect(f.seek).toHaveBeenCalledOnce();
    key(window, 'keydown', { key: 'k' }); key(window, 'keydown', { key: 'k', repeat: true }); expect(f.play).toHaveBeenCalledOnce();
    expect(keyboardChord(new KeyboardEvent('keydown', { key: '?', shiftKey: true }))).toBe('?');
  });
  it('does not install corrupt or reserved persisted bindings, and survives storage denial', () => {
    const f = fixture(); const registry = new CommandRegistry(() => f.commands, {getItem: () => '{"play":["F5"]}',setItem: () => { throw Error(); }});
    expect(registry.keys(f.commands[0])).toEqual(['Space', 'k']); expect(registry.bind('play', ['p'])).toContain('session');
    expect(registry.execute('unknown')).toBe(false);
  });
});
