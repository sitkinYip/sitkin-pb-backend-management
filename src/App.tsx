import { Authenticated, Refine } from "@refinedev/core";
import { RefineKbar, RefineKbarProvider } from "@refinedev/kbar";

import {
  ThemedLayout,
  ThemedSider,
  useNotificationProvider,
} from "@refinedev/antd";
import "@refinedev/antd/dist/reset.css";
import "./styles/admin.css";

import routerProvider, {
  CatchAllNavigate,
  DocumentTitleHandler,
  UnsavedChangesNotifier,
} from "@refinedev/react-router";
import { App as AntdApp, Spin } from "antd";
import { BrowserRouter, matchRoutes, Navigate, Outlet, Route, Routes, useLocation } from "react-router";
import { lazy, Suspense, useMemo, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import type { TOptions } from "i18next";
import { Header } from "./components/header";
import { Title } from "./components/title";
import { navigationResources } from "./components/navigation";
import { ColorModeContextProvider } from "./contexts/color-mode";
import { ContentPage } from "./game/ContentPages";
import { MinigameLibraryPage } from "./game/MinigameLibraryPage";
import { InvitationsPage } from "./game/InvitationsPage";
import { HomeLettersPage } from "./game/HomeLettersPage";
import { AuditPage, OperationPage } from "./game/OperationPages";
import { AdminProfilePage } from "./pages/admin-accounts/Profile";
import { AdminAccountsPage } from "./pages/admin-accounts/Accounts";
import { ExtraConfigPage } from "./game/ExtraConfigPage";
import { PushSettingsPage } from "./game/PushSettingsPage";
import { MilestonesPage } from "./game/MilestonesPage";
import { WearablePage } from "./game/WearablePage";
import { ProgressWatchesPage } from "./game/ProgressWatchesPage";
import { ResourceManager } from "./pages/resourceManager";
import { LoginRoute } from "./pages/login";

const ApiDocsPage = lazy(() => import("./pages/api-docs/ApiDocsPage"));
import { authProvider } from "./providers/auth";
import { ADMIN_HOME, ADMIN_LOGIN, adminResources } from "./providers/admin-routing";
import { canOpenAdminPage, type SessionRole } from "./providers/admin-roles";
import { storedRole } from "./providers/admin-auth";
import { pb, subscribeAdminSession } from "./pocketbase";
import { dataProvider } from "./providers/data";
import "./i18n";

const readRole = () => storedRole(pb);
const resourcePaths = adminResources.map(({ list }) => ({ path: list }));
function AdminOutlet({ role }: { role: SessionRole }) {
  const { pathname } = useLocation();
  if (!role) return <Navigate to={ADMIN_LOGIN} replace />;
  const resource = matchRoutes(resourcePaths, pathname)?.[0].route.path;
  if (resource && !canOpenAdminPage(role, resource))
    return <Navigate to={role === "auditor" ? "/audit" : ADMIN_HOME} replace />;
  return <Outlet />;
}

function App() {
  const { t, i18n } = useTranslation();
  const role = useSyncExternalStore(subscribeAdminSession, readRole);
  const resources = useMemo(() => navigationResources.filter((r) => canOpenAdminPage(role, r.list)), [role]);
  const home = role === "auditor" ? "/audit" : ADMIN_HOME;

  const i18nProvider = {
    translate: (key: string, params?: unknown) =>
      t(key, params as TOptions) as string,
    changeLocale: (lang: string) => i18n.changeLanguage(lang),
    getLocale: () => i18n.language,
  };

  return (
    <BrowserRouter>
      <RefineKbarProvider>
        <ColorModeContextProvider>
          <AntdApp>
            <Refine
              dataProvider={dataProvider}
              notificationProvider={useNotificationProvider}
              routerProvider={routerProvider}
              authProvider={authProvider}
              i18nProvider={i18nProvider}
              resources={resources}
              options={{
                syncWithLocation: true,
                warnWhenUnsavedChanges: true,
                projectId: "nPH8aP-lBMaHM-vDDgNK",
              }}
            >
              <Routes>
                <Route
                  element={
                    <Authenticated
                      key="authenticated-inner"
                      fallback={<CatchAllNavigate to={ADMIN_LOGIN} />}
                    >
                      <div className="admin-shell">
                        <ThemedLayout
                          Header={Header}
                          Sider={(props) => (
                            <ThemedSider {...props} fixed Title={Title} />
                          )}
                        >
                          <div className="admin-workspace">
                            <AdminOutlet role={role} key={pb.authStore.record?.id} />
                          </div>
                        </ThemedLayout>
                      </div>
                    </Authenticated>
                  }
                >
                  <Route index element={<Navigate to={home} replace />} />
                  {(
                    ["questions", "sessions", "rewards", "narratives"] as const
                  ).map((section) => (
                    <Route
                      key={section}
                      path={`/${section}`}
                      element={<ContentPage section={section} />}
                    />
                  ))}
                  <Route path="/minigames" element={<MinigameLibraryPage />} />
                  <Route path="/invitations" element={<InvitationsPage />} />
                  <Route path="/home-letters" element={<HomeLettersPage readOnly={role === "auditor"} />} />
                  {(
                    [
                      "players",
                      "dispatch",
                      "progress",
                      "grants",
                      "notifications",
                      "ranks",
                    ] as const
                  ).map((section) => (
                    <Route
                      key={section}
                      path={`/${section}`}
                      element={<OperationPage section={section} />}
                    />
                  ))}
                  <Route
                    path="/resource_manager"
                    element={<ResourceManager />}
                  />
                  <Route
                    path="/api-docs"
                    element={
                      <Suspense
                        fallback={
                          <div className="admin-api-loading" role="status">
                            <Spin size="small" /> 正在加载接口文档…
                          </div>
                        }
                      >
                        <ApiDocsPage />
                      </Suspense>
                    }
                  />
                  <Route path="/extras" element={<ExtraConfigPage />} />
                  <Route path="/profile" element={<AdminProfilePage />} />
                  <Route path="/admin-accounts" element={<AdminAccountsPage />} />
                  <Route path="/audit" element={<AuditPage />} />
                  <Route path="/push-settings" element={<PushSettingsPage />} />
                  <Route path="/milestones" element={<MilestonesPage />} />
                  <Route path="/wearable" element={<WearablePage />} />
                  <Route path="/progress-watches" element={<ProgressWatchesPage />} />
                  <Route
                    path="*"
                    element={<Navigate to={home} replace />}
                  />
                </Route>
                <Route
                  element={
                    <Authenticated
                      key="authenticated-outer"
                      fallback={<Outlet />}
                    >
                      <Navigate to={home} replace />
                    </Authenticated>
                  }
                >
                  <Route path={ADMIN_LOGIN} element={<LoginRoute />} />
                </Route>
              </Routes>

              <RefineKbar />
              <UnsavedChangesNotifier />
              <DocumentTitleHandler />
            </Refine>
          </AntdApp>
        </ColorModeContextProvider>
      </RefineKbarProvider>
    </BrowserRouter>
  );
}

export default App;
