const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const root = path.resolve(__dirname, '../..');
const out = path.join(root, 'outputs/qa-fixes-20261208');
fs.mkdirSync(out, { recursive: true });
function walk(dir) { return fs.existsSync(dir) ? fs.readdirSync(dir, { withFileTypes:true }).flatMap(e => e.isDirectory() ? walk(path.join(dir,e.name)) : [path.join(dir,e.name)]) : []; }
function relative(p) { return path.relative(root,p); }
const src = walk(path.join(root,'assets/scripts')).filter(p=>p.endsWith('.ts'));
const built = walk(path.join(root,'build/wechatgame'));
const totals = {};
for (const p of built) {
  const rel = path.relative(path.join(root,'build/wechatgame'),p), parts = rel.split(path.sep);
  const pack = parts[0] === 'subpackages' ? 'subpackage/' + parts[1] : 'main';
  totals[pack] = (totals[pack] || 0) + fs.statSync(p).size;
}
const patterns = [
  ['private-key', /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/],
  ['aws-access-id', /\bAKIA[0-9A-Z]{16}\b/],
  ['wechat-app-secret', /(?:appsecret|app_secret)\s*[:=]\s*["'][a-f0-9]{32}["']/i],
  ['openai-key', /\bsk-(?:proj-)?[a-zA-Z0-9_-]{30,}\b/],
  ['credential-literal', /(?:password|access_token|refresh_token)\s*[:=]\s*["'][^"']{12,}["']/i],
];
const findings = [], apiCalls = [], manifests=[];
for (const p of [...src, ...built.filter(p=>/\.(js|json|map)$/.test(p))]) {
  const text = fs.readFileSync(p,'utf8');
  for (const [kind, regex] of patterns) if (regex.test(text)) findings.push({ file:relative(p), kind, value:'[redacted]' });
  if (src.includes(p)) {
    for (const match of text.matchAll(/\b(?:wx\.(?:request|uploadFile|downloadFile|connectSocket|getUserInfo|getUserProfile|getLocation|login|createRewardedVideoAd)|eval\s*\(|new\s+Function\s*\()/g)) apiCalls.push({ file:relative(p), expression:match[0] });
    manifests.push({ file:relative(p), bytes:fs.statSync(p).size, sha256:crypto.createHash('sha256').update(text).digest('hex') });
  }
}
const sensitiveFiles = built.filter(p=>/(^|\/)(?:\.env(?:\..*)?|id_rsa|.*\.(?:pem|p12|key))$/.test(p)).map(relative);
const maps = built.filter(p=>p.endsWith('.map')).map(relative);
const pngs=walk(path.join(root,'assets/resources')).filter(p=>p.endsWith('.png')).map(p=>{
  const b=fs.readFileSync(p); const width=b.readUInt32BE(16),height=b.readUInt32BE(20);
  return { file:relative(p),width,height,bytes:b.length,rgbaBytes:width*height*4 };
});
const audio=walk(path.join(root,'assets/resources/audio')).filter(p=>/\.(wav|mp3|m4a|ogg)$/.test(p)).map(p=>{
  const result=spawnSync('/usr/bin/afinfo',[p],{encoding:'utf8'});const info=result.stdout||'';
  return { file:relative(p),bytes:fs.statSync(p).size,duration:Number(info.match(/estimated duration:\s*([\d.]+)/)?.[1]),bitrate:Number(info.match(/bit rate:\s*(\d+)/)?.[1]) };
});
const config=JSON.parse(fs.readFileSync(path.join(root,'build/wechatgame/project.config.json'),'utf8'));
const game=JSON.parse(fs.readFileSync(path.join(root,'build/wechatgame/game.json'),'utf8'));
const tsc=spawnSync('node',['/Applications/Cocos/Creator/3.8.8/CocosCreator.app/Contents/Resources/app.asar.unpacked/node_modules/typescript/lib/tsc.js','--noEmit','-p',path.join(root,'tsconfig.json')],{encoding:'utf8'});
const report={date:'2026-12-08',manifest:manifests,sourceFiles:src.length,builtFiles:built.length,packBytes:totals,totalBytes:Object.values(totals).reduce((a,b)=>a+b,0),
  checks:{mainUnder4MiB:totals.main<4*1024*1024,totalUnder30MiB:Object.values(totals).reduce((a,b)=>a+b,0)<30*1024*1024,
    sourceMapCount:maps.length,sensitiveFiles,credentialMatches:findings,customSensitiveOrNetworkCalls:apiCalls,urlCheck:config.setting.urlCheck,
    appId:config.appid,libVersion:config.libVersion,pluginDeclarations:game.plugins||{},remoteServer:game.remoteServer||null,declaredPermissions:game.permission||{},
    debugScenes:walk(path.join(root,'assets/scenes')).filter(p=>p.endsWith('.scene')).map(p=>({file:relative(p),profilerEnabled:/"showProfiler"\s*:\s*true/.test(fs.readFileSync(p,'utf8'))}))},
  texture:{count:pngs.length,totalRgbaEstimate:pngs.reduce((a,p)=>a+p.rgbaBytes,0),maxWidth:Math.max(...pngs.map(p=>p.width)),maxHeight:Math.max(...pngs.map(p=>p.height)),large:pngs.filter(p=>p.width>2048||p.height>2048)},
  audio,tsc:{exitCode:tsc.status,output:tsc.stdout+tsc.stderr}};
fs.writeFileSync(path.join(out,'asset-security-audit.json'),JSON.stringify(report,null,2));
console.log(JSON.stringify({...report,manifest:undefined},null,2));
