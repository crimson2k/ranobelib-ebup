import { dirname } from "node:path";
import { Select } from "@inkjs/ui";
import { Box, Text, useInput } from "ink";
import { type DownloadRow, listDownloads } from "../core/db";
import { Frame } from "./Frame";

type Props = {
  onDownload: (slug: string) => void;
  onExit: () => void;
};

export function History({ onDownload, onExit }: Props) {
  const groups = new Map<string, DownloadRow[]>();
  for (const row of listDownloads()) {
    const list = groups.get(row.slug);
    if (list) list.push(row);
    else groups.set(row.slug, [row]);
  }

  useInput((_, key) => {
    if (key.escape) onExit();
  });

  return (
    <Frame title="История скачиваний" hint="↑↓ выбор · Enter · Esc назад">
      {groups.size === 0 && <Text dimColor>Пока ничего не скачано</Text>}
      {[...groups.values()].map((rows) => (
        <Box key={rows[0]!.slug} flexDirection="column">
          <Text bold>{rows[0]!.title}</Text>
          <Text dimColor>{dirname(rows[0]!.path)}</Text>
          {rows.map((row) => (
            <Text key={`${row.branch_id}-${row.volume}`}>
              <Text color="green"> ✓</Text> Том {row.volume} · глав:{" "}
              {row.chapters} · {row.team} ·{" "}
              {new Date(row.created_at).toLocaleDateString("ru-RU")}
            </Text>
          ))}
        </Box>
      ))}
      <Select
        visibleOptionCount={8}
        options={[
          ...[...groups.values()].map((rows) => ({
            label: `Скачать ещё: ${rows[0]!.title}`,
            value: rows[0]!.slug,
          })),
          { label: "Назад", value: "back" },
        ]}
        onChange={(slug) => (slug === "back" ? onExit() : onDownload(slug))}
      />
    </Frame>
  );
}
