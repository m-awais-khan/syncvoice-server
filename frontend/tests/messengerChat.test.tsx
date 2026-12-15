import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {cleanup,fireEvent,render,screen} from '@solidjs/testing-library';
const actions=vi.hoisted(()=>({send:vi.fn(()=>true),react:vi.fn(()=>true)}));
vi.mock('../src/store/roomStore.ts',async original=>({...await original<object>(),sendChatMessage:actions.send,reactToChat:actions.react}));
import {ChatSidebar} from '../src/components/ChatSidebar.tsx';
import {setChatMessages,setLocalPeerId,setRoomPolicy,chatUnreadCount,setChatUnreadCount} from '../src/store/roomStore.ts';
import {commands,registerCommandUi} from '../src/core/appCommands.ts';
import * as nativeRuntime from '../src/core/nativeRuntime.ts';
let detach:(()=>void)|undefined,detachUi:(()=>void)|undefined;
beforeEach(()=>{setLocalPeerId('me');setRoomPolicy(null);setChatMessages([{id:'one',senderId:'friend',senderName:'Friend',text:'Ready? [01:05]',timestamp:0,createdAtWallClock:1},{id:'two',senderId:'me',senderName:'Me',text:'Yes!',timestamp:0,createdAtWallClock:2}]);});
afterEach(()=>{detach?.();detachUi?.();cleanup();setChatMessages([]);setChatUnreadCount(0);vi.clearAllMocks();vi.restoreAllMocks();});
describe('messenger room chat',()=>{
 it('bounds twenty different reactions to one badge plus overflow and exposes everyone in a scrollable list',async()=>{
  const emoji=['👍','❤️','😂','😮','😢','🙏','😀','😊','😍','🥳','😎','🤔','👋','👏','🔥','🎉','💯','✅','👀','🍿'];
  setChatMessages(0,'reactions',emoji.map((e,i)=>({senderId:i===19?'me':`peer-${i}`,sessionId:'s',senderName:`Guest ${i}`,emoji:e,sequence:1})));
  render(()=><ChatSidebar isOpen onClose={()=>{}}/>);await Promise.resolve();
  const badges=document.querySelectorAll('.chat-reactions button');expect(badges).toHaveLength(2);
  expect(badges[0].getAttribute('title')).toContain('Guest 0 👍');
  const more=screen.getByLabelText('View all 20 reactions');expect(more.textContent).toContain('19');expect(more.getAttribute('title')).toContain('You 🍿');
  fireEvent.click(more);await Promise.resolve();expect(document.querySelectorAll('.chat-reaction-details li')).toHaveLength(20);
  expect(document.activeElement).toBe(screen.getByLabelText('Close reactions'));
  fireEvent.click(screen.getByRole('button',{name:'Remove'}));expect(actions.react).toHaveBeenCalledWith(expect.objectContaining({id:'one'}),'🍿');
  fireEvent.keyDown(screen.getByLabelText('Close reactions'),{key:'Escape'});await Promise.resolve();expect(document.querySelector('.chat-reaction-details')).toBeNull();expect(document.activeElement).toBe(more);
  fireEvent.click(badges[0]);expect(actions.react).toHaveBeenLastCalledWith(expect.objectContaining({id:'one'}),'👍');
 });
 it('groups identical reactions, retains names after departure and keeps viewing available when chat is blocked',async()=>{
  setChatMessages(0,'reactions',[{senderId:'friend',sessionId:'s',senderName:'A long saved participant name',emoji:'👍',sequence:1},{senderId:'me',sessionId:'s',emoji:'👍',sequence:1}]);
  render(()=><ChatSidebar isOpen onClose={()=>{}}/>);await Promise.resolve();
  expect(document.querySelectorAll('.chat-reactions button')).toHaveLength(1);expect(screen.getByLabelText('👍 reaction, 2, including you').getAttribute('title')).toContain('A long saved participant name');
  setChatMessages(0,'reactions',r=>[...r!,{senderId:'other',sessionId:'s',emoji:'❤️',sequence:1}]);
  setRoomPolicy({revision:2,private:false,approval_required:false,admin_peer_id:'friend',members:[]});
  fireEvent.click(screen.getByLabelText('View all 3 reactions'));expect(screen.getByText('Former participant')).toBeTruthy();expect((screen.getByRole('button',{name:'Remove'}) as HTMLButtonElement).disabled).toBe(true);
  expect(screen.getByRole('img',{name:'Heart reaction'})).toBeTruthy();
  setChatMessages(0,'reactions',[]);await Promise.resolve();expect(document.querySelector('.chat-reaction-details')).toBeNull();expect(document.activeElement).toBe(screen.getByRole('dialog',{name:'Room chat'}));
 });
 it('returns Android jump focus to the chat pane without activating the soft-keyboard composer',async()=>{
  vi.spyOn(nativeRuntime,'nativePlatform').mockReturnValue('android');render(()=><ChatSidebar isOpen onClose={()=>{}}/>);await Promise.resolve();
  const stream=document.querySelector<HTMLElement>('.chat-stream')!;Object.defineProperties(stream,{scrollHeight:{value:1500},clientHeight:{value:400}});stream.scrollTop=0;fireEvent.scroll(stream);
  const jump=screen.getByLabelText('Go to latest messages');jump.focus();stream.scrollTop=1100;fireEvent.scroll(stream);await Promise.resolve();
  expect(document.activeElement).toBe(screen.getByRole('dialog',{name:'Room chat'}));
 });
 it('keeps older reading position, shows unread/latest actions and clears only after reaching latest',async()=>{
  render(()=><ChatSidebar isOpen onClose={()=>{}}/>);await Promise.resolve();
  const stream=document.querySelector<HTMLElement>('.chat-stream')!;Object.defineProperties(stream,{scrollHeight:{value:1500,configurable:true},clientHeight:{value:400}});
  stream.scrollTop=0;fireEvent.scroll(stream);expect(screen.getByLabelText('Go to latest messages')).toBeTruthy();
  setChatUnreadCount(2);setChatMessages(m=>[...m,{id:'three',senderId:'friend',senderName:'Friend',text:'New message',timestamp:0,createdAtWallClock:3}]);await Promise.resolve();
  expect(stream.scrollTop).toBe(0);expect(screen.getByText('2 new messages')).toBeTruthy();
  const scroll=vi.fn();stream.scrollTo=scroll;const jump=screen.getByLabelText('Go to latest, 2 new messages');jump.focus();fireEvent.click(jump);
  expect(scroll).toHaveBeenCalledWith({top:1500,behavior:'smooth'});expect(chatUnreadCount()).toBe(2);
  stream.scrollTop=1100;fireEvent.scroll(stream);expect(chatUnreadCount()).toBe(0);expect(screen.queryByLabelText('Go to latest messages')).toBeNull();await Promise.resolve();expect(document.activeElement).toBe(screen.getByLabelText('Chat message'));
 });
 it('opens one reaction picker only on click and dismisses on outside press, scroll, blur and double-click reply',()=>{
  render(()=><ChatSidebar isOpen onClose={()=>{}}/>);const one=screen.getByLabelText("Reply or react to Friend's message"),two=screen.getByLabelText("Reply or react to Me's message");
  fireEvent.mouseOver(screen.getByText('Yes!'));expect(document.querySelector('.chat-message-actions')).toBeNull();
  fireEvent.focus(one);expect(document.querySelector('.chat-message-actions')).toBeNull();
  fireEvent.click(one);expect(document.querySelectorAll('.chat-message-actions')).toHaveLength(1);expect(screen.getByLabelText('React Popcorn')).toBeTruthy();
  window.dispatchEvent(new Event('resize'));expect(document.querySelectorAll('.chat-message-actions')).toHaveLength(1);
  fireEvent.click(two);expect(document.querySelectorAll('.chat-message-actions')).toHaveLength(1);expect(screen.getByRole('group',{name:'Reactions and reply to Me'})).toBeTruthy();
  fireEvent.pointerDown(screen.getByLabelText('Chat message'));expect(document.querySelector('.chat-message-actions')).toBeNull();
  fireEvent.click(one);fireEvent.scroll(document.querySelector('.chat-stream')!);expect(document.querySelector('.chat-message-actions')).toBeNull();
  fireEvent.click(one);window.dispatchEvent(new Event('blur'));expect(document.querySelector('.chat-message-actions')).toBeNull();
  fireEvent.click(one);fireEvent.dblClick(screen.getByText('Ready?'));expect(document.querySelector('.chat-message-actions')).toBeNull();expect(screen.getByText('Replying to Friend')).toBeTruthy();
 });
 it('scrolls extra reactions horizontally and highlights/centers the replied original without opening reactions',()=>{
  vi.useFakeTimers();setChatMessages([{id:'one',senderId:'friend',senderName:'Friend',text:'Original',timestamp:0,createdAtWallClock:1},{id:'two',senderId:'me',senderName:'Me',text:'Reply',timestamp:0,createdAtWallClock:2,replyTo:{id:'one',senderId:'friend'}}]);
  render(()=><ChatSidebar isOpen onClose={()=>{}}/>);fireEvent.click(screen.getByLabelText("Reply or react to Friend's message"));
  const rail=screen.getByLabelText('Reaction emojis');Object.defineProperties(rail,{scrollWidth:{value:1200},clientWidth:{value:240}});fireEvent.wheel(rail,{deltaY:120});expect(rail.scrollLeft).toBe(120);
  const original=document.querySelector<HTMLElement>('[data-chat-id="one"]')!;const scroll=vi.fn();original.scrollIntoView=scroll;
  fireEvent.click(screen.getByLabelText('Show replied message'));expect(original.classList.contains('is-highlighted')).toBe(true);
  expect(scroll).toHaveBeenCalledWith({block:'center',behavior:'smooth'});expect(document.activeElement).toBe(original);expect(document.querySelector('.chat-message-actions')).toBeNull();
  vi.advanceTimersByTime(1600);expect(original.classList.contains('is-highlighted')).toBe(false);vi.useRealTimers();
 });
 it('aligns own and remote bubbles, quotes double-click replies and cancels the draft',()=>{
  const v=render(()=><ChatSidebar isOpen onClose={()=>{}}/>);
  expect(v.container.ownerDocument.querySelector('[data-chat-id="one"]')?.classList.contains('is-other')).toBe(true);
  expect(v.container.ownerDocument.querySelector('[data-chat-id="two"]')?.classList.contains('is-own')).toBe(true);
  fireEvent.dblClick(screen.getByText('Ready?'));expect(screen.getByText('Replying to Friend')).toBeTruthy();
  fireEvent.input(screen.getByLabelText('Chat message'),{target:{value:'Reply'}});fireEvent.submit(screen.getByLabelText('Chat message').closest('form')!);
  expect(actions.send).toHaveBeenCalledWith('Reply',{id:'one',senderId:'friend'});
  fireEvent.dblClick(screen.getByText('Yes!'));fireEvent.click(screen.getByLabelText('Cancel reply'));expect(screen.queryByText('Replying to Me')).toBeNull();
 });
 it('provides explicit touch/keyboard reactions and inserts emoji at the caret',async()=>{
  render(()=><ChatSidebar isOpen onClose={()=>{}}/>);
  fireEvent.click(screen.getByLabelText("Reply or react to Friend's message"));fireEvent.click(screen.getAllByLabelText('React Heart')[0]);
  expect(actions.react).toHaveBeenCalledWith({id:'one',senderId:'friend'},'❤️');
  const input=screen.getByLabelText('Chat message') as HTMLTextAreaElement;fireEvent.input(input,{target:{value:'Hi there'}});input.setSelectionRange(3,3);
  fireEvent.click(screen.getByLabelText('Emoji'));fireEvent.click(screen.getByLabelText('Insert Popcorn'));await Promise.resolve();
  expect(input.value).toBe('Hi 🍿there');expect(input.selectionStart).toBe(5);
 });
 it('keeps the emoji picker open for selection and dismisses it on chat or composer clicks',()=>{
  const close=vi.fn();render(()=><ChatSidebar isOpen onClose={close}/>);
  const trigger=screen.getByRole('button',{name:'Emoji'});
  const input=screen.getByRole('textbox',{name:'Chat message'});
  const picker=()=>screen.queryByRole('group',{name:'Choose emoji'});
  fireEvent.click(trigger);fireEvent.click(screen.getByRole('button',{name:'Insert Popcorn'}));
  expect(picker()).toBeTruthy();
  fireEvent.click(input);expect(picker()).toBeNull();expect(trigger.getAttribute('aria-expanded')).toBe('false');
  fireEvent.click(trigger);fireEvent.click(screen.getByText('Ready?'));
  expect(picker()).toBeNull();expect(close).not.toHaveBeenCalled();
  expect((input as HTMLTextAreaElement).value).toBe('🍿');
  expect(screen.getByText(/Enter to send/).closest('header')).toBeTruthy();
 });
 it('toggles with Ctrl+Shift+M inside the composer, preserves IME and closes with Escape',()=>{
  const close=vi.fn(),toggle=vi.fn();render(()=><ChatSidebar isOpen onClose={close}/>);
  detachUi=registerCommandUi({'chat-toggle':toggle});detach=commands.attach(window,()=>true,()=>false,()=>{});
  const input=screen.getByLabelText('Chat message');fireEvent.keyDown(input,{key:'M',ctrlKey:true,shiftKey:true});expect(toggle).toHaveBeenCalledOnce();
  fireEvent.input(input,{target:{value:'Draft'}});fireEvent.keyDown(input,{key:'Enter',isComposing:true});expect(actions.send).not.toHaveBeenCalled();
  fireEvent.keyDown(input,{key:'Enter',shiftKey:true});expect(actions.send).not.toHaveBeenCalled();
  fireEvent.keyDown(input,{key:'Escape'});expect(close).toHaveBeenCalledOnce();
 });
 it('renders unsafe-looking text literally and permission changes block interaction without losing draft',()=>{
  setChatMessages([{id:'html',senderId:'friend',senderName:'Friend',text:'<img src=x onerror=alert(1)>',timestamp:0,createdAtWallClock:1}]);
  render(()=><ChatSidebar isOpen onClose={()=>{}}/>);expect(screen.getByText('<img src=x onerror=alert(1)>')).toBeTruthy();expect(document.querySelector('.chat-bubble img')).toBeNull();
  const input=screen.getByLabelText('Chat message') as HTMLTextAreaElement;fireEvent.input(input,{target:{value:'Draft'}});
  setRoomPolicy({revision:2,private:false,approval_required:false,admin_peer_id:'friend',members:[]});fireEvent.submit(input.closest('form')!);
  expect(input.disabled).toBe(true);expect(input.value).toBe('Draft');expect(actions.send).not.toHaveBeenCalled();setRoomPolicy(null);
 });
});
