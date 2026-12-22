#!/usr/bin/env node
// Commit helper: reads a file and outputs JSON for GITHUB_COMMIT_MULTIPLE_FILES
const fs = require('fs');
const path = require('path');

const repoBase = 'app/src/main/assets';
const files = process.argv.slice(2);

if (files.length === 0) {
  console.error('Usage: commit_file.js <relative-path> [relative-path ...]');
  process.exit(1);
}

const upserts = files.map(f => {
  const full = path.join(repoBase, f);
  const raw = fs.readFileSync(full, 'utf8');
  return {
    path: repoBase + '/' + f,
    content: raw,
    encoding: 'utf-8'
  };
});

process.stdout.write(JSON.stringify(upserts));
