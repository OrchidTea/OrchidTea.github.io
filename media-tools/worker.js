// 備援轉檔核心：ffmpeg.wasm（單執行緒），瀏覽器自己讀不了的格式才用。一個檔案開一個背景執行緒，做完就關掉，記憶體跟著釋放。
importScripts('v/ffmpeg-core.js');
onmessage = async ({ data: { file, wasm, job } }) => {
  try {
    const url = URL.createObjectURL(wasm);
    const core = await createFFmpegCore({ mainScriptUrlOrBlob: '#' + btoa(JSON.stringify({ wasmURL: url })) });
    URL.revokeObjectURL(url);
    const log = []; core.setLogger(({ message }) => { log.push(message); if (log.length > 400) log.splice(0, 200); });
    core.FS.mkdir('/in'); core.FS.mount(core.FS.filesystems.WORKERFS, { blobs: [{ name: 'src', data: file }] }, '/in');
    core.ffprobe('-v', 'error', '-show_streams', '-show_format', '-of', 'json', '-o', '/info.json', '/in/src');
    let info = {}; try { info = JSON.parse(core.FS.readFile('/info.json', { encoding: 'utf8' })); } catch {}
    const plan = build(info, job), long = +info.format?.duration || Math.max(0, ...(info.streams || []).map(s => +s.duration || 0));
    postMessage({ plan: { ...plan, args: 0, long } });
    if (plan.stop || job.want === 'look') return;
    if (job.want === 'frames') {              // 找黑邊用：從整部片抽 10 個畫面，一個一個送回去
      for (let i = 0; i < 10; i++) {
        core.reset(); try { core.FS.unlink('/f.bmp'); } catch {}
        core.exec(...(long ? ['-ss', (long * (i + .5) / 10).toFixed(2)] : []), '-i', '/in/src', '-map', '0:' + plan.vi, '-frames:v', '1', '-vf', "scale=w='2*trunc(iw*sar/2)':h=ih,setsar=1", '-c:v', 'bmp', '-pix_fmt', 'bgr24', '-f', 'image2', '-update', '1', '/f.bmp');
        try { const shot = core.FS.readFile('/f.bmp'); if (shot.length) postMessage({ shot }, [shot.buffer]); } catch {}
        postMessage({ at: (i + 1) / 10 }); if (!long) break;
      }
      return postMessage({ shots: true });
    }
    if (plan.hdr) core.FS.writeFile('/hdr.cube', hdrCube(plan.hdr === 'pq'));
    let last = 0; core.setProgress(({ time }) => { const now = Date.now(); if (now - last > 250) { last = now; postMessage({ at: long ? Math.min(1, Math.max(0, time / 1e6 / long)) : 0 }); } });
    core.reset();
    const code = core.exec(...plan.args);
    if (code !== 0) throw new Error(log.filter(l => /error|invalid|fail|not |memory/i.test(l)).slice(-4).join('\n') || '代碼 ' + code);
    const out = core.FS.readFile('/' + plan.name); if (!out.length) throw new Error('沒有輸出');
    postMessage({ out }, [out.buffer]);
  } catch (e) { postMessage({ err: String(e?.message || e) }); }
};
/* want：mp4 影片、mp3 音樂、sound 只抽聲音成 AAC、pack 影像不動只換外殼、look 只看內容、frames 抽幾個畫面 */
function build(info, { want, cap, kbps, audio, track = 0, tags, cut }) {
  const S = info.streams || [], v = S.find(s => s.codec_type === 'video' && !s.disposition?.attached_pic), A = S.filter(s => s.codec_type === 'audio'), a = A[track] || A[0];
  const about = { v: v?.codec_name, a: a?.codec_name, tracks: A.map(s => ({ lang: s.tags?.language, name: s.tags?.title, codec: s.codec_name, ch: s.channels })), w: v?.width, h: v?.height, pts: !(/avi/.test(info.format?.format_name) && v?.has_b_frames) };
  if (!v && !a) return { stop: 'none' };
  const sound = a && ['-map', '0:' + a.index], head = ['-i', '/in/src'], tail = ['-sn', '-dn', '-map_chapters', '-1'], aac = ['-af', 'aresample=async=1:first_pts=0', '-c:a', 'aac', '-b:a', '128k', '-ac', '2', '-ar', +a?.sample_rate >= 32000 && +a.sample_rate <= 48000 ? a.sample_rate : '48000'];
  if (want === 'look') return about;
  if (want === 'frames') return v ? { ...about, vi: v.index } : { stop: 'none' };
  if (want === 'sound') return a ? { ...about, name: 'o.m4a', args: [...head, ...sound, '-vn', ...tail, '-map_metadata', '-1', ...aac, '/o.m4a', ...(v ? ['-map', '0:' + v.index, '-c', 'copy', '-f', 'null', '-'] : [])] } : { stop: 'silent' };     // 影像也一起讀過，聲音比影像晚開始時才對得上
  if (want === 'mp3' || !v) return a ? { ...about, kind: 'mp3', name: 'o.mp3', args: [...head, ...sound, '-vn', ...tail, ...(tags && !v ? ['-id3v2_version', '3'] : ['-map_metadata', '-1']), '-c:a', 'libmp3lame', '-b:a', (v ? audio : Math.min(audio, [64, 96, 128, 160, 192, 256].find(k => k >= info.format?.bit_rate / 1e3 * .95) || 320)) + 'k', '-ac', '2', '-ar', [32000, 44100, 48000].includes(+a.sample_rate) ? a.sample_rate : '44100', '/o.mp3'] } : { stop: 'silent' };
  if (want === 'pack') return { ...about, name: 'o.mkv', args: ['-fflags', '+genpts', ...head, '-map', '0:' + v.index, ...(sound || []), ...tail, '-map_metadata', '-1', '-c:v', 'copy', ...(a ? aac : []), '/o.mkv'] };
  const hdr = { 'arib-std-b67': 'hlg', smpte2084: 'pq' }[v.color_transfer], C = cap || 99999, k = `min(1,${C}/min(iw*sar,ih))`;
  const part = (n, all) => (n / all).toFixed(6), trim = cut && cut.t + cut.b + cut.l + cut.r > 0 ? [`crop=w=iw*${part(cut.W - cut.l - cut.r, cut.W)}:h=ih*${part(cut.H - cut.t - cut.b, cut.H)}:x=iw*${part(cut.l, cut.W)}:y=ih*${part(cut.t, cut.H)}`] : [];
  const vf = ['yadif=deint=interlaced', ...trim, `scale=w='2*trunc(iw*sar*${k}/2)':h='2*trunc(ih*${k}/2)'`, 'setsar=1', ...(hdr ? ['format=gbrp10le', 'lut3d=/hdr.cube:interp=trilinear', 'scale=out_color_matrix=bt709:out_range=tv', 'setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709:range=tv'] : ['scale=out_range=tv']), 'format=yuv420p'].join(',');
  return { ...about, kind: 'mp4', hdr, name: 'o.mp4', args: [...head, '-map', '0:' + v.index, ...(sound || []), ...tail, '-map_metadata', '-1', '-vf', vf, '-fps_mode', 'vfr', '-c:v', 'libx264', '-preset', 'superfast', '-crf', '24', '-maxrate', kbps + 'k', '-bufsize', kbps * 2 + 'k', ...(a ? aac : []), '-movflags', '+faststart', '/o.mp4'] };
}
// HDR（HLG／PQ、BT.2020）轉一般畫面（BT.709）的 3D 對照表，給 lut3d 用
function hdrCube(pq, N = 33) {
  const inv = pq ? e => { const p = e ** (1 / 78.84375), x = Math.max(p - .8359375, 0) / (18.8515625 - 18.6875 * p); return x ** (1 / .1593017578125) * 10000 / 203; } : e => (e <= .5 ? e * e / 3 : (Math.exp((e - .55991073) / .17883277) + .28466892) / 12);
  const M = [[1.6605, -.5876, -.0728], [-.1246, 1.1329, -.0083], [-.0182, -.1006, 1.1187]], V = [...Array(N)].map((_, i) => inv(i / (N - 1))), out = ['LUT_3D_SIZE ' + N];
  for (const b of V) for (const g of V) for (const r of V) {
    let c = [r, g, b];
    if (!pq) { const k = (.2627 * r + .678 * g + .0593 * b) ** .2 * 1000 / 203; c = c.map(x => x * k); }      // 場景光換成 1000 nits 螢幕光，白色當 203 nits
    const m = Math.max(...c, 1e-6), t = m <= .7 ? m : .7 + .3 * (1 - Math.exp(-(m - .7) / .6)); c = c.map(x => x * t / m);     // 亮部柔和壓縮，保留色相
    out.push(M.map(w => Math.min(1, Math.max(0, w[0] * c[0] + w[1] * c[1] + w[2] * c[2])) ** (1 / 2.2)).map(x => x.toFixed(5)).join(' '));
  }
  return out.join('\n');
}
