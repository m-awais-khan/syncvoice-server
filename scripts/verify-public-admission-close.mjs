// Explicit public-proxy rejection gate. No secrets/media/microphones.
import WebSocket from '../frontend/node_modules/ws/wrapper.mjs';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {writeFileSync,mkdirSync} from 'node:fs';
const endpoint='https://syncvoice-server.onrender.com';
const room=`close-${randomUUID()}`;
const sockets=[];const report={at:new Date().toISOString(),endpoint,checks:[]};
const open=intent=>{const socket=new WebSocket(`${endpoint.replace(/^http/,'ws')}/ws/${room}?intent=${intent}`);sockets.push(socket);return socket;};
const wait=(socket,event)=>new Promise((yes,no)=>{const timer=setTimeout(()=>no(Error(`Timeout ${event}`)),30000);socket.once('error',no);socket.once(event,(...args)=>{clearTimeout(timer);yes(args);});});
const policy=(socket,peerId,allowed)=>new Promise((yes,no)=>{
 const timer=setTimeout(()=>{socket.off('message',onMessage);no(Error('Timeout independent permission updates'));},30000);
 const onMessage=data=>{const message=JSON.parse(String(data));if(message.type!=='ROOM_POLICY')return;const member=message.policy.members.find(p=>p.peer_id===peerId);if(member?.talk===allowed&&member?.chat===allowed){clearTimeout(timer);socket.off('message',onMessage);yes();}};socket.on('message',onMessage);
});
try{
 const owner=open('create');await wait(owner,'message');
 const started=performance.now(),duplicate=open('create');
 const [data]=await wait(duplicate,'message');const rejection=JSON.parse(String(data));
 report.rejection={type:rejection.type,message:rejection.message,elapsedMs:Math.round(performance.now()-started)};
 assert.equal(rejection.type,'ADMISSION_REJECTED');assert(rejection.message.includes('already running'));
 assert(report.rejection.elapsedMs<10000,'Rejection arrives before the client welcome deadline');
 report.checks.push('Public duplicate create delivers explicit terminal error before welcome deadline');
 const guest=open('join');const [welcomeData]=await wait(guest,'message');const welcome=JSON.parse(String(welcomeData));assert.equal(welcome.type,'ROOM_WELCOME');
 for(const allowed of [false,true]){
  const applied=policy(guest,welcome.peer_id,allowed);
  for(const kind of ['talk','chat'])owner.send(JSON.stringify({type:'ROOM_ADMIN',command:{action:'permissions',peer_id:welcome.peer_id,session_id:welcome.session_id,[kind]:allowed}}));
  await applied;
 }
 report.checks.push('Rapid independent Talk/chat revocation and restoration preserve both values');report.passed=true;
}catch(error){report.failure=String(error);process.exitCode=1;}
finally{for(const socket of sockets)socket.terminate();mkdirSync('test-artifacts/phase5b',{recursive:true});writeFileSync('test-artifacts/phase5b/public-admission-close.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));}
