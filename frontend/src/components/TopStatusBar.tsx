import { Show,createEffect,createSignal,onCleanup,onMount } from "solid-js";
import { Portal } from "solid-js/web";
import {
  currentRoomId,
  localPeerId,
  peers,
  fileFingerprintStatus,
  measuredRttMs,
  measuredDriftMs,
  isLocalClockHost,
  localFileMeta,
  isRoomAdmin,
  pendingRequests,
} from "../store/roomStore.ts";
import { Copy, Check, ShieldCheck, AlertTriangle, Users, Activity, LogOut } from "lucide-solid";
import logo from "../assets/syncvoice-logo.png";
import { commands, registerCommandUi } from '../core/appCommands.ts';
import { Menu } from 'lucide-solid';

export function RoomIdentity(props: { compact?: boolean }) {
  const [copied,setCopied]=createSignal(false);
  let copyTimer:ReturnType<typeof setTimeout>|undefined;
  const resetCopy=()=>{clearTimeout(copyTimer);copyTimer=undefined;setCopied(false);};
  createEffect(()=>{currentRoomId();localPeerId();resetCopy();});
  onMount(()=>{
    const detach=registerCommandUi({
      'room-copy-start':resetCopy,
      'room-copy-success':()=>{resetCopy();setCopied(true);copyTimer=setTimeout(resetCopy,2000);},
    });
    onCleanup(()=>{detach();resetCopy();});
  });

  const copyRoomCode = () => { commands.execute('room-copy'); };
  return (
      <div class="room-identity">
        <Show when={!props.compact}><div class="flex items-center gap-2">
          <img src={logo} width="28" height="28" alt="SyncVoice" class="w-7 h-7 shrink-0" />
          <span class="sr-only">
            SyncVoice
          </span>
        </div></Show>

        {/* Room Code Copy Pill */}
        <button
          onClick={copyRoomCode}
          title="Click to copy Room Code"
          aria-label={copied()?'Room code copied':'Copy room code'}
          data-copy-state={copied()?'copied':'ready'}
          class="room-code-copy flex items-center gap-1.5 px-3 py-1 rounded-lg cinema-pill bg-[#18191E] hover:bg-[#20222A] text-xs font-mono text-[#F5F2EB] border border-[#2B2D35] transition-all cursor-pointer"
        >
          <span class="text-[#A3A099] text-[10px] uppercase font-sans" hidden={props.compact}>Room:</span>
          <span class="font-semibold text-amber-400" title={props.compact ? currentRoomId() : undefined}>{currentRoomId()}</span>
          <Show when={copied()} fallback={<Copy class="w-3 h-3 text-[#A3A099] ml-0.5" />}>
            <Check class="w-3 h-3 text-emerald-400 ml-0.5" />
          </Show>
        </button>
        <Portal>
          <div role="status" aria-atomic="true">
            <Show when={copied()}><span class="command-notice room-copy-notice">Room code copied.</span></Show>
          </div>
        </Portal>
      </div>
  );
}
export function RoomStatus() {
  const rtt=()=>isLocalClockHost()?'Clock host':measuredRttMs()===null?'RTT —':`${measuredRttMs()}ms RTT`;
  const drift=()=>measuredDriftMs()===null?'Drift —':`${measuredDriftMs()}ms Drift`;
  return (
      <div class="room-status text-xs">
        {/* File Hash Match Badge */}
        <Show when={localFileMeta()}>
          <Show
            when={fileFingerprintStatus() === 'matched'}
            fallback={
              <div
                title="A sampled fingerprint compares file size and three slices; it does not prove byte-for-byte identity. Missing peer files have not been checked."
                class="fingerprint-status flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-950/40 border border-amber-800/40 text-amber-300 font-medium"
              >
                <AlertTriangle class="w-3.5 h-3.5" />
                <span class="fingerprint-label">{fileFingerprintStatus() === 'mismatched' ? 'Fingerprint mismatch' : 'Fingerprint not checked'}</span>
              </div>
            }
          >
            <div
              title="All peers share the same size and sampled three-slice SHA-256 fingerprint. This is not proof of byte-for-byte identity."
              class="fingerprint-status flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-950/40 border border-emerald-800/40 text-emerald-300 font-medium"
            >
              <ShieldCheck class="w-3.5 h-3.5" />
              <span class="fingerprint-label">Sampled fingerprints match</span>
            </div>
          </Show>
        </Show>

        {/* Live Network & Clock HUD */}
        <div class="sync-metrics flex items-center gap-3 px-3 py-1 rounded-full cinema-pill bg-[#18191E] border border-[#2B2D35] font-mono text-[11px] text-[#A3A099]">
          <div class="flex items-center gap-1" title="Measured round-trip time to the clock host. The host has no RTT to itself. A dash means no recent measurement.">
            <Activity
              class={`w-3 h-3 ${
                measuredRttMs() === null
                  ? "text-[#A3A099]"
                  : measuredRttMs()! < 50
                  ? "text-emerald-400"
                  : measuredRttMs()! < 120
                  ? "text-amber-400"
                  : "text-rose-400"
              }`}
            />
            <span data-sync-rtt class="text-[#F5F2EB]">{rtt()}</span>
          </div>
          <span class="text-[#45474E]">•</span>
          <div class="flex items-center gap-1" title="Estimated local playback difference from the clock host. Requires recent measurements and matching ready files. A dash means unavailable.">
            <span data-sync-drift class="text-[#F5F2EB]">{drift()}</span>
          </div>
        </div>
      </div>
  );
}

export function RoomActions(props: { compact?: boolean }) {
  const approvalCount=()=>isRoomAdmin()?pendingRequests().length:0;
  const approvalMessage=()=>`${approvalCount()} join request${approvalCount()===1?'':'s'} awaiting your approval`;
  return (
      <div class="room-actions">
        <button onClick={() => commands.execute('roster')}
          class="participant-button flex items-center gap-1.5 text-xs text-[#F5F2EB] cinema-pill bg-[#18191E] border border-[#2B2D35] px-2.5 py-1 rounded-full"
          title="Participants and connection details"
          aria-label={approvalCount()?`Participants and connection details; ${approvalMessage()}`:'Participants and connection details'}
        >
          <Users class="w-3.5 h-3.5 text-amber-400" />
          <span>{peers.length + 1}</span>
          <Show when={approvalCount()}><span class="pending-approval-dot" data-pending-approval aria-hidden="true"/><span class="sr-only" role="status">{approvalMessage()}</span></Show>
        </button>
        <Show when={!props.compact}><button class="player-action" title="Commands and settings" data-player-menu aria-haspopup="menu" onClick={()=>commands.execute('player-menu')}><Menu size={18}/></button></Show>

        <button
          onClick={() => commands.execute('room-leave')}
          title="Leave Room"
          class="p-2 rounded-xl text-[#A3A099] hover:text-rose-300 hover:bg-rose-950/30 border border-transparent hover:border-rose-900/40 transition-all cursor-pointer"
        >
          <LogOut class="w-4 h-4" />
        </button>
      </div>
  );
}

// Kept as a composition for consumers of the room chrome; the app places the
// individual groups inside its one transport dock.
export function TopStatusBar(){return <><RoomIdentity/><RoomStatus/><RoomActions/></>;}
