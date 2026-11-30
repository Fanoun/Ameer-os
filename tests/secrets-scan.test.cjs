'use strict';
const fs=require('node:fs');
const path=require('node:path');
const {execFileSync}=require('node:child_process');
const root=process.cwd();
const ignored=new Set(['.git','node_modules','.next','dist','build']);
const textExtensions=new Set(['.js','.cjs','.mjs','.html','.json','.yml','.yaml','.md','.txt','.toml','.css','.webmanifest','.xml','.svg']);
const patterns=[
 ['PEM private key',/-----BEGIN [A-Z ]*PRIVATE KEY-----/],
 ['GitHub token',/\b(?:ghp|gho|ghu|ghs|github_pat)_[A-Za-z0-9_]{20,}\b/],
 ['AWS access key',/\bAKIA[0-9A-Z]{16}\b/],
 ['Stripe secret key',/\b(?:sk_live|sk_test|sk-proj)-[A-Za-z0-9_-]{20,}\b/],
 ['Slack token',/\bxox[baprs]-[A-Za-z0-9-]{20,}\b/],
 ['literal runtime secret',/\b(?:APP_TOKEN|VAPID_PRIVATE_KEY|CLOUDFLARE_API_TOKEN)\s*[:=]\s*["'][A-Za-z0-9_+/.=-]{16,}["']/i],
 ['literal bearer credential',/Authorization\s*[:=]\s*["']Bearer\s+[A-Za-z0-9._-]{20,}["']/i],
 ['literal password or secret',/\b(?:password|secret)\s*[:=]\s*["'][^"']{16,}["']/i]
];
const scanned=[],findings=[];
function inspect(label,content){
 scanned.push(label);
 for(const [name,re] of patterns)if(re.test(content))findings.push({path:label,pattern:name});
}
function walk(dir){
 for(const entry of fs.readdirSync(dir,{withFileTypes:true})){
  if(entry.isDirectory()&&ignored.has(entry.name))continue;
  const full=path.join(dir,entry.name);
  if(entry.isDirectory()){walk(full);continue}
  if(!entry.isFile())continue;
  const rel=path.relative(root,full);
  if(path.extname(entry.name).toLowerCase()==='.zip'){
   const entries=execFileSync('unzip',['-Z1',full],{encoding:'utf8',maxBuffer:10*1024*1024}).split(/\r?\n/).filter(Boolean);
   for(const archivePath of entries)if(textExtensions.has(path.extname(archivePath).toLowerCase())){
    const content=execFileSync('unzip',['-p',full,archivePath],{encoding:'utf8',maxBuffer:20*1024*1024});
    inspect(rel+'!'+archivePath,content);
   }
   continue;
  }
  if(!textExtensions.has(path.extname(entry.name).toLowerCase()))continue;
  inspect(rel,fs.readFileSync(full,'utf8'));
 }
}
walk(root);
if(findings.length){console.error(JSON.stringify({status:'FAIL',scannedFiles:scanned.length,findings},null,2));process.exitCode=1}
else console.log(JSON.stringify({status:'PASS',scannedFiles:scanned.length,secretPatterns:patterns.length,findings:0,scope:'all repository text files and text entries inside ZIP archives; build/vendor directories excluded'},null,2));
