// Exact official NDK archive; preserve partial bytes across bounded retries.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync, statSync, mkdirSync, writeFileSync, copyFileSync, unlinkSync, readFileSync, truncateSync } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
const base=fileURLToPath(new URL('../.tools/downloads/',import.meta.url));mkdirSync(base,{recursive:true});
const archive=join(base,'android-ndk-r30-windows.zip'),total=727980788,expected='9bf167a1985fa7d4a036186b78f702eab9179408';
const url='https://dl.google.com/android/repository/android-ndk-r30-windows.zip';
async function hash(path,algorithm){const h=createHash(algorithm);for await(const c of createReadStream(path))h.update(c);return h.digest('hex');}
if(existsSync(archive)&&statSync(archive).size===total&&await hash(archive,'sha1')===expected){console.log('NDK archive already verified');process.exit(0);}
const planPath=join(base,'ndk-download-plan.json'),parts=join(base,'ndk-parts');mkdirSync(parts,{recursive:true});
let plan;
if(existsSync(planPath))plan=JSON.parse(readFileSync(planPath,'utf8'));
else {
  const prefix=existsSync(archive)?statSync(archive).size:0;if(prefix>=total)throw new Error('Inspect the invalid existing archive before retrying');
  plan=prefix?[{path:archive,start:0,end:prefix-1,complete:true}]:[];
  for(let i=0;i<4;i++){
    const start=prefix+Math.floor((total-prefix)*i/4),end=prefix+Math.floor((total-prefix)*(i+1)/4)-1;
    const old=join(parts,`${start}-${end}.part`),received=existsSync(old)?statSync(old).size:0;
    if(received>end-start+1)throw new Error('Invalid retained range');
    if(received)plan.push({path:old,start,end:start+received-1,complete:true});
    for(let at=start+received;at<=end;at+=16*1024*1024){const last=Math.min(end,at+16*1024*1024-1);plan.push({path:join(parts,`tail-${at}-${last}.part`),start:at,end:last,complete:false});}
  }
  writeFileSync(planPath,JSON.stringify(plan,null,2));
}
let next=0,completed=0;const jobs=plan.filter(p=>!p.complete);
async function download(item){
  const {path,start,end}=item,length=end-start+1;
  for(let attempt=0;!existsSync(path)||statSync(path).size!==length;attempt++){
    if(attempt>=20)throw new Error(`Range ${start} exceeded retry budget`);
    const offset=existsSync(path)?statSync(path).size:0;if(offset>length)throw new Error('Invalid partial range length');
    const headers=path+'.headers';
    const child=spawn('curl.exe',['--silent','--show-error','--fail','--location','--connect-timeout','20','--max-time','180','--range',`${start+offset}-${end}`,'--dump-header',headers,url],{windowsHide:true,stdio:['ignore','pipe','inherit']});
    await Promise.all([once(child,'exit'),pipeline(child.stdout,createWriteStream(path,{flags:'a'}))]);
    if(!readFileSync(headers,'utf8').toLowerCase().includes(`content-range: bytes ${start+offset}-${end}/${total}`)){
      truncateSync(path,offset);throw new Error('Server did not honor range');
    }
    if(statSync(path).size===offset&&attempt>=3)throw new Error('NDK transfer made no progress');
  }
  completed++;console.log(`NDK segment ${completed}/${jobs.length} complete`);
}
console.log(`Retained ${plan.filter(p=>p.complete).reduce((n,p)=>n+p.end-p.start+1,0)} bytes; ${jobs.length} bounded segments remain`);
await Promise.all(Array.from({length:12},async()=>{while(next<jobs.length){const job=jobs[next++];await download(job);}}));
const assembled=join(base,'android-ndk-r30.assembled');writeFileSync(assembled,'');
for(const item of plan){if(statSync(item.path).size!==item.end-item.start+1)throw new Error('Retained data changed');await pipeline(createReadStream(item.path),createWriteStream(assembled,{flags:'a'}));}
if(statSync(assembled).size!==total||await hash(assembled,'sha1')!==expected)throw new Error('NDK official repository checksum mismatch');
const sha256=await hash(assembled,'sha256');copyFileSync(assembled,archive);unlinkSync(assembled);
writeFileSync(join(base,'ndk-manifest.json'),JSON.stringify({version:'30.0.16248370',url,size:total,officialSha1:expected,sha256},null,2));
console.log(`Verified NDK r30: ${sha256}`);
