// Experimental local outfit job coordinator. No app wiring or network I/O.
// Renderers must run locally, support cancellation, and return a final image Blob.
const imageTypes = new Set(['image/png', 'image/jpeg', 'image/webp']);
const validImage = b => b instanceof Blob && b.size > 0 && imageTypes.has(b.type);
const now = () => performance.now();

function canonical(value) {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (Array.isArray(value)) return value.map(canonical);
  if (typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype) {
    return Object.fromEntries(Object.keys(value).sort().map(k => [k, canonical(value[k])]));
  }
  throw new TypeError('Render settings must be finite JSON data');
}

function snapshot(job) {
  if (!job || !['front', 'back'].includes(job.view) || !validImage(job.person) ||
      !Array.isArray(job.garments) || job.garments.length < 1 || job.garments.length > 10) {
    throw new TypeError('Expected front/back, person image and 1–10 ordered garments');
  }
  const garments = job.garments.map(g => {
    if (!g || typeof g.category !== 'string' || !g.category || !validImage(g.image)) {
      throw new TypeError('Expected garment category and image Blob');
    }
    return Object.freeze({ category: g.category, image: g.image,
      settings: deepFreeze(canonical(g.settings ?? {})) });
  });
  return Object.freeze({ view: job.view, person: job.person, garments: Object.freeze(garments),
    settings: deepFreeze(canonical(job.settings ?? {})) });
}

function deepFreeze(value) {
  if (value && typeof value === 'object') {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
}

async function sha256(bytes) {
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
}

// Content-based keys: changing any source pixels, layer order, view, settings or
// engine revision forces a new render. Blob hashes are memoized only weakly.
function createKeys(revision) {
  const hashes = new WeakMap();
  function hashImage(blob) {
    if (!hashes.has(blob)) hashes.set(blob, blob.arrayBuffer().then(sha256));
    return hashes.get(blob);
  }
  return async job => {
    const [person, garments] = await Promise.all([
      hashImage(job.person),
      Promise.all(job.garments.map(async g => ({
        category: g.category, image: await hashImage(g.image), settings: g.settings
      })))
    ]);
    const bytes = new TextEncoder().encode(JSON.stringify({
      revision, view: job.view, person, garments, settings: job.settings
    }));
    return sha256(bytes);
  };
}

export function createImageCache({ maxBytes = 48 * 1024 * 1024, maxEntries = 48 } = {}) {
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 0 ||
      !Number.isSafeInteger(maxEntries) || maxEntries < 0) throw new RangeError('Invalid cache limit');
  const entries = new Map();
  let bytes = 0;
  function remove(key) {
    if (entries.has(key)) bytes -= entries.get(key).size;
    entries.delete(key);
  }
  return {
    get(key) {
      const image = entries.get(key);
      if (image) { entries.delete(key); entries.set(key, image); }
      return image;
    },
    put(key, image) {
      if (!validImage(image)) throw new TypeError('Invalid cached image');
      remove(key);
      if (!maxEntries || image.size > maxBytes) return;
      entries.set(key, image);
      bytes += image.size;
      while (entries.size > maxEntries || bytes > maxBytes) remove(entries.keys().next().value);
    },
    clear() { entries.clear(); bytes = 0; },
    stats() { return { entries: entries.size, bytes }; }
  };
}

// A single serial inference slot. New selections supersede pending work;
// even an uncooperative native renderer cannot publish stale results or
// overlap a later inference. Deadline includes hashing, queueing and rendering.
export function createTryOnCoordinator({
  engine, cache = createImageCache(), mode = "balanced",
  deadlineMs = mode === "quality-first" ? 90000 : 9700, settleMs = 90
}) {
  if (!engine || typeof engine.revision !== 'string' || !engine.revision ||
      typeof engine.render !== 'function' || typeof engine.supports !== 'function') {
    throw new TypeError('A versioned local engine and capability check are required');
  }
  if (!["balanced","quality-first"].includes(mode)) throw new RangeError("Invalid mode");
  const maxDeadline=mode==="quality-first"?90000:10000;
  if (!(deadlineMs > 0 && deadlineMs <= maxDeadline) || !(settleMs >= 0 && settleMs < deadlineMs)) {
    throw new RangeError('Invalid deadline or settle time');
  }
  const keyFor = createKeys(engine.revision+"|"+mode);
  let sequence = 0, current = null, pending = null, running = null;

  function finish(task, status, extra = {}) {
    if (task.done) return;
    task.done = true;
    clearTimeout(task.timeout);
    clearTimeout(task.settle);
    if (pending === task) pending = null;
    if (status !== 'ready') task.abort.abort();
    task.resolve({ id: task.id, status, elapsedMs: now() - task.start, ...extra });
  }
  function expired(task) { return now() >= task.deadline; }
  function live(task) { return task === current && !task.done; }
  function reportProgress(task,progress) {
    if (!live(task) || expired(task) || !progress ||
        !Number.isInteger(progress.completed) || !Number.isInteger(progress.total) ||
        progress.completed<0 || progress.total<1 || progress.completed>progress.total ||
        (task.progress && (progress.total!==task.progress.total || progress.completed<task.progress.completed))) return;
    task.progress={completed:progress.completed,total:progress.total};
    // Real model progress, never a timer pretending to measure generation.
    try {task.onProgress?.({id:task.id,...task.progress});} catch {}
  }
  async function pump() {
    if (running || !pending) return;
    const task = pending;
    pending = null;
    if (!live(task)) return;
    if (expired(task)) { finish(task, 'timeout'); return; }
    running = task;
    try {
      const image = await engine.render(task.job, {
        signal: task.abort.signal, deadline: task.deadline, key: task.key, mode,
        reportProgress: progress => reportProgress(task,progress)
      });
      if (!live(task)) return;
      if (expired(task)) { finish(task, 'timeout'); return; }
      if (!validImage(image)) throw new TypeError('Renderer must return an image Blob');
      cache.put(task.key, image);
      finish(task, 'ready', { image, cached: false, key: task.key });
    } catch (error) {
      if (live(task)) finish(task, expired(task) ? 'timeout' : 'error', { error });
    } finally {
      running = null;
      void pump();
    }
  }
  async function prepare(task) {
    try {
      if (!engine.supports(task.job)) { finish(task, 'unsupported'); return; }
      task.key = await keyFor(task.job);
      if (!live(task)) return;
      if (expired(task)) { finish(task, 'timeout'); return; }
      const cached = cache.get(task.key);
      if (cached) { finish(task, 'ready', { image: cached, cached: true, key: task.key }); return; }
      task.settle = setTimeout(() => {
        if (!live(task)) return;
        pending = task;
        void pump();
      }, Math.max(0, settleMs - (now() - task.start)));
    } catch (error) {
      if (live(task)) finish(task, expired(task) ? 'timeout' : 'error', { error });
    }
  }
  function cancel() {
    if (current) { finish(current, 'superseded'); current = null; }
  }
  return {
    request(input,{onProgress}={}) {
      const start = now();
      const job = snapshot(input);
      cancel();
      const task = { id: ++sequence, job, start, deadline: start + deadlineMs,
        abort: new AbortController(), done: false, onProgress };
      const result = new Promise(resolve => { task.resolve = resolve; });
      current = task;
      task.timeout = setTimeout(() => finish(task, 'timeout'), Math.max(0, task.deadline - now()));
      void prepare(task);
      return { id: task.id, result };
    },
    isCurrent(id) { return current?.id === id; },
    cancel,
    clear() { cancel(); cache.clear(); },
    stats() { return { ...cache.stats(), running: Boolean(running) }; }
  };
}
