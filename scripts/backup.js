/* Weekly Redis backup: pulls every key through the site's admin API into BACKUP_DIR/sinsubz-YYYY-MM-DD.json.gz.enc
   The file is ENCRYPTED (AES-256-GCM, key from BACKUP_PASSPHRASE) because the runner repo is public and the data holds
   user emails and payment slips. The workflow uploads it as a release asset (not into git: it is far over 100 MB).
   Env: ADMIN_KEY, BACKUP_PASSPHRASE (both required)   SITE_URL (default https://sinsubs.site)   BACKUP_DIR (default "backup-out")
   Open a backup again with:  node scripts/backup-decrypt.js sinsubz-DATE.json.gz.enc out.json.gz   (same BACKUP_PASSPHRASE) */
"use strict";
const fs = require("fs");
const zlib = require("zlib");
const crypto = require("crypto");
const SITE = (process.env.SITE_URL || "https://sinsubs.site").replace(/\/$/, "");
const H = { "x-admin-key": process.env.ADMIN_KEY || "", "Content-Type": "application/json" };
async function call(path, opt) {
    for (let a = 0; a < 4; a++) {
        try {
            const r = await fetch(SITE + "/api/stats?backup=" + path, Object.assign({ headers: H }, opt || {}));
            if (r.ok) { return await r.json(); }
            if (r.status === 401) { throw new Error("401: wrong ADMIN_KEY"); }
        } catch (e) { if (/401/.test(e.message)) { throw e; } }
        await new Promise(r => setTimeout(r, 2000 * (a + 1)));
    }
    throw new Error("failed: " + path);
}
(async () => {
    if (!H["x-admin-key"]) { console.error("ADMIN_KEY is not set"); process.exit(1); }
    if (!process.env.BACKUP_PASSPHRASE || process.env.BACKUP_PASSPHRASE.length < 12) { console.error("BACKUP_PASSPHRASE is not set (at least 12 characters): the backup must be encrypted"); process.exit(1); }
    let keys = [], cur = "0";
    do { const d = await call("keys&cursor=" + cur); keys = keys.concat(d.keys || []); cur = d.cursor || "0"; } while (cur !== "0");
    console.log("keys:", keys.length);
    let items = [];
    for (let i = 0; i < keys.length; i += 40) {
        const d = await call("dump", { method: "POST", body: JSON.stringify({ keys: keys.slice(i, i + 40) }) });
        items = items.concat(d.items || []);
    }
    if (items.length < 10) { console.error("too few items, not saving"); process.exit(1); }
    const dir = process.env.BACKUP_DIR || "backup-out";
    fs.mkdirSync(dir, { recursive: true });
    const name = dir + "/sinsubz-" + new Date().toISOString().slice(0, 10) + ".json.gz.enc";
    const gz = zlib.gzipSync(JSON.stringify({ app: "sinsubz", t: Date.now(), items }), { level: 9 });
    items = null;
    const salt = crypto.randomBytes(16), iv = crypto.randomBytes(12);
    const key = crypto.scryptSync(process.env.BACKUP_PASSPHRASE, salt, 32);
    const c = crypto.createCipheriv("aes-256-gcm", key, iv);
    const body = Buffer.concat([c.update(gz), c.final()]);
    // file = "SSBK1" + salt(16) + iv(12) + tag(16) + ciphertext
    fs.writeFileSync(name, Buffer.concat([Buffer.from("SSBK1"), salt, iv, c.getAuthTag(), body]));
    console.log("saved", name, Math.round(fs.statSync(name).size / 1048576) + " MB");
})().catch(e => { console.error(e.message); process.exit(1); });
