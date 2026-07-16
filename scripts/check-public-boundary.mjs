#!/usr/bin/env node

import { execFileSync } from 'node:child_process';
import { lstatSync, readFileSync, statSync } from 'node:fs';
import { extname, basename } from 'node:path';

const tracked = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], {
  encoding: 'utf8',
})
  .split('\n')
  .filter(Boolean);

const errors = [];
const maxPublicFileBytes = 1_000_000;
const forbiddenPathPrefixes = [
  'backend/',
  'deploy/',
  'packages/app-',
  'packages/shared/',
  'private/',
  'vendor/',
];

const forbiddenArchiveExtensions = new Set([
  '.7z',
  '.db',
  '.gz',
  '.rar',
  '.sqlite',
  '.tar',
  '.tgz',
  '.xlog',
  '.zip',
]);

const accessTokenVariable = ['DSTASKER', 'ACCESS', 'TOKEN'].join('_');
const sensitivePatterns = [
  { label: 'local absolute path', expression: /\/(?:Users|home)\/[^\s`"']+/g },
  { label: 'GitHub token', expression: /\bgh[oprsu]_[A-Za-z0-9_]{20,}\b/g },
  { label: 'OpenAI-style API key', expression: /\bsk-[A-Za-z0-9_-]{20,}\b/g },
  { label: 'private key', expression: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/g },
  { label: 'JWT', expression: /\beyJ[A-Za-z0-9_-]+\.eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g },
  {
    label: 'non-empty access token assignment',
    expression: new RegExp(`\\b${accessTokenVariable}[ \\t]*=[ \\t]*[^\\s#][^\\r\\n]*`, 'g'),
  },
];

const stagedModes = new Map(
  execFileSync('git', ['ls-files', '--stage'], { encoding: 'utf8' })
    .split('\n')
    .filter(Boolean)
    .map((line) => {
      const match = line.match(/^(\d+) [0-9a-f]+ \d+\t(.+)$/);
      return match ? [match[2], match[1]] : ['', ''];
    })
    .filter(([file]) => file),
);

for (const file of tracked) {
  if (forbiddenPathPrefixes.some((prefix) => file.startsWith(prefix))) {
    errors.push(`${file}: forbidden public-repository path`);
  }

  const name = basename(file);
  if ((name === '.env' || name.startsWith('.env.')) && name !== '.env.example') {
    errors.push(`${file}: environment files must not be committed`);
  }
  if (forbiddenArchiveExtensions.has(extname(file).toLowerCase())) {
    errors.push(`${file}: archives, databases, and log bundles are not allowed`);
  }
  if (file === '.gitmodules' || stagedModes.get(file) === '160000') {
    errors.push(`${file}: submodules are not allowed in the public repository`);
  }

  try {
    if (lstatSync(file).isSymbolicLink()) {
      errors.push(`${file}: symbolic links are not allowed in the public repository`);
      continue;
    }
    if (statSync(file).size > maxPublicFileBytes) {
      errors.push(`${file}: file exceeds the 1 MB public-repository limit`);
      continue;
    }
  } catch {
    continue;
  }

  let text;
  try {
    text = readFileSync(file, 'utf8');
  } catch {
    continue;
  }

  if (text.includes('\u0000')) {
    errors.push(`${file}: binary files are not allowed without explicit review`);
    continue;
  }

  if (file === 'scripts/check-public-boundary.mjs') continue;
  for (const { label, expression } of sensitivePatterns) {
    expression.lastIndex = 0;
    if (expression.test(text)) errors.push(`${file}: possible ${label}`);
  }
}

const baseSha = process.env.PUBLIC_BOUNDARY_BASE_SHA?.trim();
if (baseSha && /^[0-9a-f]{40}$/i.test(baseSha) && !/^0+$/.test(baseSha)) {
  const commits = execFileSync('git', ['rev-list', `${baseSha}..HEAD`], { encoding: 'utf8' })
    .split('\n')
    .filter(Boolean);
  const addedLines = commits
    .flatMap((commit) =>
      execFileSync(
        'git',
        ['show', '--format=', '--no-ext-diff', '--unified=0', '--no-renames', commit],
        { encoding: 'utf8', maxBuffer: 20 * 1024 * 1024 },
      ).split('\n'),
    )
    .filter((line) => line.startsWith('+') && !line.startsWith('+++'))
    .join('\n');
  for (const { label, expression } of sensitivePatterns) {
    expression.lastIndex = 0;
    if (expression.test(addedLines)) errors.push(`branch history: possible ${label}`);
  }
}

if (errors.length > 0) {
  console.error('public-boundary check failed:');
  for (const error of errors) console.error(`  - ${error}`);
  process.exit(1);
}

console.log(`public-boundary check passed (${tracked.length} files checked)`);
