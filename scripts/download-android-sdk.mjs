// Exact packages/checksums from Google's repository2-3.xml, inspected 2026-10-19.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createHash } from 'node:crypto';
import { createReadStream, existsSync, statSync, mkdirSync, copyFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
const root=fileURLToPath(new URL('../',import.meta.url)), directory=join(root,'.tools/downloads');
mkdirSync(directory,{recursive:true});
const packages=[
  {name:'platform-tools_r37.0.1-win.zip',sha1:'e03e78b1d80b396f1c3358e31251cb31740e1110',size:8044989},
  {name:'platform-36_r02.zip',sha1:'2c1a80dd4d9f7d0e6dd336ec603d9b5c55a6f576',size:65878410},
  {name:'build-tools_r36_windows.zip',sha1:'f16ccffd34de8790dede813a6c7d8e2c11a27b50',size:58699878},
];
async function digest(path,algorithm){const h=createHash(algorithm);for await(const c of createReadStream(path))h.update(c);return h.digest('hex');}
await Promise.all(packages.map(async item=>{
  const path=join(directory,item.name),partial=join(root,'.tools/android-sdk/.temp',item.name);
  if(!existsSync(path)&&existsSync(partial))copyFileSync(partial,path);
  if(!existsSync(path)||statSync(path).size!==item.size){
    console.log(`Downloading ${item.name}`);
    const child=spawn('curl.exe',['--silent','--show-error','--fail','--location','--retry','5','--retry-all-errors','--continue-at','-','--connect-timeout','20','--max-time','900','--output',path,`https://dl.google.com/android/repository/${item.name}`],{windowsHide:true,stdio:'inherit'});
    await once(child,'exit');if(child.exitCode!==0)throw new Error(`SDK download failed ${item.name}`);
  }
  if(statSync(path).size!==item.size||await digest(path,'sha1')!==item.sha1)throw new Error(`SDK checksum mismatch ${item.name}`);
  item.sha256=await digest(path,'sha256');console.log(`Verified ${item.name}`);
}));
writeFileSync(join(directory,'sdk-manifest.json'),JSON.stringify(packages,null,2));
