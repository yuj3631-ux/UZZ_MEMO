// Sends UMLOG reminder notifications. Run every 5 minutes by .github/workflows/push.yml.
//
// Needs the secret FIREBASE_SA: a Firebase service-account key (JSON).
// Data it reads (written by the app, see index.html "알림 (웹 푸시)"):
//   users/{uid}/subs/{id}      push subscription of one device
//   users/{uid}/notes/{id}     a memo; `remind` = reminder time (ms since epoch)
// Data it writes:
//   _admin/vapid               VAPID key pair, generated on the first run (clients cannot read it)
//   users/{uid}/pushsent/{id}  which reminder was already sent
//   push-key.json              the VAPID public key, committed by the workflow for the app to read
//
// The repository is public, so its Actions logs are public too: never log titles, ids or emails.
import fs from 'node:fs';
import admin from 'firebase-admin';
import webpush from 'web-push';

const SITE = 'https://yuj3631-ux.github.io/UZZ_MEMO/';
const EARLY = 2 * 60e3;      // send up to 2 minutes before the time (the next run is 5 minutes away)
const LATE = 6 * 3600e3;     // still send if runs were delayed, up to 6 hours late
const KEY_FILE = process.env.PUSH_KEY_FILE || 'push-key.json';

export function payloadFor(n, now = Date.now()) {
  const title = '🔔 ' + (String(n.title || '').trim() || '제목 없음');
  const bits = [];
  if (/^\d{4}-\d\d-\d\d$/.test(n.date || '')) {
    const [, m, d] = n.date.split('-').map(Number);
    bits.push(`📅 ${m}월 ${d}일 일정`);
  }
  const text = String(n.text || '').replace(/\s+/g, ' ').trim();
  if (text) bits.push(text.length > 90 ? text.slice(0, 90) + '…' : text);
  if (n.remind < now - 10 * 60e3) bits.push('(조금 늦게 보내 드려요)');
  return { title, body: bits.join(' · ') || 'UMLOG 알림', tag: 'rem-' + n.id, id: n.id };
}

export function isDue(n, now = Date.now()) {
  return typeof n.remind === 'number' && n.remind > now - LATE && n.remind <= now + EARLY && !n.del;
}

// db: a Firestore-like object (firebase-admin in production, a fake in tests)
export async function run({ db, push, now = Date.now(), log = console.log }) {
  // 1. VAPID keys: generated once, kept where only the server can read them
  const vref = db.doc('_admin/vapid');
  let v = (await vref.get()).data();
  if (!v || !v.publicKey || !v.privateKey) {
    const k = push.generateVAPIDKeys();
    v = { publicKey: k.publicKey, privateKey: k.privateKey, created: now };
    await vref.set(v);
    log('generated a new VAPID key pair');
  }
  let pub = null;
  try { pub = JSON.parse(fs.readFileSync(KEY_FILE, 'utf8')).publicKey; } catch { /* first run */ }
  if (pub !== v.publicKey) {
    fs.writeFileSync(KEY_FILE, JSON.stringify({ publicKey: v.publicKey }) + '\n');
    log('push-key.json updated');
  }
  push.setVapidDetails(SITE, v.publicKey, v.privateKey);

  // 2. due reminders of every user who has at least one device
  let users = 0, sent = 0, failed = 0, removed = 0;
  const refs = await db.collection('users').listDocuments();
  for (const uref of refs) {
    const subs = (await uref.collection('subs').get()).docs.filter(d => d.data().key === v.publicKey);
    if (!subs.length) continue;
    users++;
    const snap = await uref.collection('notes').where('remind', '>', now - LATE).where('remind', '<=', now + EARLY).get();
    for (const nd of snap.docs) {
      const n = { ...nd.data(), id: nd.id };
      if (!isDue(n, now)) continue;
      const logRef = uref.collection('pushsent').doc(nd.id);
      const prev = (await logRef.get()).data();
      if (prev && prev.remind === n.remind) continue;
      const body = JSON.stringify(payloadFor(n, now));
      let ok = false, retry = false;
      for (const s of subs) {
        const sd = s.data();
        try {
          await push.sendNotification({ endpoint: sd.endpoint, keys: sd.keys }, body, { TTL: 6 * 3600, urgency: 'high' });
          ok = true; sent++;
        } catch (e) {
          if (e.statusCode === 404 || e.statusCode === 410) { await s.ref.delete(); removed++; }
          else { failed++; retry = true; log('push failed: ' + (e.statusCode || e.code || 'unknown')); }
        }
      }
      // a temporary failure with no device reached: leave it unmarked so the next run tries again
      if (ok || !retry) await logRef.set({ remind: n.remind, sent: now, ok });
    }
  }
  log(`users with devices: ${users}, notifications sent: ${sent}, failed: ${failed}, expired devices removed: ${removed}`);
  return { users, sent, failed, removed };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const raw = process.env.FIREBASE_SA;
  if (!raw) { console.log('FIREBASE_SA secret is not set: nothing to do'); process.exit(0); }
  let sa;
  try { sa = JSON.parse(raw); } catch { console.log('FIREBASE_SA is not valid JSON'); process.exit(1); }
  admin.initializeApp({ credential: admin.credential.cert(sa) });
  await run({ db: admin.firestore(), push: webpush });
}
