// MUST STAY FIRST. Serving the app under a sub-path (VITE_BASE=/2dto3d/)
// means absolute "/api/…" calls would otherwise reach the site root, where
// this backend is not mounted. This import installs the prefix as it is
// evaluated — before App and its module graph — and does nothing at all when
// the app is served from the root. See base-path.ts.
import "./base-path";

import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./styles.css";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
