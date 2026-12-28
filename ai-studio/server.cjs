// Puente privado. No se importa desde la interfaz pública.
const http = require("node:http"),
  fs = require("node:fs"),
  path = require("node:path");
const { randomUUID } = require("node:crypto");
const host = "127.0.0.1:3217",
  origin = "http://" + host;
const comfy = "http://127.0.0.1:8188";
const cloud = "https://api.replicate.com/v1";
const secret = process.env.REPLICATE_API_TOKEN;
const home = path.join(
  process.env.LOCALAPPDATA || require("node:os").homedir(),
  "ActitudAI",
);
const config = (type) => path.join(home, type + ".json");
const files = new Set([
  "index.html",
  "studio.js",
  "style.css",
  "actor.js",
  "export.js",
  "pista.webp",
  "vendor/gifenc.js",
  "vendor/muxer.js",
  "GUIA.md",
]);
const jobs = new Map();
let busy = false;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function read(url, opt = {}, ms = 30000) {
  const result = await fetch(url, {
    redirect: "error",
    ...opt,
    signal: AbortSignal.timeout(ms),
  });
  if (!result.ok) throw Error("Respuesta " + result.status);
  return result.json();
}
async function status() {
  let online = false,
    models = [];
  try {
    const data = await read(
      comfy + "/object_info/CheckpointLoaderSimple",
      {},
      2200,
    );
    online = true;
    models = data.CheckpointLoaderSimple?.input?.required?.ckpt_name?.[0] || [];
  } catch {}
  return {
    online,
    models,
    replicate: !!secret,
    customImage: fs.existsSync(config("image")),
    customVideo: fs.existsSync(config("video")),
  };
}
function basic(prompt, model, ratio, seed) {
  const [width, height] = {
    "16:9": [768, 432],
    "9:16": [432, 768],
    "1:1": [512, 512],
  }[ratio];
  const node = (class_type, inputs) => ({ class_type, inputs });
  return {
    1: node("CheckpointLoaderSimple", { ckpt_name: model }),
    2: node("CLIPTextEncode", { text: prompt, clip: ["1", 1] }),
    3: node("CLIPTextEncode", {
      text: "blurry, low resolution, watermark",
      clip: ["1", 1],
    }),
    4: node("EmptyLatentImage", { width, height, batch_size: 1 }),
    5: node("KSampler", {
      model: ["1", 0],
      positive: ["2", 0],
      negative: ["3", 0],
      latent_image: ["4", 0],
      seed,
      steps: 22,
      cfg: 7,
      sampler_name: "euler",
      scheduler: "normal",
      denoise: 1,
    }),
    6: node("VAEDecode", { samples: ["5", 0], vae: ["1", 2] }),
    7: node("SaveImage", {
      filename_prefix: "ActitudStudio",
      images: ["6", 0],
    }),
  };
}
function replace(value, vars) {
  if (typeof value === "string" && Object.hasOwn(vars, value))
    return vars[value];
  if (Array.isArray(value)) return value.map((v) => replace(v, vars));
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [k, replace(v, vars)]),
    );
  return value;
}
async function local({ type, prompt, model, ratio, image }) {
  const s = await status();
  if (!s.online) throw Error("Inicia ComfyUI en el puerto 8188.");
  const seed = Math.floor(Math.random() * 2 ** 32);
  let graph;
  if (fs.existsSync(config(type))) {
    const json = JSON.parse(fs.readFileSync(config(type), "utf8"));
    if (!JSON.stringify(json).includes("ACTITUD_PROMPT"))
      throw Error("Falta ACTITUD_PROMPT en el flujo.");
    let filename = "";
    if (type === "video") {
      if (!JSON.stringify(json).includes("ACTITUD_IMAGE"))
        throw Error("Falta ACTITUD_IMAGE en video.json.");
      const data = new FormData();
      data.append(
        "image",
        new Blob([Buffer.from(image.split(",")[1], "base64")], {
          type: "image/png",
        }),
        randomUUID() + ".png",
      );
      filename = (
        await read(comfy + "/upload/image", { method: "POST", body: data })
      ).name;
    }
    const [w, h] = {
      "16:9": [832, 480],
      "9:16": [480, 832],
      "1:1": [512, 512],
    }[ratio];
    graph = replace(json, {
      ACTITUD_PROMPT: prompt,
      ACTITUD_IMAGE: filename,
      ACTITUD_SEED: seed,
      ACTITUD_WIDTH: w,
      ACTITUD_HEIGHT: h,
    });
  } else {
    if (type === "video")
      throw Error("Instala tu flujo de video en ActitudAI/video.json.");
    if (!s.models.includes(model))
      throw Error("Selecciona un modelo disponible en ComfyUI.");
    graph = basic(prompt, model, ratio, seed);
  }
  const { prompt_id: id } = await read(comfy + "/prompt", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ prompt: graph, client_id: randomUUID() }),
  });
  if (!id) throw Error("ComfyUI rechazó el flujo.");
  for (let n = 0; n < 900; n++) {
    await sleep(2000);
    const result = (await read(comfy + "/history/" + encodeURIComponent(id)))[
      id
    ];
    if (!result) continue;
    if (result.status?.status_str === "error")
      throw Error("ComfyUI indicó un error. Revisa sus modelos y su consola.");
    const items = Object.values(result.outputs || {}).flatMap((o) => [
      ...(o.images || []),
      ...(o.videos || []),
      ...(o.gifs || []),
    ]);
    const item = items.find(
      (f) =>
        f.type === "output" &&
        (type === "image" ? /\.(png|webp|jpe?g)$/i : /\.mp4$/i).test(
          f.filename,
        ),
    );
    if (!item)
      throw Error("El flujo debe guardar una imagen o un video MP4 en output.");
    return (
      comfy +
      "/view?" +
      new URLSearchParams({
        filename: item.filename,
        subfolder: item.subfolder || "",
        type: "output",
      })
    );
  }
  throw Error("Se agotó el tiempo de espera. Revisa la cola de ComfyUI.");
}
async function replicate({ type, prompt, ratio, image, approved }) {
  if (!secret || approved !== true)
    throw Error(
      "Replicate requiere una clave en el servidor y aprobación del envío.",
    );
  const model =
    type === "image"
      ? "black-forest-labs/flux-schnell"
      : "wan-video/wan-2.2-i2v-fast";
  const input =
    type === "image"
      ? { prompt, aspect_ratio: ratio, output_format: "png" }
      : {
          prompt,
          image,
          resolution: "480p",
          num_frames: 81,
          frames_per_second: 16,
        };
  const headers = {
    Authorization: "Bearer " + secret,
    "Content-Type": "application/json",
  };
  let job = await read(
    cloud + "/models/" + model + "/predictions",
    { method: "POST", headers, body: JSON.stringify({ input }) },
    60000,
  );
  for (let n = 0; n < 450; n++) {
    if (job.status === "succeeded") {
      const url = new URL(
        Array.isArray(job.output) ? job.output[0] : job.output,
      );
      if (
        url.protocol !== "https:" ||
        !/(^|\.)replicate\.delivery$/.test(url.hostname)
      )
        throw Error("Salida no reconocida.");
      return url.href;
    }
    if (!job.id || ["failed", "canceled"].includes(job.status))
      throw Error(
        "Replicate no completó la generación. Revisa tu panel de predicciones.",
      );
    await sleep(2000);
    job = await read(cloud + "/predictions/" + encodeURIComponent(job.id), {
      headers,
    });
  }
  throw Error(
    "Consulta el estado de la tarea en Replicate antes de volver a enviar.",
  );
}
async function processJob(job, params) {
  try {
    const url = await (params.provider === "local" ? local : replicate)(params);
    const r = await fetch(url, {
      redirect: "error",
      signal: AbortSignal.timeout(120000),
    });
    if (!r.ok) throw Error("No se pudo recuperar el resultado.");
    const chunks = [];
    let size = 0;
    for await (const chunk of r.body) {
      if ((size += chunk.length) > 125000000)
        throw Error("Resultado mayor a 125 MB.");
      chunks.push(chunk);
    }
    const bytes = Buffer.concat(chunks),
      mime =
        params.type === "video"
          ? "video/mp4"
          : bytes[0] === 137
            ? "image/png"
            : bytes[0] === 255
              ? "image/jpeg"
              : "image/webp";
    if (params.type === "video" && bytes.toString("ascii", 4, 8) !== "ftyp")
      throw Error("La salida no es MP4.");
    Object.assign(job, { bytes, mime });
  } catch (e) {
    job.error = e.message.startsWith("Respuesta")
      ? e.message +
        " del motor. Revisa el modelo, la conexión y, si usas la nube, tu saldo."
      : e.message.slice(0, 200).replaceAll(secret || "__no_token__", "***");
  } finally {
    busy = false;
    setTimeout(() => jobs.delete(job.id), 600000).unref();
  }
}
const server = http.createServer(async (req, res) => {
  const send = (code, val) => {
    res.writeHead(code, { "Content-Type": "application/json; charset=utf-8" });
    res.end(JSON.stringify(val));
  };
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; frame-ancestors 'none'; object-src 'none'; base-uri 'none'",
  );
  if (
    req.headers.host !== host ||
    (req.headers.origin && req.headers.origin !== origin) ||
    (req.headers["sec-fetch-site"] === "cross-site" &&
      req.url.startsWith("/api/"))
  )
    return send(403, { error: "Origen no válido" });
  try {
    const name = req.url.split("?")[0].slice(1) || "index.html";
    if (req.method === "GET" && files.has(name)) {
      const mime = {
        html: "text/html",
        js: "text/javascript",
        css: "text/css",
        webp: "image/webp",
        md: "text/plain",
      }[name.split(".").pop()];
      res.writeHead(200, { "Content-Type": mime + "; charset=utf-8" });
      return res.end(fs.readFileSync(path.join(__dirname, name)));
    }
    if (req.method === "GET" && name === "api/status")
      return send(200, await status());
    if (req.method === "GET" && name.startsWith("api/jobs/")) {
      const job = jobs.get(name.slice(9));
      if (!job) return send(404, { error: "Tarea no disponible." });
      if (job.error) return send(422, { error: job.error });
      if (!job.bytes) return send(202, { running: true });
      res.writeHead(200, { "Content-Type": job.mime });
      res.end(job.bytes);
      jobs.delete(job.id);
      return;
    }
    if (req.method !== "POST" || name !== "api/jobs")
      return send(404, { error: "Ruta desconocida" });
    if (
      req.headers.origin !== origin ||
      req.headers["content-type"] !== "application/json"
    )
      return send(403, { error: "Solicitud no válida" });
    if (busy || jobs.size >= 5)
      return send(429, {
        error: "El motor está ocupado. Espera antes de volver a intentar.",
      });
    let body = "";
    for await (const chunk of req.setEncoding("utf8")) {
      body += chunk;
      if (body.length > 9000000)
        return send(413, { error: "Imagen demasiado grande." });
    }
    const p = JSON.parse(body);
    if (
      !["local", "cloud"].includes(p.provider) ||
      !["image", "video"].includes(p.type) ||
      !["16:9", "9:16", "1:1"].includes(p.ratio) ||
      typeof p.prompt !== "string" ||
      !p.prompt.trim() ||
      p.prompt.length > 1600 ||
      (p.type === "video" &&
        !/^data:image\/png;base64,[a-zA-Z0-9+/]+=*$/.test(p.image))
    )
      return send(400, { error: "Revisa la descripción y la imagen." });
    if (busy) return send(429, { error: "Motor ocupado." });
    busy = true;
    const job = { id: randomUUID() };
    jobs.set(job.id, job);
    send(202, { id: job.id });
    void processJob(job, p);
  } catch {
    send(400, { error: "Solicitud no válida." });
  }
});
if (require.main === module)
  server.listen(3217, "127.0.0.1", () => {
    console.log("Actitud AI Studio · " + origin);
    if (process.argv.includes("--open") && process.platform === "win32")
      require("node:child_process").execFile("explorer.exe", [origin]);
  });
module.exports = { basic, replace, server, local, replicate };
