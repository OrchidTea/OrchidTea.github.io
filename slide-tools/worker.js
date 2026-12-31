import * as E from './engine.js';
onmessage = async e => {
  const { id, op, arg } = e.data;
  try { const out = await E[op](arg, tell => postMessage({ id, tell })), move = []; if (out?.clean) move.push(out.clean.d.buffer); if (out?.bg) move.push(out.bg.d.buffer, ...out.parts.map(p => p.d.buffer)); postMessage({ id, out }, move); }
  catch (x) { postMessage({ id, err: String(x?.message || x) }); }
};
postMessage({ hello: 1 });
