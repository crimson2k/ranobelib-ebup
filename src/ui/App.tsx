import { useState } from "react";
import { Download } from "./Download";
import { History } from "./History";
import { MainMenu } from "./MainMenu";
import { Settings } from "./Settings";

export type Screen =
  | { name: "menu" }
  | { name: "download"; slug?: string }
  | { name: "history" }
  | { name: "settings" };

export function App() {
  const [screen, setScreen] = useState<Screen>({ name: "menu" });
  const toMenu = () => setScreen({ name: "menu" });

  switch (screen.name) {
    case "menu":
      return <MainMenu onSelect={setScreen} />;
    case "download":
      return <Download initialSlug={screen.slug} onExit={toMenu} />;
    case "history":
      return (
        <History
          onDownload={(slug) => setScreen({ name: "download", slug })}
          onExit={toMenu}
        />
      );
    case "settings":
      return <Settings onExit={toMenu} />;
  }
}
