'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const report=fs.readFileSync('tests/P0-REPORT.md','utf8');
for(const claim of [
 '1,225','648','736','424','1,961','1,072','1,056',
 '188','188/188','12 dedicated','0x5EED2026','after 5 preceding operations',
 '46398814660','heap exhaustion','ameer-os-push','ameer-os.nnpcvqrmsk.workers.dev'
]) assert(report.includes(claim),'P0 report must retain verified evidence: '+claim);
assert(report.includes('Not established:'),'unknown Cloudflare facts must remain explicitly unverified');
assert(report.includes('Detected at step 6'),'delayed mutation evidence must be recorded');
assert(report.includes('after 5 preceding operations'),'five-step randomized prefix is explicitly recorded');
console.log('P0 report evidence consistency passed.');
