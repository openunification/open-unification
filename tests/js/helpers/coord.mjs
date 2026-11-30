// Test helpers: a local bare git repository standing in for GitHub, and a runner for the real reservation bot.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';

export function gitOk() { return spawnSync('git', ['--version']).status === 0; }
export function makeRemote() {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'ou-coord-'));
  const bare = path.join(d, 'remote.git');
  spawnSync('git', ['init', '-q', '--bare', bare]);
  return { d, bare };
}
export function cloneFor(remote, name) {
  const dir = path.join(remote.d, name);
  spawnSync('git', ['clone', '-q', remote.bare, dir]);
  return dir;
}
export function runBot(root, coordDir, env) {
  return new Promise((resolve) => {
    const p = spawn(process.execPath, [path.join(root, 'tools', 'reserve-bot.mjs')], { cwd: root, env: { ...process.env, OU_NO_GITHUB: '1', OU_COORD_DIR: coordDir, ...env } });
    let out = ''; let errOut = '';
    p.stdout.on('data', (b) => { out += b; });
    p.stderr.on('data', (b) => { errOut += b; });
    p.on('close', (code) => resolve({ code, out, err: errOut }));
  });
}
export function remoteState(remote) {
  const r = spawnSync('git', ['--git-dir', remote.bare, 'show', 'coordination:reservations/state.json'], { encoding: 'utf8' });
  return r.status === 0 ? JSON.parse(r.stdout) : null;
}
