// Cocos documents exit 36 as success; normalize it for npm/CI without hiding errors.
const fs = require('node:fs');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const creator = '/Applications/Cocos/Creator/3.8.8/CocosCreator.app/Contents/MacOS/CocosCreator';
const tsc = '/Applications/Cocos/Creator/3.8.8/CocosCreator.app/Contents/Resources/app.asar.unpacked/node_modules/typescript/lib/tsc.js';
const output = path.join(root, 'outputs/qa-fixes-20261208');
fs.mkdirSync(output, { recursive: true });
const check = spawnSync(process.execPath, [tsc, '--noEmit', '-p', path.join(root, 'tsconfig.json')], { encoding: 'utf8' });
if (check.status !== 0) { process.stderr.write(check.stdout + check.stderr); process.exit(check.status || 1); }
const options = 'platform=wechatgame;taskName=wechatgame;buildPath=project://build;outputName=wechatgame;debug=false;mainBundleCompressionType=subpackage;packages={"wechatgame":{"appid":"wxd058f34961e60fa5","orientation":"portrait","separateEngine":false,"buildSubPackage":true}}';
const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;
const logPath = path.join(output, 'cocos-build.log');
const log = fs.createWriteStream(logPath);
let transcript = '';
console.log('[build] TypeScript passed. Building release WeChat game...');
const task = spawn(creator, ['--project', root, '--build', options], { cwd: root, env });
for (const stream of [task.stdout, task.stderr]) stream.on('data', chunk => { transcript += chunk; log.write(chunk); });
task.on('error', error => { console.error(error); log.end(); process.exitCode = 1; });
task.on('close', code => {
  log.end();
  const required = ['game.js', 'game.json', 'project.config.json'];
  let valid = required.every(file => fs.existsSync(path.join(root, 'build/wechatgame', file)));
  if (valid) {
    const config = JSON.parse(fs.readFileSync(path.join(root, 'build/wechatgame/project.config.json'), 'utf8'));
    valid = config.appid === 'wxd058f34961e60fa5' && config.libVersion === '3.18.1';
  }
  const success = (code === 36 || code === 0) && /build Task \(wechatgame\) Finished/.test(transcript) && valid;
  const result = { date: new Date().toISOString(), creatorExitCode: code, normalizedExitCode: success ? 0 : 1,
    typecheck: 'passed', success, outputsValid: valid, logPath,
    exitCodeReference: 'https://docs.cocos.com/creator/3.8/manual/en/editor/publish/publish-in-command-line.html' };
  fs.writeFileSync(path.join(output, 'build-result.json'), JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result, null, 2));
  if (!success) console.error(transcript.slice(-5000));
  process.exitCode = success ? 0 : 1;
});
