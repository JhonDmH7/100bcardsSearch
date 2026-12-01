export const shardCount = 1024;

export function normalName(name) {
  return name.normalize('NFKC').trim().toLowerCase().replace(/[・•‧]/g, '·');
}

export function nameShard(name) {
  let hash = 2166136261;
  for (const char of name) hash = Math.imul(hash ^ char.codePointAt(0), 16777619);
  return (hash & (shardCount - 1)).toString(16).padStart(3, '0');
}
