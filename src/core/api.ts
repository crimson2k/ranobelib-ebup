const API = "https://api.cdnlibs.org/api";
export const SITE = "https://ranobelib.me";

const HEADERS = {
  "Site-Id": "3",
  "User-Agent":
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  Referer: `${SITE}/`,
  Origin: SITE,
  Accept: "application/json",
};

const MIN_INTERVAL = 700;

export type Title = {
  id: number;
  name: string;
  rus_name: string | null;
  slug_url: string;
  cover?: { default?: string };
  authors?: { name: string; rus_name?: string | null }[];
};

type ChapterBranch = {
  branch_id: number | null;
  teams?: { name: string }[];
  restricted_view?: { is_open: boolean };
  moderation?: unknown;
};

export type ChapterInfo = {
  id: number;
  volume: string;
  number: string;
  name: string | null;
  branches: ChapterBranch[];
};

export type Attachment = {
  id?: number | string;
  name?: string;
  filename?: string;
  url: string;
};

export type ChapterData = {
  content: unknown;
  attachments?: Attachment[];
};

export type Branch = {
  id: number;
  team: string;
  chapters: ChapterInfo[];
};

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export const events: { onWait?: (seconds: number) => void } = {};

let token: string | null = null;
export function setToken(value: string | null) {
  token = value;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function pause(seconds: number) {
  events.onWait?.(seconds);
  await sleep(seconds * 1000);
}

let queue: Promise<unknown> = Promise.resolve();
let nextAt = 0;

function request<T>(path: string, auth = token): Promise<T> {
  const run = queue.then(() => doRequest<T>(path, auth));
  queue = run.catch(() => {});
  return run;
}

async function doRequest<T>(path: string, auth: string | null): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    const wait = nextAt - Date.now();
    if (wait > 1500) await pause(Math.ceil(wait / 1000));
    else if (wait > 0) await sleep(wait);
    nextAt = Date.now() + MIN_INTERVAL;

    let res: Response;
    try {
      res = await fetch(API + path, {
        headers: auth
          ? { ...HEADERS, Authorization: `Bearer ${auth}` }
          : HEADERS,
      });
    } catch {
      if (attempt >= 3) throw new Error("Не удалось связаться с сервером");
      await sleep(2000);
      continue;
    }

    if (res.status === 429 || res.status === 503) {
      if (attempt >= 5)
        throw new ApiError(res.status, "Сервер ограничил запросы");
      await pause(Number(res.headers.get("retry-after")) || 60);
      continue;
    }
    if (res.headers.get("x-ratelimit-remaining") === "0") {
      nextAt = Date.now() + 60_000;
    }
    if (!res.ok) {
      const body = (await res.json().catch(() => null)) as {
        data?: { toast?: { message?: string } };
        message?: string;
      } | null;
      throw new ApiError(
        res.status,
        body?.data?.toast?.message ?? body?.message ?? `Ошибка ${res.status}`,
      );
    }
    return ((await res.json()) as { data: T }).data;
  }
}

export function parseSlug(input: string): string | null {
  const value = input.trim();
  const match = value.match(/\/book\/([^/?#]+)/);
  if (match) return match[1]!;
  return /^\d+--[\w-]+$/.test(value) ? value : null;
}

export function getTitle(slug: string) {
  return request<Title>(`/manga/${slug}?fields[]=authors`);
}

export function getChapters(slug: string) {
  return request<ChapterInfo[]>(`/manga/${slug}/chapters`);
}

export function getChapter(
  slug: string,
  chapter: ChapterInfo,
  branchId: number,
) {
  const params = new URLSearchParams({
    volume: chapter.volume,
    number: chapter.number,
  });
  if (branchId) params.set("branch_id", String(branchId));
  return request<ChapterData>(`/manga/${slug}/chapter?${params}`);
}

export async function getVolumeCovers(slug: string) {
  const covers = new Map<string, string>();
  try {
    const data = await request<
      { info?: string | null; cover?: { orig?: string; default?: string } }[]
    >(`/manga/${slug}/covers`);
    for (const item of data) {
      const url = item.cover?.orig ?? item.cover?.default;
      if (item.info && url && !covers.has(item.info))
        covers.set(item.info, url);
    }
  } catch {}
  return covers;
}

export function getMe(auth: string) {
  return request<{ username?: string }>("/auth/me", auth);
}

const IMAGE_TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/gif": "gif",
  "image/webp": "webp",
};

export async function fetchImage(url: string) {
  const res = await fetch(new URL(url, SITE), { headers: HEADERS });
  if (!res.ok) throw new ApiError(res.status, `Картинка: ошибка ${res.status}`);
  const type = res.headers.get("content-type")?.split(";")[0] ?? "";
  const ext = IMAGE_TYPES[type];
  if (!ext) throw new Error(`Неизвестный тип картинки: ${type}`);
  return { data: Buffer.from(await res.arrayBuffer()), ext };
}

export function groupBranches(chapters: ChapterInfo[]): Branch[] {
  const branches = new Map<number, Branch>();
  for (const chapter of chapters) {
    for (const b of chapter.branches) {
      if (b.restricted_view?.is_open === false || b.moderation) continue;
      const id = b.branch_id ?? 0;
      let branch = branches.get(id);
      if (!branch) {
        const team = b.teams?.map((t) => t.name).join(", ");
        branch = { id, team: team || "Основной перевод", chapters: [] };
        branches.set(id, branch);
      }
      branch.chapters.push(chapter);
    }
  }
  return [...branches.values()].sort(
    (a, b) => b.chapters.length - a.chapters.length,
  );
}

export function groupVolumes(chapters: ChapterInfo[]) {
  const volumes = new Map<string, ChapterInfo[]>();
  for (const chapter of chapters) {
    const list = volumes.get(chapter.volume);
    if (list) list.push(chapter);
    else volumes.set(chapter.volume, [chapter]);
  }
  return [...volumes.entries()]
    .map(([volume, list]) => ({ volume, chapters: list }))
    .sort((a, b) => Number(a.volume) - Number(b.volume));
}
