// Seed only this project's Gradle wrapper cache after archive verification.
import { createHash } from 'node:crypto';
import { createReadStream, mkdirSync, copyFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url)),url='https://services.gradle.org/distributions/gradle-9.6.1-bin.zip';
const archive=join(root,'.tools/downloads/gradle-9.6.1-bin.zip'),hash=createHash('sha256');for await(const c of createReadStream(archive))hash.update(c);
if(hash.digest('hex')!=='9c0f7faeeb306cb14e4279a3e084ca6b596894089a0638e68a07c945a32c9e14')throw new Error('Gradle checksum mismatch');
// Gradle 9.6.1 PathAssembler: MD5 of the URL, rendered as unsigned base 36.
const key=BigInt('0x'+createHash('md5').update(url).digest('hex')).toString(36);
const cache=join(root,'.tools/gradle/wrapper/dists/gradle-9.6.1-bin',key);mkdirSync(cache,{recursive:true});copyFileSync(archive,join(cache,'gradle-9.6.1-bin.zip'));
console.log('Verified Gradle archive cached for the project-local wrapper');
