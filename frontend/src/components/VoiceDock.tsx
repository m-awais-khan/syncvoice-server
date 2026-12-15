import { For, Show,createMemo } from "solid-js";
import {
  peers,
  localNickname,
  localPeerId,
  isMicMuted,
  peerSpeakingMap,
  peerRmsMap,
  remoteMicMuted,
} from "../store/roomStore.ts";
import { Mic, MicOff } from "lucide-solid";

interface VoiceDockProps {
  visible?: boolean;
}

export function VoiceDock(props: VoiceDockProps) {
  // Generates a deterministic avatar background color from peerId
  const getAvatarColor = (id: string) => {
    const colors = [
      "from-amber-600 to-amber-700",
      "from-stone-700 to-stone-800",
      "from-amber-800 to-stone-900",
      "from-emerald-700 to-teal-800",
      "from-orange-700 to-stone-800",
    ];
    let hash = 0;
    for (let i = 0; i < id.length; i++) {
      hash = (hash << 5) - hash + id.charCodeAt(i);
    }
    return colors[Math.abs(hash) % colors.length];
  };

  const isAnySpeaking = () => {
    if (!isMicMuted()) return true;
    for (const id in peerSpeakingMap) {
      if (peerSpeakingMap[id]) return true;
    }
    return false;
  };

  const isVisible = () => (props.visible ?? true) || isAnySpeaking();
  const visiblePeers=createMemo(()=>peers.slice(0,2));

  return (
    <div
      class={`voice-dock ${
        isVisible()
          ? "opacity-100 translate-y-0 pointer-events-auto"
          : "opacity-0 -translate-y-4 pointer-events-none"
      }`}
    >
      {/* Peer Avatars Dock Container */}
      <div class="voice-avatars">
        {/* Avatars show identity/status; microphone controls live below. */}
        <div
          role="img"
          aria-label={localNickname()}
          title={localNickname()}
          class="relative cursor-default"
        >
          <div
            class={`voice-avatar relative rounded-full bg-gradient-to-tr ${getAvatarColor(
              localPeerId()
            )} flex items-center justify-center font-bold text-xs text-white shadow-md transition-all`}
          >
            {localNickname().charAt(0).toUpperCase()}

            {/* Single clean mic state badge (no duplicates) */}
            <div
              class={`absolute -bottom-1 -right-1 w-4 h-4 rounded-full flex items-center justify-center border transition-all ${
                isMicMuted()
                  ? "bg-[#16171B] border-[#2B2D35] text-[#A3A099]"
                  : "bg-amber-500 border-black text-stone-950 shadow-sm shadow-amber-500/50 animate-pulse"
              }`}
            >
              <Show when={isMicMuted()} fallback={<Mic class="w-2.5 h-2.5" />}>
                <MicOff class="w-2.5 h-2.5" />
              </Show>
            </div>
          </div>
        </div>

        {/* Remote Peer Avatars */}
        <For each={visiblePeers()}>
          {(peer) => {
            const isSpeaking = () => peerSpeakingMap[peer.peer_id] ?? false;
            const rms = () => peerRmsMap[peer.peer_id] ?? 0;

            return (
              <div role="img" aria-label={peer.nickname} aria-describedby={`mic-state-${peer.peer_id}`} data-mic-state={remoteMicMuted(peer.peer_id)===true?'muted':remoteMicMuted(peer.peer_id)===false?'open':'unknown'} class="remote-avatar relative cursor-default" title={peer.nickname}>
                <div
                  style={{
                    "box-shadow": isSpeaking()
                      ? `0 0 0 ${Math.min(10, Math.round(rms() * 80) + 2)}px rgba(245, 158, 11, 0.75)`
                      : "none",
                  }}
                  class={`voice-avatar rounded-full bg-gradient-to-tr ${getAvatarColor(
                    peer.peer_id
                  )} flex items-center justify-center font-bold text-xs text-white shadow-md transition-all duration-75`}
                >
                  {peer.nickname.charAt(0).toUpperCase()}
                </div>
                <Show when={remoteMicMuted(peer.peer_id)===true}>
                  <span aria-hidden="true" class="absolute -bottom-1 -right-1 w-4 h-4 rounded-full flex items-center justify-center border bg-[#16171B] border-[#2B2D35] text-[#A3A099]">
                    <MicOff class="w-2.5 h-2.5" />
                  </span>
                </Show>
                <span id={`mic-state-${peer.peer_id}`} class="sr-only">{remoteMicMuted(peer.peer_id)===true?'Microphone off':remoteMicMuted(peer.peer_id)===false?'Microphone on':'Microphone status unavailable'}</span>
              </div>
            );
          }}
        </For>
        <Show when={peers.length>2}><span class="voice-overflow" title="Open Participants to see everyone">+{peers.length-2}<span class="sr-only"> more participants</span></span></Show>
      </div>
    </div>
  );
}
