const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'../..');
const logPath=path.join(root,'temp/builder/log/wechatgame12-8-2026 15-49.log');
const text=fs.readFileSync(logPath,'utf8');
const lines=text.split(/\r?\n|\r/).filter(l=>/Finished|Error: Exit process|build-project-total|build task\(wechatgame\)/.test(l));
const report={date:'2026-12-08',creator:'3.8.8',platform:'wechatgame',debug:false,cliExitCode:36,
  result:'Cocos documented success: code 36. Prior QA interpretation corrected; CI wrappers normalize this to zero.',
  sourceLog:path.relative(root,logPath),evidence:lines,
  lockedLibrary:JSON.parse(fs.readFileSync(path.join(root,'build/wechatgame/project.config.json'),'utf8')).libVersion};
fs.writeFileSync(path.join(root,'outputs/qa-20261208/build-evidence.json'),JSON.stringify(report,null,2));
console.log(JSON.stringify(report,null,2));
