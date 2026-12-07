import { useRef, useState } from "react";
import { Alert, App, Button, Empty, Input, Select, Spin, Tag, Typography } from "antd";
import { PlusOutlined, ReloadOutlined } from "@ant-design/icons";
import { GameRequestError, gameRequest } from "./api";
import { MinigameLibraryDetailDrawer } from "./components/MinigameLibraryDetailDrawer";
import { MinigameReleaseDrawer } from "./components/MinigameReleaseDrawer";
import { MinigameSandboxModal, type SandboxConfig } from "./components/MinigameSandboxModal";
import type {
  AdminCatalog, AdminMinigameEntry, AdminMinigameLibrary, AdminMinigameRelease,
  AdminMinigameReleaseDeleteResult, AdminMinigameReleaseRegisterResult, AdminMinigameReleaseUpdateResult,
} from "./contracts";
import { minigameJudgeLabels, minigameOrientationLabels } from "./display-labels";
import { parseMinigameEntryUrl } from "./minigame-form";
import {
  filterMinigameLibrary, isMinigameLibraryUnavailable, minigameLibraryPath, minigameLibraryUnavailable,
  minigameStatusLabels, minigameStatusOptions, recommendedRelease, type MinigameStatusFilter,
} from "./minigame-library";
import { createRequestId } from "./request-id";
import { useAdminData } from "./shared";
import { AdminTable, displayTime, PageCard } from "./ui";

type LibraryEditor = { type: "register"; game?: AdminMinigameEntry } | { type: "detail"; game: AdminMinigameEntry };
const emptyGames: AdminMinigameEntry[] = [];
const statusFilters = [{ value: "all", label: "全部" }, ...minigameStatusOptions];
const releasePath = (id: string) => `${minigameLibraryPath}/releases/${encodeURIComponent(id)}`;

export function MinigameLibraryPage() {
  const { message } = App.useApp();
  const catalog = useAdminData<Pick<AdminCatalog, "capabilities">>("/admin/catalog");
  const enabled = catalog.data?.capabilities?.minigameLibrary === true;
  const library = useAdminData<AdminMinigameLibrary>(enabled ? minigameLibraryPath : "");
  const games = library.data?.items ?? emptyGames;
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<MinigameStatusFilter>("all");
  const [editor, setEditor] = useState<LibraryEditor>();
  const [editorOpen, setEditorOpen] = useState(false);
  const [sandbox, setSandbox] = useState<SandboxConfig>();
  const [busy, setBusy] = useState(false);
  const [writeError, setWriteError] = useState<Error>();
  const editorTrigger = useRef<HTMLElement>(null);
  const sandboxTrigger = useRef<HTMLElement>(null);
  const registerButton = useRef<HTMLButtonElement>(null);
  const refreshButton = useRef<HTMLButtonElement>(null);
  const writing = useRef(false);
  const requestIds = useRef(new Map<string, string>());

  const unavailable = Boolean(catalog.data && !enabled) ||
    isMinigameLibraryUnavailable(library.error) || isMinigameLibraryUnavailable(writeError);
  const readError = catalog.error ?? library.error;
  const refreshing = catalog.loading || (enabled && library.loading);
  const loading = refreshing || (enabled && !library.data && !readError);
  const canWrite = Boolean(enabled && library.data && !refreshing && !unavailable && !readError);
  const visibleGames = filterMinigameLibrary(games, search, status);
  const selected = editor?.type === "detail" ? games.find(({ id }) => id === editor.game.id) : undefined;

  function refresh() {
    setWriteError(undefined);
    void catalog.refresh();
    if (enabled) void library.refresh();
  }

  async function write<T>(path: string, method: "POST" | "PATCH" | "DELETE", values: object | undefined,
    savedGame: (result: T) => AdminMinigameEntry, success?: (result: T) => string): Promise<T | null> {
    if (writing.current || !canWrite) return null;
    writing.current = true;
    setBusy(true);
    setWriteError(undefined);
    const signature = JSON.stringify([path, method, values]);
    try {
      const requestId = values ? requestIds.current.get(signature) ?? createRequestId() : undefined;
      if (requestId) requestIds.current.set(signature, requestId);
      const result = await gameRequest<T>(path, values ? { ...values, requestId } : undefined, method);
      requestIds.current.delete(signature);
      const game = savedGame(result);
      library.setData((previous) => ({ items: [game, ...(previous?.items ?? []).filter(({ id }) => id !== game.id)] }));
      await library.refresh();
      if (success) message.success(success(result));
      return result;
    } catch (error) {
      if (error instanceof GameRequestError && error.status < 500) requestIds.current.delete(signature);
      setWriteError(error instanceof Error ? error : new Error("保存失败，请重试。"));
      return null;
    } finally {
      writing.current = false;
      setBusy(false);
    }
  }

  function openEditor(next: LibraryEditor, trigger: HTMLElement) {
    editorTrigger.current = trigger;
    setWriteError(undefined);
    setEditor(next);
    setEditorOpen(true);
  }

  function restoreEditorFocus() {
    setEditor(undefined);
    const trigger = editorTrigger.current;
    const fallback = registerButton.current && !registerButton.current.disabled ? registerButton.current : refreshButton.current;
    (trigger?.isConnected && !trigger.matches(":disabled") ? trigger : fallback)?.focus({ preventScroll: true });
    editorTrigger.current = null;
  }

  function preview(game: AdminMinigameEntry, release: AdminMinigameRelease, trigger: HTMLElement) {
    sandboxTrigger.current = trigger;
    setSandbox({
      entryUrl: release.entryUrl,
      judgeMode: game.defaultJudgeMode,
      minScore: game.defaultMinScore,
      minDurationMs: game.defaultMinDurationMs,
      gameConfig: game.defaultGameConfig,
      acceptedAnswers: [],
      fuzzyMatch: false,
    });
  }

  const retryButton = <Button disabled={busy} loading={refreshing} onClick={refresh}>重试</Button>;
  const pageNotice = unavailable ? (
    <Alert type="warning" showIcon message={minigameLibraryUnavailable} action={editorOpen ? retryButton : undefined} />
  ) : readError ? <Alert type="error" showIcon message={readError.message} action={retryButton} /> : null;
  const conflict = writeError instanceof GameRequestError && writeError.status === 409;
  const drawerNotice = pageNotice ?? (writeError && (
    <Alert
      type="error"
      showIcon
      message={writeError.message}
      description={conflict ? "可刷新最新数据后重试。抽屉里已填写的草稿会保留。" : undefined}
      action={conflict && (
        <Button disabled={busy} loading={refreshing} onClick={refresh}>刷新最新数据</Button>
      )}
    />
  )) ?? ((busy || refreshing) && <Alert type="info" showIcon message={(
    <span role="status">{busy ? "正在保存小游戏库变更…" : "正在刷新小游戏库…"}</span>
  )} />);
  const drawerProps = {
    open: editorOpen,
    busy,
    canWrite,
    notice: drawerNotice,
    onClose: () => setEditorOpen(false),
    afterClose: restoreEditorFocus,
  };

  return (
    <PageCard
      title="小游戏库"
      className="admin-minigame-library"
      extra={(
        <Button ref={registerButton} type="primary" icon={<PlusOutlined />} aria-haspopup="dialog" disabled={!canWrite || busy}
          onClick={(event) => openEditor({ type: "register" }, event.currentTarget)}>登记新版本</Button>
      )}
    >
      <div className="admin-list-toolbar admin-minigame-library-toolbar">
        <Input.Search
          className="admin-minigame-library-search"
          aria-label="搜索小游戏"
          placeholder="搜索名称、slug、版本哈希或入口 URL"
          allowClear
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        <Select<MinigameStatusFilter> aria-label="小游戏状态" value={status} options={statusFilters} onChange={setStatus} />
        <Button ref={refreshButton} icon={<ReloadOutlined />} disabled={busy} loading={refreshing} onClick={refresh}>刷新</Button>
      </div>
      {pageNotice}
      {!unavailable && !library.data && loading && !readError && (
        <div className="admin-minigame-library-loading" role="status"><Spin size="small" /> 正在加载小游戏库…</div>
      )}
      {!unavailable && library.data && (
        <>
          {refreshing && <Typography.Paragraph type="secondary" role="status">正在刷新小游戏库…</Typography.Paragraph>}
          {visibleGames.length ? (
          <AdminTable<AdminMinigameEntry>
            rowKey="id"
            dataSource={visibleGames}
            columns={[
              {
                title: "小游戏", width: 186,
                render: (_, game) => (
                  <div className="admin-minigame-library-cell">
                    <Typography.Text strong>{game.name}</Typography.Text>
                    <code>{game.slug}</code>
                    {game.description && (
                      <Typography.Text className="admin-minigame-library-description" type="secondary" title={game.description}>
                        {game.description}
                      </Typography.Text>
                    )}
                  </div>
                ),
              },
              {
                title: "当前推荐版本", width: 134,
                render: (_, game) => (
                  <div className="admin-minigame-library-cell">
                    {game.latestVersionHash ? <code>{game.latestVersionHash}</code> : <Typography.Text type="secondary">—</Typography.Text>}
                    <Tag>{game.releases.length} 个版本</Tag>
                  </div>
                ),
              },
              {
                title: "默认配置", width: 143,
                render: (_, game) => (
                  <div className="admin-minigame-library-cell">
                    <Tag>{minigameOrientationLabels[game.defaultOrientation]}</Tag>
                    <Tag>{minigameJudgeLabels[game.defaultJudgeMode]}</Tag>
                  </div>
                ),
              },
              {
                title: "引用题目", width: 103,
                render: (_, game) => (
                  <div className="admin-minigame-library-cell">
                    <span>共 {game.referenceCount} 题</span>
                    {game.onlineReferenceCount > 0 && <Tag color="orange">线上 {game.onlineReferenceCount} 题</Tag>}
                  </div>
                ),
              },
              {
                title: "状态", width: 96,
                render: (_, game) => <Tag color={game.status === "active" ? "green" : "default"}>{minigameStatusLabels[game.status]}</Tag>,
              },
              { title: "更新时间", dataIndex: "updated", width: 151, render: displayTime },
              {
                title: "操作", width: 222,
                render: (_, game) => {
                  const recommended = recommendedRelease(game);
                  return (
                    <div className="admin-minigame-toolbar">
                      <Button aria-haspopup="dialog" onClick={(event) => openEditor({ type: "detail", game }, event.currentTarget)}>
                        版本与配置
                      </Button>
                      <Button type="link" aria-haspopup="dialog" disabled={!recommended || !parseMinigameEntryUrl(recommended.entryUrl)}
                        title={recommended ? undefined : "该小游戏暂无推荐版本，可在版本台账选择试玩。"}
                        onClick={(event) => recommended && preview(game, recommended, event.currentTarget)}>沙箱试玩</Button>
                      <Button type="link" aria-haspopup="dialog" disabled={!canWrite || busy}
                        onClick={(event) => openEditor({ type: "register", game }, event.currentTarget)}>登记新版本</Button>
                    </div>
                  );
                },
              },
            ]}
          />
          ) : games.length ? (
            <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="没有符合筛选条件的小游戏。">
              <Button onClick={() => { setSearch(""); setStatus("all"); }}>重置筛选</Button>
            </Empty>
          ) : (
            <Empty className="admin-minigame-library-empty" image={Empty.PRESENTED_IMAGE_SIMPLE} description={(
              <>尚无已登记游戏。点击「登记新版本」，或使用 <code>starward-game publish --register</code> / <code>sync-catalog</code>。</>
            )} />
          )}
        </>
      )}
      {editor?.type === "register" && (
        <MinigameReleaseDrawer
          {...drawerProps}
          context={editor.game}
          games={games}
          onRegister={async (values) => Boolean(await write<AdminMinigameReleaseRegisterResult>(
            `${minigameLibraryPath}/releases`, "POST", values, ({ minigame }) => minigame,
            ({ existed }) => existed ? "该版本已存在，已同步更新版本信息" : "新版本已登记入库",
          ))}
        />
      )}
      {editor?.type === "detail" && (
        <MinigameLibraryDetailDrawer
          {...drawerProps}
          game={selected ?? editor.game}
          canWrite={canWrite && Boolean(selected)}
          sandboxOpen={Boolean(sandbox)}
          notice={drawerNotice ?? (!selected && <Alert type="warning" showIcon message="当前列表中已无法读取该小游戏。" />)}
          onEditNotes={() => setWriteError(undefined)}
          onPreview={(release, trigger) => preview(selected ?? editor.game, release, trigger)}
          onSaveProfile={(values) => write<AdminMinigameEntry>(
            `${minigameLibraryPath}/${encodeURIComponent(editor.game.id)}`, "PATCH", values, (game) => game,
          )}
          onUpdateRelease={async (release, values, success) => Boolean(await write<AdminMinigameReleaseUpdateResult>(
            releasePath(release.id), "PATCH", values, ({ minigame }) => minigame, () => success,
          ))}
          onDeleteRelease={async (release) => Boolean(await write<AdminMinigameReleaseDeleteResult>(
            releasePath(release.id), "DELETE", undefined, ({ minigame }) => minigame, () => "已删除版本台账",
          ))}
        />
      )}
      {sandbox && <MinigameSandboxModal config={sandbox} onClose={() => {
        setSandbox(undefined);
        sandboxTrigger.current?.focus({ preventScroll: true });
        sandboxTrigger.current = null;
      }} />}
    </PageCard>
  );
}
