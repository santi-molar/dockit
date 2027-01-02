// Dispositivos por WiFi, en la página de la PC (/pc): activarlo, instalar la app, vincular con un código y elegir qué puede hacer cada uno.
// Va aparte de pc.js, que es de los accesos. El servidor está en server/modules/wifi.
(function () {
  'use strict';
  var SK = window.SK, $ = SK.$, E = null, firma = '', tCodigo = 0, pedido = 0;
  var PERMISOS = [['notificaciones', SK.t('Leer las notificaciones')], ['energia', SK.t('Apagar la PC')], ['control', SK.t('Controlar la PC')], ['claude', SK.t('Responderle a Claude')]];

  function boton(clase, texto, fn) { var b = SK.texto('button', clase, texto); b.type = 'button'; if (fn) b.addEventListener('click', fn); return b; }
  function motivo(s, d, otro) { return d && d.reason ? d.reason : s === 0 ? SK.t('Dockit no responde: fijate que esté abierto en la PC') : otro; }
  function cuando(t) {
    var m = Math.floor((Date.now() - t) / 60000), d = new Date(t);
    return m < 60 ? SK.t('Visto hace un rato') : m < 1440 ? SK.t('Visto hace {0} h', Math.floor(m / 60)) : SK.t('Visto el {0}/{1}', d.getDate(), d.getMonth() + 1);
  }
  // Toda respuesta trae el estado completo. n descarta las que llegan tarde.
  function pedir(m, u, cuerpo, listo) {
    var n = ++pedido;
    SK.lx(m, u, cuerpo, function (s, d) {
      if (s === 200 && d && n === pedido) { E = d; pintar(); }
      if (s !== 200 && m !== 'GET') { SK.pc.avisar(motivo(s, d, SK.t('No se pudo guardar el cambio'))); firma = ''; leer(); }
      if (listo) listo(s, d);
    });
  }
  function leer() { pedir('GET', '/api/wifi'); }

  function pintar() {
    var p = $('wifi'), f = JSON.stringify([E.activo, E.error, E.direcciones, !!E.app, E.dispositivos.map(function (d) { return [d.id, d.nombre, d.conectado, d.notificaciones, d.energia, d.control, d.claude, d.formato, d.vieja, d.conectado ? 0 : cuando(d.visto)]; })]), c, foco;
    if (f === firma) return;
    firma = f;
    foco = document.activeElement && p.contains(document.activeElement) ? document.activeElement.getAttribute('data-clave') : null;
    p.textContent = '';
    c = p.appendChild(SK.el('div', 'wifi-cabeza'));
    c.appendChild(SK.texto('h3', '', SK.t('Por WiFi')));
    if (E.activo && !E.error) clave(c.appendChild(boton('boton principal', SK.t('Vincular un dispositivo'), abrirCodigo)), 'vincular');
    if (E.activo && !E.error && E.app) clave(c.appendChild(boton('boton', SK.t('Instalar la app'), function () { abrirApp(false); })), 'app');
    clave(c.appendChild(boton('boton', E.activo ? SK.t('Desactivar') : SK.t('Activar'), function () { pedir('POST', '/api/wifi', { activo: !E.activo }); })), 'activo');
    if (E.error) p.appendChild(SK.texto('p', 'nota mal', E.error));
    else if (!E.activo) p.appendChild(SK.texto('p', 'nota', SK.t('Para usar Dockit desde una tablet o un celular sin cable, con la app de Dockit. Funciona solo en la red de tu casa y cada dispositivo se vincula con un código.')));
    else if (!E.dispositivos.length) p.appendChild(SK.texto('p', 'nota', SK.t('Todavía no hay dispositivos vinculados. Si Windows pregunta por el acceso a la red, permitilo.')));
    if (E.activo && !E.error && E.firewall && !E.dispositivos.some(function (d) { return d.conectado; })) p.appendChild(SK.texto('p', 'nota', SK.t('Si el dispositivo no encuentra la PC, el firewall puede estar frenándolo. Para permitirlo: {0}', E.firewall)));
    if (E.activo) E.dispositivos.forEach(fila);
    if (E.activo && E.dispositivos.length) SK.notaFormato(p);
    if (E.activo && E.dispositivos.length) p.appendChild(SK.texto('p', 'nota', SK.t('Por WiFi no se pueden cambiar los accesos ni las cuentas conectadas. Lo que está marcado es lo que ese dispositivo puede hacer además de lo común.')));
    if (foco) { c = p.querySelector('[data-clave="' + foco + '"]'); if (c) c.focus(); }

    function clave(b, k) { b.setAttribute('data-clave', k); return b; }
    function fila(d) {
      var r = p.appendChild(SK.el('div', 'wifi-fila')), t, bs;
      r.insertAdjacentHTML('beforeend', SK.icono('celular', 24));
      t = r.appendChild(SK.el('div', 'wifi-nombre'));
      t.appendChild(SK.texto('b', '', d.nombre));
      t.appendChild(SK.texto('span', d.conectado ? 'bien' : '', d.conectado ? SK.t('Conectado') : cuando(d.visto)));
      bs = r.appendChild(SK.el('div', 'wifi-botones'));
      if (d.vieja) clave(bs.appendChild(boton('boton principal', SK.t('Actualizar la app'), function () { abrirApp(true); })), d.id + 'app');
      PERMISOS.forEach(function (x) {
        var b = clave(bs.appendChild(boton('chip', x[1], function () { var o = { id: d.id }; o[x[0]] = !d[x[0]]; pedir('POST', '/api/wifi/dispositivo', o); })), d.id + x[0]);
        b.setAttribute('aria-pressed', d[x[0]] ? 'true' : 'false');
        b.setAttribute('aria-label', SK.t('{0} desde {1}', x[1], d.nombre));
      });
      clave(bs.appendChild(boton('boton peligro', SK.t('Quitar'), function () {
        SK.pc.confirmar(SK.t('¿Quitar {0}?', d.nombre), SK.t('Se desconecta ahora. Para volver a usarlo por WiFi hay que vincularlo de nuevo.'), SK.t('Quitar'), function () {
          pedir('POST', '/api/wifi/dispositivo', { id: d.id, quitar: true }, function (s) { if (s === 200) SK.pc.avisar(SK.t('{0} se quitó', d.nombre)); });
        });
      })), d.id + 'quitar');
      SK.filaFormato(r, d.nombre, d.id, d.formato, function (f) { pedir('POST', '/api/wifi/dispositivo', { id: d.id, formato: f }); });
    }
  }

  // ---------- Instalar la app ----------
  // La dirección funciona solo mientras este diálogo está abierto (server/modules/wifi/entrega.js).
  // vieja: el dispositivo ya está vinculado y solo hay que actualizarla.
  var tApp = 0;
  function abrirApp(vieja) {
    pedir('POST', '/api/wifi/apk', null, function (s) {
      var d = $('instalar'), f, u, q;
      if (s !== 200) return;
      d.textContent = '';
      d.appendChild(SK.texto('h2', '', vieja ? SK.t('Actualizar la app') : SK.t('Instalar la app'))).id = 'ins-titulo';
      if (E.direcciones.length) {
        u = E.direcciones.map(function (x) { return x + ':' + E.puerto + '/apk'; });
        d.appendChild(SK.texto('p', 'nota', SK.t('Con el dispositivo en el mismo WiFi que la PC, escaneá este código con la cámara:')));
        q = d.appendChild(SK.el('div', 'qr', SK.qr('http://' + u[0])));
        q.setAttribute('role', 'img'); q.setAttribute('aria-label', SK.t('Código QR de {0}', u[0]));
        d.appendChild(SK.texto('p', 'nota centro', SK.t('O escribí esta dirección en su navegador:')));
        d.appendChild(SK.texto('p', 'direccion', u[0]));
        if (u.length > 1) d.appendChild(SK.texto('p', 'nota', SK.t('Si no abre, probá con {0}', u.slice(1).join(SK.t(' o ')))));
        d.appendChild(SK.texto('p', 'nota', vieja ? SK.t('Actualizala desde el dispositivo: sigue vinculado, no hace falta otro código.') : SK.t('Cuando esté instalada, abrila y seguí con el código para vincularla.')));
      } else d.appendChild(SK.texto('p', 'nota mal', SK.t('La PC no está conectada a ninguna red.')));
      f = d.appendChild(SK.el('div', 'fila'));
      f.appendChild(boton('boton', SK.t('Cerrar'), function () { d.close(); }));
      if (u && !vieja) f.appendChild(boton('boton principal', SK.t('Ya la instalé'), function () { d.close(); abrirCodigo(); }));
      if (!d.open) d.showModal();
      clearInterval(tApp);
      tApp = setInterval(function () { SK.lx('POST', '/api/wifi/apk'); }, 60000);   // sigue abierta mientras se ve
    });
  }
  $('instalar').addEventListener('close', function () { clearInterval(tApp); SK.lx('DELETE', '/api/wifi/apk'); });

  // ---------- Código ----------
  function abrirCodigo() {
    pedir('POST', '/api/wifi/codigo', null, function (s) { if (s === 200 && !$('codigo').open) { $('codigo').showModal(); } if (s === 200) verCodigo(); });
  }
  function verCodigo() {
    var d = $('codigo'), f, hasta = E.codigo ? Date.now() + E.codigo.resta * 1000 : 0, resta;
    clearInterval(tCodigo);
    d.textContent = '';
    d.appendChild(SK.texto('h2', '', E.codigo ? SK.t('Vincular un dispositivo') : E.agotado ? SK.t('Demasiados intentos') : SK.t('El código venció'))).id = 'cod-titulo';
    if (E.codigo) {
      d.appendChild(SK.texto('p', 'nota', SK.t('Abrí Dockit en el dispositivo, conectado al mismo WiFi que la PC, y escribí este código:')));
      d.appendChild(SK.texto('p', 'codigo', E.codigo.codigo.slice(0, 3) + ' ' + E.codigo.codigo.slice(3)));
      resta = d.appendChild(SK.texto('p', 'nota centro', ''));
      if (E.direcciones.length) d.appendChild(SK.texto('p', 'nota', SK.t('Si el dispositivo no encuentra la PC, escribí ahí esta dirección: {0}', E.direcciones.join(SK.t(' o ')))));
    } else d.appendChild(SK.texto('p', 'nota', E.agotado ? SK.t('El código se escribió mal 5 veces y ya no sirve. Generá otro para seguir.') : SK.t('Cada código dura 2 minutos. Generá otro para seguir.')));
    f = d.appendChild(SK.el('div', 'fila'));
    f.appendChild(boton('boton', E.codigo ? SK.t('Cancelar') : SK.t('Cerrar'), function () { d.close(); }));
    if (!E.codigo) f.appendChild(boton('boton principal', SK.t('Generar otro código'), abrirCodigo));
    if (!E.codigo) return;
    function contar() {
      var s = Math.max(0, Math.round((hasta - Date.now()) / 1000));
      resta.textContent = SK.t('Vence en {0}', Math.floor(s / 60) + ':' + (s % 60 < 10 ? '0' : '') + s % 60);
    }
    contar();
    var n = 0, actual = E.codigo.codigo;
    tCodigo = setInterval(function () {
      contar();
      if (++n % 2) return;   // cada 2 s se fija si el celular ya se vinculó
      pedir('GET', '/api/wifi', null, function (s) {
        if (s !== 200 || !d.open || (E.codigo && E.codigo.codigo === actual)) return;
        if (E.vinculado) { d.close(); SK.pc.avisar(SK.t('{0} quedó vinculado', E.vinculado)); preguntarControl(E.vinculadoId, E.vinculado); } else verCodigo();
      });
    }, 1000);
  }
  // Recién vinculado: es el único permiso que se pregunta, porque sin él el control remoto no abre. Se cambia después en la lista.
  function preguntarControl(id, nombre) {
    SK.pc.confirmar(SK.t('¿Usar {0} como mouse y teclado?', nombre), SK.t('Va a poder mover el mouse, hacer clic y escribir en esta PC desde el control remoto. Se puede cambiar cuando quieras, acá en Dispositivos.'), SK.t('Permitir'), function () {
      pedir('POST', '/api/wifi/dispositivo', { id: id, control: true });
    }, true, SK.t('Ahora no'));
  }
  $('codigo').addEventListener('close', function () {
    clearInterval(tCodigo);
    if (E && E.codigo) pedir('DELETE', '/api/wifi/codigo');   // cerrado sin usar: deja de servir
  });

  leer();
  setInterval(function () { if (!document.hidden && !$('codigo').open && !$('instalar').open) leer(); }, 5000);
})();
