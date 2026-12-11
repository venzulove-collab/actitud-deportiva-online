// Patinaje Racing 3D - servidor multijugador
// Compatible con el protocolo utilizado por index.html.
// No requiere paquetes externos: utiliza únicamente módulos nativos de Node.js.

'use strict';

const http = require('http');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const PORT = Number(process.env.PORT || 8765);
const MAX_FRAME = 2 * 1024 * 1024;
const salas = new Map();
const clientes = new Set();

function enviar(ws, objeto) {
  if (!ws || ws.readyState !== 1) return;
  const payload = Buffer.from(JSON.stringify(objeto));
  let cabecera;
  if (payload.length < 126) {
    cabecera = Buffer.from([0x81, payload.length]);
  } else if (payload.length < 65536) {
    cabecera = Buffer.alloc(4);
    cabecera[0] = 0x81; cabecera[1] = 126; cabecera.writeUInt16BE(payload.length, 2);
  } else {
    cabecera = Buffer.alloc(10);
    cabecera[0] = 0x81; cabecera[1] = 127; cabecera.writeBigUInt64BE(BigInt(payload.length), 2);
  }
  try { ws.socket.write(Buffer.concat([cabecera, payload])); } catch (_) {}
}

function cerrar(ws) {
  if (!ws || ws.readyState !== 1) return;
  ws.readyState = 3;
  try { ws.socket.end(); } catch (_) {}
}

function listaSala(sala) {
  return sala.jugadores.map(j => ({
    id: j.id,
    nombre: j.nombre,
    nom: j.nombre,
    host: j.id === sala.hostId,
    conectado: !!j.ws
  }));
}

function difundir(sala, objeto, excluirId = null) {
  const mensaje = JSON.stringify(objeto);
  for (const j of sala.jugadores) {
    if (j.id !== excluirId && j.ws && j.ws.readyState === 1) enviar(j.ws, JSON.parse(mensaje));
  }
}

function difundirJugadores(sala) {
  difundir(sala, {
    t: 'jugadores',
    lista: listaSala(sala),
    hostId: sala.hostId,
    meta: sala.meta,
    humanoides: sala.humanoides
  });
}

function buscarJugador(ws) {
  for (const sala of salas.values()) {
    const jugador = sala.jugadores.find(j => j.ws === ws);
    if (jugador) return { sala, jugador };
  }
  return null;
}

function codigoDisponible() {
  for (let i = 0; i < 100; i++) {
    const codigo = String(1000 + crypto.randomInt(0, 9000));
    if (!salas.has(codigo)) return codigo;
  }
  throw new Error('No hay códigos de sala disponibles.');
}

function enviarBienvenida(sala, jugador) {
  enviar(jugador.ws, {
    t: 'bienvenido',
    id: jugador.id,
    host: jugador.id === sala.hostId,
    hostId: sala.hostId,
    codigo: sala.codigo,
    meta: sala.meta,
    humanoides: sala.humanoides,
    lista: listaSala(sala)
  });
}

function eliminarJugador(sala, jugador) {
  sala.jugadores = sala.jugadores.filter(j => j !== jugador);
  if (sala.jugadores.length === 0) {
    salas.delete(sala.codigo);
    return;
  }
  if (sala.hostId === jugador.id) sala.hostId = sala.jugadores[0].id;
  difundirJugadores(sala);
}

function error(ws, mensaje) {
  enviar(ws, { t: 'error', mensaje });
}

function procesar(ws, m) {
  if (!m || typeof m !== 'object' || typeof m.t !== 'string') return;

  if (m.t === 'crear') {
    if (buscarJugador(ws)) return error(ws, 'Ya perteneces a una sala.');
    const codigo = codigoDisponible();
    const jugador = {
      id: crypto.randomBytes(8).toString('hex'),
      nombre: String(m.nombre || 'JUGADOR').trim().slice(0, 14) || 'JUGADOR',
      ws
    };
    const sala = {
      codigo, hostId: jugador.id, jugadores: [jugador],
      meta: 2, humanoides: null, carreraActiva: false, campeonato: null
    };
    salas.set(codigo, sala);
    enviarBienvenida(sala, jugador);
    return;
  }

  if (m.t === 'unir') {
    if (buscarJugador(ws)) return error(ws, 'Ya perteneces a una sala.');
    const codigo = String(m.codigo || '').trim();
    const sala = salas.get(codigo);
    if (!sala) return error(ws, 'No existe una sala con ese código.');
    if (sala.carreraActiva) return error(ws, 'La carrera ya comenzó. Espera a la siguiente.');
    if (sala.jugadores.length >= sala.meta || sala.jugadores.length >= 4) {
      return error(ws, 'La sala está completa.');
    }
    const jugador = {
      id: crypto.randomBytes(8).toString('hex'),
      nombre: String(m.nombre || 'JUGADOR').trim().slice(0, 14) || 'JUGADOR',
      ws
    };
    sala.jugadores.push(jugador);
    enviarBienvenida(sala, jugador);
    difundirJugadores(sala);
    return;
  }

  const pertenencia = buscarJugador(ws);
  if (!pertenencia) return error(ws, 'Primero debes crear o unirte a una sala.');
  const { sala, jugador } = pertenencia;
  const esHost = jugador.id === sala.hostId;

  switch (m.t) {
    case 'meta': {
      if (!esHost) return error(ws, 'Solo el anfitrión puede cambiar la cantidad de jugadores.');
      const n = Math.max(2, Math.min(4, Math.round(Number(m.n) || 2)));
      if (n < sala.jugadores.length) return error(ws, 'La cantidad seleccionada es menor que los jugadores conectados.');
      sala.meta = n;
      difundir(sala, { t: 'meta', n });
      difundirJugadores(sala);
      break;
    }
    case 'humanoides': {
      if (!esHost) return error(ws, 'Solo el anfitrión puede configurar los rivales IA.');
      sala.humanoides = (m.n === null || m.n === '' || m.n === undefined)
        ? null : Math.max(0, Math.min(99, Math.round(Number(m.n) || 0)));
      difundir(sala, { t: 'humanoides', n: sala.humanoides });
      difundirJugadores(sala);
      break;
    }
    case 'inicio': {
      if (!esHost) return error(ws, 'Solo el anfitrión puede iniciar la carrera.');
      if (sala.jugadores.length < sala.meta) return error(ws, 'Faltan jugadores para completar la sala.');
      if (sala.carreraActiva) return error(ws, 'La carrera ya está en curso.');
      const config = m.config && typeof m.config === 'object' ? m.config : {};
      if (config.campeonato && typeof config.campeonato === 'object') {
        const categoria = ['nacional','mundial','maraton'].includes(config.campeonato.categoria) ? config.campeonato.categoria : 'nacional';
        const calendario = Array.isArray(config.campeonato.calendario) ? config.campeonato.calendario.slice(0,120).filter(x => x && Number.isInteger(x.si) && Number.isInteger(x.pi) && Number.isInteger(x.ti) && x.si >= 0 && x.si <= 2 && x.pi >= 0 && x.pi <= 30 && x.ti >= 0 && x.ti <= 2) : [];
        if (!calendario.length) return error(ws, 'El campeonato no tiene carreras configuradas.');
        sala.campeonato = { categoria, calendario, indice: 0, enviados: {}, puntos: {}, victorias: {}, resultados: [] };
        for (const j of sala.jugadores) { sala.campeonato.puntos[j.id] = 0; sala.campeonato.victorias[j.id] = 0; }
        config.campeonato = { categoria, calendario };
      } else sala.campeonato = null;
      sala.carreraActiva = true;
      difundir(sala, { t: 'inicio', config, lista: listaSala(sala) });
      break;
    }
    case 'estado':
      if (m.datos && typeof m.datos === 'object') {
        difundir(sala, { t: 'estado', de: jugador.id, datos: m.datos }, jugador.id);
      }
      break;
    case 'voz':
      if (typeof m.a === 'string' && m.a.length <= 1500000) {
        difundir(sala, { t: 'voz', de: jugador.id, a: m.a }, jugador.id);
      }
      break;
    case 'campeonatoFin': {
      const c = sala.campeonato;
      if (!c) return error(ws, 'Esta sala no tiene un campeonato activo.');
      if (Number(m.indice) !== c.indice) return error(ws, 'Resultado de una carrera fuera del orden del campeonato.');
      if (c.enviados[jugador.id]) return;
      const pos = Math.max(1, Math.min(99, Number(m.pos) || 99));
      const tiempo = Math.max(0, Math.min(86400, Number(m.tiempo) || 0));
      c.enviados[jugador.id] = { id: jugador.id, nombre: jugador.nombre, pos, tiempo, caidas: Math.max(0, Math.min(999, Number(m.caidas) || 0)), puntosPrueba: Math.max(0, Math.min(9999, Number(m.puntos) || 0)) };
      if (Object.keys(c.enviados).length < sala.jugadores.length) break;
      const tablaCarrera = Object.values(c.enviados).sort((a,b) => a.pos-b.pos || a.tiempo-b.tiempo);
      const escala = [12,9,7,5,4,3,2,1];
      tablaCarrera.forEach((r,i) => {
        c.puntos[r.id] = (c.puntos[r.id] || 0) + (escala[i] || 0) + r.puntosPrueba;
        if (r.pos === 1) c.victorias[r.id] = (c.victorias[r.id] || 0) + 1;
      });
      c.resultados.push({ carrera: c.indice + 1, participantes: tablaCarrera });
      c.enviados = {};
      c.indice++;
      const clasificacion = sala.jugadores.map(j => ({ id:j.id, nombre:j.nombre, puntos:c.puntos[j.id] || 0, victorias:c.victorias[j.id] || 0 })).sort((a,b) => b.puntos-a.puntos || b.victorias-a.victorias || a.nombre.localeCompare(b.nombre));
      if (c.indice >= c.calendario.length) {
        difundir(sala, { t:'campeonatoFinal', categoria:c.categoria, clasificacion, resultados:c.resultados });
        sala.carreraActiva = false;
      } else {
        const prueba = c.calendario[c.indice];
        difundir(sala, { t:'campeonatoSiguiente', categoria:c.categoria, indice:c.indice, calendario:c.calendario, config:prueba, lista:listaSala(sala), clasificacion });
      }
      break;
    }
    case 'fin':
      difundir(sala, {
        t: 'fin', de: jugador.id,
        pos: Math.max(1, Math.min(99, Number(m.pos) || 1)),
        tiempo: Number(m.tiempo) || 0
      }, jugador.id);
      break;
    case 'salir':
      eliminarJugador(sala, jugador);
      ws.salaSalida = true;
      break;
    default:
      error(ws, 'Mensaje no reconocido por el servidor.');
  }
}

function decodificarTramas(ws, datos) {
  ws.buffer = Buffer.concat([ws.buffer, datos]);
  while (ws.buffer.length >= 2) {
    const b0 = ws.buffer[0], b1 = ws.buffer[1];
    const opcode = b0 & 0x0f;
    const enmascarado = (b1 & 0x80) !== 0;
    let longitud = b1 & 0x7f;
    let offset = 2;
    if (longitud === 126) {
      if (ws.buffer.length < 4) return;
      longitud = ws.buffer.readUInt16BE(2); offset = 4;
    } else if (longitud === 127) {
      if (ws.buffer.length < 10) return;
      const grande = ws.buffer.readBigUInt64BE(2);
      if (grande > BigInt(MAX_FRAME)) return cerrar(ws);
      longitud = Number(grande); offset = 10;
    }
    let mascara = null;
    if (enmascarado) {
      if (ws.buffer.length < offset + 4) return;
      mascara = ws.buffer.subarray(offset, offset + 4); offset += 4;
    }
    if (longitud > MAX_FRAME) return cerrar(ws);
    if (ws.buffer.length < offset + longitud) return;
    let cuerpo = Buffer.from(ws.buffer.subarray(offset, offset + longitud));
    ws.buffer = ws.buffer.subarray(offset + longitud);
    if (mascara) for (let i = 0; i < cuerpo.length; i++) cuerpo[i] ^= mascara[i % 4];

    if (opcode === 0x8) { cerrar(ws); return; }
    if (opcode === 0x9) { // ping -> pong
      try { ws.socket.write(Buffer.from([0x8a, 0x00])); } catch (_) {}
      continue;
    }
    if (opcode === 0x1) {
      try { procesar(ws, JSON.parse(cuerpo.toString('utf8'))); }
      catch (_) { error(ws, 'No se pudo interpretar el mensaje enviado.'); }
    }
  }
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.webp': 'image/webp', '.svg': 'image/svg+xml', '.ico': 'image/x-icon',
  '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json', '.fbx': 'application/octet-stream'
};

const servidor = http.createServer((req, res) => {
  if (req.url === '/health') {
    res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('OK - Patinaje Racing 3D multijugador activo');
    return;
  }

  let ruta;
  try {
    const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    ruta = path.resolve(__dirname, '.' + (pathname === '/' ? '/index.html' : pathname));
    if (!ruta.startsWith(path.resolve(__dirname) + path.sep) && ruta !== path.resolve(__dirname, 'index.html')) {
      res.writeHead(403); res.end('Acceso denegado'); return;
    }
  } catch (_) {
    res.writeHead(400); res.end('Solicitud inválida'); return;
  }

  fs.stat(ruta, (err, stat) => {
    if (err || !stat.isFile()) {
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
      res.end('Archivo no encontrado: ' + (req.url || '/'));
      return;
    }
    res.writeHead(200, {
      'content-type': MIME[path.extname(ruta).toLowerCase()] || 'application/octet-stream',
      'cache-control': path.extname(ruta).toLowerCase() === '.html' ? 'no-cache' : 'public, max-age=3600'
    });
    fs.createReadStream(ruta).pipe(res);
  });
});

servidor.on('upgrade', (req, socket, head) => {
  const key = req.headers['sec-websocket-key'];
  if (!key || req.headers.upgrade?.toLowerCase() !== 'websocket') {
    socket.destroy(); return;
  }
  const accept = crypto.createHash('sha1')
    .update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11')
    .digest('base64');
  socket.write(
    'HTTP/1.1 101 Switching Protocols\r\n' +
    'Upgrade: websocket\r\nConnection: Upgrade\r\n' +
    'Sec-WebSocket-Accept: ' + accept + '\r\n\r\n'
  );
  const ws = { socket, readyState: 1, buffer: Buffer.alloc(0), salaSalida: false };
  clientes.add(ws);
  socket.on('data', chunk => decodificarTramas(ws, chunk));
  if (head && head.length) decodificarTramas(ws, head);
  socket.on('error', () => {});
  socket.on('close', () => {
    ws.readyState = 3;
    clientes.delete(ws);
    const pertenencia = buscarJugador(ws);
    if (pertenencia) eliminarJugador(pertenencia.sala, pertenencia.jugador);
  });
});

servidor.listen(PORT, '0.0.0.0', () => {
  console.log(`Patinaje Racing 3D multijugador escuchando en puerto ${PORT}`);
});
