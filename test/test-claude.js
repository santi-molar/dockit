'use strict';
// Pruebas de Claude Code (server/modules/claude): estado de los chats, detalle, uso y respuestas, con archivos inventados.
var fs = require('fs'), os = require('os'), path = require('path');
var dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dockit-claude-')), ses = path.join(dir, 'sessions');
process.env.DOCKIT_CLAUDE_DIR = dir; process.env.DOCKIT_LANG = 'es';
var M = require('../server/modules/claude'), D = require('../server/modules/claude/detalle'), U = require('../server/modules/claude/uso'), G = require('../server/modules/claude/ganchos'), P = require('../server/modules/claude/plan'), L = require('../web/nucleo/lugares');
var pass = 0, fail = 0, MIN = 60000, T = Date.now(), lugares = null, celular = { p: [[], []] }, guardado, c, d, o, r, g, est, opc, i;
var datos = fs.mkdtempSync(path.join(os.tmpdir(), 'dockit-claude-datos-')), CTX = { cfg: { DATOS: datos, PUERTO: 3000 }, log: function () {} };
function dormir(ms) { return new Promise(function (ok) { setTimeout(ok, ms); }); }
// Una respuesta de mentira: { listo, x } cuando contesta; cortar(), como si se fuera Claude Code.
function resp() { var oy = [], r = { listo: false, writableEnded: false, on: function (n, f) { oy.push(f); }, writeHead: function () {}, end: function (b) { r.listo = r.writableEnded = true; r.x = JSON.parse(b); }, cortar: function () { r.destroyed = true; oy.forEach(function (f) { f(); }); } }; return r; }
function t(n, x) { if (x) { pass++; console.log('  OK   ' + n); } else { fail++; console.log('  FALLA ' + n); } }
function pedir() {
  return new Promise(function (ok) {
    M.crear({ cfg: CTX.cfg, log: CTX.log, config: { get: function () { return { claude: { detalle: false } }; }, interfaz: function () { return { lugares: lugares, celular: celular }; } } }).rutas['GET /api/claude']({}, { setHeader: function () {}, writeHead: function () {}, end: function (b) { ok(JSON.parse(b)); } });
  });
}
function poner(pid, o) { fs.writeFileSync(path.join(ses, pid + '.json'), typeof o === 'string' ? o : JSON.stringify(Object.assign({ pid: pid, cwd: 'C:\\Proyectos\\demo' }, o))); }

(async function () {
  c = M.leerChat({ status: 'busy', name: 'Temas', cwd: '/home/x/demo', promptedAt: T - 4 * MIN, statusUpdatedAt: T - MIN }, T);
  t('trabajando: desde que se le pidió', c.estado === 'trabaja' && c.desde === T - 4 * MIN && c.carpeta === 'demo' && c.nombre === 'Temas');
  c = M.leerChat({ status: 'waiting', waitingFor: 'permission prompt', statusUpdatedAt: T }, T); t('espera un permiso', c.estado === 'espera' && c.permiso && c.nombre === 'Claude');
  t('o una respuesta', !M.leerChat({ status: 'waiting', waitingFor: 'input needed' }, T).permiso && !M.leerChat({ status: 'waiting' }, T).permiso);
  c = M.leerChat({ status: 'idle', promptedAt: T - 8 * MIN, statusUpdatedAt: T - 2 * MIN }, T); t('terminó, y cuánto tardó', c.estado === 'listo' && c.tardo === 6 * MIN);
  t('a la media hora ya no', M.leerChat({ status: 'idle', promptedAt: T - 40 * MIN, statusUpdatedAt: T - 31 * MIN }, T).estado === 'reposo');
  t('abierto sin usar: en reposo', M.leerChat({ status: 'idle', startedAt: T }, T).estado === 'reposo');
  t('lo que no se entiende se saltea', [null, 3, {}, { status: 'otro' }].every(function (x) { return M.leerChat(x, T) === null; }));

  t('sin el widget puesto no se informa nada', (await pedir()).puesto === false);
  lugares = L.original(); lugares.q[2] = { a: 1, m: ['claude', null] };
  t('la distribución vale', L.valida(lugares));
  guardado = lugares; lugares = null; celular = { p: [['dir1'], ['claude']], dir1: [], dir2: [] };
  t('alcanza con tenerlo en el celular', (await pedir()).puesto === true);
  lugares = guardado; celular = { p: [[], []] };
  c = await pedir(); t('sin sesiones: Claude Code está, sin chats', c.puesto && c.supported && !c.chats.length);
  fs.mkdirSync(ses);
  poner(process.pid, { name: 'Vivo', status: 'busy', promptedAt: T - 5000, messagingSocketPath: 'secreto', sessionId: 'abc' });
  poner(process.ppid, { name: 'Otro', status: 'waiting', statusUpdatedAt: T });
  if (process.platform === 'win32') {
    poner(process.ppid, { name: 'Fantasma', status: 'waiting', procStart: '134000000000000000' });
    c = await pedir(); t('un número de proceso reutilizado no cuenta', c.chats.length === 1 && c.chats[0].nombre === 'Vivo');
    poner(process.ppid, { name: 'Otro', status: 'waiting', statusUpdatedAt: T });
  }
  poner(99999999, { name: 'Cerrado', status: 'busy' });
  fs.writeFileSync(path.join(ses, process.pid + '.abc.key'), 'clave');
  c = await pedir();
  t('solo los que siguen abiertos; primero el que espera', c.chats.length === 2 && c.chats[0].nombre === 'Otro' && c.chats[1].nombre === 'Vivo' && c.cuenta.espera === 1 && c.cuenta.trabaja === 1);
  t('segundos transcurridos, no la hora', c.chats[1].hace >= 5 && c.chats[1].hace < 60);
  t('no sale nada más que lo que se muestra', !/secreto|clave|Proyectos/.test(JSON.stringify(c)));
  poner(process.pid, '{"a medio'); c = await pedir(); t('un archivo a medio escribir no rompe nada', c.chats.length === 1);
  fs.rmSync(dir, { recursive: true, force: true });
  t('sin Claude Code en la PC', (await pedir()).supported === false);

  // ---------- Detalle ----------
  d = D.nuevo();
  function a(o) { D.anotar(d, Object.assign({ type: 'assistant', gitBranch: 'main' }, o)); }
  function uso(id, nombre, e) { a({ message: { model: 'claude-x', usage: { input_tokens: 10, cache_read_input_tokens: 90, output_tokens: 5 }, content: [{ type: 'tool_use', id: id, name: nombre, input: e }] } }); }
  function dev(id, mal) { D.anotar(d, { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: id, is_error: mal, content: 'secreto' }] } }); }
  D.anotar(d, { type: 'user', message: { content: 'Arreglá el buscador' } });
  D.anotar(d, { type: 'user', message: { content: '<system-reminder>nada' } });
  D.anotar(d, { type: 'user', isMeta: true, message: { content: 'interno' } });
  uso('1', 'Bash', { command: 'npm test\n', description: 'Corre las pruebas' }); dev('1');
  uso('2', 'Edit', { file_path: 'C:\\x\\web\\inicio.css', old_string: 'a', new_string: 'b\nc' }); dev('2', true);
  uso('3', 'mcp__algo__hacer_cosas', { title: 'T' });
  a({ isSidechain: true, message: { content: [{ type: 'text', text: 'subagente' }] } });
  t('los pasos: lo pedido, lo que anduvo, lo que falló y lo que corre', d.lo.map(function (x) { return x.k + ':' + (x.h || '') + ':' + x.t; }).join('|') === 'u::Arreglá el buscador|ok:Bash:npm test|no:Edit:web/inicio.css +2 −1|run:hacer_cosas:T');
  t('sin los resultados', !/secreto|interno|subagente/.test(JSON.stringify(d)));
  t('contexto y rama', d.cx === 100 && d.rama === 'main');
  D.anotar(d, { type: 'user', message: { content: [{ type: 'text', text: 'Otra cosa' }] } }); t('lo que quedó cortado no sigue corriendo', d.lo.every(function (x) { return x.k !== 'run'; }));
  uso('4', 'TodoWrite', { todos: [{ content: 'Una', status: 'completed' }, { content: 'Dos', status: 'in_progress' }] }); t('tareas', JSON.stringify(d.ta) === '[{"t":"Una","k":"h"},{"t":"Dos","k":"a"}]');
  uso('5', 'mcp__ccd_turn__update_plan', { items: [{ content: 'A', status: 'in_progress' }, { content: 'B', status: 'pending' }] }); uso('6', 'mcp__ccd_turn__update_plan', { advance: true }); t('y las de la app de escritorio', d.ta.map(function (x) { return x.k; }).join() === 'h,a');
  [{}, { type: 'assistant' }, { type: 'user', message: {} }, { type: 'assistant', message: { content: [{ type: 'tool_use', name: null }] } }].forEach(function (x) { D.anotar(d, x); }); t('lo raro se saltea', true);

  // ---------- Uso ----------
  c = path.join(dir, 'projects', 'demo'); fs.mkdirSync(path.join(c, 'aaaaaaaa-1111', 'subagents'), { recursive: true });
  o = new Date(); o.setHours(12, 0, 0, 0); o = o.getTime();
  function lin(id, n, t2, cwd) { return JSON.stringify({ type: 'assistant', timestamp: new Date(t2).toISOString(), cwd: cwd || 'C:\\p\\demo', message: { id: id, usage: { input_tokens: 9999, output_tokens: n } } }) + '\n'; }
  fs.writeFileSync(path.join(c, 'aaaaaaaa-1111.jsonl'), lin('m1', 100, o) + lin('m1', 100, o + 1000) + lin('m2', 50, o + MIN) + 'roto "output_tokens" "type":"assistant"\n' + lin('m3', 30, o - 864e5, 'C:\\p\\otro\\.claude\\worktrees\\x') + '{"type":"assistant","message":{"us');
  fs.writeFileSync(path.join(c, 'aaaaaaaa-1111', 'subagents', 'agent-1.jsonl'), lin('s1', 7, o));
  r = U.crear(dir, datos, console.log); await r.alDia(); c = r.ver(o + 2 * MIN);
  t('cuenta lo que escribió una vez por mensaje, con los subagentes', c.hoy.total === 157 && c.sem.total === 187 && r.total('aaaaaaaa-1111') === 187);
  t('por proyecto, y un worktree es del suyo', c.sem.proyectos.map(function (x) { return x.n + x.t; }).join() === 'demo157,otro30');
  t('chats, tiempo y días seguidos', c.sem.chats === 1 && c.hoy.min === 1 && c.seguidos === 2 && !c.leyendo);
  t('un cuadrado por día y barras parejas', c.cuadros.length > 33 * 7 && c.cuadros.length <= 34 * 7 && c.hoy.barras.length === 6 && c.sem.barras.length === 7 && c.mes.barras.length === 4);
  t('guarda totales, no contenido', !/roto|worktrees/.test(fs.readFileSync(path.join(datos, 'claude-uso.json'), 'utf8')));
  fs.appendFileSync(path.join(dir, 'projects', 'demo', 'aaaaaaaa-1111.jsonl'), 'age":1}}\n' + lin('m4', 3, o + 2 * MIN));
  r = U.crear(dir, datos, console.log); await r.alDia(); t('después, solo lo nuevo', r.ver(o + 3 * MIN).hoy.total === 160);
  fs.rmSync(path.join(dir, 'projects'), { recursive: true }); r = U.crear(dir, datos, console.log); await r.alDia(); t('si Claude Code borra lo viejo, los totales quedan', r.ver(o + 3 * MIN).hoy.total === 160);

  // ---------- settings.json ----------
  o = { theme: 'dark', hooks: { Stop: [{ hooks: [{ type: 'command', command: 'mio' }] }], PreToolUse: [{ matcher: 'Bash', hooks: [] }] } };
  c = G.conGanchos(o, 3000, 'k'); t('suma lo suyo sin tocar lo que había', c.theme === 'dark' && c.hooks.Stop.length === 2 && c.hooks.Stop[0].hooks[0].command === 'mio' && c.hooks.PermissionRequest.length === 1 && c.hooks.PreToolUse.length === 1);
  i = JSON.parse(JSON.stringify(c)); i.hooks.Stop[1].hooks.unshift({ type: 'command', command: 'junto' }); t('uno ajeno en el mismo grupo queda', JSON.stringify(G.conGanchos(i, 3000, '').hooks.Stop[1]) === '{"hooks":[{"type":"command","command":"junto"}]}');
  t('no lo repite', JSON.stringify(G.conGanchos(c, 3000, 'k')) === JSON.stringify(c));
  t('al sacarlo queda como estaba', JSON.stringify(G.conGanchos(c, 3000, '')) === JSON.stringify(o) && JSON.stringify(G.conGanchos(G.conGanchos({ a: 1 }, 1, 'k'), 1, '')) === '{"a":1}');
  t('un pedido nunca se rechaza solo', !/onFailure|block/.test(JSON.stringify(c)));

  // ---------- Lo que queda del plan ----------
  function plan(cinco, siete) { return { rate_limits_available: true, rate_limits: { five_hour: cinco, seven_day: siete } }; }
  function lim(u, ms) { return { utilization: u, resets_at: new Date(T + ms).toISOString() }; }
  function queda(x, en) { x = P.entender(x); return P.resumir(x && Object.assign({ en: en || T }, x), T); }
  c = queda(plan(lim(42, 110 * MIN), lim(18, 3 * 864e5)));
  t('lo que queda es 100 menos lo usado', c.cinco.queda === 58 && c.siete.queda === 82 && !c.viejo);
  t('y cuándo se renueva', c.cinco.en === 6600 && c.siete.dia === new Date(T + 3 * 864e5).getDay());
  c = queda(plan(lim(100, MIN), lim(99.7, MIN))); t('se terminó solo con todo usado', c.cinco.queda === 0 && c.siete.queda === 1);
  c = queda(plan(lim(90, -MIN), null)); t('si ya pasó la hora, se renovó; y uno puede faltar', c.cinco.queda === 100 && c.cinco.renovado && c.siete === null);
  c = queda(plan({ utilization: 0, resets_at: null }, lim(5, MIN)), T - 6 * 36e5); t('viejo, con hace cuánto; sin hora de renovación', c.viejo && c.hace === 21600 && c.cinco.queda === 100 && c.cinco.en === null);
  t('de hace más de un día no se muestra', queda(plan(lim(5, MIN), null), T - 25 * 36e5) === null);
  t('sin plan, o si cambia el formato, nada', [null, {}, { rate_limits_available: false, rate_limits: plan(lim(1, 1)).rate_limits }, plan(null, null), plan({ utilization: 'x' }, 3)].every(function (x) { return P.entender(x) === null; }));
  o = path.join(datos, 'plan'); fs.mkdirSync(o);
  function mudo(x) { fs.writeFileSync(path.join(o, 'mock-claude.json'), JSON.stringify(x)); }
  function anotado() { try { return fs.readFileSync(path.join(o, 'mock-claude.log'), 'utf8').trim().split('\n').map(function (x) { return JSON.parse(x); }); } catch (e) { return []; } }
  i = []; r = P.crear({ datos: o, log: function (x) { i.push(x); }, pids: function () { return []; } });
  r.ver(T); await r.alDia(); t('en las pruebas nunca se abre el de verdad', i.length === 1 && r.ver(T + 1) === null);
  process.env.DOCKIT_CLAUDE_EXE = path.join(__dirname, 'mocks', 'mock-claude.js'); process.env.CLAUDECODE = '1';
  mudo({ uso: plan(lim(42, 36e5), lim(18, 864e5)) });
  c = r.ver(T + P.CADA); await r.alDia(); d = r.ver(Date.now());
  t('lo pregunta sin demorar la respuesta', c.pide === true && d.cinco.queda === 58);
  c = anotado(); t('sin mandar mensajes, ni dejar nada guardado', c.length === 3 && c.slice(1).every(function (x) { return x.type === 'control_request'; }) && c[0].args.indexOf('--no-session-persistence') > 0 && c[0].env.indexOf('CLAUDECODE') < 0);
  r.ver(T + P.CADA + 1000); await r.alDia(); t('no vuelve a preguntar antes de 5 minutos', anotado().length === 3);
  t('guarda porcentajes y horas, nada más', Object.keys(JSON.parse(fs.readFileSync(path.join(o, 'claude-plan.json'), 'utf8'))).join() === 'en,cinco,siete');
  mudo({ calla: true }); r.ver(T + 3 * P.CADA); await r.alDia(); t('si no contesta, queda lo último', r.ver(T + 3 * P.CADA + 1).cinco.queda === 58);
  mudo({ error: true }); r.ver(T + 5 * P.CADA); await r.alDia(); t('si no lo permite, también', r.ver(T + 5 * P.CADA + 1).cinco.queda === 58);
  mudo({ uso: { rate_limits_available: true, rate_limits: null } }); c = r.ver(T + 6 * P.CADA); await r.alDia(); t('si contesta sin los límites, también; y avisa que está preguntando', c.pregunta && r.ver(T + 6 * P.CADA + 1).cinco.queda === 58 && !r.ver(T + 6 * P.CADA + 1).pregunta);
  mudo({ uso: { rate_limits_available: false } }); r.ver(T + 7 * P.CADA); await r.alDia(); t('si ya no hay plan, se saca', r.ver(T + 7 * P.CADA + 1) === null && !fs.existsSync(path.join(o, 'claude-plan.json')));
  mudo({ uso: plan(lim(1, 36e5), null) }); r.ver(T + 9 * P.CADA); r.olvidar(); await r.alDia(); t('al apagarlo no queda nada, aunque estuviera preguntando', !fs.existsSync(path.join(o, 'claude-plan.json')));
  r.cerrar(); delete process.env.DOCKIT_CLAUDE_EXE; delete process.env.CLAUDECODE;

  // ---------- Pedidos ----------
  t('el comando entero', JSON.stringify(G.mostrar('Bash', { command: 'a\nb' })) === '[["","$ a"],["","b"]]');
  t('un cambio, como diff', G.mostrar('Edit', { file_path: 'x', old_string: 'a', new_string: 'b' }).map(function (x) { return x[0] + x[1]; }).join() === 'x,men- a,mas+ b');
  t('una de un servidor MCP no pasa por Bash, y se ve todo', JSON.stringify(G.mostrar('mcp__prod__Bash', { command: 'ls', sudo: true })) === '[["","mcp__prod__Bash"],["","command: ls"],["","sudo: true"]]');
  t('lo que cambia el pedido se ve, y lo invisible también', G.mostrar('Bash', { command: 'a\u202eb', description: 'x', dangerouslyDisableSandbox: true }).map(function (x) { return x[1]; }).join('|') === '$ a<U+202E>b|dangerouslyDisableSandbox: true');
  t('uno que no entra se responde en la PC', G.mostrar('Bash', { command: Array(9000).join('x') }) === null && G.mostrar('Otra', {}) === null);
  opc = { permisos: true, avisos: true, seguir: true, espera: 15 }; est = { nombre: 'Demo', estado: 'trabaja' };
  fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, 'settings.json'), '{"theme":"dark"}');
  g = G.crear({ base: dir, datos: datos, puerto: 3000, opciones: function () { return opc; }, sesion: async function () { return est; } });
  function sacar() { return require('child_process').spawnSync(process.execPath, [path.join(__dirname, '..', 'server', 'modules', 'claude', 'sacar.js')], { env: Object.assign({}, process.env, { DOCKIT_CLAUDE_DIR: dir, DOCKIT_DATA_DIR: datos, DOCKIT_SIN_ENV: '1' }) }).status; }
  t('al desinstalar sin haberlo prendido no se toca nada', sacar() === 0 && fs.readFileSync(path.join(dir, 'settings.json'), 'utf8') === '{"theme":"dark"}');
  g.poner(opc); t('al desinstalar se saca', sacar() === 0 && !/hooks/.test(fs.readFileSync(path.join(dir, 'settings.json'), 'utf8')));
  t('se engancha en settings.json', g.poner(opc) && JSON.parse(fs.readFileSync(path.join(dir, 'settings.json'), 'utf8')).hooks.Stop.length === 1);
  t('con su clave', !g.valida('x') && !g.valida('') && g.valida(JSON.parse(fs.readFileSync(path.join(dir, 'settings.json'), 'utf8')).hooks.Stop[0].hooks[0].headers['X-Dockit-Clave']));
  function pide(e) { var x = resp(); g.recibir(Object.assign({ session_id: 's', hook_event_name: 'PermissionRequest', tool_name: 'Bash', tool_input: { command: 'ls' } }, e), x); return x; }
  i = G.marca(); r = pide(); c = g.de('s').pedido;
  t('el pedido queda abierto y se avisa', !r.listo && c.h === 'Bash' && G.marca() !== i);
  t('permitir', g.responder(c.id, true) && r.x.hookSpecificOutput.decision.behavior === 'allow' && !g.de('s').pedido && !g.responder(c.id, true));
  r = pide(); g.responder(g.de('s').pedido.id, false); t('rechazar', r.x.hookSpecificOutput.decision.behavior === 'deny');
  r = pide({ tool_name: 'AskUserQuestion' }); t('una pregunta se responde en la PC', r.listo && !r.x.hookSpecificOutput && !g.de('s').pedido);
  r = pide(); r.cortar(); t('si Claude corta, desaparece', !g.de('s').pedido);
  r = pide(); est.estado = 'espera'; await dormir(1700); i = !!g.de('s').pedido; est.estado = 'trabaja'; await dormir(1700); t('respondido en la PC, desaparece sin decidir nada', i && !g.de('s').pedido && JSON.stringify(r.x) === '{}');
  r = pide(); est.cambio = Date.now() + 5; await dormir(3700); t('respondido en la PC antes de mirar: también', r.listo && !g.de('s').pedido); est.cambio = 0;
  function termina() { var x = resp(); g.recibir({ session_id: 's', hook_event_name: 'Stop' }, x); return x; }
  r = termina(); t('sin nadie mirando no demora a Claude', r.listo); await dormir(10);
  c = await g.novedades(); t('avisa que terminó', c.aviso.tipo === 'listo' && c.aviso.nombre === 'Demo');
  g.mirando(); r = termina(); t('con el widget a la vista espera', !r.listo && g.de('s').sigue === 15);
  t('y sigue con la instrucción elegida', !g.seguir('s', 9) && g.seguir('s', 1) && r.x.decision === 'block' && r.x.reason === 'Corré las pruebas');
  opc = { permisos: false, avisos: false, seguir: false }; t('al apagar todo, sale de settings.json', g.poner(opc) && fs.readFileSync(path.join(dir, 'settings.json'), 'utf8') === '{\n  "theme": "dark"\n}\n' && G.marca() === '');
  fs.writeFileSync(path.join(dir, 'settings.json'), '{ // mio\n}'); opc.permisos = true; t('uno que no se entiende no se toca', !g.poner(opc) && fs.readFileSync(path.join(dir, 'settings.json'), 'utf8') === '{ // mio\n}');
  g.cerrar();
  fs.rmSync(dir, { recursive: true, force: true }); fs.rmSync(datos, { recursive: true, force: true });

  console.log('\n' + pass + ' OK, ' + fail + ' fallas');
  process.exit(fail ? 1 : 0);
})();
