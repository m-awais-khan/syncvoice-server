// Phase3 gate: owned sentinels stand in for unrelated projects. Never stop a
// pre-existing listener. Exercise the real launcher, Vite proxy and broker.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { networkInterfaces } from 'node:os';
import { mkdirSync, writeFileSync } from 'node:fs';
import { once } from 'node:events';
import { launch, identity } from './start.mjs';
const report={startedAt:new Date().toISOString(),scope:'local occupied-port/runtime gate; LAN interface reachability is not phone/NAT proof',occupied:[],cycles:[]};
const sentinels=[],sessions=[],sockets=[];
const delay=ms=>new Promise(r=>setTimeout(r,ms));
async function connect(url){
  const socket=new WebSocket(url);sockets.push(socket);
  const welcome=new Promise((yes,no)=>{const t=setTimeout(()=>no(Error('Room welcome timeout')),5000);socket.addEventListener('message',event=>{const message=JSON.parse(event.data);if(message.type==='ROOM_WELCOME'){clearTimeout(t);yes(message);}},{once:true});socket.addEventListener('error',()=>{clearTimeout(t);no(Error('Room socket failed'));},{once:true});});
  return {socket,welcome:await welcome};
}
try{
  for(const port of [5173,4000,1420,38471]){
    const server=createServer((_req,res)=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify({service:'unrelated-owned-test'}));});
    try{await new Promise((yes,no)=>{server.once('error',no);server.listen(port,'127.0.0.1',yes);});sentinels.push(server);report.occupied.push({port,owner:'owned unrelated-service sentinel'});}
    catch(error){if(error.code!=='EADDRINUSE')throw error;report.occupied.push({port,owner:'pre-existing listener; left untouched'});}
  }
  for(let cycle=0;cycle<2;cycle++){
    const session=await launch({target:'web',brokerPort:38471,frontendPort:1420,quiet:true});sessions.push(session);
    assert.notEqual(new URL(session.devUrl).port,'1420');assert.notEqual(new URL(session.endpoint.httpUrl).port,'38471');
    const direct=await identity(session.endpoint.httpUrl,session.endpoint.instanceId),proxy=await identity(session.devUrl,session.endpoint.instanceId);
    assert.equal(direct.instanceId,proxy.instanceId);
    await assert.rejects(identity(session.endpoint.httpUrl,'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'));
    const first=await connect(session.endpoint.httpUrl.replace(/^http/,'ws')+'/ws/runtime-gate?nickname=direct');
    const second=await connect(session.devUrl.replace(/^http/,'ws')+'/ws/runtime-gate?nickname=proxy');
    assert.equal(second.welcome.peers.length,1);assert.equal(second.welcome.peers[0].peer_id,first.welcome.peer_id);
    let remote;
    if(cycle===0){
      remote=await launch({target:'web',mode:'remote',broker:session.endpoint.httpUrl,frontendPort:1420,quiet:true});sessions.push(remote);
      assert.equal((await identity(remote.devUrl)).instanceId,session.endpoint.instanceId);
      await remote.stop();await identity(session.endpoint.httpUrl,session.endpoint.instanceId);
      report.remote={sameBroker:true,clientShutdownPreservesHost:true};
    }
    const closed=Promise.all([first,second].map(({socket})=>socket.readyState===WebSocket.CLOSED?Promise.resolve():once(socket,'close')));
    const started=Date.now();await session.stop();await Promise.race([closed,delay(4000).then(()=>{throw Error('Upgraded sockets survived shutdown');})]);
    await assert.rejects(identity(session.endpoint.httpUrl));
    report.cycles.push({cycle,devUrl:session.devUrl,endpoint:session.endpoint,proxyIdentityMatches:true,webSocketProxyJoinedSameRoom:true,shutdownMs:Date.now()-started});
  }
  const wrong=sentinels.find(s=>s.address().port===4000);
  if(wrong){await assert.rejects(launch({target:'web',mode:'remote',broker:'http://127.0.0.1:4000',quiet:true}));report.wrongServiceRejected=true;}
  const host=Object.values(networkInterfaces()).flat().find(n=>n?.family==='IPv4'&&!n.internal&&/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(n.address))?.address;
  if(host){const lan=await launch({target:'web',mode:'lan',host,quiet:true});sessions.push(lan);await identity(lan.endpoint.advertisedHttpUrl,lan.endpoint.instanceId);report.lan={host,advertised:lan.endpoint.advertisedHttpUrl,localInterfaceReachable:true};await lan.stop();}
  for(const server of sentinels){const response=await fetch(`http://127.0.0.1:${server.address().port}`);assert.equal((await response.json()).service,'unrelated-owned-test');}
  report.unrelatedListenersPreserved=true;report.passed=true;
}catch(error){report.failure=String(error.stack||error);process.exitCode=1;}
finally{
  for(const session of sessions.reverse())await session.stop();
  for(const socket of sockets)socket.close();
  for(const server of sentinels)await new Promise(r=>server.close(r));
  mkdirSync('test-artifacts/phase3',{recursive:true});writeFileSync('test-artifacts/phase3/runtime-gate.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));
}
