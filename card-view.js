export const labels = {
  early: '史前通用', chinaEarly: '早期中国', chinaImperial: '历史中国', chinaModern: '现代中国',
  japan: '日本', india: '印度', indoModern: '近现代印尼', southeast: '东南亚', tamil: '泰米尔',
  iran: '伊朗', persian: '波斯', swahili: '斯瓦希里', nileLate: '后期尼罗河', westAncient: '古西亚',
  west: '西亚', mediterranean: '地中海', europe: '欧洲', egypt: '古埃及', africa: '西非',
  americaEarly: '古美洲', andes: '安第斯', spanish: '西语美洲', north: '英语移民文化',
  korea: '朝鲜半岛', eastafrica: '东非', turkish: '土耳其', russian: '俄罗斯', british: '英国',
  iberian: '伊比利亚', italian: '意大利', french: '法国', brazil: '巴西', vietnam: '越南',
  thai: '泰国', filipino: '菲律宾', southasiaMuslim: '南亚穆斯林', ocean: '大洋洲',
};

const year = value => value < 0 ? '公元前 ' + -value + ' 年' : value + ' 年';
export const months = value => value === null ? '未详' :
  Math.floor(value / 12) + ' 年 ' + value % 12 + ' 个月';

function text(tag, value, css) {
  const el = document.createElement(tag);
  el.textContent = value;
  if (css) el.className = css;
  return el;
}

export function createCardView(card) {
  const article = document.createElement('article');
  const head = text('div', '', 'card-head');
  const grade = text('span', card.rarity + ' · ' + card.score + ' 分', 'grade');
  grade.dataset.tier = card.rarity;
  head.append(text('h3', card.name), grade);
  const copy = text('button', '复制礼物码');
  copy.type = 'button';
  copy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(card.code);
      copy.textContent = '已复制';
    } catch {
      copy.textContent = '请选中代码复制';
    }
  });
  const code = text('div', '', 'code-line');
  code.append(text('code', card.code), copy);
  const details = document.createElement('details');
  details.append(text('summary', '查看属性与天赋'),
    text('p', card.attributes.map(a => a.name + ' ' + a.score).join('　')),
    text('p', card.talents.length ? card.talents.map(t => t.name + ' ' + t.rarity).join('　') : '无稀有天赋'),
    text('p', '一生寿命 ' + months(card.life)),
    text('p', '心愿　' + (card.wish ?? '无')));
  article.append(head,
    text('p', [
      'ID ' + card.id, card.source, labels[card.culture] ?? card.culture, card.sex === 'm' ? '男' : '女',
      year(card.birth) + '出生', card.age + ' 月龄（' + months(card.age) + '）', card.place, card.role,
    ].filter(Boolean).join(' · '), 'card-meta'));
  article.append(code, details);
  return article;
}
