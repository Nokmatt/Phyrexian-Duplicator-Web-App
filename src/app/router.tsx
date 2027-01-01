import {
  createRootRoute,
  createRoute,
  createRouter,
  Link,
  type RouterHistory,
} from "@tanstack/react-router";
import { lazy, Suspense } from "react";
import { useTexts } from "../i18n/language.ts";
import type { LegalPageId } from "../i18n/legal.fr.ts";
import { DuplicatorPage } from "../ui/DuplicatorPage.tsx";
import { LoadingBar } from "../ui/LoadingBar.tsx";
import { PageTitle } from "../ui/PageTitle.tsx";
import { SaveStatus } from "../ui/SaveStatus.tsx";
import { Layout, PageError } from "./Layout.tsx";

const IncubatorPage = lazy(async () => ({
  default: (await import("../ui/IncubatorPage.tsx")).IncubatorPage,
}));
const LibraryPage = lazy(async () => ({
  default: (await import("../ui/LibraryPage.tsx")).LibraryPage,
}));
const LegalPageLazy = lazy(async () => {
  const module = await import("../ui/LegalPage.tsx");
  return { default: module.LegalPage };
});

function legalComponent(page: LegalPageId) {
  return function LegalRoute() {
    const texts = useTexts().layout;
    return (
      <Suspense
        fallback={
          <>
            <p role="status">{texts.legalLoading}</p>
            <LoadingBar label={texts.legalLoading} />
          </>
        }
      >
        <LegalPageLazy page={page} />
      </Suspense>
    );
  };
}

const rootRoute = createRootRoute({ component: Layout, notFoundComponent: NotFound });

const duplicatorRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/",
  component: () => {
    const texts = useTexts().layout;
    return (
      <>
        <PageTitle tool="duplicator" slogan={texts.slogans.duplicator} title={texts.duplicator}>
          <SaveStatus />
        </PageTitle>
        <DuplicatorPage />
      </>
    );
  },
});

const incubatorRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/incubator",
  component: () => {
    const texts = useTexts().layout;
    return (
      <>
        <PageTitle tool="incubator" slogan={texts.slogans.incubator} title={texts.incubator} />
        <Suspense>
          <IncubatorPage />
        </Suspense>
      </>
    );
  },
});

const augurRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/augur",
  component: () => {
    const texts = useTexts().layout;
    return (
      <>
        <PageTitle tool="augur" slogan={texts.slogans.augur} title={texts.augur} />
        <p>{texts.augurSoon}</p>
      </>
    );
  },
});

const libraryRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/library",
  component: () => (
    <Suspense>
      <LibraryPage />
    </Suspense>
  ),
});

function NotFound() {
  const texts = useTexts().layout;
  return (
    <>
      <h1>{texts.notFound}</h1>
      <p>
        <Link to="/">{texts.backHome}</Link>
      </p>
    </>
  );
}

const legalRoutes = (
  [
    ["conditions", "/legal/conditions"],
    ["mentions", "/legal/mentions"],
    ["confidentialite", "/legal/confidentialite"],
    ["cookies", "/legal/cookies"],
    ["propriete", "/legal/propriete"],
    ["credits", "/legal/credits"],
    ["contact", "/legal/contact"],
  ] as const
).map(([page, path]) =>
  createRoute({
    getParentRoute: () => rootRoute,
    path,
    component: legalComponent(page),
  }),
);

const routeTree = rootRoute.addChildren([
  duplicatorRoute,
  libraryRoute,
  incubatorRoute,
  augurRoute,
  ...legalRoutes,
]);

export function createAppRouter(history?: RouterHistory) {
  return createRouter({
    routeTree,
    basepath: import.meta.env.BASE_URL,
    scrollRestoration: true,
    defaultErrorComponent: PageError,
    ...(history ? { history } : {}),
  });
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof createAppRouter>;
  }
}
