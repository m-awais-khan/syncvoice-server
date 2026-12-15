import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
mkdirSync('test-artifacts/phase4', { recursive: true });
const source=JSON.parse(readFileSync('test-artifacts/phase2/real-media/source-metadata.json','utf8')).source;
const result=spawnSync('cargo',['test','--lib','--locked','actual_libmpv_decodes_and_controls_real_episode','--','--ignored','--nocapture'],{
  cwd:resolve('frontend/src-tauri'),windowsHide:true,stdio:'inherit',env:{...process.env,
    SYNCVOICE_LIBMPV_PATH:resolve('.tools/libmpv-win-20261020/libmpv-2.dll'),SYNCVOICE_MPV_TEST_FILE:source,
    SYNCVOICE_MPV_TEST_REPORT:resolve('test-artifacts/phase4/native-api.json')}
});
if(result.status!==0)process.exitCode=result.status||1;
