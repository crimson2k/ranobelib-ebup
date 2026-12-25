import { mkdir, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import {
  type Branch,
  type ChapterInfo,
  fetchImage,
  getChapter,
  type Title,
} from "./api";
import { parseContent, renderBlocks } from "./content";
import { addDownload } from "./db";
import { buildEpub, type EpubFile } from "./epub";

export type Progress = {
  done: number;
  total: number;
  label: string;
};

export type VolumeJob = {
  title: Title;
  branch: Branch;
  volume: string;
  chapters: ChapterInfo[];
  coverUrl?: string;
  onProgress: (progress: Progress) => void;
  isCancelled: () => boolean;
};

export class CancelledError extends Error {}

const IMAGE_CONCURRENCY = 4;

export const titleName = (title: Title) => title.rus_name || title.name;

const safeName = (name: string) =>
  name
    .replace(/[/\\:*?"<>|]/g, "")
    .replace(/\s+/g, " ")
    .trim();

function chapterTitle(chapter: ChapterInfo) {
  const name = chapter.name?.trim();
  return name ? `Глава ${chapter.number}. ${name}` : `Глава ${chapter.number}`;
}

export async function downloadVolume(job: VolumeJob) {
  const { title, branch, volume, chapters } = job;
  const total = chapters.length;
  const images: EpubFile[] = [];
  const pages: { title: string; body: string }[] = [];

  for (const [index, chapter] of chapters.entries()) {
    if (job.isCancelled()) throw new CancelledError();
    const label = `Том ${volume} · Глава ${chapter.number}`;
    job.onProgress({ done: index, total, label });

    const data = await getChapter(title.slug_url, chapter, branch.id);
    const blocks = parseContent(data.content, data.attachments);

    const pending = blocks.filter((b) => b.type === "img");
    let loaded = 0;
    const next = pending.values();
    await Promise.all(
      Array.from({ length: IMAGE_CONCURRENCY }, async () => {
        for (const block of next) {
          try {
            const image = await fetchImage(block.src);
            const name = `images/${String(images.length + 1).padStart(4, "0")}.${image.ext}`;
            images.push({ name, data: image.data });
            block.file = name;
          } catch {}
          loaded++;
          job.onProgress({
            done: index,
            total,
            label: `${label} · картинки ${loaded}/${pending.length}`,
          });
        }
      }),
    );

    pages.push({ title: chapterTitle(chapter), body: renderBlocks(blocks) });
  }

  job.onProgress({ done: total, total, label: `Том ${volume} · сборка EPUB` });

  let cover: EpubFile | undefined;
  const coverUrl = job.coverUrl ?? title.cover?.default;
  if (coverUrl) {
    try {
      const image = await fetchImage(coverUrl);
      cover = { name: `cover.${image.ext}`, data: image.data };
    } catch {}
  }

  const name = safeName(titleName(title));
  const bookTitle = `${name} — Том ${volume}`;
  const author = title.authors?.[0];
  const epub = await buildEpub({
    title: bookTitle,
    series: titleName(title),
    volume,
    author: author?.rus_name || author?.name || "Неизвестен",
    cover,
    chapters: pages,
    images,
  });

  const dir = join(homedir(), "ranobelib", name);
  await mkdir(dir, { recursive: true });
  const path = join(dir, `${bookTitle}.epub`);
  await writeFile(path, epub);

  addDownload({
    slug: title.slug_url,
    title: titleName(title),
    branch_id: branch.id,
    team: branch.team,
    volume,
    chapters: total,
    path,
  });

  return path;
}
