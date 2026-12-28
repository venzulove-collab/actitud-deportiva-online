import { actor } from "./actor.js";
import { encode } from "./export.js";
const $ = (id) => document.getElementById(id),
  c = $("canvas"),
  x = c.getContext("2d"),
  v = $("movie"),
  val = (id) => $(id).value,
  msg = (s) => ($("status").textContent = s);
let tab = "image",
  ratio = "16:9",
  source,
  img,
  frames = [],
  pics = [],
  movie,
  playing = false,
  pos = 0,
  last = 0,
  info = {},
  id,
  busy = false,
  sample = true;
const local = location.origin === "http://127.0.0.1:3217",
  duration = () => +val("duration"),
  seq = () => tab === "actor" && val("action") === "frames";
async function task(fn) {
  if (busy) return;
  busy = true;
  $("editor").inert = true;
  try {
    await fn();
  } catch (e) {
    msg(e.message);
  } finally {
    busy = false;
    $("editor").inert = false;
  }
}
function cover(im, z = 1, u = 0.5) {
  let w = c.width,
    h = c.height,
    s = Math.max(w / im.width, h / im.height) * z;
  x.drawImage(
    im,
    (w - im.width * s) * u,
    (h - im.height * s) / 2,
    im.width * s,
    im.height * s,
  );
}
function paint(p = pos) {
  let w = c.width,
    h = c.height,
    t = p * duration(),
    m = val("motion");
  if (!img) return;
  x.fillStyle = "#111425";
  x.fillRect(0, 0, w, h);
  if (tab === "actor") {
    if (seq()) {
      if (pics.length)
        cover(pics[Math.min(pics.length - 1, Math.floor(p * pics.length))]);
      return;
    }
    let sky = x.createLinearGradient(0, 0, 0, h * 0.68);
    sky.addColorStop(0, "#624dba");
    sky.addColorStop(0.58, "#ff937c");
    sky.addColorStop(1, "#ffe9aa");
    x.fillStyle = sky;
    x.fillRect(0, 0, w, h);
    x.fillStyle = "#fff5bd";
    x.beginPath();
    x.arc(w * 0.75, h * 0.37, w * 0.091, 0, 7);
    x.fill();
    for (let j = 0; j < 3; j++) {
      x.fillStyle = ["#ae6288", "#644b88", "#333560"][j];
      for (let a = 0; a < w; a += 4) {
        let y =
          h *
          (0.45 +
            j * 0.079 +
            0.043 * Math.sin(a / 97 + j * 4) +
            0.016 * Math.sin(a / 21));
        x.fillRect(a, y, 4, h);
      }
    }
    x.fillStyle = "#434164";
    x.fillRect(0, h * 0.66, w, h * 0.4);
    for (let k = -8; k <= 8; k++) {
      let f = k * 0.19;
      x.fillStyle = "#efae99";
      x.beginPath();
      x.moveTo(w * (0.5 + f * 0.18), h * 0.66);
      x.lineTo(w * (0.5 + f), h);
      x.lineTo(w * (0.5 + f + 0.006), h);
      x.fill();
    }
    for (let a = 0; a < 7; a++) {
      let z = ((a + t * 4) % 7) / 7;
      x.fillStyle = "#ffe6c5";
      x.fillRect(0, h * (0.66 + 0.34 * z * z), w, 1 + z * 4);
    }
    actor(x, t, val("suit"), val("cap"), val("action"));
  } else if (tab === "video") {
    let f = p * p * (3 - 2 * p);
    cover(
      img,
      m === "slide"
        ? 1.22
        : m === "still"
          ? 1
          : 1 + 0.2 * (m === "in" ? f : 1 - f),
      m === "slide" ? f : 0.5,
    );
  } else cover(img);
}
function play(b) {
  playing = b;
  last = performance.now();
  $("play").textContent = b ? "Pausar" : "Reproducir";
}
function tick(now) {
  if (playing && !busy && !movie && !$("editor").hidden) {
    pos = (pos + (now - last) / 1000 / duration()) % 1;
    paint();
    timeline();
  }
  last = now;
  requestAnimationFrame(tick);
}
function timeline() {
  $("clock").value = (pos * duration()).toFixed(1) + " s";
  $("scrub").value = pos * 1000;
}
function resetMovie() {
  v.pause();
  if (v.src) URL.revokeObjectURL(v.src);
  v.removeAttribute("src");
  movie = null;
}
function ui() {
  let a = tab === "actor",
    b = tab === "video",
    cam = val("provider") === "browser",
    anim = a || (b && cam);
  for (let [key, on] of Object.entries({
    promptBox: !cam,
    styleBox: tab === "image",
    actorBox: a,
    motionBox: b && cam,
    timeBox: anim,
    player: !movie && tab !== "image",
    colors: !seq(),
    upload: !a || seq(),
    modelBox:
      val("provider") === "local" &&
      !info.customImage &&
      tab === "image" &&
      info.models?.length,
    formatBox: !movie,
  }))
    $(key).hidden = !on;
  $("heading").textContent = a
    ? "Animar personaje"
    : b
      ? "Crear video"
      : "Crear imagen";
  $("make").textContent = anim
    ? "▶ Reproducir animación"
    : b
      ? "✦ Generar video"
      : "✦ Generar imagen";
  $("hint").textContent = seq()
    ? "Selecciona varios archivos numerados en orden."
    : cam
      ? "Animación en tu navegador, sin créditos."
      : val("provider") === "cloud"
        ? "Replicate · Uso opcional con costo."
        : info.online
          ? "ComfyUI conectado."
          : "Activa ComfyUI desde Motores de IA.";
  $("upload").textContent = seq()
    ? "＋ Importar fotogramas"
    : "＋ Importar imagen";
  $("seconds").value = duration() + " s";
  document
    .querySelectorAll("[data-tab]")
    .forEach((e) => e.classList.toggle("chosen", e.dataset.tab === tab));
  document
    .querySelectorAll("[data-r]")
    .forEach((e) => e.classList.toggle("chosen", e.dataset.r === ratio));
  c.hidden = !!movie;
  v.hidden = !movie;
  c.width = ratio === "9:16" ? 720 : ratio === "1:1" ? 960 : 1280;
  c.height = ratio === "16:9" ? 720 : ratio === "1:1" ? 960 : 1280;
  $("badge").textContent = movie
    ? "VIDEO"
    : a
      ? "PERSONAJE"
      : sample
        ? "MUESTRA"
        : "LIENZO";
  $("size").textContent = movie ? "MP4 original" : c.width + " × " + c.height;
  paint();
  timeline();
}
function mode(m, provider) {
  resetMovie();
  tab = m;
  pos = 0;
  msg("");
  $("provider").replaceChildren();
  if (tab !== "image")
    $("provider").add(
      new Option(
        tab === "actor" ? "Animador integrado" : "Cámara integrada",
        "browser",
      ),
    );
  if (tab !== "actor")
    for (let [k, l] of [
      ["local", "ComfyUI · Local"],
      ["cloud", "Replicate · Nube"],
    ])
      $("provider").add(new Option(l, k));
  if (provider) $("provider").value = provider;
  play(tab !== "image");
  ui();
}
document.querySelectorAll("[data-tab]").forEach(
  (e) =>
    (e.onclick = () => {
      if (tab !== e.dataset.tab) mode(e.dataset.tab);
    }),
);
document.querySelectorAll("[data-r]").forEach(
  (e) =>
    (e.onclick = () => {
      ratio = e.dataset.r;
      ui();
    }),
);
for (let k of ["motion", "suit", "cap", "action", "duration", "provider"])
  $(k).oninput = () => {
    resetMovie();
    ui();
  };
$("play").onclick = () => play(!playing);
$("scrub").oninput = () => {
  play(false);
  pos = val("scrub") / 1000;
  paint();
  timeline();
};
$("idea").onclick = () =>
  ($("prompt").value =
    tab === "video"
      ? "La patinadora toma impulso, alterna las piernas y se inclina en la curva. Cámara a ras de la pista."
      : [
          "Un equipo de patinaje bajo las luces de Bogotá, ilustración de cómic en azul y oro.",
          "Primer plano de unos patines con ruedas de luz sobre una pista mojada al amanecer.",
        ][Math.floor(Math.random() * 2)]);
$("upload").onclick = () => {
  $("files").multiple = seq();
  $("files").click();
};
async function loadImage(blob, demo = false) {
  let next = await createImageBitmap(blob);
  img?.close();
  img = next;
  source = blob;
  sample = demo;
}
async function sequence(list) {
  let next = await Promise.all(list.map((f) => createImageBitmap(f)));
  pics.forEach((i) => i.close());
  pics = next;
  frames = list;
}
$("files").onchange = () =>
  task(async () => {
    let list = [...$("files").files];
    $("files").value = "";
    if (!list.length) return;
    if (seq()) {
      if (list.length > 60) throw Error("Máximo 60 fotogramas.");
      await sequence(
        list.sort((a, b) =>
          a.name.localeCompare(b.name, "es", { numeric: true }),
        ),
      );
    } else await loadImage(list[0]);
    resetMovie();
    pos = 0;
    ui();
    msg("Importación completa.");
  });
async function refresh() {
  info = local ? await (await fetch("/api/status")).json() : {};
  $("connection").textContent = local
    ? "ComfyUI " +
      (info.online ? "conectado" : "sin conexión") +
      " · Replicate " +
      (info.replicate ? "configurado" : "sin configurar")
    : "Edición web. Para generar con IA abre el estudio local.";
  $("model").replaceChildren(
    ...(info.models || []).map((s) => new Option(s, s)),
  );
  ui();
}
$("config").onclick = () => $("settings").showModal();
$("close").onclick = () => $("settings").close();
$("refresh").onclick = refresh;
async function showMovie(blob) {
  resetMovie();
  v.src = URL.createObjectURL(blob);
  await new Promise((r, j) => {
    v.onloadeddata = r;
    v.onerror = () => j(Error("No se pudo abrir el MP4."));
  });
  movie = blob;
  play(false);
  ui();
}
$("make").onclick = () =>
  task(async () => {
    let provider = val("provider");
    if (provider === "browser") {
      if (seq() && !pics.length) throw Error("Importa los fotogramas.");
      pos = 0;
      play(true);
      return;
    }
    let cloud = provider === "cloud";
    if (!local || !(cloud ? info.replicate : info.online))
      return $("settings").showModal();
    let prompt = val("prompt").trim();
    if (!prompt) throw Error("Escribe una descripción.");
    if (
      cloud &&
      !confirm(
        "Replicate recibirá la descripción" +
          (tab === "video" ? " y la imagen" : "") +
          ". Puede generar cargos. ¿Continuar?",
      )
    )
      return;
    msg("Generando… Mantén esta pestaña abierta.");
    if (tab === "video") paint(0);
    let res = await fetch("/api/jobs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        type: tab,
        provider,
        model: val("model"),
        ratio,
        prompt:
          prompt + (tab === "image" && val("style") ? ", " + val("style") : ""),
        approved: cloud,
        image: tab === "video" ? c.toDataURL() : undefined,
      }),
    });
    let job = await res.json();
    if (!res.ok) throw Error(job.error);
    do {
      await new Promise((r) => setTimeout(r, 2000));
      res = await fetch("/api/jobs/" + job.id);
    } while (res.status === 202);
    if (!res.ok) throw Error((await res.json()).error);
    let blob = await res.blob();
    if (tab === "image") {
      await loadImage(blob);
      ui();
    } else await showMovie(blob);
    msg("Generación completa. Guarda el proyecto para conservarlo.");
  });
async function render(p) {
  if (!movie) return paint(p);
  let time = p * v.duration;
  if (Math.abs(v.currentTime - time) > 0.001)
    await new Promise((r) => {
      v.onseeked = r;
      v.currentTime = time;
    });
  x.drawImage(v, 0, 0, c.width, c.height);
}
for (let fmt of ["png", "gif", "mp4"])
  $(fmt).onclick = () =>
    task(async () => {
      if (seq() && !pics.length) throw Error("Importa tus fotogramas.");
      if (tab === "image" && fmt !== "png") mode("video");
      v.pause();
      let old = movie ? v.currentTime / v.duration : pos;
      try {
        let blob;
        if (fmt === "png") {
          await render(old);
          blob = await new Promise((r) => c.toBlob(r));
        } else if (fmt === "mp4" && movie) blob = movie;
        else
          blob = await encode(
            fmt,
            c,
            movie ? v.duration : duration(),
            render,
            msg,
          );
        let a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = (val("name") || "Actitud") + "." + fmt;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 30000);
        msg("Descarga preparada · " + fmt.toUpperCase());
      } finally {
        await render(old);
      }
    });
const db = new Promise((r, j) => {
  let q = indexedDB.open("actitud-studio", 1);
  q.onupgradeneeded = () =>
    q.result.createObjectStore("projects", { keyPath: "id" });
  q.onsuccess = () => r(q.result);
  q.onerror = () => j(q.error);
});
async function query(method, arg) {
  let conn = await db;
  return new Promise((r, j) => {
    let tr = conn.transaction("projects", "readwrite"),
      q = tr.objectStore("projects")[method](arg);
    tr.oncomplete = () => r(q.result);
    tr.onabort = () => j(Error("Revisa el espacio disponible del navegador."));
  });
}
function library(on) {
  $("editor").hidden = on;
  $("library").hidden = !on;
  if (on) v.pause();
  $("studio").classList.toggle("chosen", !on);
  $("gallery").classList.toggle("chosen", on);
}
$("gallery").onclick = $("all").onclick = () => {
  if (!busy) library(true);
};
$("studio").onclick = () => library(false);
$("new").onclick = () => location.reload();
$("save").onclick = () =>
  task(async () => {
    let thumb = document.createElement("canvas");
    thumb.width = 256;
    thumb.height = 144;
    thumb.getContext("2d").drawImage(movie ? v : c, 0, 0, 256, 144);
    let fields = Object.fromEntries(
      [
        "name",
        "prompt",
        "style",
        "motion",
        "suit",
        "cap",
        "action",
        "duration",
      ].map((k) => [k, val(k)]),
    );
    id ??= crypto.randomUUID();
    await query("put", {
      id,
      fields,
      tab,
      ratio,
      provider: val("provider"),
      source,
      frames,
      movie,
      sample,
      thumb: thumb.toDataURL("image/jpeg"),
      time: Date.now(),
    });
    await list();
    msg("Proyecto guardado en este navegador.");
  });
async function list() {
  let items = (await query("getAll")).sort((a, b) => b.time - a.time);
  $("count").textContent = items.length;
  for (let key of ["latest", "grid"]) {
    let box = $(key);
    box.textContent = items.length
      ? ""
      : "Tus proyectos guardados aparecerán aquí.";
    for (let item of items.slice(0, key === "latest" ? 3 : undefined)) {
      let card = document.createElement("article"),
        btn = document.createElement("button"),
        pic = new Image();
      pic.src = item.thumb;
      btn.append(pic, item.fields.name || "Sin título");
      card.append(btn);
      box.append(card);
      btn.onclick = () =>
        task(async () => {
          library(false);
          id = item.id;
          ratio = item.ratio;
          for (let [k, s] of Object.entries(item.fields)) $(k).value = s;
          await loadImage(item.source, item.sample);
          await sequence(item.frames);
          mode(item.tab, item.provider);
          if (item.movie) await showMovie(item.movie);
        });
      if (key === "grid") {
        let del = document.createElement("button");
        del.textContent = "Eliminar";
        del.onclick = async () => {
          if (confirm("¿Eliminar este proyecto?")) {
            await query("delete", item.id);
            if (id === item.id) id = null;
            await list();
          }
        };
        card.append(del);
      }
    }
  }
}
await loadImage(await (await fetch("./pista.webp")).blob(), true);
mode("image");
tick(performance.now());
refresh().catch(() => msg("Servidor sin conexión."));
list().catch(() => msg("Almacenamiento local no disponible."));
