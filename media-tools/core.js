/* 轉檔核心。先用瀏覽器內建的解碼和編碼（快），讀不了的格式才下載 ffmpeg.wasm（慢）。
   Convert.look(file) 看檔案內容；Convert.bars(file) 找黑邊；Convert.run(file, job, tell, stop) 轉檔，回傳 { blob, kind, way, ... }。 */
const Convert = (() => {
  const M = Mediabunny, here = new URL('v/', document.currentScript.src).href, WASM = 12198447;
  for (const k of ['mp3', 'aac']) globalThis[Symbol.for(`@mediabunny/${k}-encoder:workerUrl`)] = here + `mediabunny-${k}-encoder.worker.js`;
  MediabunnyMp3Encoder.registerMp3Encoder();
  let ready; const coders = () => ready ??= M.canEncodeAudio('aac').catch(() => false).then(ok => { if (!ok) MediabunnyAacEncoder.registerAacEncoder(); });
  const fail = (code, more) => Object.assign(new Error(more || code), { code });

  /* 備援核心 */
  let wasm;
  const fetchWasm = tell => wasm ??= (async () => {
    const r = await fetch(here + 'ffmpeg-core.bin'); if (!r.ok) throw fail('download');
    let n = 0; const count = new TransformStream({ transform(c, k) { n += c.length; tell({ load: Math.min(1, n / WASM) }); k.enqueue(c); } });
    return new Blob([await new Response(r.body.pipeThrough(count).pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()], { type: 'application/wasm' });
  })().catch(e => { wasm = null; throw e.code ? e : fail('download', e.message); });
  const slow = async (file, job, tell, stop) => {
    const bin = await fetchWasm(tell); if (stop?.aborted) throw fail('stop');
    return new Promise((ok, no) => {
      const w = new Worker(new URL('../worker.js?v=f94544aa', here)); let plan;
      const end = (f, x) => { w.terminate(); stop?.removeEventListener('abort', off); f(x); }, off = () => end(no, fail('stop'));
      stop?.addEventListener('abort', off);
      w.onerror = e => { e.preventDefault(); end(no, fail(/memory|bounds/i.test(e.message) ? 'memory' : 'bad', e.message)); };
      w.onmessage = ({ data: d }) => {
        if (d.plan) { plan = d.plan; if (plan.stop) return end(no, fail(plan.stop)); if (job.want === 'look') return end(ok, plan); tell({ at: 0 }); }
        else if (d.shot) tell(d); else if (d.shots) end(ok, plan);
        else if (d.out) end(ok, { blob: new Blob([d.out], { type: plan.kind === 'mp3' ? 'audio/mpeg' : 'video/mp4' }), plan, kind: plan.kind });
        else if (d.err) end(no, fail(/memory|allocation|bounds/i.test(d.err) ? 'memory' : 'bad', d.err));
        else tell(d);
      };
      w.postMessage({ file, wasm: bin, job });
    });
  };

  /* 瀏覽器內建 */
  // MPEG-PS（.mpg、.vob）會被誤認成 MP3，直接交給備援核心
  const open = async file => {
    const b = new Uint8Array(await file.slice(0, 4).arrayBuffer()); if (b[0] === 0 && b[1] === 0 && b[2] === 1 && (b[3] === 0xba || b[3] === 0xb3)) return null;
    const input = new M.Input({ source: new M.BlobSource(file), formats: M.ALL_FORMATS });
    try { if (!await input.canRead()) return null; await input.getTracks(); return input; } catch { return null; }
  };
  const facts = async input => {
    const v = await input.getPrimaryVideoTrack(), A = await input.getAudioTracks(), first = await input.getPrimaryAudioTrack();
    A.sort((x, y) => (y === first) - (x === first));
    return { v, A, long: await input.computeDuration().catch(() => 0), tracks: await Promise.all(A.map(async t => ({ lang: await t.getLanguageCode?.() ?? t.languageCode, name: await t.getName?.() ?? t.name, codec: t.codec, ch: t.numberOfChannels, n: t.number }))) };
  };
  const look = async file => { const i = await open(file); if (!i) return null; const f = await facts(i); return { video: !!f.v, tracks: f.tracks, long: f.long, w: f.v?.displayWidth, h: f.v?.displayHeight }; };

  /* 找黑邊：從整部片抽幾個畫面，量四邊有多少是黑的。四個數字都用「看到的畫面」的像素來算（轉正、方形像素） */
  // 一整排裡亮的點不到 0.2% 就算黑。整個畫面都暗的量不出來，不算數
  const measure = (d, W, H) => {
    const lit = (x, y) => { const i = (y * W + x) * 4; return d[i] * .2126 + d[i + 1] * .7152 + d[i + 2] * .0722 > 32; };
    const row = y => { let n = 0; for (let x = 0; x < W; x++) if (lit(x, y) && ++n > W * .002 + 1) return true; return false; };
    let t = 0, b = 0, l = 0, r = 0; while (t < H && !row(t)) t++; if (t === H) return null; while (!row(H - 1 - b)) b++;
    const col = x => { let n = 0; for (let y = t; y < H - b; y++) if (lit(x, y) && ++n > H * .002 + 1) return true; return false; };
    while (l < W && !col(l)) l++; if (l === W) return null; while (!col(W - 1 - r)) r++;
    return [t, b, l, r];
  };
  const SIDES = ['t', 'b', 'l', 'r'];
  const bars = async (file, tell = () => {}) => {
    const input = await open(file), v = await input?.getPrimaryVideoTrack(), seen = []; let W, H, c, g;
    const keep = (draw, w, h) => {
      if (!c) { W = w; H = h; c = new OffscreenCanvas(W, H); g = c.getContext('2d', { willReadFrequently: true, alpha: false }); }
      draw(g, W, H); const m = measure(g.getImageData(0, 0, W, H).data, W, H); if (!m && seen.length > 2) return;
      const k = Math.min(1, 720 / Math.max(W, H)), pic = new OffscreenCanvas(Math.round(W * k), Math.round(H * k)); pic.getContext('2d').drawImage(c, 0, 0, pic.width, pic.height); seen.push({ m, pic });
    };
    if (v?.codec && await v.canDecode()) {
      const from = await v.getFirstTimestamp(), long = Math.max(0, await v.computeDuration() - from), N = 16, want = [...Array(N)].map((_, i) => from + long * (i + .5) / N), heads = new M.EncodedPacketSink(v);
      let at = new Set(); for (const t of want) at.add((await heads.getKeyPacket(t).catch(() => null))?.timestamp); at.delete(undefined);          // 關鍵畫面不用從頭解，比較快；太少才用平均的時間點
      if (at.size < 6) at = new Set(want); let n = 0;
      for await (const s of new M.VideoSampleSink(v).samplesAtTimestamps(at)) { if (s) { keep((g, w, h) => s.draw(g, 0, 0, w, h), v.displayWidth, v.displayHeight); s.close(); } tell({ at: ++n / at.size }); }
    } else {
      const jobs = []; await slow(file, { want: 'frames' }, d => { if (d.shot) jobs.push(createImageBitmap(new Blob([d.shot], { type: 'image/bmp' })).then(p => { keep((g, w, h) => g.drawImage(p, 0, 0, w, h), p.width, p.height); p.close(); }).catch(() => {})); else tell(d); });
      await Promise.all(jobs);
    }
    input?.dispose?.(); const good = seen.filter(s => s.m); if (!seen.length) return null;
    // 太窄的不算黑邊；算的話多切一兩點，邊緣才不會留一條暗線
    const neat = (n, i) => { const size = i < 2 ? H : W; return n < Math.max(4, size * .005) ? 0 : Math.min((n + 2) & ~1, size >> 1); }, pack = f => Object.fromEntries(SIDES.map((k, i) => [k, good.length ? neat(f(good.map(s => s.m[i])), i) : 0]));
    const safe = pack(a => Math.min(...a)), most = pack(a => { const lo = Math.min(...a), near = x => a.filter(y => Math.abs(y - x) <= 4).length, top = a.reduce((p, x) => near(x) > near(p) || (near(x) === near(p) && x > p) ? x : p); return near(top) >= a.length * .5 ? top : lo; });
    const gap = (i, s) => Math.abs(most[s] - safe[s]) > (i < 2 ? H : W) * .01;
    return { W, H, safe, most: SIDES.some((s, i) => gap(i, s)) ? most : null, pics: (good.length ? good : seen).filter((_, i, a) => i % Math.ceil(a.length / 8) === 0).map(s => s.pic) };
  };
  // 換算到實際要轉的畫面大小；沒有要裁就是 null
  const region = (c, w, h) => { if (!c || !SIDES.some(s => c[s] > 0)) return null; const x = w / c.W, y = h / c.H, left = Math.round(c.l * x), top = Math.round(c.t * y); return { left, top, width: Math.max(16, Math.round(w - left - c.r * x)), height: Math.max(16, Math.round(h - top - c.b * y)) }; };

  // 一邊轉一邊寫進 Blob，大檔也不會把整個結果塞在記憶體
  const sink = () => { let b = new Blob([]); return { stream: new WritableStream({ write({ data, position: p }) { b = p === b.size ? new Blob([b, data]) : new Blob([b.slice(0, p), ...(p > b.size ? [new Uint8Array(p - b.size)] : []), data, b.slice(p + data.length)]); } }), take: type => new Blob([b], { type }) }; };
  const rate = (w, h, fps, base) => Math.round(base * (w * h / 2073600) ** .75 * Math.max(1, Math.min(2, (fps || 30) / 30)) ** .5);

  const fast = async (input, file, job, tell, stop) => {
    await coders();
    const { v, A, long } = await facts(input), a = A.find(t => t.number === job.track) || A[0], mp4 = job.want === 'mp4' && v, kept = [];
    if (!mp4 && !a) throw fail(v ? 'silent' : 'none');
    let outside;                                    // 聲音另外處理：影像瀏覽器能讀、聲音（AC3、DTS 等）不能讀
    if (a && !await a.canDecode()) { if (!mp4) return null; outside = a; }
    if (mp4 && (!v.codec || !await v.canDecode())) return null;
    const box = sink(), total = file.size * 8 / 1e3 / (long || 1);
    let video = { discard: true }, guess = job.audio * long / 8 * 1e3, hdr = false, copied = false, dims;
    if (mp4) {
      const cut = region(job.cut, v.displayWidth, v.displayHeight), w = cut ? cut.width : v.displayWidth, h = cut ? cut.height : v.displayHeight, k = job.cap ? Math.min(1, job.cap / Math.min(w, h)) : 1, W = Math.round(w * k / 2) * 2, H = Math.round(h * k / 2) * 2;
      const stat = await v.computePacketStats(120).catch(() => null), code = await v.getCodecParameterString() || '', from = Math.max(150, total - 128), want = rate(W, H, stat?.averagePacketRate, job.base);
      hdr = await v.hasHighDynamicRange().catch(() => false);
      copied = v.codec === 'avc' && /^avc[13]\.(42|4d|64)/i.test(code) && k === 1 && !cut && !hdr && from <= want * 1.15;            // 已經是 H.264 而且夠小，影像原封不動
      const kbps = Math.max(150, Math.min(want, from * (v.codec === 'avc' ? .9 : 1.4)));
      let c, g; const paint = s => { c ??= new OffscreenCanvas(W, H); if (!g) { g = c.getContext('2d', { alpha: false }); g.imageSmoothingQuality = 'high'; } if (cut) s.draw(g, cut.left, cut.top, cut.width, cut.height, 0, 0, W, H); else s.draw(g, 0, 0, W, H); return c; }, size = { processedWidth: W, processedHeight: H };
      video = copied ? {} : { codec: 'avc', bitrate: Math.round(kbps * 1e3), forceTranscode: true, keyFrameInterval: 4, ...(cut ? { ...size, process: paint } : k < 1 || w % 2 || h % 2 ? { width: W, height: H, fit: 'fill' } : {}) };
      dims = cut && [W, H];                       // 裁切自己畫，實測比內建的 crop 快好幾倍
      if (hdr) {                                   // 用畫布轉成一般色彩。瀏覽器轉出來偏暗，再用「濾色」疊自己一半，中間調提亮、亮部不會爆
        Object.assign(video, { ...size, process: s => { paint(s); g.globalCompositeOperation = 'screen'; g.globalAlpha = .5; g.drawImage(c, 0, 0); g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1; return c; } });
      }
      guess = (kbps + 128) * long / 8 * 1e3;
    }
    const output = new M.Output({ format: mp4 ? new M.Mp4OutputFormat({ fastStart: guess < 4e8 ? 'in-memory' : false }) : new M.Mp3OutputFormat(), target: new M.StreamTarget(box.stream, { chunked: true, chunkSize: 2 ** 23 }) });
    const audio = mp4 ? { codec: 'aac', ...(a && a.codec === 'aac' && a.numberOfChannels <= 2 && !outside ? {} : { bitrate: 128e3, numberOfChannels: 2, forceTranscode: true, ...(a && (a.sampleRate < 32000 || a.sampleRate > 48000) ? { sampleRate: 48000 } : {}) }) }
      : { codec: 'mp3', bitrate: (v ? job.audio : thrift(job.audio, file.size / 125 / long)) * 1e3, numberOfChannels: 2, forceTranscode: true, ...([32000, 44100, 48000].includes(a?.sampleRate) ? {} : { sampleRate: 44100 }) };
    const only = (t, o) => x => x === t ? o : { discard: true }, list = [];
    let half = outside ? .15 : 0;
    const main = await M.Conversion.init({ input, output, tracks: 'all', composable: !!outside, showWarnings: false, video: mp4 ? only(v, video) : { discard: true }, audio: outside ? { discard: true } : only(a, audio), ...(outside ? { trim: { start: Math.max(0, await input.getFirstTimestamp([v, a].filter(Boolean))) } } : { tags: mp4 ? {} : t => v ? {} : t }) });
    list.push(main);
    const lost = c => c.discardedTracks.some(d => d.reason !== 'discarded_by_user');
    if (lost(main) || !main.isValid) return null;
    if (outside) {
      const { blob } = await slow(file, { want: 'sound', track: A.indexOf(a) >= 0 ? (await input.getAudioTracks()).sort((x, y) => x.number - y.number).indexOf(a) : 0 }, d => tell(d.at === undefined ? d : { at: d.at * half, note: 'sound' }), stop);
      const two = new M.Input({ source: new M.BlobSource(blob), formats: M.ALL_FORMATS }), c = await M.Conversion.init({ input: two, output, composable: true, showWarnings: false, audio: {} });
      if (lost(c) || !c.isValid) return null; list.push(c);
    }
    const off = () => { list.forEach(c => c.cancel().catch(() => {})); };
    stop?.addEventListener('abort', off);
    try {
      if (stop?.aborted) throw fail('stop');
      main.onProgress = p => tell({ at: half + p * (1 - half) });
      if (outside) { await output.start(); await Promise.all(list.map(c => c.execute())); await output.finalize(); } else await main.execute();
    } catch (e) { if (stop?.aborted) throw fail('stop'); throw e; }
    finally { stop?.removeEventListener('abort', off); }
    return { blob: box.take(mp4 ? 'video/mp4' : 'audio/mpeg'), kind: mp4 ? 'mp4' : 'mp3', way: copied ? 'copy' : 'fast', hdr, dims, cut: !!dims };
  };

  const thrift = (want, from) => Math.min(want, [64, 96, 128, 160, 192, 256].find(k => k >= from * .95) || 320);            // 原檔音質比設定低時，不用更大的檔案裝同樣的聲音
  const WEB = /^(h264|hevc|vp8|vp9|av1)$/;
  const run = async (file, job, tell, stop) => {
    const input = await open(file); let why;
    if (input) try { const r = await fast(input, file, job, tell, stop); if (r) return r; } catch (e) { if (['stop', 'silent', 'none', 'download'].includes(e.code)) throw e; why = e; console.warn(e); }
    tell({ slow: true });
    const info = await slow(file, { want: 'look' }, tell, stop), A = input ? (await input.getAudioTracks()).sort((x, y) => x.number - y.number) : [], track = Math.max(0, A.findIndex(t => t.number === job.track));
    // AVI、FLV 等外殼裡裝的是瀏覽器能讀的影像：只換外殼，再走快的路。AVI 不記畫面順序，有 B 畫面時搬過去會跳動，要整個重轉
    if (!input && job.want === 'mp4' && info.pts && WEB.test(info.v) && file.size < 8e8) try {
      const { blob } = await slow(file, { want: 'pack' }, d => tell(d.at === undefined ? d : { at: d.at * .15 }), stop), i = await open(blob);
      const r = i && await fast(i, blob, { ...job, track: 0 }, d => tell(d.at === undefined ? d : { at: .15 + d.at * .85 }), stop); if (r) return r;
    } catch (e) { if (e.code === 'stop') throw e; }
    const cut = region(job.cut, job.cut?.W, job.cut?.H), w = cut ? cut.width : info.w || 1280, h = cut ? cut.height : info.h || 720, k = job.cap ? Math.min(1, job.cap / Math.min(w, h)) : 1;
    const r = await slow(file, { ...job, track, tags: true, kbps: rate(w * k, h * k, 30, job.base) }, tell, stop);
    return { ...r, way: 'slow', hdr: !!r.plan.hdr, cut: !!cut && r.kind === 'mp4' };
  };
  return { look, bars, run };
})();
