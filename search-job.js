export const searchBudgetMs = 30_000;
export const resultPageSize = 10;
const scanBatch = 50_000;
const finalBatch = 1_000;
const rarityRank = { N: 0, R: 1, SR: 2, SSR: 3, UR: 4 };

export const compareCardRarity = (a, b) => rarityRank[b.rarity] - rarityRank[a.rarity];

export function addCardsByRarity(results, cards) {
  if (!cards.length) return;
  results.push(...cards);
  results.sort(compareCardRarity);
}

export async function searchWithinBudget(engine, query, range, {
  started = performance.now(), publish, isCancelled = () => false,
}) {
  const deadline = started + searchBudgetMs;
  const target = engine.normal(query.name);
  let checked = 0;
  let state = 'complete';
  const expired = () => performance.now() >= deadline;

  function publishCards(ids) {
    const cards = [];
    for (const id of ids) {
      if (expired()) break;
      const card = engine.card(id, query.ages, query);
      if (card) cards.push(card);
    }
    publish({ checked, cards });
    return !expired();
  }

  if (!publishCards(range.fixedHits.map(hit => hit.id))) state = 'timeout';
  for (let from = range.start; state === 'complete' && from < range.end;) {
    await new Promise(resolve => setTimeout(resolve, 0));
    if (isCancelled()) {
      state = 'cancelled';
      break;
    }
    if (expired()) {
      state = 'timeout';
      break;
    }
    const size = deadline - performance.now() < 200 ? finalBatch : scanBatch;
    const to = Math.min(from + size, range.end);
    const ids = engine.scan(from, to, range.profiles, query.sex, target);
    checked += to - from;
    from = to;
    if (!publishCards(ids)) state = 'timeout';
  }
  const ended = performance.now();
  return { state, checked, ended: state === 'timeout' ? Math.min(ended, deadline) : ended };
}
