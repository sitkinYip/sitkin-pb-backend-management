import { useEffect, useRef, useState } from "react";
import { Alert, App, Button, Input, Modal, Select, Space, Tag } from "antd";
import { pb } from "../pocketbase";
import { gameRequest } from "./api";
import type { AdminCatalog, AdminInvitationItem, AdminInvitationList } from "./contracts";
import { exportInvitation } from "./invitation-config";
import { NfcEntryDrawer } from "./NfcEntryDrawer";
import { readControlledInvite, type CustomInviteConfig } from "./nfc-entry";
import { createRequestId } from "./request-id";
import { useAdminData } from "./shared";
import { AdminTable, PageCard } from "./ui";

type Editor = {
  record?: AdminInvitationItem;
  web?: boolean;
  imported?: CustomInviteConfig;
  owner?: string;
};
const path = "/admin/invitations";

export function InvitationsPage() {
  const { message } = App.useApp();
  const [modal, holder] = Modal.useModal();
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState({ q: "", code: "", player: "", status: "" });
  const [page, setPage] = useState(1);
  const [editor, setEditor] = useState<Editor>();
  const [busy, setBusy] = useState(false);
  const generation = useRef(0);
  const catalog = useAdminData<AdminCatalog>("/admin/catalog");
  const params = new URLSearchParams({ page: String(page), perPage: "20" });
  for (const [key, value] of Object.entries(filter)) if (value) params.set(key, value);
  const query = useAdminData<AdminInvitationList>(path + "?" + params);
  const players = catalog.data?.players ?? [];
  useEffect(() => {
    const unsub = pb.authStore.onChange(() => {
      generation.current++;
      setEditor(undefined);
      setSearch("");
    });
    return () => {
      generation.current++;
      unsub();
    };
  }, []);
  function change(next: Partial<typeof filter>) {
    setPage(1);
    setFilter((prev) => ({ ...prev, ...next }));
  }
  function lookup(value: string) {
    if (busy || editor) return;
    const input = value.trim();
    if (!/[?&#/:=]/.test(input)) {
      change({ q: input, code: "" });
      return;
    }
    setSearch("");
    try {
      const result = readControlledInvite(input);
      if (result.code) {
        setSearch(result.code);
        change({ q: "", code: result.code, player: "", status: "" });
        return;
      }
      const data = result.copy;
      if (!data) return;
      const owner = players.find((p) => p.account === data.account && p.status === "active");
      if (data.account && !owner) throw new Error("未找到有效账号。请核对原链接。");
      if (data.assignmentId && !owner) void findTaskOwner(data, result.web);
      else setEditor({ web: result.web, imported: data, owner: owner?.id });
    } catch (error) {
      void message.error(error instanceof Error ? error.message : "链接格式无效");
    }
  }
  async function findTaskOwner(data: CustomInviteConfig, web: boolean) {
    const seq = ++generation.current;
    setBusy(true);
    try {
      const list = await gameRequest<{ items: { id: string; player: string }[] }>("/admin/assignments");
      if (seq !== generation.current) return;
      const owner = list.items.find((t) => t.id === data.assignmentId)?.player;
      if (!owner) throw new Error();
      setEditor({ web, imported: data, owner });
    } catch {
      void message.error("请先核对原链接的派发任务。");
    } finally {
      if (seq === generation.current) setBusy(false);
    }
  }
  async function current(row: AdminInvitationItem, action: "edit" | "direct" | "web" | "toggle") {
    const seq = ++generation.current;
    setBusy(true);
    try {
      const url = path + "/" + encodeURIComponent(row.id);
      const item = await gameRequest<AdminInvitationItem>(url);
      if (seq !== generation.current) return;
      if (action === "edit") setEditor({ record: item });
      else if (action === "toggle") {
        if (item.revision !== row.revision) {
          void query.refresh();
          throw new Error("配置已更新，请核对后重试。");
        }
        const status = item.status === "active" ? "disabled" : "active";
        modal.confirm({
          title: (status === "active" ? "启用 " : "停用 ") + item.code + "？",
          content: "直达、网页和全部副本将同时生效。",
          okText: "确认操作",
          cancelText: "取消",
          onOk: async () => {
            if (seq !== generation.current) return;
            try {
              await gameRequest(
                url,
                { status, expectedVersion: item.revision, requestId: createRequestId() },
                "PATCH",
              );
            } catch {
              void message.error("未确认修改结果，请核对最新版本。");
            }
            void query.refresh();
          },
        });
      } else {
        const link = exportInvitation(item, action === "web");
        await navigator.clipboard.writeText(link);
        void message.success("已复制不含密码的链接");
      }
    } catch (error) {
      void message.error(error instanceof Error ? error.message : "操作未完成");
    } finally {
      if (seq === generation.current) setBusy(false);
    }
  }
  return (
    <PageCard
      title="邀请链接"
      extra={
        <Button
          type="primary"
          disabled={!catalog.data || busy}
          onClick={() => setEditor({ owner: filter.player })}
        >
          新建邀请链接
        </Button>
      }
    >
      {holder}
      <Space wrap className="admin-toolbar">
        <Input.Search
          className="admin-invite-search"
          aria-label="搜索邀请链接"
          autoComplete="off"
          placeholder="短码、管理名称、玩家或完整链接"
          value={search}
          allowClear
          onChange={(e) => setSearch(e.target.value)}
          onSearch={lookup}
          onPaste={(event) => {
            const raw = event.clipboardData.getData("text");
            if (/[?&#/:=]/.test(raw)) {
              event.preventDefault();
              lookup(raw);
            }
          }}
        />
        <Select
          aria-label="筛选玩家"
          showSearch
          optionFilterProp="label"
          value={filter.player}
          options={[
            { label: "全部玩家及公共卡", value: "" },
            ...players.map((p) => ({ label: p.displayName + " · " + p.account, value: p.id })),
          ]}
          onChange={(player) => change({ player })}
        />
        <Select
          aria-label="筛选状态"
          value={filter.status}
          onChange={(status) => change({ status })}
          options={[
            { value: "", label: "全部状态" },
            { value: "active", label: "已启用" },
            { value: "disabled", label: "已停用" },
          ]}
        />
        <Button
          onClick={() => {
            void query.refresh();
            void catalog.refresh();
          }}
        >
          刷新
        </Button>
      </Space>
      {(catalog.error || query.error) && <Alert type="error" message="加载失败，请刷新重试。" />}
      <AdminTable<AdminInvitationItem>
        rowKey="id"
        dataSource={query.data?.invitations ?? []}
        loading={busy || query.loading || catalog.loading}
        pagination={{
          current: page,
          total: query.data?.total ?? 0,
          pageSize: 20,
          showSizeChanger: false,
          onChange: setPage,
        }}
        columns={[
          {
            title: "管理名称 / 短码",
            width: 170,
            render: (_, r) => (
              <>
                {r.name || "未命名"}
                <br />
                <code>{r.code}</code>
              </>
            ),
          },
          {
            title: "玩家 / 账号预填",
            width: 165,
            render: (_, r) => (
              <>
                {r.player ? r.playerNickname + " · " + r.playerAccount : "公共卡"}
                <br />
                {r.fieldSources.account === "off" ? "不预填" : "预填账号"}
              </>
            ),
          },
          {
            title: "首页信 / 派发任务",
            width: 185,
            render: (_, r) => (
              <>
                {r.homeLetterTitle || "未指定信件"}
                <br />
                {r.sessionTitle || "未指定任务"}
              </>
            ),
          },
          {
            title: "状态",
            width: 150,
            render: (_, r) => (
              <>
                <Tag color={r.status === "active" ? "success" : "default"}>
                  {r.status === "active" ? "已启用" : "已停用"}
                </Tag>
                {r.issues.join("、")}
              </>
            ),
          },
          { title: "更新时间", dataIndex: "updated", width: 170 },
          {
            title: "操作",
            width: 240,
            render: (_, r) => (
              <Space wrap size="small">
                <Button size="small" disabled={!catalog.data} onClick={() => void current(r, "edit")}>
                  编辑 / 制卡
                </Button>
                <Button size="small" onClick={() => void current(r, "toggle")}>
                  {r.status === "active" ? "停用" : "启用"}
                </Button>
                <Button
                  size="small"
                  disabled={r.status !== "active"}
                  onClick={() => void current(r, "direct")}
                >
                  复制直达
                </Button>
                <Button
                  size="small"
                  disabled={r.status !== "active"}
                  onClick={() => void current(r, "web")}
                >
                  复制网页
                </Button>
              </Space>
            ),
          },
        ]}
      />
      {editor && (
        <NfcEntryDrawer
          players={players}
          player={players.find((p) => p.id === editor.owner)}
          {...editor}
          onClose={() => setEditor(undefined)}
          onChanged={() => void query.refresh()}
        />
      )}
    </PageCard>
  );
}
