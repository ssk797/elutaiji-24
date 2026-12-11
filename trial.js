const sessionKey = 'elutaiji-hosted-invitation';
const status = document.getElementById('trial-status');
const invitation = new URLSearchParams(location.hash.slice(1)).get('join');

function previousInvitation() {
  try { return sessionStorage.getItem(sessionKey); } catch { return null; }
}

function decodeKey(ticket) {
  const base64 = ticket.replace(/-/g, '+').replace(/_/g, '/');
  return Uint8Array.from(atob(base64), char => char.charCodeAt(0));
}

async function download(asset, { onProgress, timeout = 90000, signal } = {}) {
  const controller = new AbortController();
  const cancel = () => controller.abort();
  if (signal?.aborted) cancel();
  else signal?.addEventListener('abort', cancel, { once: true });
  const deadline = setTimeout(cancel, timeout);
  try {
    const response = await fetch(asset, { signal: controller.signal });
    if (!response.ok) throw new Error('Unable to fetch the practice package');
    if (!onProgress || !response.body || !globalThis.TransformStream) {
      return new Uint8Array(await response.arrayBuffer());
    }
    const total = Number(response.headers.get('Content-Length')) || 0;
    let loaded = 0;
    const stream = response.body.pipeThrough(new TransformStream({
      transform(chunk, sink) {
        loaded += chunk.byteLength;
        onProgress({ loaded, total });
        sink.enqueue(chunk);
      },
    }));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  } finally {
    clearTimeout(deadline);
    signal?.removeEventListener('abort', cancel);
  }
}

function decrypt(payload, key) {
  if (payload.byteLength < 28) throw new Error('Truncated practice package');
  return crypto.subtle.decrypt({ name: 'AES-GCM', iv: payload.subarray(0, 12) }, key, payload.subarray(12));
}

async function openPractice(ticket) {
  if (!/^[A-Za-z0-9_-]{43}$/.test(ticket)) {
    status.textContent = '链接不完整，请核对后再打开。';
    return;
  }
  if (!globalThis.crypto?.subtle || !globalThis.DecompressionStream) {
    status.textContent = '当前浏览器无法打开 3D 跟练，请换用新版浏览器。';
    return;
  }
  status.textContent = '正在加载二十四式 3D 跟练…';
  let key;
  let perLesson;
  let payload;
  try {
    const rawKey = decodeKey(ticket);
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', rawKey));
    const fingerprint = Array.from(digest, byte => byte.toString(16).padStart(2, '0')).join('');
    perLesson = fingerprint === 'f6108f9248f9a251be37b235cfc84f9b140759c820f138db88f94c5daf6b25e7';
    key = await crypto.subtle.importKey('raw', rawKey, 'AES-GCM', false, ['decrypt']);
    if (perLesson) status.textContent = '正在加载起势…';
    payload = await download(perLesson ? './practice-start-v10.bin' : './practice.bin?v=3');
  } catch {
    status.textContent = '加载失败。请检查网络后刷新页面。';
    return;
  }
  let html;
  try {
    const gzip = await decrypt(payload, key);
    const stream = new Blob([gzip]).stream().pipeThrough(new DecompressionStream('gzip'));
    html = await new Response(stream).text();
  } catch {
    status.textContent = '这个链接打不开，请核对链接是否完整。';
    return;
  }
  if (perLesson) {
    window.taichiLoadLesson = async (form, { onProgress, signal } = {}) => {
      if (!Number.isInteger(form) || form < 2 || form > 24) throw new RangeError('Unknown Tai Chi form');
      const name = String(form).padStart(2, '0');
      const payload = await download('./motion-v10/' + name + '.bin', { onProgress, signal });
      if (signal?.aborted) throw new DOMException('The download was cancelled', 'AbortError');
      const motion = await decrypt(payload, key);
      if (signal?.aborted) throw new DOMException('The download was cancelled', 'AbortError');
      return motion;
    };
  }
  try { sessionStorage.setItem(sessionKey, ticket); } catch {}
  if (invitation) history.replaceState(null, '', location.pathname + location.search);
  document.open();
  document.write(html);
  document.close();
}

const ticket = invitation || previousInvitation();
if (ticket) openPractice(ticket);
