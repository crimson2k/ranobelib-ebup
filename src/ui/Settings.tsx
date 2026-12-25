import { PasswordInput, Select, Spinner } from "@inkjs/ui";
import { Box, Text, useInput } from "ink";
import { useEffect, useState } from "react";
import { ApiError, getMe, setToken } from "../core/api";
import { getToken, saveToken } from "../core/db";
import { Frame } from "./Frame";

type Status =
  | { kind: "none" }
  | { kind: "checking" }
  | { kind: "valid"; username?: string }
  | { kind: "invalid" }
  | { kind: "error"; message: string };

const TOKEN_COMMAND = "copy(JSON.parse(localStorage.auth).token.access_token)";

async function check(token: string): Promise<Status> {
  try {
    const me = await getMe(token);
    return { kind: "valid", username: me.username };
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      return { kind: "invalid" };
    }
    return { kind: "error", message: (error as Error).message };
  }
}

function StatusLine({ status }: { status: Status }) {
  switch (status.kind) {
    case "none":
      return <Text color="yellow">○ токен не задан</Text>;
    case "checking":
      return <Spinner label="проверяю токен…" />;
    case "valid":
      return (
        <Text color="green">
          ● токен действителен
          {status.username ? ` (${status.username})` : ""}
        </Text>
      );
    case "invalid":
      return <Text color="red">✗ токен недействителен</Text>;
    case "error":
      return <Text color="red">✗ не удалось проверить: {status.message}</Text>;
  }
}

export function Settings({ onExit }: { onExit: () => void }) {
  const [status, setStatus] = useState<Status>({ kind: "none" });
  const [input, setInput] = useState(false);

  useEffect(() => {
    const token = getToken();
    if (!token) return;
    setStatus({ kind: "checking" });
    check(token).then(setStatus);
  }, []);

  useInput((_, key) => {
    if (!key.escape) return;
    if (input) setInput(false);
    else onExit();
  });

  async function replace(value: string) {
    const token = value.trim().replace(/^["']|["']$/g, "");
    if (!token) return;
    setInput(false);
    setStatus({ kind: "checking" });
    const result = await check(token);
    if (result.kind === "valid") {
      saveToken(token);
      setToken(token);
      setStatus(result);
    } else if (getToken()) {
      setStatus({
        kind: "error",
        message: "новый токен не прошёл проверку, оставлен прежний",
      });
    } else {
      setStatus(result);
    }
  }

  return (
    <Frame title="Настройки" hint="↑↓ выбор · Enter подтвердить · Esc назад">
      <StatusLine status={status} />
      <Box flexDirection="column">
        <Text dimColor>Как получить токен:</Text>
        <Text dimColor>1. Откройте ranobelib.me и войдите в аккаунт</Text>
        <Text dimColor>2. Откройте консоль DevTools и выполните:</Text>
        <Text color="cyan"> {TOKEN_COMMAND}</Text>
        <Text dimColor>3. Токен окажется в буфере обмена</Text>
      </Box>
      {input ? (
        <Box>
          <Text>Токен: </Text>
          <PasswordInput placeholder="вставьте токен" onSubmit={replace} />
        </Box>
      ) : (
        <Select
          isDisabled={status.kind === "checking"}
          options={[
            { label: "Заменить токен", value: "replace" },
            { label: "Удалить токен", value: "delete" },
            { label: "Назад", value: "back" },
          ]}
          onChange={(value) => {
            if (value === "replace") {
              setInput(true);
            } else if (value === "delete") {
              saveToken(null);
              setToken(null);
              setStatus({ kind: "none" });
            } else {
              onExit();
            }
          }}
        />
      )}
    </Frame>
  );
}
