import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "../i18n/index.ts";
import "./ui/drills.css";
import { DrillsApp } from "./ui/DrillsApp.tsx";

const root = document.getElementById("root");
if (!root) throw new Error("#root element missing");
createRoot(root).render(
  <StrictMode>
    <DrillsApp />
  </StrictMode>,
);
