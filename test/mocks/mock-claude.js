'use strict';
// Un Claude Code de mentira para lo que queda del plan (server/modules/claude/plan.js): contesta a los pedidos de control con lo que diga
// el archivo mock-claude.json de su carpeta: { uso: la respuesta de get_usage, calla: no contesta }. Anota ahí mismo cómo lo abrieron.
var fs = require('fs'), o = {}, resto = '';
try { o = JSON.parse(fs.readFileSync('mock-claude.json', 'utf8')); } catch (e) { /* sin plan */ }
fs.appendFileSync('mock-claude.log', JSON.stringify({ args: process.argv.slice(2), env: Object.keys(process.env).filter(function (k) { return /^CLAUDE/i.test(k); }) }) + '\n');
process.stdin.setEncoding('utf8');
process.stdin.on('data', function (d) {
  var l = (resto + d).split('\n');
  resto = l.pop();
  l.forEach(function (x) {
    x = JSON.parse(x);
    fs.appendFileSync('mock-claude.log', JSON.stringify(x) + '\n');
    if (o.calla) return process.exit(1);
    console.log('{"type":"system"}');
    console.log(JSON.stringify({ type: 'control_response', response: o.error && x.request.subtype === 'get_usage' ? { subtype: 'error', request_id: x.request_id, error: 'no' } : { subtype: 'success', request_id: x.request_id, response: x.request.subtype === 'get_usage' ? o.uso : {} } }));
  });
});
process.stdin.on('end', function () { process.exit(0); });
