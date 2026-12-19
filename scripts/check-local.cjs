// Run all independent checks, even if a previous step failed.
const { spawnSync } = require('node:child_process');
const steps = [
  ['Audit des sources', ['run','audit:source']],
  ['Types de Core', ['run','typecheck:core']],
  ['Compilation', ['run','build']],
  ['Tests', ['test']],
  ['Audit npm', ['audit']],
  ['Lint', ['run','lint']],
];
const results = [];
for (const [label,args] of steps) {
  console.log(`\n=== ${label} ===`);
  const result = spawnSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', args, { stdio: 'inherit', shell: process.platform === 'win32' });
  if (result.error) console.error(result.error.message);
  results.push([label, result.status === 0]);
  if (result.signal === 'SIGINT' || result.signal === 'SIGTERM') process.exit(130);
}
console.log('\n=== Résumé CLU ===');
for (const [label,ok] of results) console.log(`${ok?'OK':'ÉCHEC'} — ${label}`);
process.exitCode = results.every(([,ok])=>ok) ? 0 : 1;
