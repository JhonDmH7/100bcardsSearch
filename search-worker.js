import './rules.js';
import { previewName } from './name-pinyin.js';
import { addCardsByRarity, resultPageSize, searchWithinBudget } from './search-job.js';

const engine = globalThis.api;
const chunkSize = 100_000;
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
  try {
    const result = await searchWithinBudget(engine, query, prepared, {
      started: current.started,
      isCancelled: () => current.state !== 'running',
      publish({ checked, cards }) {
        current.checked = checked;
        addCardsByRarity(current.cards, cards);
      },
    });
    if (current.state === 'running') Object.assign(current, result);
  } catch (error) {
    current.state = 'error';
    current.error = error.message;
    current.ended = performance.now();
  }
}

function dispatch(path, method, raw) {
  if (path === 'config') return { bounds: engine.bounds, cultures: engine.cultures,
    cultureYears: engine.cultureYears, version: globalThis.rulesVersion };
  if (path === 'name-preview') return previewName(engine, raw.name);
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
  const [route, params] = path.split('?');
  const match = /^search\/(\d+)$/.exec(route);
  if (!match || match[1] !== job?.id) throw Error('找不到检索任务。');
  if (method === 'DELETE' && job.state === 'running') {
    job.state = 'cancelled';
    job.ended = performance.now();
  }
  const page = Number(new URLSearchParams(params).get('page') ?? 0);
  if (!Number.isSafeInteger(page) || page < 0) throw Error('页码无效。');
  const { cards, ...status } = job;
  return { ...status, cards: cards.slice(page * resultPageSize, (page + 1) * resultPageSize),
    found: cards.length, pageSize: resultPageSize,
    seconds: ((job.ended ?? performance.now()) - job.started) / 1000 };
}

globalThis.addEventListener('message', async ({ data: request }) => {
  try {
    globalThis.postMessage({ id: request.id, result: await dispatch(request.path, request.method, request.data) });
  } catch (error) {
    globalThis.postMessage({ id: request.id, error: error.message });
  }
});
