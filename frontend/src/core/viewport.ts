/** Virtual keyboard resizing without changing native playback geometry. */
export function bindViewport(root:HTMLElement):()=>void {
 const viewport=window.visualViewport;
 const targets=new Set([root,document.documentElement]);
 let nativeHeight:number|undefined;
 const update=()=>{for(const target of targets)target.style.setProperty('--viewport-height',`${Math.min(viewport?.height??window.innerHeight,nativeHeight??Infinity)}px`);};
 const native=(event:Event)=>{
  const detail=(event as CustomEvent).detail;
  if(!detail||!Number.isFinite(detail.height)||detail.height<=0||detail.height>10000)return;
  nativeHeight=detail.height;
  for(const side of ['top','bottom','left','right'])if(Number.isFinite(detail[side])&&detail[side]>=0)document.documentElement.style.setProperty(`--native-safe-${side}`,`${detail[side]}px`);
  update();
 };
 update();viewport?.addEventListener('resize',update);window.addEventListener('resize',update);
 window.addEventListener('native-viewport',native);
 // Insets can first arrive before Solid has mounted. Request them again after
 // the listeners exist, so opening the IME does not introduce the safe top late.
 const bridge=(window as Window & {syncvoiceViewport?:{postMessage(message:string):void}}).syncvoiceViewport;
 bridge?.postMessage('ready');
 return ()=>{viewport?.removeEventListener('resize',update);window.removeEventListener('resize',update);window.removeEventListener('native-viewport',native);for(const target of targets)target.style.removeProperty('--viewport-height');for(const side of ['top','bottom','left','right'])document.documentElement.style.removeProperty(`--native-safe-${side}`);};
}
