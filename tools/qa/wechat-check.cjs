// Local-only QA driver. Does not upload, publish, clear storage, or change source.
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const project = path.resolve(__dirname, '../..');
const output = path.join(project, 'outputs/qa-fixes-20261208');
fs.mkdirSync(output, { recursive: true });
const [mode, name = 'snapshot'] = process.argv.slice(2);
const cli = '/Applications/wechatwebdevtools.app/Contents/MacOS/wechatide';
let args;
if (mode === 'eval') {
  const fn = require('./wechat-runtime.cjs');
  args = ['automation_evaluate', '--fn-source', `function(){return new Promise(function(resolve,reject){
    var started=Date.now();function ready(){var w=GameGlobal.__gameContextWindow;
      if(w&&w.cc&&w.cc.director.getScene()) {try{Promise.resolve((${fn.toString()})(${JSON.stringify(name)})).then(resolve,reject);}catch(error){reject(error);}return;}
      if(Date.now()-started>15000){reject(new Error('QA startup readiness timeout'));return;}setTimeout(ready,100);
    }ready();});}`];
} else if (mode === 'logs') {
  args = ['get_simulator_console', '--command', 'grep -n .'];
} else if (mode === 'network') {
  args = ['get_simulator_network', '--command', 'grep -n .'];
} else if (mode === 'screenshot') {
  args = ['simulator_screenshot', '--path', path.join(output, name + '.jpg')];
} else if (mode === 'tap') {
  const coords = process.argv.slice(4).map(Number);
  if (coords.length !== 4 || coords.some(n => !Number.isFinite(n))) throw Error('tap requires x y imageWidth imageHeight');
  args = ['automation_game_action', '--action', 'tap', '--x', String(coords[0]), '--y', String(coords[1]),
    '--coordinate-space', 'image', '--image-width', String(coords[2]), '--image-height', String(coords[3])];
} else throw new Error('Mode must be eval/logs/network/screenshot');
const result = spawnSync(cli, ['-c', 'Codex', ...args, '--project', path.join(project, 'build/wechatgame')], {
  encoding: 'utf8', timeout: 45000, maxBuffer: 8 * 1024 * 1024,
});
if (mode === 'network' && result.status === 0) {
  result.stdout = JSON.stringify(require('./sanitize-network.cjs')(result.stdout), null, 2);
}
const record = { capturedAt: new Date().toISOString(), mode, name, exitCode: result.status,
  stdout: result.stdout, stderr: result.stderr, error: result.error?.message };
fs.writeFileSync(path.join(output, `${mode}-${name}.json`), JSON.stringify(record, null, 2));
if (mode === 'eval' && /soak/.test(name)) {
  try {
    const data = JSON.parse(result.stdout), value = data.result?.result;
    console.log(JSON.stringify(value ? { ...value, timeline: value.timeline ? `[${value.timeline.length} detailed snapshots in evidence file]` : undefined } : data, null, 2));
  } catch { process.stdout.write(result.stdout || ''); }
} else process.stdout.write(result.stdout || '');
if (result.stderr) process.stderr.write(result.stderr);
if (result.status !== 0) process.exitCode = 1;
