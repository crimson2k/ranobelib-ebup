import { Box, Text } from "ink";
import type { ReactNode } from "react";

type Props = {
  title: string;
  hint?: string;
  children: ReactNode;
};

export function Frame({ title, hint, children }: Props) {
  return (
    <Box flexDirection="column">
      <Box
        flexDirection="column"
        borderStyle="round"
        borderColor="magenta"
        paddingX={2}
        paddingY={1}
        gap={1}
      >
        <Text bold color="magenta">
          {title}
        </Text>
        {children}
      </Box>
      {hint && (
        <Box paddingX={2}>
          <Text dimColor>{hint}</Text>
        </Box>
      )}
    </Box>
  );
}
