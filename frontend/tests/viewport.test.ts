import {expect,it,vi} from 'vitest';
import {bindViewport} from '../src/core/viewport.ts';
it('resizes the app and portal overlays for a virtual keyboard and removes listeners',()=>{
 const viewport=Object.assign(new EventTarget(),{height:844});vi.stubGlobal('visualViewport',viewport);
 const root=document.createElement('div'),detach=bindViewport(root);
 expect(root.style.getPropertyValue('--viewport-height')).toBe('844px');
 viewport.height=430;viewport.dispatchEvent(new Event('resize'));expect(document.documentElement.style.getPropertyValue('--viewport-height')).toBe('430px');
 viewport.height=844;window.dispatchEvent(new CustomEvent('native-viewport',{detail:{height:410,top:24,bottom:0,left:0,right:0}}));
 expect(root.style.getPropertyValue('--viewport-height')).toBe('410px');expect(document.documentElement.style.getPropertyValue('--native-safe-top')).toBe('24px');
 detach();viewport.height=844;viewport.dispatchEvent(new Event('resize'));window.dispatchEvent(new CustomEvent('native-viewport',{detail:{height:400,top:24}}));expect(root.style.getPropertyValue('--viewport-height')).toBe('');expect(document.documentElement.style.getPropertyValue('--viewport-height')).toBe('');expect(document.documentElement.style.getPropertyValue('--native-safe-top')).toBe('');vi.unstubAllGlobals();
});
it('requests initial Android insets only after the viewport listener is ready',()=>{
 const viewport=Object.assign(new EventTarget(),{height:844});vi.stubGlobal('visualViewport',viewport);
 const postMessage=vi.fn(()=>{
  window.dispatchEvent(new CustomEvent('native-viewport',{detail:{height:844,top:24,bottom:24,left:0,right:0}}));
 });
 vi.stubGlobal('syncvoiceViewport',{postMessage});
 const root=document.createElement('div'),detach=bindViewport(root);
 expect(postMessage).toHaveBeenCalledExactlyOnceWith('ready');
 expect(document.documentElement.style.getPropertyValue('--native-safe-top')).toBe('24px');
 window.dispatchEvent(new CustomEvent('native-viewport',{detail:{height:430,top:24,bottom:0,left:0,right:0}}));
 expect(root.style.getPropertyValue('--viewport-height')).toBe('430px');
 expect(document.documentElement.style.getPropertyValue('--native-safe-top')).toBe('24px');
 detach();vi.unstubAllGlobals();
});
