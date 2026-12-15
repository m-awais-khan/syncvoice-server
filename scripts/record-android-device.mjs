import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { mkdirSync, writeFileSync } from 'node:fs';
const root=fileURLToPath(new URL('../',import.meta.url));
const adb=join(root,'.tools/android-sdk/platform-tools/adb.exe');
const serial=process.argv[2]; if(!serial||!/^[\w.-]+$/.test(serial))throw new Error('Supply the adb test-device serial');
async function run(args){return new Promise((resolve,reject)=>{const p=spawn(adb,['-s',serial,...args],{windowsHide:true});let out='',err='';p.stdout.on('data',d=>out+=d);p.stderr.on('data',d=>err+=d);p.on('exit',code=>code===0?resolve(out.trim()):reject(new Error(err)));});}
const report={recordedAt:new Date().toISOString(),device:serial};
for(const [key,property] of Object.entries({model:'ro.product.model',android:'ro.build.version.release',sdk:'ro.build.version.sdk',abi:'ro.product.cpu.abilist',securityPatch:'ro.build.version.security_patch'}))report[key]=await run(['shell','getprop',property]);
report.webview=await run(['shell','dumpsys','webviewupdate']);
await run(['shell','mkdir','-p','/sdcard/Download/SyncVoicePhase2']);
for(const name of ['h264-aac.mp4','h264-multiaudio-ass.mkv','hevc10-aac.mkv','styled.ass','dialogue.srt'])await run(['push',join(root,'test-artifacts/phase2/fixtures',name),`/sdcard/Download/SyncVoicePhase2/${name}`]);
report.fixtures=await run(['shell','ls','-l','/sdcard/Download/SyncVoicePhase2']);
mkdirSync(join(root,'test-artifacts/phase2'),{recursive:true});writeFileSync(join(root,'test-artifacts/phase2/android-device.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));
