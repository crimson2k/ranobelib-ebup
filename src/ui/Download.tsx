import {
  MultiSelect,
  ProgressBar,
  Select,
  Spinner,
  TextInput,
} from "@inkjs/ui";
import { Box, Text, useInput } from "ink";
import { useEffect, useRef, useState } from "react";
import {
  type Branch,
  type ChapterInfo,
  events,
  getChapters,
  getTitle,
  getVolumeCovers,
  groupBranches,
  groupVolumes,
  parseSlug,
  type Title,
} from "../core/api";
import { downloadedVolumes, recentTitles, saveTitle } from "../core/db";
import {
  CancelledError,
  downloadVolume,
  type Progress,
  titleName,
} from "../core/download";
import { Frame } from "./Frame";

type Step = "link" | "loading" | "branch" | "volumes" | "running" | "done";

type Loaded = {
  title: Title;
  branches: Branch[];
  covers: Map<string, string>;
};

type Item = {
  volume: string;
  chapters: ChapterInfo[];
  status: "wait" | "run" | "done" | "error" | "cancel";
  note?: string;
};

type Props = {
  initialSlug?: string;
  onExit: () => void;
};

const QUEUE_ROWS = 8;

const STATUS = {
  wait: { icon: "·", color: "gray", text: "в очереди" },
  run: { icon: "▸", color: "cyan", text: "качается" },
  done: { icon: "✓", color: "green", text: "готово" },
  error: { icon: "✗", color: "red", text: "ошибка" },
  cancel: { icon: "–", color: "yellow", text: "отменён" },
} as const;

function branchLabel(branch: Branch) {
  const volumes = groupVolumes(branch.chapters);
  const last = branch.chapters.at(-1)!;
  return `${branch.team} · глав: ${branch.chapters.length} · тома ${volumes[0]!.volume}–${volumes.at(-1)!.volume} · последняя: т.${last.volume} гл.${last.number}`;
}

export function Download({ initialSlug, onExit }: Props) {
  const [step, setStep] = useState<Step>(initialSlug ? "loading" : "link");
  const [typing, setTyping] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [branch, setBranch] = useState<Branch | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [pause, setPause] = useState(0);
  const cancelled = useRef(false);

  const history = recentTitles();
  const manyBranches = (loaded?.branches.length ?? 0) > 1;

  async function load(slug: string) {
    setError(null);
    setStep("loading");
    try {
      const title = await getTitle(slug);
      const chapters = await getChapters(slug);
      const covers = await getVolumeCovers(slug);
      const branches = groupBranches(chapters);
      if (branches.length === 0) throw new Error("Нет доступных глав");
      saveTitle(title.slug_url, titleName(title));
      setLoaded({ title, branches, covers });
      if (branches.length === 1) {
        setBranch(branches[0]!);
        setStep("volumes");
      } else {
        setStep("branch");
      }
    } catch (e) {
      setError((e as Error).message);
      setStep("link");
    }
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: загрузка один раз при открытии из истории
  useEffect(() => {
    if (initialSlug) load(initialSlug);
  }, []);

  async function run(selected: string[]) {
    if (!loaded || !branch) return;
    const volumes = groupVolumes(branch.chapters).filter(
      (v) => selected.includes("all") || selected.includes(v.volume),
    );
    if (volumes.length === 0) return;

    let list: Item[] = volumes.map((v) => ({ ...v, status: "wait" }));
    const update = (index: number, patch: Partial<Item>) => {
      list = list.map((item, i) =>
        i === index ? { ...item, ...patch } : item,
      );
      setItems(list);
    };

    cancelled.current = false;
    setItems(list);
    setProgress(null);
    setStep("running");
    events.onWait = setPause;

    for (const [index, item] of list.entries()) {
      if (cancelled.current) {
        update(index, { status: "cancel" });
        continue;
      }
      update(index, { status: "run" });
      try {
        const path = await downloadVolume({
          title: loaded.title,
          branch,
          volume: item.volume,
          chapters: item.chapters,
          coverUrl: loaded.covers.get(item.volume),
          onProgress: (p) => {
            setPause(0);
            setProgress(p);
          },
          isCancelled: () => cancelled.current,
        });
        update(index, { status: "done", note: path });
      } catch (e) {
        if (e instanceof CancelledError) update(index, { status: "cancel" });
        else update(index, { status: "error", note: (e as Error).message });
      }
    }

    events.onWait = undefined;
    setPause(0);
    setStep("done");
  }

  useInput((_, key) => {
    if (!key.escape) return;
    if (step === "link") {
      if (typing && history.length > 0) setTyping(false);
      else onExit();
    } else if (step === "branch") {
      setStep("link");
    } else if (step === "volumes") {
      setStep(manyBranches ? "branch" : "link");
    } else if (step === "running") {
      cancelled.current = true;
    }
  });

  const name = loaded ? titleName(loaded.title) : "Скачать";

  if (step === "link") {
    const input = typing || history.length === 0;
    return (
      <Frame
        title="Скачать"
        hint={
          input ? "Enter далее · Esc назад" : "↑↓ выбор · Enter · Esc назад"
        }
      >
        {error && <Text color="red">✗ {error}</Text>}
        {input ? (
          <Box flexDirection="column">
            <Text>Ссылка на тайтл:</Text>
            <TextInput
              placeholder="https://ranobelib.me/ru/book/122448--shadow-slave"
              onSubmit={(value) => {
                const slug = parseSlug(value);
                if (slug) load(slug);
                else setError("Не похоже на ссылку ranobelib.me/…/book/…");
              }}
            />
          </Box>
        ) : (
          <Select
            visibleOptionCount={10}
            options={[
              { label: "＋ Ввести новую ссылку", value: "new" },
              ...history.map((t) => ({ label: t.name, value: t.slug })),
            ]}
            onChange={(slug) => (slug === "new" ? setTyping(true) : load(slug))}
          />
        )}
      </Frame>
    );
  }

  if (step === "loading") {
    return (
      <Frame title="Скачать">
        <Spinner label="Загружаю тайтл и список глав…" />
      </Frame>
    );
  }

  if (step === "branch" && loaded) {
    return (
      <Frame title={name} hint="↑↓ выбор · Enter · Esc назад">
        <Text>Переводчик:</Text>
        <Select
          visibleOptionCount={10}
          options={loaded.branches.map((b) => ({
            label: branchLabel(b),
            value: String(b.id),
          }))}
          onChange={(id) => {
            setBranch(loaded.branches.find((b) => String(b.id) === id)!);
            setStep("volumes");
          }}
        />
      </Frame>
    );
  }

  if (step === "volumes" && loaded && branch) {
    const downloaded = downloadedVolumes(loaded.title.slug_url, branch.id);
    return (
      <Frame
        title={name}
        hint="↑↓ выбор · Пробел отметить · Enter скачать · Esc назад"
      >
        <Text>
          Переводчик: <Text color="cyan">{branch.team}</Text>
        </Text>
        <Text>Тома (каждый — отдельный EPUB, качаются по очереди):</Text>
        <MultiSelect
          visibleOptionCount={12}
          options={[
            {
              label: `Все тома · глав: ${branch.chapters.length}`,
              value: "all",
            },
            ...groupVolumes(branch.chapters).map((v) => ({
              label: `Том ${v.volume} · глав: ${v.chapters.length}${downloaded.has(v.volume) ? "  ✓ скачан" : ""}`,
              value: v.volume,
            })),
          ]}
          onSubmit={run}
        />
      </Frame>
    );
  }

  const current = items.findIndex((item) => item.status === "run");
  const finished = items.filter((item) => item.status !== "wait").length;

  if (step === "running") {
    const start = Math.max(0, Math.min(current - 2, items.length - QUEUE_ROWS));
    const visible = items.slice(start, start + QUEUE_ROWS);
    const part = progress?.total ? progress.done / progress.total : 0;
    const completed = Math.max(0, finished - 1);
    return (
      <Frame title={name} hint="Esc — отменить оставшиеся тома">
        <Box flexDirection="column">
          {start > 0 && <Text dimColor> … выше ещё {start}</Text>}
          {visible.map((item) => (
            <Text key={item.volume} color={STATUS[item.status].color}>
              {STATUS[item.status].icon} Том {item.volume} —{" "}
              {STATUS[item.status].text}
              {item.status === "error" ? `: ${item.note}` : ""}
            </Text>
          ))}
          {start + QUEUE_ROWS < items.length && (
            <Text dimColor>
              {" "}
              … ниже ещё {items.length - start - QUEUE_ROWS}
            </Text>
          )}
        </Box>
        <Box flexDirection="column">
          <Text>
            Тома: {completed}/{items.length}
          </Text>
          <ProgressBar value={((completed + part) / items.length) * 100} />
        </Box>
        <Box flexDirection="column">
          <Text>
            {progress?.label ?? "Подготовка…"}
            {progress ? `  (${progress.done}/${progress.total})` : ""}
          </Text>
          <ProgressBar value={part * 100} />
          {pause > 0 && (
            <Text color="yellow">Лимит запросов — пауза {pause} с</Text>
          )}
          {cancelled.current && (
            <Text color="yellow">Отмена после текущей главы…</Text>
          )}
        </Box>
      </Frame>
    );
  }

  return (
    <Frame title={name} hint="↑↓ выбор · Enter">
      <Box flexDirection="column">
        {items.map((item) => (
          <Text key={item.volume} color={STATUS[item.status].color}>
            {STATUS[item.status].icon} Том {item.volume}
            {item.note ? ` — ${item.note}` : ` — ${STATUS[item.status].text}`}
          </Text>
        ))}
      </Box>
      <Select
        options={[
          { label: "Скачать ещё том", value: "more" },
          { label: "Другой тайтл", value: "other" },
          { label: "Главное меню", value: "menu" },
        ]}
        onChange={(value) => {
          if (value === "more") {
            setStep("volumes");
          } else if (value === "other") {
            setLoaded(null);
            setBranch(null);
            setTyping(false);
            setStep("link");
          } else {
            onExit();
          }
        }}
      />
    </Frame>
  );
}
