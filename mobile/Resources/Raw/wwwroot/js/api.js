// One set of functions, two ways of reaching the server:
//  - inside the MAUI app, C# sends the request and adds the sign-in token from
//    the phone's secure storage, so the token never enters this page;
//  - in a browser, fetch() is used with an HttpOnly cookie.
export const isNative = () => Boolean(window.HybridWebView?.InvokeDotNet);

// Keeps what is sent to C# plain ASCII, because some phones pass it in a header.
const asciiJson = (json) => json.replace(/[\u0080-\uffff]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);

async function callNative(method, ...args) {
  const result = await window.HybridWebView.InvokeDotNet(method, args);
  return typeof result === 'string' && /^[{[]/.test(result) ? JSON.parse(result) : result;
}

export class ApiError extends Error {
  constructor(status, body) {
    super(body?.error ?? 'Something went wrong');
    this.status = status;
    this.field = body?.field;
  }
}
const OFFLINE = { error: "Can't reach GroupUp. Check your connection and try again." };

function unwrap({ status, body }) {
  if (status >= 200 && status < 300) return body;
  if (status === 401 && body?.error === 'Please sign in') window.dispatchEvent(new Event('signed-out'));
  throw new ApiError(status, status === 0 ? OFFLINE : body);
}

async function viaFetch(method, path, body, headers = {}) {
  try {
    const res = await fetch(path, { method, headers: { 'X-Client': 'web', ...headers }, body });
    return { status: res.status, body: await res.json().catch(() => null) };
  } catch {
    return { status: 0, body: null };
  }
}

async function request(method, path, data) {
  const body = data === undefined ? undefined : JSON.stringify(data);
  return unwrap(isNative()
    ? await callNative('Api', method, path, asciiJson(body ?? ''))
    : await viaFetch(method, path, body, body && { 'Content-Type': 'application/json' }));
}

export const api = {
  get: (path) => request('GET', path),
  post: (path, data = {}) => request('POST', path, data),
  patch: (path, data) => request('PATCH', path, data),
  put: (path, data = {}) => request('PUT', path, data),
  delete: (path, data) => request('DELETE', path, data),
};

/** The app's page may not load pictures from the server itself, so C# fetches them. */
const pictures = new Map();
export function pictureUrl(path) {
  if (!isNative()) return Promise.resolve(path);
  if (!pictures.has(path)) {
    if (pictures.size > 200) pictures.clear();
    // A picture that failed, perhaps because the phone was offline, is tried again next time.
    pictures.set(path, callNative('GetImage', path).catch(() => '').then((url) => { if (!url) pictures.delete(path); return url; }));
  }
  return pictures.get(path);
}

/** Returns the updated profile, or null if the player cancelled. */
export async function chooseAvatar() {
  if (isNative()) {
    const result = await callNative('PickAvatar');
    return result.status === -1 ? null : unwrap(result);
  }
  const file = await new Promise((done) => {
    const input = Object.assign(document.createElement('input'), { type: 'file', accept: 'image/*' });
    input.addEventListener('change', () => done(input.files[0]));
    input.addEventListener('cancel', () => done(null));
    input.click();
  });
  return file ? unwrap(await viaFetch('PUT', '/api/me/avatar', await squarePicture(file))) : null;
}

/** Crops to a small square. Redrawing it also drops hidden data such as location. */
async function squarePicture(file) {
  const picture = await createImageBitmap(file).catch(() => { throw new ApiError(415, { error: 'That picture could not be opened. Try a JPEG or PNG.' }); });
  const side = Math.min(picture.width, picture.height);
  const canvas = Object.assign(document.createElement('canvas'), { width: 384, height: 384 });
  canvas.getContext('2d').drawImage(picture, (picture.width - side) / 2, (picture.height - side) / 2, side, side, 0, 0, 384, 384);
  return new Promise((done) => canvas.toBlob(done, 'image/jpeg', 0.85));
}

export async function copyText(text) {
  if (isNative()) return callNative('CopyText', encodeURIComponent(text));
  return navigator.clipboard.writeText(text);
}

export async function saveFile(name, text) {
  if (isNative()) return callNative('ShareMyData', name);
  const link = Object.assign(document.createElement('a'), { download: name, href: URL.createObjectURL(new Blob([text], { type: 'application/json' })) });
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  return true;
}
