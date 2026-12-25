import { render } from "ink";
import { setToken } from "./core/api";
import { getToken } from "./core/db";
import { App } from "./ui/App";

setToken(getToken());
render(<App />);
