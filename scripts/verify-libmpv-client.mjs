// Actual in-process native API check; no synthetic readiness, external player or UI mock.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
const library=resolve('.tools/libmpv-win-20261020/libmpv-2.dll'),source=process.argv[2];
if(!source||!existsSync(source)||!existsSync(library))throw Error('Supply the authorized real MKV; prepare the pinned libmpv development DLL first');
const processHandle=spawn('cargo',['test','--manifest-path','frontend/src-tauri/Cargo.toml','--features','custom-protocol','--locked','actual_libmpv_decodes_and_controls_real_episode','--','--ignored','--nocapture'],{
  windowsHide:true,stdio:'inherit',env:{...process.env,SYNCVOICE_LIBMPV_PATH:library,SYNCVOICE_MPV_TEST_FILE:source,SYNCVOICE_MPV_TEST_REPORT:resolve('test-artifacts/phase2/libmpv-client-probe.json')},
});
await once(processHandle,'exit');process.exitCode=processHandle.exitCode??1;
