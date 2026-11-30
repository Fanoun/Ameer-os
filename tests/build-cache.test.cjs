'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const html=fs.readFileSync('index.html','utf8');
const sw=fs.readFileSync('sw.js','utf8');

assert(html.startsWith('---\n---\n'),'index.html enables GitHub Pages Jekyll processing');
assert(html.includes('name="ameer-build" content="{{ site.github.build_revision }}"'),'BUILD is sourced from the GitHub Pages source commit SHA');
assert(html.includes('const BUILD='),'application defines a build identifier');
assert(html.includes('id="buildSha"'),'settings expose the build identifier');
assert(html.includes("sw.js?build='+encodeURIComponent(BUILD)"),'each build registers a distinct service-worker script URL');
assert(sw.includes("new URL(self.location.href).searchParams.get('build')"),'service worker reads the build identifier from its registration URL');
assert(sw.includes("const CACHE='ameer-os-cache-'+BUILD"),'cache namespace changes with every build');
assert(!/ameer-os-cache-v\d+/.test(sw),'cache name is not pinned to a manually incremented version');

const match=sw.match(/function fetchWithTimeout\(request\)\{[^\n]+\}/);
assert(match,'service worker has a bounded network helper');
let timeoutMs=null,cleared=false,seen=null;
const context={
 AbortController,
 setTimeout(fn,ms){timeoutMs=ms;return 7},
 clearTimeout(id){cleared=id===7},
 fetch(request,options){seen={request,options};return Promise.resolve({ok:true})}
};
vm.runInNewContext(match[0]+';this.fetchWithTimeout=fetchWithTimeout;',context);
(async()=>{
 await context.fetchWithTimeout('/index.html');
 assert.equal(timeoutMs,3500,'network timeout is exactly 3.5 seconds');
 assert.equal(seen.options.cache,'no-cache','network requests bypass stale HTTP cache');
 assert(seen.options.signal instanceof AbortSignal,'network request receives an AbortSignal');
 assert.equal(cleared,true,'timeout is cleared after a successful request');

 let abortHandler=null,timeoutCallback=null;
 const timeoutContext={
  AbortController,
  setTimeout(fn,ms){timeoutCallback=fn;assert.equal(ms,3500);return 8},
  clearTimeout(){},
  fetch(request,options){return new Promise((resolve,reject)=>{abortHandler=()=>reject(new Error('aborted'));options.signal.addEventListener('abort',abortHandler)})}
 };
 vm.runInNewContext(match[0]+';this.fetchWithTimeout=fetchWithTimeout;',timeoutContext);
 const pending=timeoutContext.fetchWithTimeout('/slow');
 timeoutCallback();
 await assert.rejects(pending,/aborted/,'timeout aborts a stalled network request');
 console.log('Build ID and service-worker network policy tests passed: 3.5s timeout, no-cache, build-scoped cache.');
})().catch(error=>{console.error(error);process.exitCode=1});
