'use strict';
// Valida el frontend (web/) para la tablet: Chrome 106 / Android 6 y las reglas de rendimiento de GUIA-ESTILO.md.
// No hay transpilación: el JavaScript se escribe en ES5 y este paso lo comprueba. Uso: npm run build
var fs = require('fs'), path = require('path'), vm = require('vm');
var WEB = path.join(__dirname, '..', 'web'), errores = [], total = 0;

function archivos(dir) { return fs.readdirSync(dir).reduce(function (a, n) { var p = path.join(dir, n); return a.concat(fs.statSync(p).isDirectory() ? archivos(p) : [p]); }, []); }

// JavaScript: solo ES5 (+ XMLHttpRequest para pedir datos).
var JS = [
  [/=>/, 'función flecha (=>)'], [/\?\.[A-Za-z_$(\[]/, 'encadenamiento opcional (?.)'], [/\?\?/, 'operador ??'],
  [/`/, 'plantilla de texto (`)'], [/\b(let|const)\s/, 'let / const'], [/\basync\s+function|\bawait\s/, 'async / await'],
  [/\bclass\s+[A-Z]/, 'class'], [/\.\.\.[A-Za-z_$]/, 'spread / rest (...)'], [/\bfetch\(/, 'fetch (se usa XMLHttpRequest)'],
  [/setProperty\(\s*['"](?:-webkit-)?(?:transition|animation)|\.cssText\s*=.*\b(?:transition|animation)\b|\.webkitTransition\s*=|\.style\.animation\s*=|\.animate\(/, 'animación por fuera de las clases (usar SK.animar o .style.transition)'],
  [/\bPromise\b/, 'Promise'], [/\.(includes|startsWith|endsWith|padStart)\(/, 'método de cadena/arreglo moderno'], [/\bObject\.(assign|entries|values)\b/, 'Object.assign/entries/values']
];
// CSS: nada de blur, degradados, filtros ni sombras difusas (GUIA-ESTILO.md §1). Las dos excepciones de la guía
// se marcan en la misma línea con el comentario /* permitido: … */.
var CSS = [
  [/backdrop-filter/, 'backdrop-filter'], [/(^|[\s;{])filter\s*:/, 'filter'], [/mix-blend-mode/, 'mix-blend-mode'], [/(^|[\s;{])-?(webkit-)?mask/, 'máscara'],
  [/(linear|radial|conic)-gradient/, 'degradado'], [/background-image\s*:\s*url/, 'imagen de fondo'],
  [/box-shadow\s*:[^;]*\d+px\s+\d+px\s+[1-9]/, 'sombra difusa (box-shadow con blur)']
];
// Animaciones (GUIA-ESTILO.md §7): solo transform y opacity. Se revisan las transiciones (transition y
// transition-property, nunca `all`) y lo que cambia dentro de cada @keyframes. Excepción: /* permitido: … */.
var ANIMABLE = { transform: 1, opacity: 1, none: 1 };
// Transiciones puestas desde JS (el.style.transition = '…'): cada texto de la línea que nombra algo debe ser
// transform, opacity o none; se ignoran duraciones, curvas y var(--…).
var NO_PROPIEDAD = /^(var\(|[.\-]?\d|ms$|s$|linear$|ease|step|cubic-bezier|inherit$|initial$|unset$)/;
function revisarTransicionJs(rel, src) {
  src.split('\n').forEach(function (l, i) {
    if (!/\.(?:style\.)?transition(?:Property)?\s*=[^=]/.test(l) || /\/\*\s*permitido:/.test(l)) return;
    var valor = l.slice(l.search(/transition(?:Property)?\s*=/)).replace(/^[^=]*=/, '').split(';')[0];   // solo lo asignado
    (valor.match(/'[^']*'|"[^"]*"/g) || []).forEach(function (lit) {
      lit.slice(1, -1).split(',').forEach(function (parte) {
        var p = parte.trim().split(/\s+/)[0];
        if (p && !NO_PROPIEDAD.test(p) && !ANIMABLE[p]) errores.push(rel + ' línea ' + (i + 1) + ': transición de "' + p + '" desde JS (solo transform y opacity)');
      });
    });
  });
}
function revisarMovimiento(rel, src) {
  var lineas = src.split('\n');
  lineas.forEach(function (l, i) {
    var m = /(?:^|[\s;{])transition(-property)?\s*:\s*([^;}]+)/.exec(l);
    if (!m || /\/\*\s*permitido:/.test(l)) return;
    m[2].replace(/!important/, '').split(',').forEach(function (parte) {
      var p = parte.trim().split(/\s+/)[0];
      if (p && !ANIMABLE[p]) errores.push(rel + ' línea ' + (i + 1) + ': transición de "' + p + '" (solo transform y opacity)');
    });
  });
  var re = /@keyframes\s+([\w-]+)\s*\{/g, k;
  while ((k = re.exec(src))) {
    var i = re.lastIndex, nivel = 1, ini = i;
    while (i < src.length && nivel) { if (src[i] === '{') nivel++; else if (src[i] === '}') nivel--; i++; }
    var cuerpo = src.slice(ini, i - 1), linea = src.slice(0, k.index).split('\n').length;
    if (/\/\*\s*permitido:/.test(src.split('\n')[linea - 1])) continue;
    cuerpo.replace(/\{([^{}]*)\}/g, function (x, decl) {
      decl.split(';').forEach(function (d) {
        var p = d.split(':')[0].trim();
        if (p && !ANIMABLE[p]) errores.push(rel + ' línea ' + linea + ': @keyframes ' + k[1] + ' anima "' + p + '" (solo transform y opacity)');
      });
      return x;
    });
  }
}
function revisar(rel, src, reglas) {
  src.split('\n').forEach(function (l, i) {
    if (/\/\*\s*permitido:/.test(l)) return;
    reglas.forEach(function (c) { if (c[0].test(l)) errores.push(rel + ' línea ' + (i + 1) + ': ' + c[1]); });
  });
}

var lista = fs.existsSync(WEB) ? archivos(WEB) : [];
lista.forEach(function (f) {
  var rel = path.relative(WEB, f), ext = path.extname(f).toLowerCase();
  if (ext !== '.js' && ext !== '.css' && ext !== '.html') return;
  var src = fs.readFileSync(f, 'utf8'); total += src.length;
  if (ext === '.js') {
    try { new vm.Script(src, { filename: rel }); } catch (e) { errores.push(rel + ': error de sintaxis: ' + e.message); }
    revisar(rel, src, JS);
    revisarTransicionJs(rel, src);
  } else if (ext === '.css') { revisar(rel, src, CSS); revisarMovimiento(rel, src); }
  else {
    // HTML: los <style> y <script> en línea siguen las mismas reglas.
    src.replace(/<style[^>]*>([\s\S]*?)<\/style>/gi, function (x, css) { revisar(rel + ' (style)', css, CSS); revisarMovimiento(rel + ' (style)', css); return x; });
    src.replace(/<script[^>]*>([\s\S]*?)<\/script>/gi, function (x, js) { revisar(rel + ' (script)', js, JS); revisarTransicionJs(rel + ' (script)', js); return x; });
  }
});
if (errores.length) { console.error('web/ con problemas:\n- ' + errores.join('\n- ')); process.exit(1); }
console.log('web/ OK (' + Math.round(total / 1024) + ' KB en ' + lista.length + ' archivos): sintaxis válida, solo ES5, sin efectos prohibidos y solo transform/opacity animados.');
