import { createSignal } from 'solid-js';
import * as room from '../store/roomStore.ts';
import { toggleNativeFullscreen, exitNativeFullscreen, nativePlatform } from './nativeRuntime.ts';
import { CommandRegistry, type Command } from './commandRegistry.ts';
import {cancelRoomExit, exitBusy, requestRoomExit} from './roomExit.ts';

export type PanelKind = 'commands' | 'settings' | 'shortcuts' | 'roster' | 'context' | 'source' | 'subtitles' | 'audio' | 'leave' | 'video-size';
export type VideoSize = 'fit' | 'fill' | 'stretch';
export interface Panel { kind: PanelKind; x?: number; y?: number; anchor?: 'dock'; editTarget?: HTMLInputElement | HTMLTextAreaElement }
export const [commandPanel, updateCommandPanel] = createSignal<Panel | null>(null);
let returnFocus: HTMLElement | null = null;
export const commandReturnFocus = () => returnFocus;
export function setCommandPanel(panel:Panel|null): void {
  if(panel&&!commandPanel())returnFocus=document.activeElement as HTMLElement|null;
  updateCommandPanel(panel);
}
export function dismissCommandPanel(): void {
  if (commandPanel()?.kind === 'leave') {
    if (exitBusy()) return;
    cancelRoomExit();
  }
  setCommandPanel(null);
}
export const [commandNotice, setCommandNotice] = createSignal('');
export const [bindingVersion, setBindingVersion] = createSignal(0);
export const [videoVolume, setVideoVolume] = createSignal(1);
export const [videoMuted, setVideoMuted] = createSignal(false);
const [videoSize, updateVideoSize] = createSignal<VideoSize>('fit');
export { videoSize };
export function setVideoSize(size: VideoSize): void {
  updateVideoSize(size);
  savePreferences();
}
let previousSubtitleId: string | null = null;
const ui = new Map<string, (value?: unknown) => void | Promise<void>>();
export function registerCommandUi(actions: Record<string, (value?: unknown) => void | Promise<void>>): () => void {
  for (const [name, fn] of Object.entries(actions)) ui.set(name, fn);
  return () => { for (const [name, fn] of Object.entries(actions)) if (ui.get(name) === fn) ui.delete(name); };
}
const invokeUi = (name: string) => { const action = ui.get(name); if (action) return action(); };
let roomCopyAttempt=0;
async function copyRoomCode():Promise<void>{
  const attempt=++roomCopyAttempt,code=room.currentRoomId(),peer=room.localPeerId(),success=ui.get('room-copy-success');
  invokeUi('room-copy-start');
  try{await navigator.clipboard.writeText(code);}
  catch(error){if(attempt===roomCopyAttempt&&ui.get('room-copy-success')===success)throw error;return;}
  if(attempt!==roomCopyAttempt||ui.get('room-copy-success')!==success||room.currentRoomId()!==code||room.localPeerId()!==peer||room.connectionStatus()!=='CONNECTED')return;
  await success?.();
}
const connected = () => room.connectionStatus() === 'CONNECTED';
const playable = () => connected() && room.duration() > 0;
export function openPanel(kind: PanelKind, anchor?: Panel['anchor']): void { room.stopTalking(); setCommandPanel({kind,anchor}); }
export function seekCommand(time: number, resume?: boolean): void { commands.execute('seek-to', {time, resume}); }
export function setVolumeCommand(value: number): void { commands.execute('volume-set', value); }
function setVolume(value: number): void {
  if (!Number.isFinite(value)) return;
  const volume = Math.max(0, Math.min(1, value)); setVideoVolume(volume); setVideoMuted(false); room.audioMixer.setMasterVideoVolume(volume);
  savePreferences();
}
function muteVideo(): void {
  const muted = !(videoMuted() || videoVolume()===0); setVideoMuted(muted);
  room.audioMixer.setMasterVideoVolume(muted ? 0 : videoVolume() || 1);
  if (!muted && !videoVolume()) setVideoVolume(1);
  savePreferences();
}
function subtitleToggle(): Promise<void> {
  const selected = room.selectedSubtitle();
  if (selected) { previousSubtitleId = selected.id; return room.applySubtitleTrack(null); }
  const track = room.availableSubtitles.find(t => t.id === previousSubtitleId) ?? room.availableSubtitles.find(t => t.id.startsWith('native:') || t.content);
  return room.applySubtitleTrack(track ?? null);
}
function definitions(): Command[] {
  const panel = (id: string, label: string, kind: PanelKind, keys: string[] = []): Command => ({id, label, keys, run: () => openPanel(kind)});
  return [
    {id:'play-pause',label:'Play / pause',keys:['Space','k'],enabled:playable,run:room.togglePlayPause},
    ...(nativePlatform()==='android'?[panel('video-size','Video size','video-size')]:[]),
    ...[-5,5,-10,10].map((seconds, i) => ({id:`seek-${seconds}`,label:`Seek ${seconds < 0 ? 'back' : 'forward'} ${Math.abs(seconds)} seconds`,keys:[['Left','Right','j','l'][i]],enabled:playable,repeatMs:250,run:() => room.seek(Math.max(0, Math.min(room.duration(), room.currentTime()+seconds)))})),
    ...Array.from({length:10},(_,digit) => ({id:`jump-${digit}`,label:`Jump to ${digit*10}%`,keys:[String(digit)],enabled:playable,run:()=>room.seek(room.duration()*digit/10)})),
    {id:'seek-to',label:'Seek to position',run:value=>{const v=value as {time?:number;resume?:boolean}|undefined;if(typeof v?.time==='number')room.seek(Math.max(0,Math.min(room.duration()||Infinity,v.time)),v.resume);else openPanel('settings');}},
    {id:'volume-set',label:'Set video volume',run:value=>{if(typeof value==='number')setVolume(value);else openPanel('settings');}},
    ...[-1,1].map(direction=>({id:direction<0?'volume-down':'volume-up',label:direction<0?'Volume down':'Volume up',keys:[direction<0?'Down':'Up'],repeatMs:100,run:()=>setVolume(videoVolume()+direction*0.05)})),
    {id:'video-mute',label:'Mute / unmute video',keys:['m'],run:muteVideo},
    {id:'talk-hold',label:'Push to talk (hold)',keys:['t'],run:room.startTalking,release:room.stopTalking},
    {id:'mic-toggle',label:'Toggle microphone',keys:['Shift+m'],run:room.toggleMicMute},
    {id:'mic-stop',label:'Stop talking',run:room.stopTalking},
    {id:'fullscreen',label:'Toggle fullscreen',keys:['f'],run:toggleNativeFullscreen},
    {id:'exit-fullscreen',label:'Exit fullscreen',run:exitNativeFullscreen},
    {id:'subtitles-toggle',label:'Toggle subtitles',keys:['c'],run:subtitleToggle},
    {id:'subtitles-cycle',label:'Next subtitle track',keys:['v'],run:()=>{const tracks=room.availableSubtitles.filter(t=>t.id.startsWith('native:')||t.content);const index=tracks.findIndex(t=>t.id===room.selectedSubtitle()?.id);return room.applySubtitleTrack(tracks[index+1]??null);}},
    {id:'audio-cycle',label:'Next audio track',keys:['b'],run:()=>{const tracks=room.availableAudioTracks;const index=tracks.findIndex(t=>t.id===room.selectedAudioTrackId());if(tracks.length)room.selectAudioTrack(tracks[(index+1)%tracks.length].id);}},
    ...[-1,1].map(direction=>({id:`subtitle-delay-${direction}`,label:`Subtitle delay ${direction<0?'−': '+'}0.1 seconds`,keys:[direction<0?'[':']'],repeatMs:100,run:()=>room.updateSubtitleDelay(Math.round((room.subtitleDelay()+direction*0.1)*10)/10)})),
    {id:'subtitle-delay-set',label:'Set subtitle delay',run:value=>{if(typeof value==='number')room.updateSubtitleDelay(value);else openPanel('settings');}},
    {id:'video-open',label:'Open local video',keys:['Ctrl+o'],run:()=>invokeUi('video-open')},
    {id:'video-load',label:'Load selected video',run:value=>{if(value instanceof File)return room.loadLocalFile(value);return invokeUi('video-open');}},
    {id:'subtitle-open',label:'Open external ASS / SRT / VTT',keys:['Ctrl+Shift+o'],run:()=>invokeUi('subtitle-open')},
    {id:'subtitle-load',label:'Load selected subtitle',run:value=>{if(value instanceof File)return room.addExternalSubtitle(value);return invokeUi('subtitle-open');}},
    // Drive remains discoverable only on explicitly enabled development brokers.
    ...(room.driveEnabled()?[{id:'drive-open',label:'Open Drive source',keys:['Ctrl+g'],run:()=>invokeUi('drive-open')}]:[]),
    {id:'chat-focus',label:'Open / focus chat',keys:['Enter'],run:()=>invokeUi('chat-focus')},
    {id:'chat-toggle',label:'Show / hide chat',keys:['Ctrl+Shift+m'],allowInChat:true,run:()=>invokeUi('chat-toggle')},
    {id:'chat-close',label:'Close chat',run:()=>invokeUi('chat-close')},
    {id:'chat-send',label:'Send chat message',keys:['Enter'],scope:'chat',run:()=>invokeUi('chat-send')},
    {id:'chat-timestamp',label:'Insert playback timestamp in chat',keys:['Ctrl+Enter'],scope:'chat',run:()=>invokeUi('chat-timestamp')},
    {id:'room-copy',label:'Copy room code',keys:['Ctrl+Shift+c'],run:copyRoomCode},
    {id:'room-leave',label:'Leave room',run:()=>{if(requestRoomExit('leave'))openPanel('leave');}},
    {id:'duck-toggle',label:'Toggle automatic video ducking',run:()=>{room.updateAutoDuck(!room.autoDuckEnabled());savePreferences();}},
    {id:'duck-ratio',label:'Set ducked video volume',run:value=>{if(typeof value==='number'&&Number.isFinite(value)){room.updateDuckedRatio(Math.max(0.1,Math.min(1,value)));savePreferences();}else openPanel('settings');}},
    panel('commands','Search commands','commands',['Ctrl+k']), panel('settings','Settings and keybindings','settings',['Ctrl+,']),
    panel('shortcuts','Shortcut reference','shortcuts',['?']), panel('roster','Participants and connection details','roster'),
    {id:'player-menu',label:'Player menu',run:()=>openPanel('context','dock')},
    panel('source','Select media source','source'), panel('subtitles','Subtitle tracks','subtitles'), panel('audio','Audio tracks','audio'),
    {id:'subtitle-off',label:'Subtitles off / disabled',run:()=>room.applySubtitleTrack(null)},
    ...room.availableSubtitles.map(track=>({id:`subtitle:${track.id}`,label:`Subtitle: ${track.name}`,enabled:()=>track.id.startsWith('native:')||!!track.content,run:()=>room.applySubtitleTrack(track)})),
    ...room.availableAudioTracks.map(track=>({id:`audio:${track.id}`,label:`Audio: ${track.label} [${track.language}]`,run:()=>room.selectAudioTrack(track.id)})),
  ];
}
let storage: Storage | undefined;
try { storage = localStorage; } catch { /* Private/denied storage: session settings. */ }
function savePreferences(): void {
  try {storage?.setItem('syncvoice.controls.v1',JSON.stringify({volume:videoVolume(),muted:videoMuted(),duck:room.autoDuckEnabled(),ratio:room.duckedRatio(),videoSize:videoSize()}));}
  catch {setCommandNotice('Settings applied for this session; saving on this device was unavailable.');}
}
try {
  const raw=storage?.getItem('syncvoice.controls.v1');
  if(raw&&raw.length<1024){
    const saved=JSON.parse(raw);
    if(typeof saved.volume==='number'&&Number.isFinite(saved.volume)&&saved.volume>=0&&saved.volume<=1)setVideoVolume(saved.volume);
    if(typeof saved.muted==='boolean')setVideoMuted(saved.muted);
    if(typeof saved.duck==='boolean')room.updateAutoDuck(saved.duck);
    if(typeof saved.ratio==='number'&&Number.isFinite(saved.ratio)&&saved.ratio>=0.1&&saved.ratio<=1)room.updateDuckedRatio(saved.ratio);
    if(saved.videoSize==='fit'||saved.videoSize==='fill'||saved.videoSize==='stretch')updateVideoSize(saved.videoSize);
  }
}catch { /* Invalid preferences fall back to defaults. */ }
room.audioMixer.setMasterVideoVolume(videoMuted()?0:videoVolume());
export const commands = new CommandRegistry(definitions, storage, setCommandNotice);
