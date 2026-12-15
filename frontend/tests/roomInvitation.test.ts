import {describe,it,expect} from 'vitest';
import {parseRoomInvitation} from '../src/core/roomInvitation.ts';
describe('room invitation capability',()=>{
 it('imports a room and guest capability from the fragment',()=>{
  const invite='a'.repeat(64);expect(parseRoomInvitation(`syncvoice://join/FRIENDS#invite=${invite}`)).toEqual({room:'FRIENDS',invite});
 });
 it('rejects other URLs, query credentials and malformed capabilities',()=>{
  for(const value of ['https://example.com/FRIENDS','syncvoice://join/FRIENDS?invite=secret','syncvoice://join/FRIENDS#invite=short','syncvoice://join/a%2Fb#invite='+ 'a'.repeat(64)])expect(()=>parseRoomInvitation(value)).toThrow();
 });
});
