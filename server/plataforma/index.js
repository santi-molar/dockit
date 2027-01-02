'use strict';
// Lo que cambia según el sistema. Lo de Windows sigue en cada módulo, como siempre; lo de Linux está en linux.js, y los
// módulos lo usan si LINUX es true. En Linux, los ayudantes (medios, audio, control…) son subcomandos de un solo programa, el de
// la app (linux/), con los mismos pedidos y respuestas que los de C#.
// puede(cosa): si esta PC lo tiene. En Windows, todo.
var WIN = process.platform === 'win32', LINUX = process.platform === 'linux', L = LINUX ? require('./linux') : null;

module.exports = {
  WIN: WIN, LINUX: LINUX, linux: L,
  puede: function (cosa) { return WIN || !!(L && L.puede(cosa)); }
};
