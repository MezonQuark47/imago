import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/commissioner/full.css";
import "./styles/base.css";
import "./styles/pages.css";
import { App } from "./App.tsx";

createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);
