/* Opens a backup made by scripts/backup.js.   BACKUP_PASSPHRASE=... node scripts/backup-decrypt.js sinsubz-DATE.json.gz.enc sinsubz.json.gz
   (then: gunzip sinsubz.json.gz). A wrong passphrase or a changed file stops with an error. */
"use strict";
const fs = require("fs");
const crypto = require("crypto");
const [inp, out] = process.argv.slice(2);
if (!inp || !out || !process.env.BACKUP_PASSPHRASE) { console.error("usage: BACKUP_PASSPHRASE=... node scripts/backup-decrypt.js <file.enc> <out.json.gz>"); process.exit(1); }
const b = fs.readFileSync(inp);
if (b.slice(0, 5).toString() !== "SSBK1") { console.error("not a SinSubz backup file"); process.exit(1); }
const key = crypto.scryptSync(process.env.BACKUP_PASSPHRASE, b.slice(5, 21), 32);
const d = crypto.createDecipheriv("aes-256-gcm", key, b.slice(21, 33));
d.setAuthTag(b.slice(33, 49));
try { fs.writeFileSync(out, Buffer.concat([d.update(b.slice(49)), d.final()])); console.log("saved", out); }
catch (e) { console.error("wrong passphrase or damaged file"); process.exit(1); }
