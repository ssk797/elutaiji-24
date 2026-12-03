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

async function openPractice(ticket) {
  if (!/^[A-Za-z0-9_-]{43}$/.test(ticket)) {
    status.textContent = '邀请链接不完整，请用社团发给你的原链接打开。';
    return;
  }
  if (!globalThis.crypto?.subtle || !globalThis.DecompressionStream) {
    status.textContent = '当前浏览器无法打开 3D 跟练。请用新版 Chrome、Edge、Safari 或 Firefox 打开。';
    return;
  }
  status.textContent = '正在加载二十四式 3D 跟练…';
  let payload;
  try {
    const response = await fetch('./practice.bin?v=3', { signal: AbortSignal.timeout(90000) });
    if (!response.ok) throw new Error('Unable to fetch practice package.');
    payload = new Uint8Array(await response.arrayBuffer());
  } catch {
    status.textContent = '加载失败。请检查网络后刷新页面。';
    return;
  }
  let html;
  try {
    const key = await crypto.subtle.importKey('raw', decodeKey(ticket), 'AES-GCM', false, ['decrypt']);
    const gzip = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: payload.subarray(0, 12) }, key, payload.subarray(12));
    const stream = new Blob([gzip]).stream().pipeThrough(new DecompressionStream('gzip'));
    html = await new Response(stream).text();
  } catch {
    status.textContent = '邀请链接无效或已更新，请向社团获取最新链接。';
    return;
  }
  try { sessionStorage.setItem(sessionKey, ticket); } catch {}
  if (invitation) history.replaceState(null, '', location.pathname + location.search);
  document.open();
  document.write(html);
  document.close();
}

const ticket = invitation || previousInvitation();
if (ticket) openPractice(ticket);
