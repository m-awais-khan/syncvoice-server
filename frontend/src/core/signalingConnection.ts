import type { ClientMessage, ServerMessage } from "../types/protocol.ts";

export interface SignalingCallbacks {
  onOpen?:()=>ClientMessage;
  onMessage: (message: ServerMessage) => boolean;
  onDisconnect: () => void;
  onError: (message: string) => void;
  beforeConnect?: (signal: AbortSignal) => Promise<void> | void;
  onRetryError?: (message: string) => void;
  onInitialDeadlineChange?: (deadline: number | null) => void;
}

export const INITIAL_CONNECTION_TIMEOUT_MS = 5 * 60_000;
const BROKER_HEARTBEAT_INTERVAL_MS = 5_000;
const BROKER_HEARTBEAT_TIMEOUT_MS = 15_000;

/** Owns every retry/deadline. Old sockets cannot change a replacement session. */
export class SignalingConnection {
  private socket: WebSocket | null = null;
  private retry: ReturnType<typeof setTimeout> | null = null;
  private deadline: ReturnType<typeof setTimeout> | null = null;
  private attempts = 0;
  private stopped = false;
  private readiness: AbortController | null = null;
  private initialDeadline: ReturnType<typeof setTimeout> | null = null;
  private initialAttemptStarted = false;
  private hasAcceptedWelcome = false;
  private brokerHeartbeatSupported = false;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private pendingHeartbeat: {id:number;sentAt:number} | null = null;
  private heartbeatSequence = 0;
  private listeningForNetwork = false;
  private readonly onNetworkOffline = () => {
    if (this.hasAcceptedWelcome && this.socket) this.disconnected(this.socket);
  };
  private readonly onNetworkOnline = () => {
    if (this.hasAcceptedWelcome) this.reconnectNow();
  };
  constructor(private url: () => string, private callbacks: SignalingCallbacks) {}

  connect(): void {
    if (this.stopped || this.socket || this.readiness) return;
    this.listenForNetworkChanges();
    if (!this.initialAttemptStarted) {
      this.initialAttemptStarted = true;
      const deadline = Date.now() + INITIAL_CONNECTION_TIMEOUT_MS;
      this.initialDeadline = setTimeout(() => {
        this.destroy(); this.callbacks.onDisconnect();
        this.callbacks.onError('The server did not become ready within five minutes. It may be unavailable, or your connection may be offline. Try again shortly.');
      }, INITIAL_CONNECTION_TIMEOUT_MS);
      this.callbacks.onInitialDeadlineChange?.(deadline);
    }
    if (this.callbacks.beforeConnect) {
      const controller = new AbortController(); this.readiness = controller;
      let check: Promise<void> | void;
      try { check = this.callbacks.beforeConnect(controller.signal); }
      catch (error) { this.readiness = null; this.readinessFailed(error); return; }
      if (check) {
        void check.then(() => {
          if (this.stopped || controller.signal.aborted) return;
          this.readiness = null; this.openSocket();
        }, error => {
          if (this.stopped || controller.signal.aborted) return;
          this.readiness = null; this.readinessFailed(error);
        }); return;
      }
      this.readiness = null;
    }
    this.openSocket();
  }
  private readinessFailed(error: unknown): void {
    const message = error instanceof Error ? error.message : String(error);
    if (error && typeof error === "object" && "permanent" in error && error.permanent === true) {
      this.destroy(); this.callbacks.onDisconnect(); this.callbacks.onError(message);
    } else { this.callbacks.onRetryError?.(message); this.scheduleRetry(); }
  }
  private openSocket(): void {
    if (this.stopped || this.socket) return;
    let socket: WebSocket;
    try { socket = new WebSocket(this.url()); }
    catch { this.scheduleRetry(); return; }
    this.socket = socket;
    socket.onopen=()=>{if(this.socket===socket&&!this.stopped&&this.callbacks.onOpen)this.send(this.callbacks.onOpen());};
    this.deadline = setTimeout(() => {
      if (this.socket === socket) this.disconnected(socket);
    }, 10_000);
    socket.onmessage = (event: MessageEvent<unknown>) => {
      if (this.socket !== socket || this.stopped || typeof event.data !== "string" || event.data.length > 128 * 1024) return;
      try {
        const value: unknown = JSON.parse(event.data);
        if (!value || typeof value !== "object" || !("type" in value)) return;
        if(value.type==='ADMISSION_REJECTED'&&'message' in value&&typeof value.message==='string'&&value.message.length<=512){
          // A reconnect can reach the broker before its old socket lease has
          // timed out. Keep the room/session and retry until that stale lease
          // is released instead of turning a recoverable race into a fatal
          // admission error.
          if(this.hasAcceptedWelcome&&value.message==='This membership is already connected'){
            this.disconnected(socket);return;
          }
          this.destroy();this.callbacks.onDisconnect();this.callbacks.onError(value.message);return;
        }
        if(value.type==='BROKER_PONG'&&'ping_id' in value&&typeof value.ping_id==='number'){
          if(this.pendingHeartbeat?.id===value.ping_id)this.pendingHeartbeat=null;
          return;
        }
        if (this.callbacks.onMessage(value as ServerMessage) && value.type === "ROOM_WELCOME") {
          this.hasAcceptedWelcome = true;
          this.brokerHeartbeatSupported = 'broker_heartbeat' in value && value.broker_heartbeat === true;
          this.clearInitialDeadline();
          this.attempts = 0;
          if (this.deadline !== null) clearTimeout(this.deadline);
          this.deadline = null;
          if(this.brokerHeartbeatSupported)this.startHeartbeat(socket);
          else this.stopHeartbeat();
        }
        if(value.type==='ADMISSION_PENDING') {
          this.clearInitialDeadline();
          if(this.deadline!==null)clearTimeout(this.deadline);
          this.deadline=setTimeout(()=>{if(this.socket===socket)this.disconnected(socket);},125_000);
        }
      } catch (error) { console.warn("Ignoring invalid signaling message", error); }
    };
    socket.onerror = () => { if (this.socket === socket) this.disconnected(socket); };
    socket.onclose = (event) => {
      if (this.socket !== socket) return;
      if (event?.code === 1008) {
        this.destroy();
        this.callbacks.onDisconnect();
        this.callbacks.onError(event.reason || "Room admission was rejected. Try joining again.");
      } else this.disconnected(socket);
    };
  }
  private disconnected(socket: WebSocket): void {
    if (this.socket !== socket || this.stopped) return;
    this.detachSocket();
    this.callbacks.onDisconnect();
    this.scheduleRetry();
  }
  private scheduleRetry(): void {
    if (this.stopped || this.retry !== null) return;
    const delay = Math.min(500 * 2 ** Math.min(this.attempts++, 5), 10_000);
    this.retry = setTimeout(() => { this.retry = null; this.connect(); }, delay);
  }
  private startHeartbeat(socket:WebSocket):void{
    this.stopHeartbeat();
    this.pendingHeartbeat=null;
    this.heartbeatTimer=setInterval(()=>{
      if(this.socket!==socket||this.stopped)return;
      const now=Date.now();
      if(this.pendingHeartbeat){
        if(now-this.pendingHeartbeat.sentAt>=BROKER_HEARTBEAT_TIMEOUT_MS)this.disconnected(socket);
        return;
      }
      const id=(this.heartbeatSequence=(this.heartbeatSequence+1)>>>0);
      this.pendingHeartbeat={id,sentAt:now};
      this.send({type:'BROKER_PING',ping_id:id});
    },BROKER_HEARTBEAT_INTERVAL_MS);
  }
  private stopHeartbeat():void{
    if(this.heartbeatTimer!==null)clearInterval(this.heartbeatTimer);
    this.heartbeatTimer=null;
    this.pendingHeartbeat=null;
  }
  private listenForNetworkChanges():void{
    if(this.listeningForNetwork)return;
    this.listeningForNetwork=true;
    window.addEventListener('offline',this.onNetworkOffline);
    window.addEventListener('online',this.onNetworkOnline);
  }
  /** Immediately retries the current room session without discarding its resume token. */
  reconnectNow():void{
    if(this.stopped||!this.hasAcceptedWelcome)return;
    if(this.retry!==null)clearTimeout(this.retry);
    this.retry=null;
    this.readiness?.abort();
    this.readiness=null;
    this.attempts=0;
    if(this.socket){
      this.detachSocket();
      this.callbacks.onDisconnect();
    }
    this.connect();
  }
  send(message: ClientMessage): boolean {
    const socket = this.socket;
    if (!socket || socket.readyState !== WebSocket.OPEN) return false;
    if (socket.bufferedAmount > 128 * 1024) { this.disconnected(socket); return false; }
    try { socket.send(JSON.stringify(message)); return true; }
    catch { this.disconnected(socket); return false; }
  }
  private detachSocket(): void {
    this.stopHeartbeat();
    if (this.deadline !== null) clearTimeout(this.deadline);
    this.deadline = null;
    const socket = this.socket;
    this.socket = null;
    if (socket) {
      socket.onopen = null; socket.onmessage = null; socket.onclose = null; socket.onerror = null;
      socket.close();
    }
  }
  private clearInitialDeadline(): void {
    if (this.initialDeadline === null) return;
    clearTimeout(this.initialDeadline);
    this.initialDeadline = null;
    this.callbacks.onInitialDeadlineChange?.(null);
  }
  destroy(): void {
    this.stopped = true;
    this.clearInitialDeadline();
    this.readiness?.abort(); this.readiness = null;
    if (this.retry !== null) clearTimeout(this.retry);
    this.retry = null;
    this.detachSocket();
    if(this.listeningForNetwork){
      window.removeEventListener('offline',this.onNetworkOffline);
      window.removeEventListener('online',this.onNetworkOnline);
      this.listeningForNetwork=false;
    }
  }
}
