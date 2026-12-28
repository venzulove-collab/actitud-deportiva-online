export async function encode(fmt, c, d, render, msg) {
  const gif = fmt === "gif",
    fps = gif ? 10 : 24,
    n = Math.ceil(d * fps);
  let enc, mux, target, tmp, ctx, lib, err;
  if (gif) {
    lib = await import("./vendor/gifenc.js");
    enc = lib.GIFEncoder();
    tmp = document.createElement("canvas");
    const s = 480 / Math.max(c.width, c.height);
    tmp.width = Math.round(c.width * s);
    tmp.height = Math.round(c.height * s);
    ctx = tmp.getContext("2d", { willReadFrequently: true });
  } else {
    if (!window.VideoEncoder)
      throw Error("Para MP4 usa Chrome o Edge actualizado.");
    const { Muxer, ArrayBufferTarget } = await import("./vendor/muxer.js");
    target = new ArrayBufferTarget();
    const width = c.width,
      height = c.height;
    mux = new Muxer({
      target,
      video: { codec: "avc", width, height },
      fastStart: "in-memory",
    });
    enc = new VideoEncoder({
      output: (chunk, meta) => mux.addVideoChunk(chunk, meta),
      error: (e) => (err = e),
    });
    enc.configure({
      codec: "avc1.42001f",
      width,
      height,
      bitrate: 4000000,
      framerate: fps,
      avc: { format: "avc" },
    });
  }
  for (let i = 0; i < n; i++) {
    await render(i / n);
    if (gif) {
      ctx.drawImage(c, 0, 0, tmp.width, tmp.height);
      let data = ctx.getImageData(0, 0, tmp.width, tmp.height).data,
        palette = lib.quantize(data, 128);
      enc.writeFrame(lib.applyPalette(data, palette), tmp.width, tmp.height, {
        palette,
        delay: 100,
        repeat: 0,
      });
    } else {
      if (err) throw err;
      let frame = new VideoFrame(c, {
        timestamp: Math.round((i * 1e6) / fps),
        duration: Math.round(1e6 / fps),
      });
      enc.encode(frame, { keyFrame: i % 48 === 0 });
      frame.close();
      if (enc.encodeQueueSize > 12) await enc.flush();
    }
    if (i % 4 === 0) {
      msg("Exportando · " + Math.round((i / n) * 100) + " %");
      await new Promise((r) => setTimeout(r, 1));
    }
  }
  if (gif) {
    enc.finish();
    return new Blob([enc.bytes()], { type: "image/gif" });
  }
  await enc.flush();
  enc.close();
  mux.finalize();
  return new Blob([target.buffer], { type: "video/mp4" });
}
