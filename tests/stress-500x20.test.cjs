'use strict';
const assert=require('node:assert/strict');
const {spawn}=require('node:child_process');
const path=require('node:path');
const total=500,operations=20,concurrency=8;
const failures=[],deltas=[],maxHeaps=[];
let next=0,completed=0;
function runOne(index){
 return new Promise(resolve=>{
  const seed=(Math.imul(index+1,0x9E3779B1)^0xA11CE)>>>0;
  const child=spawn(process.execPath,['--expose-gc',path.join(__dirname,'operation-invariant.test.cjs')],{
   cwd:process.cwd(),env:{...process.env,INVARIANT_SEED:String(seed),INVARIANT_OPERATIONS_PER_SEED:String(operations),INVARIANT_HEAP_TRACE_EVERY:'10'},stdio:['ignore','pipe','pipe']
  });
  let stdout='',stderr='';
  child.stdout.setEncoding('utf8');child.stderr.setEncoding('utf8');
  child.stdout.on('data',chunk=>stdout+=chunk);child.stderr.on('data',chunk=>stderr+=chunk);
  child.on('error',error=>resolve({index,seed,error:String(error)}));
  child.on('close',code=>{
   const samples=[...stderr.matchAll(/HEAP_SAMPLE (\{[^\n]+\})/g)].map(m=>JSON.parse(m[1]));
   if(samples.length===2)deltas.push(samples[1].heapUsed-samples[0].heapUsed);
   if(samples.length)maxHeaps.push(Math.max(...samples.map(x=>x.heapUsed)));
   if(code!==0||!stdout.includes('"status": "PASS"'))failures.push({index,seed,code,stdout:stdout.slice(-1000),stderr:stderr.slice(-1200)});
   resolve({index,seed,code,samples});
  });
 });
}
async function worker(){
 while(true){const index=next++;if(index>=total)return;const result=await runOne(index);completed++;
  if(result.error||result.code!==0)failures.push(result.error?result:{...result,failed:true});
  if(completed%50===0)process.stdout.write('Completed '+completed+'/'+total+' isolated seeds\\n');
 }
}
(async()=>{
 await Promise.all(Array.from({length:concurrency},worker));
 assert.equal(failures.length,0,'isolated stress failures: '+JSON.stringify(failures.slice(0,5)));
 assert.equal(deltas.length,total,'each isolated seed must report heapUsed at operations 10 and 20');
 const sorted=deltas.slice().sort((a,b)=>a-b),median=sorted[Math.floor(sorted.length/2)];
 console.log(JSON.stringify({status:'PASS',seeds:total,operationsPerSeed:operations,totalOperations:total*operations,processIsolation:'one fresh Node process per seed',heapSamples:deltas.length*2,heapUsedDeltaBytes:{median,minimum:sorted[0],maximum:sorted[sorted.length-1]},maxObservedHeapUsedBytes:Math.max(...maxHeaps),diagnostic:'heapUsed sampled after forced GC at steps 10 and 20; no growth threshold assumed'},null,2));
})().catch(error=>{console.error(error);process.exitCode=1});
