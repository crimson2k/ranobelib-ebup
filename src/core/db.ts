import { chmodSync, mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

const dir = join(homedir(), ".config", "ranobelib");
mkdirSync(dir, { recursive: true });
const file = join(dir, "data.db");
const db = new DatabaseSync(file);
chmodSync(file, 0o600);

db.exec(`
  CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS titles (
    slug TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    last_used_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS downloads (
    slug TEXT NOT NULL,
    title TEXT NOT NULL,
    branch_id INTEGER NOT NULL,
    team TEXT NOT NULL,
    volume TEXT NOT NULL,
    chapters INTEGER NOT NULL,
    path TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (slug, branch_id, volume)
  );
`);

export type TitleRow = { slug: string; name: string };

export type DownloadRow = {
  slug: string;
  title: string;
  branch_id: number;
  team: string;
  volume: string;
  chapters: number;
  path: string;
  created_at: number;
};

export function getToken() {
  const row = db
    .prepare("SELECT value FROM settings WHERE key = 'token'")
    .get();
  return (row?.value as string | undefined) ?? null;
}

export function saveToken(token: string | null) {
  if (token === null) {
    db.exec("DELETE FROM settings WHERE key = 'token'");
  } else {
    db.prepare(
      "INSERT OR REPLACE INTO settings (key, value) VALUES ('token', ?)",
    ).run(token);
  }
}

export function saveTitle(slug: string, name: string) {
  db.prepare(
    "INSERT OR REPLACE INTO titles (slug, name, last_used_at) VALUES (?, ?, ?)",
  ).run(slug, name, Date.now());
}

export function recentTitles() {
  return db
    .prepare(
      "SELECT slug, name FROM titles ORDER BY last_used_at DESC LIMIT 20",
    )
    .all() as TitleRow[];
}

export function addDownload(row: Omit<DownloadRow, "created_at">) {
  db.prepare(
    `INSERT OR REPLACE INTO downloads
      (slug, title, branch_id, team, volume, chapters, path, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    row.slug,
    row.title,
    row.branch_id,
    row.team,
    row.volume,
    row.chapters,
    row.path,
    Date.now(),
  );
}

export function downloadedVolumes(slug: string, branchId: number) {
  const rows = db
    .prepare("SELECT volume FROM downloads WHERE slug = ? AND branch_id = ?")
    .all(slug, branchId);
  return new Set(rows.map((r) => r.volume as string));
}

export function listDownloads() {
  return db
    .prepare(
      "SELECT * FROM downloads ORDER BY title, CAST(volume AS REAL), created_at",
    )
    .all() as DownloadRow[];
}
