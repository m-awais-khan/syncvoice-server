import type {ChatReference,ChatReaction} from '../types/protocol.ts';
export const chatEmoji=[
  ['👍','Thumbs up'],['❤️','Heart'],['😂','Laugh'],['😮','Surprised'],['😢','Sad'],['🙏','Thanks'],
  ['😀','Smile'],['😊','Happy'],['😍','Love'],['🥳','Celebrate'],['😎','Cool'],['🤔','Thinking'],
  ['👋','Wave'],['👏','Applause'],['🔥','Fire'],['🎉','Party'],['💯','Hundred'],['✅','Check'],
  ['👀','Eyes'],['🍿','Popcorn'],['🎬','Movie'],['✨','Sparkles'],['😴','Sleepy'],['😭','Crying'],
] as const;
export const quickReactions=chatEmoji.slice(0,4);
const record=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==='object'&&!Array.isArray(x);
const id=(x:unknown):x is string=>typeof x==='string'&&x.length>0&&x.length<=128;
export function validChatReference(x:unknown):x is ChatReference{return record(x)&&id(x.id)&&id(x.senderId);}
export function validChatReaction(x:unknown):x is ChatReaction {
  return record(x)&&validChatReference(x.target)&&(x.emoji===null||chatEmoji.some(([emoji])=>emoji===x.emoji))&&Number.isSafeInteger(x.sequence)&&(x.sequence as number)>0;
}
