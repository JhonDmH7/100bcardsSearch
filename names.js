import { browserApi } from './browser-api.js';
import { createCardView } from './card-view.js';
import { requireQuiz } from './gate.js';
import { nameShard, normalName } from './name-shard.js';
import { renderNameSuggestions } from './name-suggestions.js';

await requireQuiz('names.html');

const get = id => document.getElementById(id);
const input = get('name-input');
const rows = get('name-rows');
const status = get('name-status');
const suggestions = get('index-name-suggestions');
const format = new Intl.NumberFormat('zh-CN');
const buckets = new Map();
const size = 50;
let ids = [];
let page = 0;
let searchRequest = 0;
let cardRequest = 0;
let selectedId = null;
let timer;

async function loadShard(key) {
  const shard = nameShard(key);
  if (buckets.has(shard)) return buckets.get(shard);
  const response = await fetch('./names-data/' + shard + '.tsv.gz');
  if (!response.ok) throw Error('无法读取姓名分片（' + response.status + '）。');
  const bytes = new Uint8Array(await response.arrayBuffer());
  const text = bytes[0] === 31 && bytes[1] === 139
    ? await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).text()
    : new TextDecoder().decode(bytes);
  const entries = new Map(text.trimEnd().split('\n').filter(Boolean).map(line => {
    const tab = line.indexOf('\t');
    return [line.slice(0, tab), line.slice(tab + 1)];
  }));
  if (buckets.size >= 8) buckets.delete(buckets.keys().next().value);
  buckets.set(shard, entries);
  return entries;
}

async function selectCard(id) {
  const request = ++cardRequest;
  selectedId = id;
  for (const row of rows.rows) row.classList.toggle('selected-row', Number(row.dataset.id) === id);
  const panel = get('selected-card');
  const result = get('selected-result');
  const note = get('selected-status');
  result.replaceChildren();
  panel.hidden = false;
  note.textContent = '正在生成 ID ' + id + ' 的卡片。';
  panel.scrollIntoView({ block: 'nearest' });
  try {
    const card = await browserApi('card', 'GET', { id });
    if (request !== cardRequest) return;
    result.replaceChildren(createCardView(card));
    note.textContent = '';
  } catch (error) {
    if (request === cardRequest) note.textContent = error.message;
  }
}

async function renderPage(request) {
  rows.replaceChildren();
  get('name-table').hidden = !ids.length;
  get('select-hint').hidden = !ids.length;
  get('name-pagination').hidden = ids.length <= size;
  get('name-previous').disabled = true;
  get('name-next').disabled = true;
  if (!ids.length) return;
  const shown = ids.slice(page * size, (page + 1) * size);
  const display = await browserApi('names', 'GET', { ids: shown });
  if (request !== searchRequest) return;
  for (let i = 0; i < shown.length; i++) {
    const id = shown[i];
    const row = rows.insertRow();
    row.dataset.id = id;
    row.classList.toggle('selected-row', id === selectedId);
    const idButton = document.createElement('button');
    idButton.type = 'button';
    idButton.className = 'text-button table-name';
    idButton.textContent = id;
    idButton.setAttribute('aria-label', '查看人物 ' + id + ' ' + display[i]);
    idButton.addEventListener('click', () => void selectCard(id));
    row.insertCell().append(idButton);
    row.insertCell().textContent = display[i];
  }
  get('name-previous').disabled = page === 0;
  get('name-next').disabled = (page + 1) * size >= ids.length;
}

async function search() {
  clearTimeout(timer);
  const request = ++searchRequest;
  const key = normalName(input.value);
  renderNameSuggestions(suggestions);
  page = 0;
  ids = [];
  await renderPage(request);
  status.textContent = key ? '正在查询姓名。' : '输入完整姓名或拼音。';
  if (!key) return;
  try {
    let candidates;
    if (/\p{Script=Latin}/u.test(key)) {
      ({ candidates } = await browserApi('name-preview', 'POST', { name: key }));
      if (request !== searchRequest) return;
      if (candidates?.length) {
        status.textContent = '找到 ' + candidates.length + ' 个拼音候选，点选姓名后查询对应 ID。';
        renderNameSuggestions(suggestions, candidates);
        return;
      }
    }
    const result = await loadShard(key);
    if (request !== searchRequest) return;
    const list = result.get(key);
    ids = list ? list.split(',').map(Number).sort((a, b) => a - b) : [];
    status.textContent = !ids.length && candidates ? '姓名库和预设人物里没有匹配这个拼音的中文姓名。' :
      '“' + input.value.trim() + '”共找到 ' + format.format(ids.length) + ' 个候选 ID。';
    await renderPage(request);
  } catch (error) {
    if (request === searchRequest) status.textContent = error.message;
  }
}

get('name-search').addEventListener('submit', event => { event.preventDefault(); void search(); });
function scheduleSearch(event) {
  searchRequest++;
  clearTimeout(timer);
  renderNameSuggestions(suggestions);
  if (!event.isComposing) timer = setTimeout(search, 180);
}
input.addEventListener('input', scheduleSearch);
input.addEventListener('compositionend', scheduleSearch);
suggestions.addEventListener('click', event => {
  const button = event.target.closest('button[data-name]');
  if (!button) return;
  input.value = button.dataset.name;
  input.focus();
  void search();
});
for (const [button, offset] of [['name-previous', -1], ['name-next', 1]]) {
  get(button).addEventListener('click', () => {
    page += offset;
    void renderPage(++searchRequest).catch(error => { status.textContent = error.message; });
  });
}
get('search-names').disabled = false;
void search();
