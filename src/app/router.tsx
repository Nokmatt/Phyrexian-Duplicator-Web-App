import {
  createRootRoute,
  createRoute,
  createRouter,
  Link,
  type RouterHistory,
} from "@tanstack/react-router";
import { fr } from "../i18n/fr.ts";
import { DuplicatorPage } from "../ui/DuplicatorPage.tsx";
import { Layout } from "./Layout.tsx";

const texts = fr.layout;

const rootRoute = createRootRoute({ component: Layout, notFoundComponent: NotFound });

const duplicatorRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/",
  component: () => (
    <>
      <h1>{texts.brand}</h1>
      <DuplicatorPage />
    </>
  ),
});

const incubatorRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/incubator",
  component: () => (
    <>
      <h1>{texts.incubator}</h1>
      <p>{texts.incubatorSoon}</p>
    </>
  ),
});

const augurRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/augur",
  component: () => (
    <>
      <h1>{texts.augur}</h1>
      <p>{texts.augurSoon}</p>
    </>
  ),
});

function NotFound() {
  return (
    <>
      <h1>{texts.notFound}</h1>
      <p>
        <Link to="/">{texts.backHome}</Link>
      </p>
    </>
  );
}

const routeTree = rootRoute.addChildren([duplicatorRoute, incubatorRoute, augurRoute]);

export function createAppRouter(history?: RouterHistory) {
  return createRouter({ routeTree, scrollRestoration: true, ...(history ? { history } : {}) });
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof createAppRouter>;
  }
}
