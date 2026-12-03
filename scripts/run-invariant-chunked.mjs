#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const testFile = join(root, "tests", "operation-invariant.test.cjs");
const totalSeeds = Number(process.env.INVARIANT_SEED_COUNT || 500);
const operationsPerSeed = Number(process.env.INVARIANT_OPERATIONS_PER_SEED || 20);
const chunkSize = Number(process.env.INVARIANT_CHUNK_SIZE || 50);

if (![totalSeeds, operationsPerSeed, chunkSize].every(Number.isSafeInteger) ||
    totalSeeds < 1 || operationsPerSeed < 1 || chunkSize < 1) {
  throw new Error("Seed count, operations per seed, and chunk size must be positive integers");
}

let failedChunks = 0;
let executedSeeds = 0;
let expectedStart = 1;

for (let start = 1; start <= totalSeeds; start += chunkSize) {
  const end = Math.min(totalSeeds, start + chunkSize - 1);
  if (start !== expectedStart) throw new Error("Seed range gap or overlap before " + start);
  console.log(`\n[chunk] original seed indices ${start}..${end}`);
  const child = spawnSync(process.execPath, ["--expose-gc", testFile], {
    cwd: root,
    stdio: "inherit",
    env: {
      ...process.env,
      INVARIANT_SEED_COUNT: String(totalSeeds),
      INVARIANT_OPERATIONS_PER_SEED: String(operationsPerSeed),
      INVARIANT_SEED_START: String(start),
      INVARIANT_SEED_END: String(end)
    }
  });
  if (child.error) {
    failedChunks++;
    console.error("[chunk] spawn failed:", child.error.message);
  } else if (child.status !== 0) {
    failedChunks++;
    console.error(`[chunk] failed: indices ${start}..${end}; exit=${child.status}; signal=${child.signal || "none"}`);
  } else {
    executedSeeds += end - start + 1;
  }
  expectedStart = end + 1;
}

const expectedChunks = Math.ceil(totalSeeds / chunkSize);
console.log(JSON.stringify({
  status: failedChunks === 0 && executedSeeds === totalSeeds ? "PASS" : "FAIL",
  totalSeeds,
  operationsPerSeed,
  expectedOperations: totalSeeds * operationsPerSeed,
  executedSeeds,
  chunks: expectedChunks,
  failedChunks,
  isolatedProcesses: true
}, null, 2));

if (failedChunks || executedSeeds !== totalSeeds) process.exit(1);
