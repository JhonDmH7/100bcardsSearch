import { labels } from './card-view.js';

export const cultureNames = keys => keys.map(key => labels[key] ?? key).join('、');

export function renderNameSuggestions(list, candidates = [], disabled = false) {
  list.replaceChildren();
  list.hidden = candidates.length === 0;
  for (const candidate of candidates) {
    const row = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.name = candidate.name;
    button.disabled = disabled;
    button.textContent = candidate.name;
    const details = document.createElement('span');
    details.textContent = [
      candidate.cultures.length && '姓名库 · ' + cultureNames(candidate.cultures),
      candidate.presets.length && '预设 · ' + cultureNames(candidate.presets),
    ].filter(Boolean).join(' ／ ');
    button.append(details);
    row.append(button);
    list.append(row);
  }
}
