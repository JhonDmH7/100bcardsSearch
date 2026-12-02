export function normalizePinyin(text) {
  return text.normalize('NFKC').toLowerCase().normalize('NFD')
    .replace(/u\u0308|u:/g, 'v')
    .replace(/\p{Mark}/gu, '')
    .replace(/([a-z])[1-5]/g, '$1')
    .replace(/[\s'’·・•‧-]/g, '');
}

export async function previewName(engine, input) {
  const result = engine.namePreview(input);
  if (!/\p{Script=Latin}/u.test(input.normalize('NFKC'))) return result;
  const query = normalizePinyin(input);
  if (!/^[a-z\p{Script=Han}]+$/u.test(query) || !/[a-z]/.test(query)) return { ...result, candidates: [] };
  const { pinyinReadings } = await import('./pinyin-data.js');
  return { ...result, candidates: findPinyinNames(engine, query, pinyinReadings) };
}

function findPinyinNames(engine, query, pinyinReadings) {
  const found = new Map();
  function record(name, profile, source) {
    if (!found.has(name)) found.set(name, { name, cultures: new Set(), presets: new Set() });
    found.get(name)[source].add(profile);
  }

  const parts = new Map();
  function matchPart(name, start) {
    let offsets = parts.get(name);
    if (!offsets) parts.set(name, offsets = new Map());
    if (offsets.has(start)) return offsets.get(start);
    let ends = [start];
    for (const ch of normalizePinyin(name)) {
      const readings = pinyinReadings[ch] ?? [];
      const next = new Set();
      for (const offset of ends) {
        if (query.startsWith(ch, offset)) next.add(offset + ch.length);
        for (const reading of readings) {
          if (query.startsWith(reading, offset)) next.add(offset + reading.length);
        }
      }
      ends = [...next];
      if (!ends.length) break;
    }
    offsets.set(start, ends);
    return ends;
  }

  function* combinations(lists, index = 0, offset = 0) {
    if (index === lists.length) {
      if (offset === query.length) yield [];
      return;
    }
    if (offset === query.length) return;
    for (const part of lists[index]) {
      for (const end of matchPart(part, offset)) {
        for (const rest of combinations(lists, index + 1, end)) yield [part, ...rest];
      }
    }
  }

  for (const [profile, [male, female, families]] of Object.entries(engine.namePools)) {
    const familyFirst = profile.startsWith('china') || ['korea', 'vietnam', 'japan', 'early'].includes(profile);
    for (const [index, given] of [male, female].entries()) {
      const familiesUsed = profile === 'west' ? families.map(name => name.split('·').at(-1)) :
        profile === 'russian' && index === 1 ? families.map(name => name.replace(/夫$/, '娃')) : families;
      const patterns = familyFirst
        ? [[profile === 'early' ? '·' : '', [familiesUsed, given]]]
        : [['·', [given, familiesUsed]]];
      if (profile === 'early') patterns.push(['', [given]]);
      if (profile === 'west') patterns.push(['·', [given, [index === 1 ? '宾特' : '本'], familiesUsed]]);
      if (['europe', 'spanish', 'north'].includes(profile)) patterns.push(['·', [given, given, familiesUsed]]);
      for (const [separator, lists] of patterns) {
        for (const names of combinations(lists)) {
          if (lists[0] === lists[1] && names[0] === names[1]) continue;
          const name = names.join(separator);
          if (/\p{Script=Han}/u.test(name)) record(name, profile, 'cultures');
        }
      }
    }
  }
  for (const person of engine.fixed) {
    if (/\p{Script=Han}/u.test(person.name) && matchPart(person.name, 0).includes(query.length)) {
      record(person.name, person.profile, 'presets');
    }
  }
  return [...found.values()].map(({ name, cultures, presets }) =>
    ({ name, cultures: [...cultures], presets: [...presets] }));
}
