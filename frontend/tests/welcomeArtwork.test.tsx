import {cleanup,fireEvent,render,screen} from '@solidjs/testing-library';
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {WelcomeArtwork} from '../src/components/WelcomeArtwork.tsx';

let preference:EventTarget&{matches:boolean};
beforeEach(()=>{
 vi.useFakeTimers();preference=Object.assign(new EventTarget(),{matches:false});
 vi.stubGlobal('Worker',undefined);
 vi.stubGlobal('matchMedia',()=>preference);
 Object.defineProperty(document,'hidden',{value:false,configurable:true});
});
afterEach(()=>{cleanup();vi.useRealTimers();vi.unstubAllGlobals();Object.defineProperty(document,'hidden',{value:false,configurable:true});});
const selected=()=>screen.getByRole('button',{pressed:true}).getAttribute('aria-label');
it('keeps rotating after manual scene selection and stops only on explicit Pause',()=>{
 render(()=><WelcomeArtwork/>);expect(selected()).toBe('Show Movie night');
 vi.advanceTimersByTime(8000);expect(selected()).toBe('Show Space adventure');
 fireEvent.click(screen.getByLabelText('Show Rooftop cinema'));vi.advanceTimersByTime(8000);expect(selected()).toBe('Show Movie night');
 fireEvent.click(screen.getByLabelText('Pause scene rotation'));vi.advanceTimersByTime(16000);expect(selected()).toBe('Show Movie night');
 fireEvent.click(screen.getByLabelText('Show Rooftop cinema'));vi.advanceTimersByTime(16000);expect(selected()).toBe('Show Rooftop cinema');
 fireEvent.click(screen.getByLabelText('Resume scene rotation'));vi.advanceTimersByTime(8000);expect(selected()).toBe('Show Movie night');
});
it('keeps its clock during document visibility changes and disposes it on unmount',()=>{
 const view=render(()=><WelcomeArtwork/>);Object.defineProperty(document,'hidden',{value:true,configurable:true});document.dispatchEvent(new Event('visibilitychange'));
 vi.advanceTimersByTime(8000);expect(selected()).toBe('Show Space adventure');
 expect(vi.getTimerCount()).toBe(1);view.unmount();expect(vi.getTimerCount()).toBe(0);
});
it('retains the Pause control and automatic scene changes when reduced motion is preferred',()=>{
 preference.matches=true;render(()=><WelcomeArtwork/>);expect(vi.getTimerCount()).toBe(1);
 expect(screen.getByLabelText('Pause scene rotation')).toBeTruthy();vi.advanceTimersByTime(8000);expect(selected()).toBe('Show Space adventure');
});
it('continues during pointer and keyboard interaction',()=>{
 render(()=><WelcomeArtwork/>);const region=screen.getByRole('region');
 fireEvent.mouseEnter(region);fireEvent.focusIn(screen.getByLabelText('Show Movie night'));vi.advanceTimersByTime(8000);expect(selected()).toBe('Show Space adventure');
});
it('honors explicit Resume while its button retains pointer hover and keyboard focus',()=>{
 render(()=><WelcomeArtwork/>);const region=screen.getByRole('region');
 fireEvent.mouseEnter(region);const pause=screen.getByLabelText('Pause scene rotation');pause.focus();
 fireEvent.click(pause);vi.advanceTimersByTime(16000);expect(selected()).toBe('Show Movie night');
 fireEvent.click(screen.getByLabelText('Resume scene rotation'));vi.advanceTimersByTime(8000);
 expect(selected()).toBe('Show Space adventure');
 // Fresh interaction no longer suspends the user's explicitly resumed loop.
 fireEvent.mouseLeave(region);fireEvent.mouseEnter(region);vi.advanceTimersByTime(16000);
 expect(selected()).toBe('Show Movie night');
});
