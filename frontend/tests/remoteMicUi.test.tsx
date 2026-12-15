import {afterEach,describe,expect,it} from 'vitest';
import {cleanup,render} from '@solidjs/testing-library';
import {VoiceDock} from '../src/components/VoiceDock.tsx';
import {setPeers,setPeerReadiness,setRoomPolicy,setPeerSpeakingMap} from '../src/store/roomStore.ts';
afterEach(()=>{cleanup();setPeers([]);setPeerReadiness({});setRoomPolicy(null);setPeerSpeakingMap('friend',false);});
describe('remote microphone badge',()=>{
  it('shows a muted badge only for reported off state, preserving the open silent avatar and nickname',()=>{
    setPeers([{peer_id:'friend',session_id:'session',nickname:'Friend'}]);
    const view=render(()=><VoiceDock visible/>);const avatar=view.getByRole('img',{name:'Friend'});
    expect(avatar.getAttribute('data-mic-state')).toBe('unknown');expect(avatar.querySelector('svg')).toBeNull();
    setPeerReadiness('friend',{ready:false,fileHash:null,sequence:1,receivedAt:performance.now(),micMuted:true});
    expect(avatar.getAttribute('data-mic-state')).toBe('muted');expect(avatar.querySelector('svg')).not.toBeNull();
    expect(avatar.textContent).toContain('Microphone off');expect(avatar.title).toBe('Friend');
    setPeerReadiness('friend',{sequence:2,micMuted:false});
    expect(avatar.getAttribute('data-mic-state')).toBe('open');expect(avatar.querySelector('svg')).toBeNull();
    expect(avatar.textContent).toContain('Microphone on');expect(view.queryAllByRole('button')).toHaveLength(0);
  });
});
