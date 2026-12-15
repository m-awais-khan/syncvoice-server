/** One idle deadline; playback and UI state stay with Solid's signals. */
export class ControlVisibility {
 private timer:ReturnType<typeof setTimeout>|null=null;
 private held=new Map<number, boolean>();
 constructor(private playing:()=>boolean,private blocked:()=>boolean,private show:(visible:boolean)=>void,private persistent=false){}
 private clearTimer():void {
  if(this.timer!==null)clearTimeout(this.timer);
  this.timer=null;
 }
 refresh=()=>{
  this.clearTimer();
  if(this.persistent||!this.playing()||this.blocked()||this.held.size)return;
  this.timer=setTimeout(()=>{this.timer=null;if(this.playing())this.hide();},3500);
 };
 reveal=()=>{this.show(true);this.refresh();};
 hide=()=>{
  if(this.persistent||this.blocked()||this.held.size)return;
  this.clearTimer();
  this.show(false);
 };
 hold=(id:number,reveal=true)=>{
  this.held.set(id,reveal);
  if(reveal)this.reveal();else this.refresh();
 };
 release=(id:number)=>{
  const reveal=this.held.get(id)!==false;
  this.held.delete(id);
  if(reveal)this.reveal();else this.refresh();
 };
 cancel=()=>{this.held.clear();this.reveal();};
 destroy=()=>{this.clearTimer();this.held.clear();};
}
