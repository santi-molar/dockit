'use strict';
// Pruebas de la cuenta del pomodoro (web/screens/inicio/pomodoro.js), sin DOM.
var P = require('../web/screens/inicio/pomodoro.js');
var pass = 0, fail = 0, C = { foco: 25, corto: 5, rondas: 2 }, T = 1e12, MIN = 60000, e, r;
function t(n, c) { if (c) { pass++; console.log('  OK   ' + n); } else { fail++; console.log('  FALLA ' + n); } }

e = P.nuevo(C); t('empieza en pausa, con el enfoque entero', e.fase === 'foco' && e.ronda === 1 && e.queda === 1500 && !e.hasta && P.valido(e));
e = P.alternar(e, T); t('en marcha baja', P.falta(e, T) === 1500 && P.falta(e, T + 1000) === 1499 && P.falta(e, T + 1500) === 1499);
r = P.alternar(e, T + 10 * MIN); t('en pausa queda quieto', r.queda === 900 && !r.hasta && P.falta(r, T + 99 * MIN) === 900);
t('y sigue desde ahí', P.falta(P.alternar(r, T + 60 * MIN), T + 61 * MIN) === 840);
t('antes del final no cambia nada', P.alDia(e, C, T + 25 * MIN - 1).e === e);
r = P.alDia(e, C, T + 25 * MIN); t('al final pasa al descanso, andando', r.e.fase === 'corto' && r.e.ronda === 1 && r.e.hasta === T + 30 * MIN && r.fin === T + 25 * MIN);
r = P.alDia(e, C, T + 32 * MIN); t('dormido: se pone al día', r.e.fase === 'foco' && r.e.ronda === 2 && P.falta(r.e, T + 32 * MIN) === 23 * 60 && r.fin === T + 30 * MIN);
r = P.alDia(e, C, T + 900 * MIN); t('después de la última ronda se detiene', r.e.fase === 'foco' && r.e.ronda === 1 && !r.e.hasta && r.e.queda === 1500 && r.fin === T + 60 * MIN);
r = P.sigue(e, C, T + MIN); t('saltar en marcha sigue en marcha', r.fase === 'corto' && r.hasta === T + 6 * MIN);
r = P.sigue(P.nuevo(C), C, T); t('saltar en pausa queda en pausa', r.fase === 'corto' && !r.hasta && r.queda === 300);
r = P.reiniciar(r, C, T); t('reiniciar una fase entera vuelve a la primera ronda', r.fase === 'foco' && r.ronda === 1);
r = P.reiniciar(P.alternar(P.nuevo(C, 'corto', 2), T), C, T + MIN); t('reiniciar en marcha: la misma fase, entera y en pausa', r.fase === 'corto' && r.ronda === 2 && r.queda === 300 && !r.hasta);
C = { foco: 50, corto: 10, rondas: 1 };
t('tiempos nuevos: lo que no empezó los toma', P.ajustar(P.nuevo(P.FABRICA), C, T).queda === 3000);
r = P.ajustar(P.nuevo(P.FABRICA, 'foco', 4), C, T); t('y la ronda no se pasa del total', r.ronda === 1);
t('lo que está en marcha termina como estaba', P.ajustar(e, C, T + MIN).hasta === e.hasta && P.sigue(e, C, T).total === 600);
r = P.alDia(e, C, T - 60 * MIN); t('si el reloj se atrasa, no falta más que la fase', P.falta(r.e, T - 60 * MIN) === 1500 && r.e.hasta === T - 35 * MIN);
t('lo guardado que no sirve se descarta', [null, {}, { fase: 'x' }, { fase: 'foco', ronda: 1, total: 1500, queda: 9999, hasta: 0 }, { fase: 'foco', ronda: 1, total: 1500, queda: 1, hasta: null }].every(function (x) { return !P.valido(x); }));

console.log('\n' + pass + ' OK, ' + fail + ' fallas');
process.exit(fail ? 1 : 0);
