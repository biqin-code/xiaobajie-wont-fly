// Retain network metadata only; never persist SDK tokens, headers, or request bodies.
const fs = require('node:fs');
function summarize(stdout) {
  const payload = JSON.parse(stdout);
  const text = payload.result;
  if (typeof text !== 'string') return payload;
  return { ok: payload.ok, tool: payload.tool, records: text.split('\n').filter(Boolean).map(line => {
    const parsed = JSON.parse(line.replace(/^\d+:/, ''));
    const d = parsed.detail || {};
    const u = new URL(d.url);
    return { type: parsed.type, method: d.method, url: u.origin + u.pathname, status: d.status, duration: d.duration };
  }), note: 'Only URL path, method, status, duration retained. Headers, bodies, tokens, query strings excluded.' };
}
module.exports = summarize;
if (require.main === module) {
  const p = require('node:path').resolve(__dirname, '../../outputs/qa-20261208/network-soak-network.json');
  const record = JSON.parse(fs.readFileSync(p,'utf8'));
  record.stdout = JSON.stringify(summarize(record.stdout));
  fs.writeFileSync(p, JSON.stringify(record,null,2));
  console.log(record.stdout);
}
