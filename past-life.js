import { createCardView, months } from './card-view.js';
import { requireQuiz } from './gate.js';
import { normalizePinyin } from './name-pinyin.js';
import { compareCardRarity } from './search-job.js?v=2';

await requireQuiz('past-life.html');

const get = id => document.getElementById(id);
const field = get('past-life-search');
const sort = get('past-life-sort');
const status = get('past-life-status');
const results = get('past-life-results');
const selection = get('selected-card');
const cardStatus = get('past-life-card-status');
const cardView = get('past-life-card');
const format = new Intl.NumberFormat('zh-CN');
const names = new Intl.Collator('zh-CN');
const compareName = (left, right) => names.compare(left.name, right.name);
const size = 24;
let index;
let matches = [];
let page = 0;
let searchRequest = 0;
let selectionRequest = 0;
let selected;

function pinyinMatch(name, query, readings) {
  const chars = [...name];
  function follow(character, offset) {
    if (offset === query.length) return true;
    if (character === chars.length) return false;
    const ch = chars[character];
    for (const reading of [ch, ...(readings[ch] ?? [])]) {
      if (reading.startsWith(query.slice(offset))) return true;
      if (query.startsWith(reading, offset) && follow(character + 1, offset + reading.length)) return true;
    }
    return false;
  }
  return chars.some((_, start) => follow(start, 0));
}

function render() {
  const visible = matches.slice(page * size, (page + 1) * size);
  results.replaceChildren(...visible.map(row => {
    const item = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.id = row.id;
    button.setAttribute('aria-pressed', String(row === selected));
    const name = document.createElement('strong');
    name.textContent = row.name;
    const detail = document.createElement('span');
    detail.textContent = row.rarity + ' · ' + months(row.age);
    const input = document.createElement('code');
    input.textContent = row.input;
    button.append(name, detail, input);
    button.addEventListener('click', () => void select(row));
    item.append(button);
    return item;
  }));
  const pages = Math.ceil(matches.length / size);
  get('past-life-pages').hidden = pages < 2;
  get('past-life-page').textContent = (page + 1) + ' / ' + pages;
  get('past-life-previous').disabled = page === 0;
  get('past-life-next').disabled = page + 1 >= pages;
}

function sortResults() {
  matches.sort(sort.value === 'rarity'
    ? (left, right) => compareCardRarity(left, right) || compareName(left, right)
    : compareName);
  page = 0;
  render();
}

async function search() {
  const request = ++searchRequest;
  const query = normalizePinyin(field.value);
  try {
    const readings = /[a-z]/.test(query) ? (await import('./pinyin-data.js')).pinyinReadings : null;
    if (request !== searchRequest) return;
    matches = index.rows.filter(({ searchableName, searchableLatin }) =>
      !query || searchableName.includes(query) || searchableLatin.includes(query) ||
      (readings && pinyinMatch(searchableName, query, readings)));
    status.textContent = query ? '找到 ' + format.format(matches.length) + ' 位名人。' :
      '共 ' + format.format(index.rows.length) + ' 位名人，支持汉字、拼音及部分姓名。';
    sortResults();
  } catch (error) {
    if (request === searchRequest) status.textContent = '搜索失败。' + error.message;
  }
}

async function select(row) {
  const request = ++selectionRequest;
  selected = row;
  for (const button of results.querySelectorAll('button')) {
    button.setAttribute('aria-pressed', String(Number(button.dataset.id) === row.id));
  }
  get('past-life-selected').textContent = row.name + ' · 前世包输入';
  get('past-life-input').textContent = row.input;
  get('past-life-copy').textContent = '复制前世包输入';
  cardView.replaceChildren();
  cardStatus.textContent = '正在生成卡片信息和礼物码。';
  selection.hidden = false;
  selection.scrollIntoView({ block: 'nearest' });
  try {
    const rules = await import('./past-life-rules.js?v=' + index.version);
    if (request !== selectionRequest) return;
    if (rules.pastLifeVersion !== index.version) throw Error('名人表和开包规则版本不同，请刷新。');
    const card = rules.createPastLifeCard(row.input, row.id, row.age);
    cardView.replaceChildren(createCardView(card));
    cardStatus.textContent = '';
  } catch (error) {
    if (request === selectionRequest) cardStatus.textContent = error.message;
  }
}

get('past-life-copy').addEventListener('click', async event => {
  const row = selected;
  const button = event.currentTarget;
  try {
    await navigator.clipboard.writeText(row.input);
    if (selected === row) button.textContent = '已复制';
  } catch {
    if (selected === row) button.textContent = '请选中文字复制';
  }
});
field.addEventListener('input', event => { if (!event.isComposing) void search(); });
field.addEventListener('compositionend', () => void search());
sort.addEventListener('change', sortResults);
get('past-life-previous').addEventListener('click', () => { page--; render(); });
get('past-life-next').addEventListener('click', () => { page++; render(); });

try {
  const response = await fetch('./past-life-index.json');
  if (!response.ok) throw Error('无法读取名人表。');
  index = await response.json();
  for (const row of index.rows) {
    row.searchableName = normalizePinyin(row.name);
    row.searchableLatin = normalizePinyin(row.latin ?? '').replace(/[^a-z0-9]/g, '');
  }
  field.disabled = false;
  sort.disabled = false;
  await search();
} catch (error) {
  status.textContent = error.message;
}
