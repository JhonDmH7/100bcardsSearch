import { browserApi as api } from './browser-api.js';
import { requireQuiz } from './gate.js';
await requireQuiz('index.html');
import { createCardView, labels, months } from './card-view.js';
import { cultureNames, renderNameSuggestions } from './name-suggestions.js';

const get = id => document.getElementById(id);
const form = get('filters');
const integer = new Intl.NumberFormat('zh-CN');
const count = value => integer.format(value);
let query;
let waiting = false;
let job;
let page = 0;
let visibleCards = new Map();
let pollTimer;
let pollRequest = 0;
let previewTimer;
let previewRequest = 0;
const nameField = form.elements.name;
const preview = get('name-preview');
const suggestions = get('name-suggestions');
let cultureYears = {};

function duration(seconds) {
  if (seconds < 1) return seconds ? '不到 1 秒' : '无需扫描';
  if (seconds < 60) return Math.round(seconds) + ' 秒';
  if (seconds < 3600) return Math.round(seconds / 6) / 10 + ' 分钟';
  return Math.round(seconds / 360) / 10 + ' 小时';
}

function scheduleNamePreview(ready = true) {
  clearTimeout(previewTimer);
  const request = ++previewRequest;
  const name = nameField.value.trim();
  preview.textContent = '';
  renderNameSuggestions(suggestions);
  if (!ready || !name) return;
  previewTimer = setTimeout(async () => {
    try {
      const { cultures, presets, candidates } = await api('name-preview', 'POST', { name });
      if (request !== previewRequest) return;
      if (candidates?.length || (candidates && !cultures.length && !presets.length)) {
        preview.textContent = candidates.length
          ? '找到 ' + candidates.length + ' 个拼音候选，点选姓名后即可查卡。'
          : '姓名库和预设人物里没有匹配这个拼音的中文姓名。';
        renderNameSuggestions(suggestions, candidates, waiting);
        return;
      }
      const poolNote = cultures.length
        ? '姓名库可组合，文化包括' + cultureNames(cultures) + '。'
        : '各文化的姓名库都无法组合这个姓名。';
      preview.textContent = poolNote + (presets.length ? '命中预设人物，文化包括' + cultureNames(presets) + '。' : '');
    } catch (error) {
      if (request === previewRequest) preview.textContent = '姓名库检查失败。' + error.message;
    }
  }, 200);
}

nameField.addEventListener('compositionstart', () => scheduleNamePreview(false));
nameField.addEventListener('compositionend', () => scheduleNamePreview());
nameField.addEventListener('input', event => scheduleNamePreview(!event.isComposing));
suggestions.addEventListener('click', event => {
  const button = event.target.closest('button[data-name]');
  if (!button || waiting) return;
  nameField.value = button.dataset.name;
  nameField.focus();
  nameField.dispatchEvent(new Event('input', { bubbles: true }));
});

function updateYearHint() {
  const list = get('culture-year-ranges');
  const selected = [...form.querySelectorAll('[name=culture]:checked')];
  const year = form.elements.year.valueAsNumber;
  const showYear = value => value < 0 ? '公元前 ' + count(-value) + ' 年' : count(value) + ' 年';
  list.replaceChildren(...selected.map(({ value }) => {
    const row = document.createElement('li');
    const range = cultureYears[value];
    row.textContent = (labels[value] ?? value) + '　' +
      (range ? range.map(showYear).join(' 至 ') : '暂无年份范围');
    return row;
  }));
  const known = selected.map(({ value }) => cultureYears[value]);
  get('culture-year-note').textContent = !known.length ? '选择文化后可查看出生年范围。' :
    known.every(Boolean) && Number.isInteger(year) && year !== 0 &&
      known.every(([start, end]) => year < start || year > end)
      ? '填写的年份超出所选文化的范围。预设人物以卡片资料为准。'
      : '以下是规则生成人物的范围。预设人物以卡片资料为准。';
}

function invalidate() {
  query = null;
  get('search').disabled = true;
  get('metrics').hidden = true;
  get('sample').textContent = '';
  get('plan').textContent = '';
  get('precheck').textContent = '请按当前条件重新预估。';
}

function lock(active) {
  for (const el of form.querySelectorAll('input, .quick button, #name-suggestions button')) {
    el.disabled = active;
  }
  updateAgeInputs(active);
  get('estimate').disabled = active;
  get('search').disabled = active || !query;
}

function updateAgeInputs(active = waiting) {
  const any = form.elements.anyAge.checked;
  get('age-range').hidden = any;
  for (const key of ['min', 'max']) {
    const field = get('age-' + key);
    field.disabled = active || any;
    const value = field.valueAsNumber;
    get('age-' + key + '-text').textContent = Number.isInteger(value) && value >= 0 && value <= 2047 ?
      months(value) : '—';
  }
  const life = get('life-max').valueAsNumber;
  get('life-max-text').textContent = Number.isInteger(life) && life >= 0 && life <= 2047 ? months(life) : '—';
}

function readQuery() {
  const values = new FormData(form);
  const optional = key => values.get(key) ? +values.get(key) : null;
  return {
    name: values.get('name').trim(), year: +values.get('year'), sex: values.get('sex'),
    ages: values.has('anyAge') ? null : [optional('ageMin'), optional('ageMax')],
    lifeMax: optional('lifeMax'),
    cultures: values.getAll('culture'),
  };
}

const yearsInput = get('convert-years');
const remainderInput = get('convert-remainder');
const monthsInput = get('convert-months');
const converterNote = get('convert-note');
for (const input of [yearsInput, remainderInput, monthsInput]) {
  input.addEventListener('input', () => {
    if (input === monthsInput) {
      const total = input.valueAsNumber;
      const valid = Number.isSafeInteger(total) && total >= 0;
      yearsInput.value = valid ? Math.floor(total / 12) : '';
      remainderInput.value = valid ? total % 12 : '';
      converterNote.textContent = valid ? months(total) : '请输入非负整数月份。';
      return;
    }
    const y = yearsInput.value === '' ? 0 : yearsInput.valueAsNumber;
    const m = remainderInput.value === '' ? 0 : remainderInput.valueAsNumber;
    const total = y * 12 + m;
    const valid = Number.isSafeInteger(total) && Number.isInteger(y) && y >= 0 &&
      Number.isInteger(m) && m >= 0 && m <= 11;
    const entered = yearsInput.value !== '' || remainderInput.value !== '';
    monthsInput.value = valid && entered ? total : '';
    converterNote.textContent = !entered ? '可从任意一边输入。' :
      valid ? count(total) + ' 个月' : '请输入非负整年，余月须为 0–11。';
  });
}

function estimateShown(result) {
  const profiles = result.profiles;
  const hit = result.fixed.length ? '找到 ' + count(result.fixed.length) + ' 张符合筛选条件的预设人物。' : '预设人物中没有匹配。';
  const possible = profiles.length ? '姓名库可组合：' + profiles.map(p => labels[p] ?? p).join('、') + '。' :
    '所选出生年、文化和性别对应的姓名库无法组合此姓名。';
  get('precheck').textContent = hit + possible;
  get('fixed').textContent = count(result.fixed.length);
  get('total').textContent = count(result.total);
  get('time').textContent = duration(result.seconds);
  get('metrics').hidden = false;
  get('sample').textContent = result.samples ?
    '本机试算 ' + count(result.samples) + ' 个 ID，用时 ' + (result.elapsed / 1000).toFixed(2) +
      ' 秒。估算的是扫完整个范围的时间，实际每次最多检索 30 秒。' : '';
  const steps = [];
  if (result.beforeAge > result.afterAge) {
    steps.push('根据月龄或寿命限制，普通人物 ID 从 ' + count(result.beforeAge) + ' 缩到 ' + count(result.afterAge) + '。');
  }
  get('plan').textContent = steps.join(' ');
}

function renderResults(cards) {
  const visible = new Map(cards.map(card => {
    const key = card.id + ':' + card.age;
    return [key, visibleCards.get(key) ?? createCardView(card)];
  }));
  const container = get('cards');
  const nodes = [...visible.values()];
  if (container.children.length !== nodes.length ||
      nodes.some((node, index) => node !== container.children[index])) {
    container.replaceChildren(...nodes);
  }
  visibleCards = visible;
}

async function poll() {
  if (!job) return;
  clearTimeout(pollTimer);
  const request = ++pollRequest;
  const currentPage = page;
  try {
    const result = await api('search/' + job + '?page=' + currentPage);
    if (request !== pollRequest) return;
    renderResults(result.cards);
    const pages = Math.max(1, Math.ceil(result.found / result.pageSize));
    get('pagination').hidden = pages < 2;
    get('page-label').textContent = '第 ' + (currentPage + 1) + ' / ' + pages + ' 页';
    get('previous-page').disabled = currentPage === 0;
    get('next-page').disabled = currentPage + 1 >= pages;
    const progress = get('progress');
    progress.max = result.total || 1;
    progress.value = result.total ? result.checked : (result.state === 'running' ? 0 : 1);
    const detail = '扫描 ' + count(result.checked) + ' / ' + count(result.total) +
      ' 个 ID，找到 ' + count(result.found) + ' 张卡，用时 ' + duration(result.seconds) + '。';
    const states = {
      running: '正在检索。', complete: result.found ? '当前范围已查完。' : '当前范围内没有符合条件的卡。',
      timeout: '已到 30 秒，保留已找到的卡片。结果可能不完整。',
      cancelled: '检索已停止。', error: '检索失败。' + (result.error ?? ''),
    };
    get('status').textContent = states[result.state] + detail;
    if (result.state === 'running') {
      pollTimer = setTimeout(poll, 300);
      return;
    }
  } catch (error) {
    if (request !== pollRequest) return;
    get('status').textContent = error.message;
  }
  waiting = false;
  get('cancel').hidden = true;
  get('cancel').disabled = false;
  lock(false);
}

form.addEventListener('input', event => {
  if (['culture', 'year'].includes(event.target.name)) updateYearHint();
  updateAgeInputs();
  invalidate();
});
form.addEventListener('submit', async event => {
  event.preventDefault();
  if (waiting) return;
  const current = readQuery();
  invalidate();
  waiting = true;
  lock(true);
  get('precheck').textContent = '正在检查预设人物和姓名库，并在需要时试算。';
  try {
    const result = await api('estimate', 'POST', current);
    estimateShown(result);
    if (result.fixed.length || result.total) query = current;
  } catch (error) {
    get('precheck').textContent = error.message;
  } finally {
    waiting = false;
    lock(false);
  }
});

get('search').addEventListener('click', async () => {
  if (waiting || !query) return;
  waiting = true;
  lock(true);
  clearTimeout(pollTimer);
  pollRequest++;
  job = null;
  page = 0;
  visibleCards.clear();
  get('cards').replaceChildren();
  get('pagination').hidden = true;
  get('status').textContent = '正在启动检索。';
  get('progress').hidden = false;
  get('progress').value = 0;
  try {
    const result = await api('search', 'POST', query);
    job = result.id;
    get('cancel').hidden = false;
    await poll();
  } catch (error) {
    get('status').textContent = error.message;
    waiting = false;
    lock(false);
  }
});

get('cancel').addEventListener('click', async () => {
  get('cancel').disabled = true;
  try {
    if (job) await api('search/' + job, 'DELETE');
  } catch (error) {
    get('status').textContent = error.message;
    get('cancel').disabled = false;
  }
});

function changePage(delta) {
  get('previous-page').disabled = true;
  get('next-page').disabled = true;
  page += delta;
  void poll();
}
get('previous-page').addEventListener('click', () => changePage(-1));
get('next-page').addEventListener('click', () => changePage(1));

lock(true);
try {
  const config = await api('config');
  cultureYears = config.cultureYears ?? {};
  for (const profile of config.cultures) {
    const label = document.createElement('label');
    const input = document.createElement('input');
    Object.assign(input, { type: 'checkbox', name: 'culture', value: profile, checked: profile.startsWith('china') });
    label.append(input, labels[profile] ?? profile);
    get('cultures').append(label);
  }
  [form.elements.year.min, form.elements.year.max] = config.bounds;
  updateYearHint();
  for (const id of ['china', 'all', 'clear']) {
    get(id).addEventListener('click', () => {
      for (const input of form.querySelectorAll('[name=culture]')) {
        input.checked = id === 'all' || (id === 'china' && input.value.startsWith('china'));
      }
      updateYearHint();
      invalidate();
    });
  }
  get('version').textContent = '原版规则指纹 ' + config.version;
  lock(false);
} catch (error) {
  get('precheck').textContent = error.message;
}
