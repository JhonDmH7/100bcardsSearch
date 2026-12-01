let worker;
let sequence = 0;
const pending = new Map();

export function browserApi(path, method = 'GET', data) {
  if (!worker) {
    worker = new Worker(new URL('./search-worker.js', import.meta.url), { type: 'module' });
    worker.addEventListener('message', ({ data: reply }) => {
      const completion = pending.get(reply.id);
      if (!completion) return;
      pending.delete(reply.id);
      if (reply.error) completion.reject(Error(reply.error));
      else completion.resolve(reply.result);
    });
    worker.addEventListener('error', () => {
      for (const completion of pending.values()) completion.reject(Error('无法加载浏览器查卡规则。'));
      pending.clear();
      worker.terminate();
      worker = undefined;
    });
  }
  const id = ++sequence;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    worker.postMessage({ id, path, method, data });
  });
}
