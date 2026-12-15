import { afterEach,beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render } from "@solidjs/testing-library";

const seek = vi.hoisted(() => vi.fn());
vi.mock("../src/store/roomStore.ts", async (importOriginal) => ({
  ...await importOriginal<object>(), seek, wantsPlayback: () => true,
}));
import { ControlBar } from "../src/components/ControlBar.tsx";
import {setCurrentFile,setDuration,setCurrentTime,setPlaybackError} from '../src/store/roomStore.ts';
import {setVideoVolume,setVideoMuted} from '../src/core/appCommands.ts';

beforeEach(()=>{setCurrentFile({name:'episode.mkv',size:100});setDuration(100);setCurrentTime(0);setPlaybackError(null);setVideoVolume(1);setVideoMuted(false);});
afterEach(() => { cleanup(); seek.mockClear();setCurrentFile(null);setDuration(0);setCurrentTime(0);setPlaybackError(null); });
describe("seek scrub interaction", () => {
  it("previews a drag locally and emits one seek with the original playback intent", () => {
    const view = render(() => <ControlBar visible />);
    const slider = view.getAllByRole("slider")[0];
    fireEvent.input(slider, { target: { value: "10" } });
    fireEvent.input(slider, { target: { value: "20" } });
    fireEvent.input(slider, { target: { value: "30" } });
    expect(seek).not.toHaveBeenCalled();
    fireEvent.change(slider, { target: { value: "30" } });
    expect(seek).toHaveBeenCalledExactlyOnceWith(30, true);
  });
  it("does not send a seek when the gesture is cancelled", () => {
    const view = render(() => <ControlBar visible />);
    const slider = view.getAllByRole("slider")[0];
    fireEvent.input(slider, { target: { value: "20" } });
    fireEvent.pointerCancel(slider); fireEvent.change(slider);
    expect(seek).not.toHaveBeenCalled();
  });
  it('shows the seek bar only after media selection and disables it until duration is known',()=>{
    setCurrentFile(null);setDuration(0);const view=render(()=><ControlBar visible/>);
    expect(view.queryByLabelText('Playback position')).toBeNull();
    setCurrentFile({name:'loading.mkv',size:100});
    const slider=view.getByLabelText('Playback position') as HTMLInputElement;
    expect(slider.disabled).toBe(true);expect(slider.style.getPropertyValue('--range-fill')).toBe('0%');
    fireEvent.input(slider,{target:{value:'30'}});fireEvent.change(slider);
    expect(seek).not.toHaveBeenCalled();
    setDuration(100);expect(slider.disabled).toBe(false);
  });
  it('paints played/previewed and volume values including mute and bounded endpoints',()=>{
    const view=render(()=><ControlBar visible/>);const seekBar=view.getByLabelText('Playback position') as HTMLInputElement;
    const volume=view.getByLabelText('Video volume') as HTMLInputElement;
    setCurrentTime(25);expect(seekBar.style.getPropertyValue('--range-fill')).toBe('25%');
    fireEvent.input(seekBar,{target:{value:'60'}});expect(seekBar.style.getPropertyValue('--range-fill')).toBe('60%');
    fireEvent.pointerCancel(seekBar);expect(seekBar.style.getPropertyValue('--range-fill')).toBe('25%');
    setCurrentTime(150);expect(seekBar.style.getPropertyValue('--range-fill')).toBe('100%');
    setVideoVolume(.35);expect(volume.style.getPropertyValue('--range-fill')).toBe('35%');
    setVideoMuted(true);expect(volume.style.getPropertyValue('--range-fill')).toBe('0%');
  });
  it('drops an unfinished drag if media is removed or fails before commit',()=>{
    const view=render(()=><ControlBar visible/>);const slider=view.getByLabelText('Playback position') as HTMLInputElement;
    fireEvent.input(slider,{target:{value:'30'}});setCurrentFile(null);fireEvent.change(slider);
    expect(view.queryByLabelText('Playback position')).toBeNull();expect(seek).not.toHaveBeenCalled();
    setCurrentFile({name:'next.mkv',size:100});const nextSlider=view.getByLabelText('Playback position') as HTMLInputElement;
    fireEvent.input(nextSlider,{target:{value:'40'}});setPlaybackError('failed');fireEvent.change(nextSlider);
    expect(nextSlider.disabled).toBe(true);expect(seek).not.toHaveBeenCalled();
  });
});
