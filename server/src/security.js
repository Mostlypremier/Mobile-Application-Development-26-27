import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scryptAsync = promisify(scrypt);
// scrypt with 32 MiB of memory and 3 passes, one of OWASP's suggested settings.
const SCRYPT = { N: 2 ** 15, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };

export async function hashPassword(password) {
  const salt = randomBytes(16);
  const key = await scryptAsync(password.normalize('NFKC'), salt, 64, SCRYPT);
  return `${salt.toString('base64')}:${key.toString('base64')}`;
}

// Checked when the username does not exist, so both cases take the same time
// and the sign-in form does not reveal which usernames are taken.
const DUMMY = `${randomBytes(16).toString('base64')}:${randomBytes(64).toString('base64')}`;

export async function checkPassword(password, stored = DUMMY) {
  const [salt, key] = stored.split(':').map((s) => Buffer.from(s, 'base64'));
  const actual = await scryptAsync(String(password).normalize('NFKC'), salt, 64, SCRYPT);
  return timingSafeEqual(actual, key);
}

export const newToken = () => randomBytes(32).toString('base64url');
// Only the hash is stored: a leaked database cannot be used to sign in.
export const hashToken = (token) => createHash('sha256').update(token).digest('hex');

/** Small fixed-window limiter kept in memory (fine for one server process). */
export function rateLimiter(limit, windowMs) {
  const hits = new Map();
  return (key) => {
    const now = Date.now();
    if (hits.size > 10_000) for (const [k, v] of hits) if (v.reset < now) hits.delete(k);
    let entry = hits.get(key);
    if (!entry || entry.reset < now) hits.set(key, (entry = { count: 0, reset: now + windowMs }));
    entry.count += 1;
    return entry.count <= limit;
  };
}

/** Works out the image type from its first bytes; never trusts the header. */
export function sniffImage(buf) {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}

/** Removes EXIF/XMP (which can hold GPS position) and comments from a JPEG. */
export function stripJpegMetadata(buf) {
  const keep = [buf.subarray(0, 2)];
  let i = 2;
  while (i + 4 <= buf.length && buf[i] === 0xff) {
    const marker = buf[i + 1];
    if (marker === 0xda) break; // start of image data: copy the rest as it is
    const length = buf.readUInt16BE(i + 2) + 2;
    const isMetadata = marker === 0xe1 || marker === 0xed || marker === 0xfe;
    if (!isMetadata) keep.push(buf.subarray(i, i + length));
    i += length;
  }
  keep.push(buf.subarray(i));
  return Buffer.concat(keep);
}
