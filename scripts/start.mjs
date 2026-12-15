// Own only processes started here. Never scan/kill existing listeners or adopt
// a service just because its port answers. All state/configuration is per run.
import { spawn } from 'node:child_process';
import { createServer, isIPv4 } from 'node:net';
import { networkInterfaces } from 'node:os';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
const root=fileURLToPath(new URL('../',import.meta.url)), frontend=join(root,'frontend');
const publicBroker=JSON.parse(readFileSync(join(root,'config/connection.json'),'utf8')).publicBrokerUrl;
const delay=ms=>new Promise(r=>setTimeout(r,ms));
export function brokerUrl(value){
  const url=new URL(value);
  if(!['http:','https:'].includes(url.protocol)||url.username||url.password||url.pathname!=='/'||url.search||url.hash)throw Error('Provide a root http(s) broker URL without credentials/query/fragment');
  return url.origin;
}
function lanHost(value){
  if(!value){
    const candidates=[...new Set(Object.values(networkInterfaces()).flat().filter(n=>n?.family==='IPv4'&&!n.internal&&/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(n.address)).map(n=>n.address))];
    if(candidates.length!==1)throw Error(`Choose the desktop's LAN IPv4 using --host=<address>. Available candidates: ${candidates.join(', ')||'none'}`);
    value=candidates[0];
  }
  if(!isIPv4(value)||/^(0|127|22[4-9]|23\d)\./.test(value)||value==='255.255.255.255')throw Error('LAN host must be a reachable unicast IPv4 address');
  if(!Object.values(networkInterfaces()).flat().some(n=>n?.address===value))throw Error(`LAN host ${value} is not assigned to this computer`);
  return value;
}
function port(value,fallback){const n=value===undefined?fallback:Number(value);if(!Number.isInteger(n)||n<0||n>65535)throw Error('Ports must be 0..65535');return n;}
export async function identity(url,expected){
  const response=await fetch(`${brokerUrl(url)}/api/runtime`,{signal:AbortSignal.timeout(brokerUrl(url)===brokerUrl(publicBroker)?75000:3500),redirect:'error',cache:'no-store'});
  if(!response.ok||!response.headers.get('content-type')?.includes('application/json'))throw Error(`No SyncVoice broker identity at ${url}`);
  const reader=response.body.getReader();let data='',bytes=0;
  try{for(;;){const {done,value}=await reader.read();if(done)break;bytes+=value.length;if(bytes>4096)throw Error('Broker identity exceeded4096bytes');data+=Buffer.from(value).toString('utf8');}}finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
  const info=JSON.parse(data);
  if(info?.service!=='syncvoice-broker'||info.protocolVersion!==1||!/^[-0-9a-f]{36}$/i.test(info.instanceId)||expected&&info.instanceId!==expected)throw Error(`Wrong service, protocol or broker instance at ${url}`);
  return info;
}
async function availablePort(preferred,host){
  const server=createServer();server.unref();
  try{await new Promise((yes,no)=>{server.once('error',no);server.listen(preferred,host,yes);});return server.address().port;}
  finally{if(server.listening)await new Promise(r=>server.close(r));}
}
async function stopChild(child,graceful=false){
  if(!child.pid||child.exitCode!==null||child.signalCode!==null)return;
  const exited=once(child,'exit').catch(()=>{});
  if(graceful){child.stdin?.write('shutdown\n');await Promise.race([exited,delay(2000)]);}
  if(child.exitCode===null&&child.signalCode===null){
    if(process.platform==='win32'){
      // Exact owned PID/tree only; never process-name or port-based killing.
      const killer=spawn('taskkill',['/PID',String(child.pid),'/T','/F'],{windowsHide:true,stdio:'ignore'});await once(killer,'exit');
    }else child.kill('SIGTERM');
    await Promise.race([exited,delay(2000)]);
  }
}
export async function launch(options={}){
  const target=options.target||'app',mode=options.mode||(target==='app'?'remote':'private');
  if(!['app','web','windows','android'].includes(target)||!['private','lan','remote'].includes(mode))throw Error('Targets: app/web/windows/android; modes: private/lan/remote');
  if(target==='android'&&mode==='private')throw Error('Android development requires --mode=lan or --mode=remote and a reachable --host');
  const host=mode==='lan'||target==='android'?lanHost(options.host):'127.0.0.1';
  const children=[],runId=randomUUID();let broker,endpoint,devUrl,stopping;
  const env={...process.env,VITE_BACKEND_HTTP_URL:'',VITE_BACKEND_WS_URL:'',VITE_BACKEND_INSTANCE_ID:'',SYNCVOICE_BROKER_MODE:mode,SYNCVOICE_BROKER_PORT:String(port(options.brokerPort,0)),SYNCVOICE_LAN_HOST:host};
  const add=(command,args,config={})=>{
    if(options.signal?.aborted)throw Error('Startup cancelled');
    const child=spawn(command,args,{cwd:root,windowsHide:true,stdio:['pipe','pipe','pipe'],env,...config});children.push(child);
    child.stdin?.on('error',()=>{});child.on('error',()=>{});child.stderr?.on('data',d=>{if(!options.quiet)process.stderr.write(d);});return child;
  };
  const abort=()=>{void stop();};
  const stop=()=>stopping??=(async()=>{for(const child of [...children].reverse())await stopChild(child,child===broker);options.signal?.removeEventListener('abort',abort);})();
  options.signal?.addEventListener('abort',abort,{once:true});
  const waitLine=(child,prefix,timeout=20000)=>new Promise((yes,no)=>{
    let buffer='';const timer=setTimeout(()=>finish(Error(`Startup timed out waiting for ${prefix}. Rebuild the app and check startup logs.`)),timeout);
    const exited=code=>finish(Error(`Startup process exited (${code}) before readiness; existing projects were left untouched`));
    const errored=error=>finish(error);
    const data=chunk=>{buffer+=chunk; if(buffer.length>65536)return finish(Error('Startup output exceeded its bound'));
      for(let n;(n=buffer.indexOf('\n'))>=0;){const line=buffer.slice(0,n).trim();buffer=buffer.slice(n+1);
        if(line.startsWith(prefix)){try{return finish(null,JSON.parse(line.slice(prefix.length)));}catch(error){return finish(error);}}
        if(!options.quiet&&line)console.log(line);
      }};
    function finish(error,value){clearTimeout(timer);child.stdout.off('data',data);child.stdout.resume();child.off('exit',exited);child.off('error',errored);error?no(error):yes(value);}
    child.stdout.on('data',data);child.once('exit',exited);child.once('error',errored);
  });
  try{
    if(target==='app'){
      if(mode==='remote')env.SYNCVOICE_BROKER_URL=brokerUrl(options.broker||publicBroker);
      const exe=options.appExecutable??join(frontend,'src-tauri/target/debug/syncvoice.exe');
      if(!existsSync(exe))throw Error('Build the Windows development app first: cd frontend; npm run native:build');
      const child=add(exe,[],{env});
      const info=await waitLine(child,'SYNCVOICE_RUNTIME_READY ');
      // The join screen owns public readiness and cancellation; opening the app
      // must not wait for a sleeping hosted server or require an internet link.
      if(mode!=='remote'||options.broker)await identity(info.brokerHttpUrl,info.brokerInstanceId);
      endpoint={httpUrl:info.brokerHttpUrl,instanceId:info.brokerInstanceId,advertisedHttpUrl:info.advertisedBrokerHttpUrl,mode:info.brokerMode};
    }else{
      if(mode==='remote'){
        const url=brokerUrl(options.broker||publicBroker);const info=await identity(url);
        endpoint={httpUrl:url,advertisedHttpUrl:url,instanceId:info.instanceId,mode:'remote'};
      }else{
        const build=add('cargo',['build','--manifest-path',join(root,'backend/Cargo.toml'),'--locked']);
        build.stdout.resume();const [code]=await once(build,'exit');if(code!==0)throw Error('Broker build failed');
        broker=add(join(root,'backend/target/debug',process.platform==='win32'?'backend.exe':'backend'),[],{env:{...env,SYNCVOICE_MANAGED_STDIN:'1'}});
        endpoint=await waitLine(broker,'SYNCVOICE_BROKER_READY ');await identity(endpoint.httpUrl,endpoint.instanceId);
      }
      const preferred=port(options.frontendPort,1420);let last;
      for(let retry=0;retry<8;retry++){
        const candidate=preferred===0?0:preferred+retry;if(candidate>65535)break;
        let selected;try{selected=await availablePort(candidate,'127.0.0.1');}catch(error){if(error.code==='EADDRINUSE'){last=error;continue;}throw error;}
        devUrl=`http://${host}:${selected}`;
        const child=add(process.execPath,[join(frontend,'node_modules/vite/bin/vite.js')],{cwd:frontend,env:{...env,...(target==='android'?{VITE_BACKEND_HTTP_URL:endpoint.advertisedHttpUrl||endpoint.httpUrl,VITE_BACKEND_INSTANCE_ID:endpoint.instanceId}:{}),SYNCVOICE_DEV_BIND_HOST:mode==='lan'||target==='android'?'0.0.0.0':'127.0.0.1',SYNCVOICE_DEV_PORT:String(selected),SYNCVOICE_DEV_BROKER_URL:endpoint.httpUrl,SYNCVOICE_DEV_INSTANCE_ID:runId}});
        child.stdout.resume();let ready=false;
        for(let n=0;n<100&&child.exitCode===null;n++){
          try{const response=await fetch(`${devUrl}/__syncvoice_dev_runtime`,{signal:AbortSignal.timeout(800),redirect:'error'});const info=await response.json();if(info.service==='syncvoice-dev'&&info.instanceId===runId){ready=true;break;}}catch{}
          await delay(150);
        }
        if(ready){await identity(devUrl,endpoint.instanceId);break;}
        await stopChild(child);last=Error(`Strict Vite startup failed at ${devUrl}`);devUrl=undefined;
      }
      if(!devUrl)throw last||Error('No development port available');
      if(target!=='web'){
        const config=JSON.stringify({build:{devUrl,beforeDevCommand:null}});
        const nativeEnv={...env,SYNCVOICE_BROKER_MODE:'remote',SYNCVOICE_BROKER_URL:endpoint.httpUrl,SYNCVOICE_BROKER_INSTANCE_ID:endpoint.instanceId};
        if(target==='android'){
          const jdk=join(root,'.tools/jdk/jdk-21.0.12.1+1'),sdk=join(root,'.tools/android-sdk');
          Object.assign(nativeEnv,{JAVA_HOME:jdk,ANDROID_HOME:sdk,ANDROID_SDK_ROOT:sdk,NDK_HOME:join(sdk,'ndk/30.0.16248370'),GRADLE_USER_HOME:join(root,'.tools/gradle'),ANDROID_USER_HOME:join(root,'.tools/android-user'),ORG_GRADLE_PROJECT_syncvoiceMpvProbe:options.native?'true':'false',VITE_BACKEND_HTTP_URL:endpoint.advertisedHttpUrl||endpoint.httpUrl});
          nativeEnv.PATH=join(jdk,'bin')+';'+join(sdk,'platform-tools')+';'+nativeEnv.PATH;
          const configured=add(process.execPath,[join(frontend,'scripts/configure-android.mjs')],{env:nativeEnv});configured.stdout.resume();const [code]=await once(configured,'exit');if(code)throw Error('Android configuration failed');
        }
        const args=[join(frontend,'node_modules/@tauri-apps/cli/tauri.js'),...(target==='android'?['android','dev','--host',host,...(options.device?[options.device]:[])]:['dev']),'--config',config];
        if(options.noWatch)args.push('--no-watch');
        if(target==='android'&&options.native)args.push('--features','native-probe');
        const child=add(process.execPath,args,{cwd:frontend,env:nativeEnv});child.stdout.on('data',d=>{if(!options.quiet)process.stdout.write(d);});
      }
    }
    if(!options.quiet){console.log(`SyncVoice broker: ${endpoint.httpUrl} (${endpoint.mode})`);if(mode==='remote')console.log('Connected to the selected broker; this launcher does not own its host.');else if(endpoint.advertisedHttpUrl)console.log(`Phone broker address: ${endpoint.advertisedHttpUrl}`);else console.log('Private session. Use SyncVoice-LAN.cmd or --mode=lan to host a phone over LAN.');if(devUrl)console.log(`Frontend and Tauri development URL: ${devUrl}`);}
    return {endpoint,devUrl,children,stop};
  }catch(error){await stop();throw error;}
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  let session;const controller=new AbortController();
  const onSignal=async()=>{controller.abort();await session?.stop();};
  process.on('SIGINT',onSignal);process.on('SIGTERM',onSignal);
  try{
    const args=process.argv.slice(2),options={target:args.find(a=>!a.startsWith('--'))||'app'};
    for(const arg of args.filter(a=>a.startsWith('--'))){const [key,...rest]=arg.slice(2).split('=');if(key==='native')options.native=true;else if(['mode','host','broker','device','frontend-port','broker-port'].includes(key))options[key.replace(/-([a-z])/g,(_,c)=>c.toUpperCase())]=rest.join('=');else throw Error(`Unknown option: ${arg}`);}
    session=await launch({...options,signal:controller.signal});
    const active=session.children.filter(c=>c.exitCode===null&&c.signalCode===null);await Promise.race(active.map(c=>once(c,'exit')));await session.stop();
  }catch(error){console.error(`SyncVoice startup: ${error.message}`);process.exitCode=1;}
}
