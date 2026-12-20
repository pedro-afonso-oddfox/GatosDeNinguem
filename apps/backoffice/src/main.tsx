import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { listenForInstallPrompt } from "@gn/ui";
import { App } from "./App";
import "@gn/ui/styles.css";
import "./backoffice.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// Installable app: keep the browser's install offer for the button on "Hoje", and let the app open without network.
listenForInstallPrompt();
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => { navigator.serviceWorker.register("/sw.js").catch(() => { /* still works as a normal page */ }); });
}
