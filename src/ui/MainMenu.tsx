import { Select } from "@inkjs/ui";
import { Text, useApp } from "ink";
import { getToken } from "../core/db";
import type { Screen } from "./App";
import { Frame } from "./Frame";

type Props = {
  onSelect: (screen: Screen) => void;
};

export function MainMenu({ onSelect }: Props) {
  const { exit } = useApp();
  const hasToken = getToken() !== null;

  return (
    <Frame title="RanobeLib → EPUB" hint="↑↓ выбор · Enter открыть">
      <Text color={hasToken ? "green" : "yellow"}>
        {hasToken ? "● токен задан" : "○ токен не задан"}
      </Text>
      <Select
        options={[
          { label: "Скачать", value: "download" },
          { label: "История", value: "history" },
          { label: "Настройки", value: "settings" },
          { label: "Выход", value: "exit" },
        ]}
        onChange={(value) => {
          if (value === "exit") exit();
          else onSelect({ name: value } as Screen);
        }}
      />
    </Frame>
  );
}
