import { onMount, onCleanup, Show, createSignal, createEffect } from "solid-js";
import {
  bindVideoElement,
  currentFile,
  mediaSource,
  isBuffering,
  playbackState,
  playbackError,
  connectionStatus,
  reconnectRoomNow,
  updateNativeVideoSize,
} from "../store/roomStore.ts";
import { Film, Upload, Loader2 } from "lucide-solid";
import { commands, videoSize } from '../core/appCommands.ts';
import { nativePlatform, usesNativePlayback } from '../core/nativeRuntime.ts';

interface VideoStageProps {
  onStageClick?: () => void;
  onStageTap?: () => void;
}

export function VideoStage(props: VideoStageProps) {
  let videoRef: HTMLVideoElement | undefined;
  let fileInputRef: HTMLInputElement | undefined;

  const [isDragOver, setIsDragOver] = createSignal(false);
  const [doubleTapFeedback, setDoubleTapFeedback] = createSignal<string | null>(null);
  const [pictureTransform, setPictureTransform] = createSignal<string>();
  let detachVideo: (() => void) | undefined;
  let feedbackTimer: ReturnType<typeof setTimeout> | null = null;

  onMount(() => {
    if (videoRef) {
      detachVideo = bindVideoElement(videoRef);
    }
  });
  createEffect(() => {
    const mode = videoSize();
    currentFile();
    if (nativePlatform() === 'android' && usesNativePlayback()) updateNativeVideoSize(mode);
    const video = videoRef;
    if (!video || nativePlatform() !== 'android' || usesNativePlayback() || mode === 'fit') {
      setPictureTransform(undefined);
      return;
    }
    const resizePicture = () => {
      const {clientWidth, clientHeight, videoWidth, videoHeight} = video;
      if (!clientWidth || !clientHeight || !videoWidth || !videoHeight) {
        setPictureTransform(undefined);
        return;
      }
      const horizontal = clientWidth / videoWidth;
      const vertical = clientHeight / videoHeight;
      const fit = Math.min(horizontal, vertical);
      // Scale the fitted video and its subtitle canvas together.
      setPictureTransform(mode === 'fill'
        ? `scale(${Math.max(horizontal, vertical) / fit})`
        : `scale(${horizontal / fit}, ${vertical / fit})`);
    };
    const observer = new ResizeObserver(resizePicture);
    observer.observe(video);
    video.addEventListener('resize', resizePicture);
    resizePicture();
    onCleanup(() => {
      observer.disconnect();
      video.removeEventListener('resize', resizePicture);
    });
  });

  const handleFileChange = async (e: Event) => {
    const target = e.target as HTMLInputElement;
    if (target.files && target.files[0]) {
      commands.execute('video-load',target.files[0]);target.value='';
    }
  };

  const handleDrop = async (e: DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    if (e.dataTransfer?.files && e.dataTransfer.files[0]) {
      commands.execute('video-load',e.dataTransfer.files[0]);
    }
  };

  // Touch gesture handling: double tap left/right to seek ±10s
  let lastTapTime = 0;
  let singleTapTimer: ReturnType<typeof setTimeout> | null = null;
  onCleanup(() => {
    detachVideo?.();
    if (feedbackTimer !== null) clearTimeout(feedbackTimer);
    if (singleTapTimer !== null) clearTimeout(singleTapTimer);
  });

  const handleStageClick = (e: MouseEvent) => {
    const file = currentFile();
    const singleTap = props.onStageTap;
    if (singleTap && file) {
      if (singleTapTimer === null) {
        singleTapTimer = setTimeout(() => {
          singleTapTimer = null;
          if (currentFile() === file) singleTap();
        }, 300);
        return;
      }
      clearTimeout(singleTapTimer);
      singleTapTimer = null;
    } else {
      props.onStageClick?.();
      const now = Date.now();
      const isDoubleTap = now - lastTapTime < 300;
      lastTapTime = now;
      if (!isDoubleTap) return;
    }
    const target = e.currentTarget as HTMLElement;
    const rect = target.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const isLeftHalf = clickX < rect.width * 0.35;
    const isRightHalf = clickX > rect.width * 0.65;

    if (isLeftHalf) {
      commands.execute('seek--10');
      showFeedback("-10s");
    } else if (isRightHalf) {
      commands.execute('seek-10');
      showFeedback("+10s");
    } else {
      commands.execute('play-pause');
    }
  };

  const showFeedback = (text: string) => {
    setDoubleTapFeedback(text);
    if (feedbackTimer !== null) clearTimeout(feedbackTimer);
    feedbackTimer = setTimeout(() => setDoubleTapFeedback(null), 800);
  };

  return (
    <div
      onClick={handleStageClick}
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragOver(true);
      }}
      onDragLeave={() => setIsDragOver(false)}
      onDrop={handleDrop}
      data-media-loaded={currentFile() ? '' : undefined}
      class="video-viewport relative w-full h-full flex items-center justify-center bg-[#07080c] overflow-hidden select-none"
    >
      {/* Hidden file input */}
      <input
        ref={fileInputRef}
        type="file"
        accept="video/*,.mkv,.mp4,.webm,.avi"
        onChange={handleFileChange}
        class="hidden"
      />

      {/* Main Video Element */}
      <div class="relative w-full h-full pointer-events-none" data-video-picture style={{transform: pictureTransform()}}>
        <video ref={videoRef} class="w-full h-full object-contain" playsinline preload="auto"/>
      </div>

      <Show when={playbackError() || connectionStatus() === "RECONNECTING"}>
        <div role="status" class="absolute top-4 left-4 right-4 mx-auto flex max-w-lg flex-col gap-3 rounded-xl border border-amber-500/30 bg-[#111215] px-4 py-3 text-sm text-amber-200 z-40 sm:flex-row sm:items-center sm:justify-between">
          <span>{connectionStatus() === "RECONNECTING" ? "Connection lost. Playback is paused while the room reconnects." : playbackError()}</span>
          <Show when={connectionStatus()==="RECONNECTING"}>
            <button type="button" onClick={(event)=>{event.stopPropagation();reconnectRoomNow();}} class="min-h-12 shrink-0 rounded-lg border border-amber-400/50 bg-amber-400/10 px-4 font-semibold text-amber-200 hover:bg-amber-400/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-300">Reconnect now</button>
          </Show>
        </div>
      </Show>

      {/* Empty State / Dropzone when no media is active */}
      <Show when={!currentFile() && !mediaSource.gdrive_file_id}>
        <div
          class={`absolute inset-0 flex flex-col items-center justify-center p-6 text-center transition-all ${
            isDragOver()
              ? "bg-amber-950/30 border-2 border-dashed border-amber-400"
              : "bg-[#08080A]"
          }`}
        >
          <div class="w-16 h-16 rounded-2xl bg-[#111215] border border-[#23252C] flex items-center justify-center mb-4 text-amber-400 shadow-xl shadow-black/80">
            <Film class="w-8 h-8" />
          </div>
          <h2 class="text-xl font-bold text-[#F5F2EB] mb-1 tracking-tight">No Media Loaded</h2>
          <p class="text-xs text-[#A3A099] max-w-sm mb-6">
            Choose this device’s copy of the same video.
            Joining a room synchronizes playback; it does not transfer local files.
          </p>
          <button
            onClick={(e) => {
              e.stopPropagation();
              commands.execute('video-open');
            }}
            class="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-semibold shadow-md shadow-amber-950/40 flex items-center gap-2 transition-all transform active:scale-95 cursor-pointer"
          >
            <Upload class="w-4 h-4 text-stone-950" />
            <span>Select Local Video</span>
          </button>
        </div>
      </Show>

      {/* Buffering & Lockstep ACK Gate HUD */}
      <Show when={isBuffering() || playbackState() === "WAITING_FOR_PEERS_ACK"}>
        <div class="absolute inset-0 flex items-center justify-center pointer-events-none z-20 animate-fade-in">
          <div class="cinema-panel bg-[#111215] px-5 py-3 rounded-2xl flex items-center gap-3 shadow-2xl border border-[#2B2D35]">
            <Loader2 class="w-5 h-5 text-amber-400 animate-spin" />
            <div class="text-left">
              <p class="text-xs font-semibold text-[#F5F2EB] tracking-wide">
                {playbackState() === "WAITING_FOR_PEERS_ACK"
                  ? "Synchronizing Buffers..."
                  : "Buffering Stream..."}
              </p>
              <p class="text-[10px] text-[#A3A099] font-mono">
                {playbackState() === "WAITING_FOR_PEERS_ACK"
                  ? "Waiting for all peers to ACK target frame"
                  : "Loading video segment"}
              </p>
            </div>
          </div>
        </div>
      </Show>

      {/* Double Tap Seek Feedback Pill */}
      <Show when={doubleTapFeedback()}>
        <div class="absolute inset-0 flex items-center justify-center pointer-events-none z-30 animate-ping-once">
          <div class="px-6 py-3 rounded-full bg-[#111215] border border-[#2B2D35] text-amber-400 font-mono text-lg font-bold shadow-2xl">
            {doubleTapFeedback()}
          </div>
        </div>
      </Show>
    </div>
  );
}
