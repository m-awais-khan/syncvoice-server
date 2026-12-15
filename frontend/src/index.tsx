/* @refresh reload */
import { render } from "solid-js/web";
import "./index.css";
import App from "./App.tsx";
import { initializeNativeRuntime } from "./core/nativeRuntime.ts";

const root = document.getElementById("root");

if (root) {
  void initializeNativeRuntime().then(() => render(() => <App />, root)).catch((error: unknown) => {
    root.textContent = `SyncVoice could not start: ${error instanceof Error ? error.message : String(error)}`;
  });
} else {
  console.error("Root element not found to mount SolidJS application");
}
