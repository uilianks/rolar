import "@fontsource/barlow-condensed/600.css";
import "@fontsource/barlow-condensed/700.css";
import "./app.css";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { RouterProvider } from "react-router";

import { router } from "./app";
import { ApiError } from "./lib/api";
import { LocaleProvider } from "./lib/i18n";
import { checkDay } from "./lib/today";

const queries = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      // An answer like "not signed in" or "not found" will not change by asking again; a network hiccup may.
      retry: (failures, error) => !(error instanceof ApiError && error.status < 500) && failures < 2,
    },
  },
});

// The academy's tablet stays open for days. On a new date the screens move to it (useToday) and
// everything is read again: the roll calls to take and who is late on fees changed with the day.
const newDay = () => {
  if (checkDay()) void queries.invalidateQueries();
};
setInterval(newDay, 30_000);
document.addEventListener("visibilitychange", newDay);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queries}>
      <LocaleProvider>
        <RouterProvider router={router} />
      </LocaleProvider>
    </QueryClientProvider>
  </StrictMode>,
);
