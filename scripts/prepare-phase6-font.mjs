// One-time build asset preparation; the installed app makes no font requests.
import {mkdirSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const cssUrl='https://fonts.googleapis.com/css2?family=Onest:wght@100..900&display=swap';
const licenseUrl='https://raw.githubusercontent.com/google/fonts/main/ofl/onest/OFL.txt';
const css=await(await fetch(cssUrl,{headers:{'User-Agent':'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'}})).text();
const faces=[...css.matchAll(/@font-face\s*\{([^}]+)\}/g)].map(m=>m[1]);
const latin=faces.findLast(face=>face.includes('U+0000-00FF'));
const url=latin?.match(/url\((https:\/\/fonts\.gstatic\.com\/[^)]+\.woff2)\)/)?.[1];
if(!url)throw Error('Official Latin WOFF2 face not found');
const response=await fetch(url);if(!response.ok)throw Error('Font fetch failed');
const bytes=Buffer.from(await response.arrayBuffer());if(bytes.subarray(0,4).toString()!=='wOF2'||bytes.length>200000)throw Error('Unexpected font asset');
const license=await(await fetch(licenseUrl)).text();if(!license.includes('SIL OPEN FONT LICENSE'))throw Error('Official OFL not found');
mkdirSync('frontend/public/fonts',{recursive:true});mkdirSync('docs/assets',{recursive:true});
writeFileSync('frontend/public/fonts/onest-latin.woff2',bytes);writeFileSync('docs/assets/ONEST-OFL.txt',license);
writeFileSync('docs/assets/onest-source.json',JSON.stringify({family:'Onest',weights:'100-900',subset:'Latin; system fallback for other scripts',sourceCss:cssUrl,sourceFont:url,licenseUrl,license:'SIL Open Font License 1.1',sha256:createHash('sha256').update(bytes).digest('hex'),bytes:bytes.length},null,2));
console.log({family:'Onest',bytes:bytes.length,license:'OFL 1.1'});
