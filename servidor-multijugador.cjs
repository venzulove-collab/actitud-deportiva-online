// ACTITUD DEPORTIVA - Servidor de carreras en línea
// Sin dependencias: sirve index.html y gestiona salas por WebSocket.
// Uso: node servidor-multijugador.cjs   (o doble clic si está asociado a Node)
// Los jugadores abren http://IP_DEL_ANFITRION:8765 en su navegador.

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const os = require('os');

const PUERTO = Number(process.env.PORT) || 8765;
const RAIZ = __dirname;
const TIPOS = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.cjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon'
};

// ---------- SERVIDOR WEB (sirve el juego) ----------
const servidor = http.createServer((req, res) => {
  let ruta = decodeURIComponent((req.url || '/').split('?')[0]);
  if (ruta === '/') ruta = '/index.html';
  const archivo = path.normalize(path.join(RAIZ, ruta));
  if (!archivo.startsWith(RAIZ)) {
    res.writeHead(403); res.end('Acceso denegado'); return;
  }
  fs.readFile(archivo, (err, datos) => {
    if (err) { res.writeHead(404); res.end('No encontrado'); return; }
    res.writeHead(200, {
      'Content-Type': TIPOS[path.extname(archivo).toLowerCase()] || 'application/octet-stream',
      'Cache-Control': 'no-cache'
    });
    res.end(datos);
  });
});

// ---------- SALAS ----------
const salas = new Map();
let siguienteId = 1;

function nuevoCodigo() {
  let codigo;
  do { codigo = String(1000 + Math.floor(Math.random() * 9000)); } while (salas.has(codigo));
  return codigo;
}
function listaSala(sala) {
  return [...sala.jugadores.values()].map(j => ({ id: j.id, nombre: j.nombre }));
}
function cupoSala(sala) {
  return Math.min(4, Math.max(2, Number(sala.meta) || 2));
}
function enviar(jugador, obj) {
  const ws = jugador.ws;
  if (ws && !ws.destroyed && ws.writable) ws.write(marco(JSON.stringify(obj)));
}
function difundir(sala, obj, excepto) {
  for (const j of sala.jugadores.values()) if (j !== excepto) enviar(j, obj);
}
function marco(texto) {
  const datos = Buffer.from(texto, 'utf8');
  let cabecera;
  if (datos.length < 126) {
    cabecera = Buffer.from([0x81, datos.length]);
  } else if (datos.length < 65536) {
    cabecera = Buffer.alloc(4); cabecera[0] = 0x81; cabecera[1] = 126; cabecera.writeUInt16BE(datos.length, 2);
  } else {
    cabecera = Buffer.alloc(10); cabecera[0] = 0x81; cabecera[1] = 127; cabecera.writeBigUInt64BE(BigInt(datos.length), 2);
  }
  return Buffer.concat([cabecera, datos]);
}

function salirSala(jugador) {
  const codigo = jugador.sala;
  if (!codigo) return;
  jugador.sala = null;
  const sala = salas.get(codigo);
  if (!sala) return;
  sala.jugadores.delete(jugador.id);
  if (sala.jugadores.size === 0) { salas.delete(codigo); return; }
  if (sala.hostId === jugador.id) sala.hostId = sala.jugadores.keys().next().value;
  difundir(sala, { t: 'jugadores', lista: listaSala(sala), hostId: sala.hostId, meta: cupoSala(sala), humanoides: sala.humanoides });
}

function manejar(jugador, m) {
  if (!m || typeof m !== 'object') return;

  if (m.t === 'crear' || m.t === 'unir') {
    if (jugador.sala) { enviar(jugador, { t: 'error', mensaje: 'Ya estás en una sala.' }); return; }
    jugador.nombre = String(m.nombre || 'JUGADOR').slice(0, 14).trim() || 'JUGADOR';

    let codigo;
    if (m.t === 'crear') {
      codigo = nuevoCodigo();
      salas.set(codigo, { codigo, jugadores: new Map(), hostId: jugador.id, meta: 2, humanoides: null });
    } else {
      codigo = String(m.codigo || '').replace(/\D/g, '').slice(0, 4);
      if (!/^\d{4}$/.test(codigo) || !salas.has(codigo)) {
        enviar(jugador, { t: 'error', mensaje: 'No existe una sala con ese código.' }); return;
      }
      const existente = salas.get(codigo);
      if (existente.jugadores.size >= 4) {
        enviar(jugador, { t: 'error', mensaje: 'La sala ya tiene 4 jugadores.' }); return;
      }
    }

    const sala = salas.get(codigo);
    jugador.sala = codigo;
    sala.jugadores.set(jugador.id, jugador);
    enviar(jugador, {
      t: 'bienvenido', id: jugador.id, codigo,
      host: jugador.id === sala.hostId, hostId: sala.hostId,
      lista: listaSala(sala), meta: cupoSala(sala), humanoides: sala.humanoides
    });
    difundir(sala, { t: 'jugadores', lista: listaSala(sala), hostId: sala.hostId, meta: cupoSala(sala), humanoides: sala.humanoides });
    console.log('[SALA ' + codigo + '] ' + jugador.nombre + ' entró · ' + sala.jugadores.size + '/4');
    return;
  }

  if (!jugador.sala) return;
  const sala = salas.get(jugador.sala);
  if (!sala) return;

  if (m.t === 'inicio') {
    if (jugador.id !== sala.hostId) return;
    const cupo = cupoSala(sala);
    if (sala.jugadores.size < cupo) {
      enviar(jugador, { t: 'error', mensaje: 'Faltan jugadores: ' + sala.jugadores.size + '/' + cupo + '. La carrera no puede iniciar.' });
      return;
    }
    const config = m.config && typeof m.config === 'object' ? m.config : {};
    difundir(sala, { t: 'inicio', de: jugador.id, config, lista: listaSala(sala) }, jugador);
    console.log('[SALA ' + sala.codigo + '] Carrera iniciada por ' + jugador.nombre);
  } else if (m.t === 'meta') {
    if (jugador.id !== sala.hostId) return;
    sala.meta = Math.min(4, Math.max(2, Number(m.n) || 2));
    difundir(sala, { t: 'meta', n: sala.meta, de: jugador.id });
  } else if (m.t === 'humanoides') {
    if (jugador.id !== sala.hostId) return;
    sala.humanoides = (m.n === null || m.n === undefined || m.n === '') ? null : Math.min(99, Math.max(0, Math.round(Number(m.n) || 0)));
    difundir(sala, { t: 'humanoides', n: sala.humanoides, de: jugador.id });
  } else if (m.t === 'estado') {
    if (!m.datos || typeof m.datos !== 'object') return;
    difundir(sala, { t: 'estado', de: jugador.id, datos: m.datos }, jugador);
  } else if (m.t === 'voz') {
    if (typeof m.a !== 'string' || !m.a.length || m.a.length > 12000) return;
    difundir(sala, { t: 'voz', de: jugador.id, a: m.a }, jugador);
  } else if (m.t === 'fin') {
    difundir(sala, { t: 'fin', de: jugador.id, pos: Number(m.pos) || 0, tiempo: Number(m.tiempo) || 0 }, jugador);
  } else if (m.t === 'salir') {
    salirSala(jugador);
    enviar(jugador, { t: 'fuera' });
  }
}

// ---------- WEBSOCKET (implementación mínima RFC 6455) ----------
servidor.on('upgrade', (req, socket) => {
  if ((req.headers.upgrade || '').toLowerCase() !== 'websocket' || !req.headers['sec-websocket-key']) {
    socket.destroy(); return;
  }
  const aceptar = crypto.createHash('sha1')
    .update(req.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11')
    .digest('base64');
  socket.write(
    'HTTP/1.1 101 Switching Protocols\r\n' +
    'Upgrade: websocket\r\n' +
    'Connection: Upgrade\r\n' +
    'Sec-WebSocket-Accept: ' + aceptar + '\r\n\r\n'
  );
  socket.setNoDelay(true);

  const jugador = { id: siguienteId++, ws: socket, nombre: 'JUGADOR', sala: null };
  let buffer = Buffer.alloc(0);

  socket.on('data', chunk => {
    buffer = Buffer.concat([buffer, chunk]);
    if (buffer.length > 65536) { socket.destroy(); return; }

    while (true) {
      if (buffer.length < 2) break;
      const opcode = buffer[0] & 0x0f;
      let longitud = buffer[1] & 0x7f;
      let offset = 2;

      if (longitud === 126) {
        if (buffer.length < 4) break;
        longitud = buffer.readUInt16BE(2); offset = 4;
      } else if (longitud === 127) {
        if (buffer.length < 10) break;
        longitud = Number(buffer.readBigUInt64BE(2)); offset = 10;
      }
      if (longitud > 65536) { socket.destroy(); return; }
      if (!(buffer[1] & 0x80)) { socket.destroy(); return; }
      if (buffer.length < offset + 4 + longitud) break;

      const mascara = buffer.slice(offset, offset + 4); offset += 4;
      const datos = Buffer.allocUnsafe(longitud);
      for (let i = 0; i < longitud; i++) datos[i] = buffer[offset + i] ^ mascara[i & 3];
      buffer = buffer.slice(offset + longitud);

      if (opcode === 0x8) { cerrar(); return; }
      if (opcode === 0x9) {
        const pong = Buffer.alloc(2 + datos.length);
        pong[0] = 0x8a; pong[1] = datos.length; datos.copy(pong, 2);
        socket.write(pong);
      } else if (opcode === 0x1) {
        let m; try { m = JSON.parse(datos.toString('utf8')); } catch (e) { continue; }
        manejar(jugador, m);
      }
    }
  });

  function cerrar() {
    salirSala(jugador);
    try { socket.write(Buffer.from([0x88, 0x00])); } catch (e) {}
    socket.end();
  }
  socket.on('close', () => salirSala(jugador));
  socket.on('error', () => salirSala(jugador));
});

// ---------- ARRANQUE ----------
servidor.listen(PUERTO, '0.0.0.0', () => {
  const ips = [];
  for (const lista of Object.values(os.networkInterfaces())) {
    for (const red of lista || []) {
      if (red.family === 'IPv4' && !red.internal) ips.push(red.address);
    }
  }
  console.log('');
  console.log('=====================================================');
  console.log(' ACTITUD DEPORTIVA · SERVIDOR EN LÍNEA LISTO');
  console.log('=====================================================');
  console.log(' En este computador:  http://localhost:' + PUERTO);
  ips.forEach(ip => console.log(' En la red local:     http://' + ip + ':' + PUERTO));
  console.log('');
  console.log(' Abre el juego en cada PC con esa dirección.');
  console.log(' El anfitrión crea la sala y comparte el código de 4 cifras.');
  console.log(' Para internet, abre el puerto ' + PUERTO + ' en el router/módem.');
  console.log(' Mantén esta ventana abierta durante las carreras.');
  console.log('=====================================================');
  console.log('');
});
