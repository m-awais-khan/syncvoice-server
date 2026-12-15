import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SignalingConnection } from "../src/core/signalingConnection.ts";
import type { ServerMessage } from "../src/types/protocol.ts";

class Socket {
  static OPEN = 1;
  static instances: Socket[] = [];
  readyState = 1; bufferedAmount = 0;
  onmessage: ((event: { data: string }) => void) | null = null;
  onopen: (() => void) | null = null;
  onclose: ((event?: { code: number; reason: string }) => void) | null = null;
  onerror: (() => void) | null = null;
  send = vi.fn(); close = vi.fn();
  constructor(_url: string) { Socket.instances.push(this); }
}
describe("signaling reconnect ownership", () => {
  let connection: SignalingConnection;
  const onMessage = vi.fn((_message: ServerMessage) => true), onDisconnect = vi.fn(), onError = vi.fn();
  beforeEach(() => {
    vi.useFakeTimers(); vi.stubGlobal("WebSocket", Socket); Socket.instances = []; vi.clearAllMocks();
    connection = new SignalingConnection(() => "ws://test", { onMessage, onDisconnect, onError }); connection.connect();
  });
  afterEach(() => { connection.destroy(); vi.clearAllTimers(); vi.useRealTimers(); vi.unstubAllGlobals(); });
  it("reconnects with backoff and ignores old socket events after replacement", () => {
    const old = Socket.instances[0], oldMessage = old.onmessage!, oldClose = old.onclose!;
    oldClose(); expect(onDisconnect).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(499); expect(Socket.instances).toHaveLength(1);
    vi.advanceTimersByTime(1); expect(Socket.instances).toHaveLength(2);
    oldMessage({ data: '{"type":"ROOM_WELCOME"}' }); oldClose();
    expect(onMessage).not.toHaveBeenCalled(); expect(onDisconnect).toHaveBeenCalledTimes(1);
    Socket.instances[1].onclose?.(); vi.advanceTimersByTime(999); expect(Socket.instances).toHaveLength(2);
    vi.advanceTimersByTime(1); expect(Socket.instances).toHaveLength(3);
  });
  it("clears the welcome deadline only after the application accepts the welcome", () => {
    Socket.instances[0].onmessage?.({ data: '{"type":"ROOM_WELCOME"}' });
    vi.advanceTimersByTime(10_000); expect(onDisconnect).not.toHaveBeenCalled();
  });
  it("times out a connection that never receives a welcome", () => {
    vi.advanceTimersByTime(10_000); expect(onDisconnect).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(500); expect(Socket.instances).toHaveLength(2);
  });
  it('sends admission credentials only after open and keeps approval waiting beyond the welcome deadline',()=>{
    connection.destroy();Socket.instances=[];
    connection=new SignalingConnection(()=> 'ws://test?intent=enter',{onMessage,onDisconnect,onError,onOpen:()=>({type:'ROOM_ENTER',intent:'join',resume_token:'private-capability',room_session_id:'epoch'})});
    connection.connect();const socket=Socket.instances[0];expect(socket.send).not.toHaveBeenCalled();socket.onopen?.();
    expect(JSON.parse(socket.send.mock.calls[0][0])).toMatchObject({type:'ROOM_ENTER',resume_token:'private-capability'});
    socket.onmessage?.({data:'{"type":"ADMISSION_PENDING","request_id":"pending","timeout_seconds":120}'});
    vi.advanceTimersByTime(120_000);expect(onDisconnect).not.toHaveBeenCalled();
    socket.onmessage?.({data:'{"type":"ROOM_WELCOME"}'});vi.advanceTimersByTime(10_000);expect(onDisconnect).not.toHaveBeenCalled();
  });
  it("cancels retry timers on intentional leave", () => {
    Socket.instances[0].onclose?.(); connection.destroy(); vi.advanceTimersByTime(60_000);
    expect(Socket.instances).toHaveLength(1); expect(vi.getTimerCount()).toBe(0);
  });
  it("stops retrying admission failures and reports the reason", () => {
    Socket.instances[0].onclose?.({ code: 1008, reason: "Room is full" }); vi.advanceTimersByTime(60_000);
    expect(Socket.instances).toHaveLength(1); expect(onError).toHaveBeenCalledWith("Room is full");
  });
  it('reports application rejection even when a public proxy loses the close frame',()=>{
    const socket=Socket.instances[0],lateClose=socket.onclose!,lateError=socket.onerror!;
    socket.onmessage?.({data:'{"type":"ADMISSION_REJECTED","message":"This room is already running"}'});
    lateError();lateClose({code:1006,reason:''});vi.advanceTimersByTime(60_000);
    expect(onMessage).not.toHaveBeenCalled();expect(onError).toHaveBeenCalledExactlyOnceWith('This room is already running');
    expect(onDisconnect).toHaveBeenCalledTimes(1);expect(Socket.instances).toHaveLength(1);expect(vi.getTimerCount()).toBe(0);
  });
  it("bounds WebSocket buffering and reconnects instead of accumulating sends", () => {
    Socket.instances[0].bufferedAmount = 200_000;
    expect(connection.send({ type: "SET_MEDIA_SOURCE", source_mode: "local" })).toBe(false);
    expect(onDisconnect).toHaveBeenCalledTimes(1); expect(Socket.instances[0].send).not.toHaveBeenCalled();
  });
  it("does not open a socket before readiness, cancels late success on leave, and rejects a wrong service", async () => {
    connection.destroy(); Socket.instances = [];
    let resolve!: () => void, signal!: AbortSignal;
    connection = new SignalingConnection(() => "ws://test", { onMessage, onDisconnect, onError,
      beforeConnect: s => { signal = s; return new Promise<void>(done => { resolve = done; }); } });
    connection.connect(); expect(Socket.instances).toHaveLength(0);
    connection.destroy(); expect(signal.aborted).toBe(true); resolve(); await Promise.resolve();
    expect(Socket.instances).toHaveLength(0);
    connection = new SignalingConnection(() => "ws://wrong", { onMessage, onDisconnect, onError,
      beforeConnect: async () => { throw Object.assign(new Error("Wrong broker"), { permanent: true }); } });
    connection.connect(); await Promise.resolve(); vi.advanceTimersByTime(60000);
    expect(Socket.instances).toHaveLength(0); expect(onError).toHaveBeenCalledWith("Wrong broker");
  });
  it('bounds the entire initial wake/retry period and aborts a late readiness success',async()=>{
    connection.destroy();Socket.instances=[];let signal!:AbortSignal,resolve!:()=>void;
    const onInitialDeadlineChange=vi.fn();
    connection=new SignalingConnection(()=> 'ws://test',{onMessage,onDisconnect,onError,onInitialDeadlineChange,
      beforeConnect:s=>{signal=s;return new Promise<void>(done=>{resolve=done;});}});
    const start=Date.now();
    connection.connect();expect(onInitialDeadlineChange).toHaveBeenCalledExactlyOnceWith(start+300_000);
    vi.advanceTimersByTime(299_999);expect(onError).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);expect(signal.aborted).toBe(true);expect(onError).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('five minutes'));
    expect(onInitialDeadlineChange.mock.calls).toEqual([[start+300_000],[null]]);
    resolve();await Promise.resolve();vi.advanceTimersByTime(60000);expect(Socket.instances).toHaveLength(0);expect(vi.getTimerCount()).toBe(0);
  });
  it('recovers after temporary startup failures without resetting the initial deadline on every retry',async()=>{
    connection.destroy();Socket.instances=[];let attempts=0;const retry=vi.fn();
    const onInitialDeadlineChange=vi.fn();
    const start=Date.now();
    connection=new SignalingConnection(()=> 'ws://test',{onMessage,onDisconnect,onError,onRetryError:retry,onInitialDeadlineChange,
      beforeConnect:async()=>{
        if(++attempts===1)throw Object.assign(new Error('Starting'),{permanent:false});
        if(attempts===2){
          await new Promise<void>(resolve=>setTimeout(resolve,75_000));
          throw Object.assign(new Error('Starting'),{permanent:false});
        }
        if(attempts===3)await new Promise<void>(resolve=>setTimeout(resolve,74_000));
      }});
    connection.connect();await vi.advanceTimersByTimeAsync(150_500);expect(attempts).toBe(3);expect(Socket.instances).toHaveLength(1);
    expect(onInitialDeadlineChange).toHaveBeenCalledExactlyOnceWith(start+300_000);
    Socket.instances[0].onmessage?.({data:'{"type":"ROOM_WELCOME"}'});vi.advanceTimersByTime(150_000);
    expect(onInitialDeadlineChange.mock.calls).toEqual([[start+300_000],[null]]);
    expect(retry).toHaveBeenCalledTimes(2);expect(onError).not.toHaveBeenCalled();expect(vi.getTimerCount()).toBe(0);
    Socket.instances[0].onclose?.();await vi.advanceTimersByTimeAsync(500);expect(Socket.instances).toHaveLength(2);
  });
  it('does not let the startup deadline expire during admin approval and cleans it on cancel',()=>{
    connection.destroy();Socket.instances=[];
    const onInitialDeadlineChange=vi.fn();
    connection=new SignalingConnection(()=> 'ws://test',{onMessage,onDisconnect,onError,onInitialDeadlineChange});connection.connect();
    vi.advanceTimersByTime(9000);Socket.instances[0].onmessage?.({data:'{"type":"ADMISSION_PENDING","request_id":"pending","timeout_seconds":120}'});
    expect(onInitialDeadlineChange).toHaveBeenLastCalledWith(null);
    vi.advanceTimersByTime(111001);expect(onError).not.toHaveBeenCalled();expect(onDisconnect).not.toHaveBeenCalled();
    connection.destroy();expect(vi.getTimerCount()).toBe(0);
  });
});
