import { createEffect,createSignal, Show, onMount, onCleanup } from "solid-js";
import { Portal } from "solid-js/web";
import { commands, registerCommandUi, seekCommand, setVolumeCommand, videoVolume, videoMuted } from '../core/appCommands.ts';
import { isNative, nativePlatform } from "../core/nativeRuntime.ts";
import { openNativeVideo } from "../store/roomStore.ts";
import {RoomIdentity,RoomStatus,RoomActions} from './TopStatusBar.tsx';
import {VoiceDock} from './VoiceDock.tsx';
import {
  currentTime,
  duration,
  playbackState,
  selectedSubtitle,
  mediaSource,
  driveEnabled,
  setGoogleDriveSource,
  isMicMuted,
  canTalk, roomPolicy,
  wantsPlayback,
  currentFile,playbackError,
  chatUnreadCount,
} from "../store/roomStore.ts";
import {
  Play,
  Pause,
  Volume2,
  VolumeX,
  RotateCcw,
  RotateCw,
  Subtitles,
  Maximize,
  HardDrive,
  Cloud,
  Music,
  Mic,
  MicOff,
  MessageSquare,
} from "lucide-solid";

interface ControlBarProps {
  visible: boolean;
  isChatOpen?: boolean;
}

export function formatTime(seconds: number): string {
  if (isNaN(seconds) || seconds < 0) return "00:00";
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
}

export function extractGdriveId(input: string): string {
  const match = input.match(/\/d\/([a-zA-Z0-9_-]+)/);
  if (match && match[1]) return match[1];
  const queryMatch = input.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  if (queryMatch && queryMatch[1]) return queryMatch[1];
  return input.trim();
}

export function ControlBar(props: ControlBarProps) {
  let fileInputRef: HTMLInputElement | undefined;
  let subFileInputRef: HTMLInputElement | undefined;

  const volume = videoVolume;
  const isMuted = () => videoMuted() || videoVolume()===0;
  const [showSourceModal, setShowSourceModal] = createSignal(false);
  const [gdriveInput, setGdriveInput] = createSignal("");
  const [scrubTime, setScrubTime] = createSignal<number | null>(null);
  let resumeAfterScrub = false;
  const hasMedia = () => !!currentFile() || !!mediaSource.gdrive_file_id;
  const canSeek=()=>!!currentFile()&&Number.isFinite(duration())&&duration()>0&&!playbackError();
  const percent=(value:number,max:number)=>`${Number.isFinite(value)&&Number.isFinite(max)&&max>0?Math.max(0,Math.min(100,value/max*100)):0}%`;
  createEffect(()=>{currentFile();if(!canSeek())setScrubTime(null);});

  const isPlaying = () =>
    playbackState() === "PLAYING" || playbackState() === "SCHEDULED_START";

  const handleScrub = (e: InputEvent) => {
    if(!canSeek())return;
    const val = parseFloat((e.target as HTMLInputElement).value);
    if (scrubTime() === null) resumeAfterScrub = wantsPlayback();
    setScrubTime(val);
  };
  const commitScrub = () => {
    const target = scrubTime();
    if (target === null) return;
    setScrubTime(null);
    if(!canSeek())return;
    seekCommand(target, resumeAfterScrub);
  };

  const handleVolumeChange = (e: InputEvent) => {
    const val = parseFloat((e.target as HTMLInputElement).value);
    setVolumeCommand(val);
  };

  const toggleMute = () => {
    commands.execute('video-mute');
  };

  const toggleFullscreen = () => {
    commands.execute('fullscreen');
  };

  const handleLocalFileSelect = async (e: Event) => {
    const target = e.target as HTMLInputElement;
    if (target.files && target.files[0]) {
      commands.execute('video-load',target.files[0]);
      setShowSourceModal(false);
      target.value='';
    }
  };

  const handleSubFileSelect = async (e: Event) => {
    const target = e.target as HTMLInputElement;
    if (target.files && target.files[0]) {
      commands.execute('subtitle-load',target.files[0]);target.value='';
    }
  };

  const handleGdriveSubmit = (e: Event) => {
    e.preventDefault();
    const id = extractGdriveId(gdriveInput());
    if (id) {
      setGoogleDriveSource(id);
      setShowSourceModal(false);
    }
  };

  let pressStartTime = 0;
  let didHold = false;
  let wasMutedBeforePress = true;

  const handleTalkDown = (e: PointerEvent) => {
    if (e.button !== undefined && e.button !== 0 || e.isPrimary === false) return;
    e.preventDefault();
    pressStartTime = Date.now();
    didHold = false;
    wasMutedBeforePress = isMicMuted();
    (e.currentTarget as HTMLButtonElement).setPointerCapture?.(e.pointerId);
    if (wasMutedBeforePress) commands.execute('talk-hold');
  };

  const handleTalkUp = () => {
    if (pressStartTime > 0) {
      const elapsed = Date.now() - pressStartTime;
      pressStartTime = 0;
      didHold = true;
      if (elapsed > 200 || !wasMutedBeforePress) commands.execute('mic-stop');
    }
  };

  const handleTalkClick = (e: Event) => {
    e.preventDefault();
    if (didHold) {
      didHold = false;
      return;
    }
    commands.execute('mic-toggle');
  };

  onMount(() => {
    const detach = registerCommandUi({
      'video-open': () => { if (isNative()) return openNativeVideo(); fileInputRef?.click(); },
      'subtitle-open': () => { subFileInputRef?.click(); },
      'drive-open': () => { setShowSourceModal(true); },
    });
    const cancel = () => { pressStartTime = 0; didHold = true; commands.execute('mic-stop'); };
    window.addEventListener('blur', cancel);
    window.addEventListener('pointercancel', cancel);
    const outsideUp = () => { if (pressStartTime) cancel(); };
    window.addEventListener('pointerup', outsideUp);
    onCleanup(() => {
      detach(); window.removeEventListener('blur', cancel); window.removeEventListener('pointercancel', cancel);
      window.removeEventListener('pointerup', outsideUp);
      commands.execute('mic-stop');
    });
  });

  return (
    <div
      inert={!props.visible}
      data-transport
      data-empty-transport={hasMedia() ? undefined : ''}
      class={`transport-position absolute bottom-0 inset-x-0 transition-all duration-300 z-30 ${
        props.visible ? "opacity-100 translate-y-0" : "opacity-0 translate-y-6 pointer-events-none"
      }`}
    >
      <div class="transport-surface cinema-panel bg-[#111215] border border-[#1E2026]" role="region" aria-label="Room and playback controls">
        {/* Seek Scrubber Timeline */}
        <Show when={hasMedia()}><div class="transport-timeline">
          <span class="text-[11px] font-mono text-[#A3A099] w-10 text-right">
            {formatTime(scrubTime() ?? currentTime())}
          </span>
          <div class="relative flex-1 flex items-center group">
            <input
              aria-label="Playback position"
              disabled={!canSeek()}
              title={canSeek()?'Seek video':'Select a local video before seeking'}
              style={{'--range-fill':canSeek()?percent(scrubTime()??currentTime(),duration()):'0%'}}
              type="range"
              min="0"
              max={duration() || 100}
              step="0.1"
              value={scrubTime() ?? currentTime()}
              onInput={handleScrub}
              onChange={commitScrub}
              onPointerCancel={() => setScrubTime(null)}
              class="range-input w-full"
            />
          </div>
          <span class="text-[11px] font-mono text-[#A3A099] w-10">
            {formatTime(duration())}
          </span>
          <RoomStatus/>
        </div></Show>

        {/* Action Controls Row */}
        <div class="transport-main">
          <RoomIdentity compact={!hasMedia()}/>
          {/* Left: Play/Pause, Skips, Volume */}
          <div class="transport-playback">
            <Show when={hasMedia()}>
            <button
              onClick={() => commands.execute('play-pause')}
              title={isPlaying() ? "Pause" : "Play"}
              class="p-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 font-bold shadow-md shadow-amber-500/20 transition-all transform active:scale-95 cursor-pointer"
            >
              <Show when={isPlaying()} fallback={<Play class="w-4 h-4 fill-stone-950" />}>
                <Pause class="w-4 h-4 fill-stone-950" />
              </Show>
            </button>

            <button
              onClick={() => commands.execute('seek--10')}
              title="Skip back 10s"
              class="p-2 rounded-xl text-[#A3A099] hover:text-[#F5F2EB] hover:bg-[#1E2026] transition-colors cursor-pointer"
            >
              <RotateCcw class="w-4 h-4" />
            </button>

            <button
              onClick={() => commands.execute('seek-10')}
              title="Skip forward 10s"
              class="p-2 rounded-xl text-[#A3A099] hover:text-[#F5F2EB] hover:bg-[#1E2026] transition-colors cursor-pointer"
            >
              <RotateCw class="w-4 h-4" />
            </button>
            </Show>

            {/* Push to Talk Intercom Button */}
            <button
              disabled={roomPolicy()!==null&&!canTalk()}
              aria-label={isMicMuted() ? "Talk" : "Mute microphone"}
              aria-description={roomPolicy()!==null&&!canTalk()?'Talk is disabled by the room admin.':undefined}
              onPointerDown={handleTalkDown}
              onPointerUp={handleTalkUp}
              onPointerLeave={() => { if (pressStartTime) { pressStartTime = 0; didHold = true; commands.execute('mic-stop'); } }}
              onPointerCancel={() => { pressStartTime = 0; didHold = true; commands.execute('mic-stop'); }}
              onLostPointerCapture={() => { if (pressStartTime) { pressStartTime = 0; didHold = true; commands.execute('mic-stop'); } }}
              onClick={handleTalkClick}
              title={
                isMicMuted()
                  ? "Hold to Talk (pauses video, shortcut: hold 'T') or click to toggle"
                  : "Release / click to Mute"
              }
              class={`px-3 py-1.5 rounded-xl transition-all cursor-pointer select-none flex items-center gap-1.5 text-xs font-medium border ${
                !isMicMuted()
                  ? "bg-amber-500/15 text-amber-300 border-amber-500/40 shadow-lg shadow-amber-500/20 active:scale-95"
                  : "bg-[#16171B] text-[#A3A099] hover:text-[#F5F2EB] hover:bg-[#1E2026] border-[#2B2D35]"
              }`}
            >
              <Show when={isMicMuted()} fallback={<Mic class="w-3.5 h-3.5 text-amber-400" />}>
                <MicOff class="w-3.5 h-3.5 text-[#6E6B65]" />
              </Show>
              <Show when={hasMedia()}><span>{isMicMuted() ? "Talk" : "Talking..."}</span></Show>
            </button>

            {/* Volume Scrubber */}
            <Show when={hasMedia()}><div class="transport-volume flex items-center gap-1">
              <button
                onClick={toggleMute}
                title={isMuted() ? "Unmute" : "Mute"}
                class="p-2 rounded-xl text-[#A3A099] hover:text-[#F5F2EB] hover:bg-[#1E2026] transition-colors cursor-pointer"
              >
                <Show when={!isMuted() && volume() > 0} fallback={<VolumeX class="w-4 h-4" />}>
                  <Volume2 class="w-4 h-4" />
                </Show>
              </button>
              <input
                aria-label="Video volume"
                type="range"
                min="0"
                max="1"
                step="0.05"
                value={isMuted() ? 0 : volume()}
                style={{'--range-fill':percent(isMuted()?0:volume(),1)}}
                onInput={handleVolumeChange}
                class="range-input w-16"
              />
            </div></Show>
          </div>

          <Show when={hasMedia()}><VoiceDock visible/></Show>

          {/* Right: Subtitle dropdown, Source picker, Fullscreen */}
          <div class="transport-tools">
            <Show when={hasMedia()}>
            {/* Subtitles dropdown button */}
            <div class="relative">
              <button
                onClick={() => {
                  commands.execute('subtitles');
                }}
                title="Subtitle Tracks"
                class={`p-2 rounded-xl transition-all cursor-pointer flex items-center gap-1 text-xs ${
                  selectedSubtitle()
                    ? "bg-amber-500/15 text-amber-300 border border-amber-500/30"
                    : "text-[#A3A099] hover:text-[#F5F2EB] hover:bg-[#1E2026]"
                }`}
              >
                <Subtitles class="w-4 h-4" />
                <span class="transport-tool-label hidden md:inline font-mono text-[10px]">
                  {selectedSubtitle() ? selectedSubtitle()?.codec.toUpperCase() : "Subs"}
                </span>
              </button>

            </div>

            {/* Audio Track Switcher (when available) */}
              <div class="relative">
                <button
                  onClick={() => {
                    commands.execute('audio');
                  }}
                  title="Audio Tracks"
                  class="p-2 rounded-xl text-[#A3A099] hover:text-[#F5F2EB] hover:bg-[#1E2026] transition-colors cursor-pointer flex items-center gap-1 text-xs"
                >
                  <Music class="w-4 h-4 text-emerald-400" />
                  <span class="transport-tool-label hidden md:inline font-mono text-[10px]">Audio</span>
                </button>
              </div>

            {/* Media Source Button */}
            <button
              onClick={() => {
                commands.execute('source');
              }}
              title={driveEnabled()?'Change Media Source (Local / GDrive)':'Change local video'}
              class="p-2 rounded-xl text-[#A3A099] hover:text-[#F5F2EB] hover:bg-[#1E2026] transition-colors cursor-pointer flex items-center gap-1 text-xs"
            >
              <Show when={mediaSource.source_mode === "gdrive"} fallback={<HardDrive class="w-4 h-4 text-amber-400" />}>
                <Cloud class="w-4 h-4 text-amber-400" />
              </Show>
              <span class="transport-tool-label hidden md:inline font-mono text-[10px] uppercase">
                {mediaSource.source_mode}
              </span>
            </button>
            </Show>

            <Show when={props.isChatOpen!==undefined}>
              <button
                onClick={() => commands.execute('chat-focus')}
                title={props.isChatOpen ? "Focus Chat" : "Open Chat"}
                aria-expanded={props.isChatOpen}
                aria-label={props.isChatOpen?'Focus chat':chatUnreadCount()?`Open chat, ${chatUnreadCount()} unread messages`:'Open chat'}
                class={`relative p-2 rounded-xl transition-colors cursor-pointer flex items-center gap-1 text-xs ${
                  props.isChatOpen
                    ? "bg-amber-500/20 text-amber-300 border border-amber-500/30"
                    : "text-[#A3A099] hover:text-[#F5F2EB] hover:bg-[#1E2026]"
                }`}
              >
                <MessageSquare class="w-4 h-4" />
                <Show when={hasMedia()}><span class="transport-tool-label hidden md:inline font-mono text-[10px]">Chat</span></Show>
                <Show when={!props.isChatOpen&&chatUnreadCount()>0}><span data-chat-unread aria-hidden="true" class="pending-approval-dot"/></Show>
              </button>
            </Show>

            <Show when={hasMedia()}><button type="button"
              onClick={toggleFullscreen}
              title="Fullscreen"
              aria-label="Toggle fullscreen"
              class="p-2 rounded-xl text-[#A3A099] hover:text-[#F5F2EB] hover:bg-[#1E2026] transition-colors cursor-pointer"
            >
              <Maximize class="w-4 h-4" />
            </button></Show>
          </div>
          <RoomActions compact={!hasMedia()}/>
        </div>
      </div>

      {/* Hidden file pickers */}
      <input
        ref={fileInputRef}
        type="file"
        accept="video/*,.mkv,.mp4,.webm"
        onChange={handleLocalFileSelect}
        class="hidden"
      />
      <input
        ref={subFileInputRef}
        type="file"
        // Android providers often lack subtitle MIME mappings. Keep SAF usable;
        // the bounded loader validates the selected extension and actual text.
        accept={nativePlatform() === 'android' ? '*/*' : '.ass,.ssa,.srt,.vtt'}
        onChange={handleSubFileSelect}
        class="hidden"
      />

      {/* Media Source Switcher Modal rendered via Portal to document.body */}
      <Show when={showSourceModal()}>
        <Portal>
          <div
            onClick={(e) => {
              if (e.target === e.currentTarget) setShowSourceModal(false);
            }}
            class="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/85"
          >
            <div class="w-full max-w-sm cinema-panel bg-[#16171B] p-6 rounded-2xl shadow-2xl border border-[#2B2D35] space-y-4 max-h-[90vh] overflow-y-auto animate-fade-in">
              <h3 class="text-xs font-bold text-[#F5F2EB] uppercase tracking-wider">
                Select Media Source
              </h3>

              <div class="space-y-3">
                <button
                  onClick={() => { setShowSourceModal(false); commands.execute('video-open'); }}
                  class="w-full py-3 px-4 rounded-xl bg-[#111215] hover:bg-[#1E2026] border border-[#2B2D35] text-[#F5F2EB] text-xs font-semibold flex items-center gap-3 transition-colors cursor-pointer"
                >
                  <HardDrive class="w-5 h-5 text-amber-400" />
                  <div class="text-left">
                    <p class="font-bold">Local File (.mkv / .mp4)</p>
                    <p class="text-[10px] text-[#A3A099]">Direct playback with a sampled file fingerprint</p>
                  </div>
                </button>

                <Show when={driveEnabled()}>
                <form onSubmit={handleGdriveSubmit} class="space-y-2 pt-2 border-t border-[#2B2D35]">
                  <label class="block text-xs font-semibold text-[#A3A099] flex items-center gap-1.5">
                    <Cloud class="w-4 h-4 text-amber-400" />
                    Google Drive Stream ID or URL
                  </label>
                  <input
                    type="text"
                    value={gdriveInput()}
                    onInput={(e) => setGdriveInput(e.currentTarget.value)}
                    placeholder="e.g. 1A2b3C4d... or drive.google.com/file/d/..."
                    class="w-full px-3 py-2 rounded-xl bg-[#111215] border border-[#2B2D35] text-xs text-[#F5F2EB] placeholder-[#6E6B65] focus:outline-none focus:border-amber-500"
                  />
                  <button
                    type="submit"
                    class="w-full py-2 px-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-semibold shadow-md shadow-amber-500/20 transition-colors cursor-pointer"
                  >
                    Stream via Zero-Copy Proxy
                  </button>
                </form>
                </Show>
              </div>

              <button
                onClick={() => setShowSourceModal(false)}
                class="w-full py-1.5 text-xs text-[#A3A099] hover:text-[#F5F2EB] transition-colors cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </Portal>
      </Show>
    </div>
  );
}
