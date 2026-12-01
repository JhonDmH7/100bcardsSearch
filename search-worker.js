import './rules.js';

const engine = globalThis.api;
const chunkSize = 100_000;
const resultLimit = 5;
const yieldControl = () => new Promise(resolve => setTimeout(resolve, 0));
let job;
let sequence = 0;

function validated(raw) {
  const { year, sex, ages, lifeMax, cultures } = raw;
  const name = raw.name.trim();
  if (!name) throw Error('请输入完整姓名。');
  if (!Number.isInteger(year) || !year || year < engine.bounds[0] || year > engine.bounds[1]) {
    throw Error('请输入有效的出生年，公元前年份用负数。');
  }
  if (!['m', 'f'].includes(sex) || !cultures.length) throw Error('请选择性别和至少一种文化。');
  const validMonths = n => n === null || (Number.isInteger(n) && n >= 0 && n <= 2047);
  if ((ages && (!ages.every(validMonths) || (ages[0] !== null && ages[1] !== null && ages[0] > ages[1]))) ||
    !validMonths(lifeMax)) throw Error('请检查月龄范围和寿命上限。');
  return { name, year, sex, ages, lifeMax, cultures };
}

async function lookup(current, query, prepared) {
  function collect(ids) {
    for (const id of ids) {
      if (current.cards.length === resultLimit) break;
      const card = engine.card(id, query.ages, query);
      if (card) current.cards.push(card);
    }
  }
  try {
    collect(prepared.fixedHits.map(hit => hit.id));
    for (let from = prepared.start; from < prepared.end && current.cards.length < resultLimit;) {
      await yieldControl();
      if (current.state !== 'running') return;
      const to = Math.min(from + chunkSize, prepared.end);
      collect(engine.scan(from, to, prepared.profiles, query.sex, engine.normal(query.name)));
      current.checked += to - from;
      from = to;
    }
    current.state = current.cards.length === resultLimit ? 'limit' : 'complete';
  } catch (error) {
    current.state = 'error';
    current.error = error.message;
  }
  current.ended = performance.now();
}

function dispatch(path, method, raw) {
  if (path === 'config') return { bounds: engine.bounds, cultures: engine.cultures, version: globalThis.rulesVersion };
  if (path === 'names') return engine.indexNames(Float64Array.from(raw.ids));
  if (path === 'card') return engine.card(raw.id);
  if (method === 'POST' && (path === 'estimate' || path === 'search')) {
    const query = validated(raw);
    const prepared = engine.prepare(query);
    const summary = { fixed: prepared.fixedHits, profiles: prepared.profiles, total: prepared.total,
      beforeAge: prepared.beforeAge, afterAge: prepared.end - prepared.start };
    if (path === 'estimate') {
      if (!prepared.total) return { ...summary, samples: 0, elapsed: 0, seconds: 0 };
      const start = performance.now();
      const size = Math.min(chunkSize, prepared.total);
      const offsets = new Set([prepared.start, Math.floor((prepared.start + prepared.end - size) / 2), prepared.end - size]);
      for (const offset of offsets) {
        const ids = engine.scan(offset, offset + size, prepared.profiles, query.sex, engine.normal(query.name));
        for (const id of ids) engine.card(id, query.ages, query);
      }
      const elapsed = performance.now() - start, samples = offsets.size * size;
      return { ...summary, samples, elapsed, seconds: prepared.total * elapsed / samples / 1000 };
    }
    if (job?.state === 'running') throw Error('已有搜索在进行。');
    job = { id: String(++sequence), state: 'running', checked: 0, total: prepared.total,
      cards: [], started: performance.now() };
    void lookup(job, query, prepared);
    return { ...summary, id: job.id };
  }
  const match = /^search\/(\d+)(?:\?.*)?$/.exec(path);
  if (!match || match[1] !== job?.id) throw Error('找不到检索任务。');
  if (method === 'DELETE' && job.state === 'running') {
    job.state = 'cancelled';
    job.ended = performance.now();
  }
  return { ...job, found: job.cards.length, pageSize: 10,
    seconds: ((job.ended ?? performance.now()) - job.started) / 1000 };
}

globalThis.addEventListener('message', ({ data: request }) => {
  try {
    globalThis.postMessage({ id: request.id, result: dispatch(request.path, request.method, request.data) });
  } catch (error) {
    globalThis.postMessage({ id: request.id, error: error.message });
  }
});
