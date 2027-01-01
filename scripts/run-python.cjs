'use strict';
const { spawnSync } = require('node:child_process');
const args = process.argv.slice(2);
for (const [cmd, prefix] of [['python3', []], ['python', []], ['py', ['-3']]]) {
  const probe = spawnSync(cmd, [...prefix, '--version'], { stdio: 'ignore' });
  if (probe.status === 0) {
    const result = spawnSync(cmd, [...prefix, ...args], { stdio: 'inherit' });
    process.exit(result.status ?? 1);
  }
}
console.error('Python 3 is required to run ' + args.join(' '));
process.exit(1);
