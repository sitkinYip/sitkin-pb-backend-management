import { useEffect, useRef, useState } from "react";
import {
  Alert,
  Button,
  Checkbox,
  Descriptions,
  Form,
  Input,
  Modal,
  Pagination,
  Radio,
  Select,
  Space,
  Spin,
} from "antd";
import { EyeInvisibleOutlined, EyeOutlined } from "@ant-design/icons";
import { gameRequest, GameRequestError } from "./api";
import type {
  AdminAssignmentSummary,
  AdminInvitationItem,
  AdminInvitationList,
  AdminInvitationInput,
  InvitationField,
  InvitationSource,
  GamePlayer,
  AdminCatalog,
} from "./contracts";
import type { HomeLetterList } from "./home-letter-form";
import {
  configuration,
  differences,
  draftOf,
  exportInvitation,
  fieldLabels,
  fields,
  initialSources,
  type CardDraft as Fields,
} from "./invitation-config";
import { NfcResult } from "./NfcResult";
import { InvitationSources } from "./InvitationSources";
import { createRequestId } from "./request-id";
import { NfcInvitationList, inviteStyles } from "./NfcInvitationList";
import {
  CUSTOM_INVITE_TEXT_FIELDS,
  CUSTOM_INVITE_THEMES,
  buildCustomInviteUrl,
  buildNfcEntryUrl,
  normalizeCustomInviteText,
  resolveNfcInviteOrigin,
  validateNfcPassword,
  type CustomInviteConfig,
  type CustomInviteTheme,
} from "./nfc-entry";
import { statusLabels, useAdminData } from "./shared";
import { EditorDrawer, Field } from "./ui";

function unavailableReason(task: AdminAssignmentSummary) {
  if (task.sessionStatus === "archived") return "所属场次已下线";
  if (task.sessionStatus !== "published") return "所属场次未发布";
  if (task.status === "cancelled") return "任务已撤回";
  if (task.status === "completed") return "";
  if (task.status !== "active" && task.status !== "assigned") return "任务状态未知";
  if (task.endsAt && Date.parse(task.endsAt) <= Date.now()) return "任务已过期";
  return "";
}

const invitePlaceholders = {
  to: "例如：小星",
  title: "留空使用默认标题",
  note: "写下想对受邀人说的话，可换行",
  meta: "例如：2026.12.24 · 20:00",
  cta: "例如：接受邀请",
};

function CustomInviteFields({ fillNickname }: { fillNickname: () => void }) {
  return (
    <>
      <Field name="theme" label="视觉风格" extra="自适应日/夜模式">
        <Radio.Group name="nfc-theme" aria-label="视觉风格">
          <Space direction="vertical" size="small">
            {CUSTOM_INVITE_THEMES.map((theme) => (
              <Radio key={theme} value={theme}>
                {inviteStyles[theme].label} · {inviteStyles[theme].description}
              </Radio>
            ))}
          </Space>
        </Radio.Group>
      </Field>
      {CUSTOM_INVITE_TEXT_FIELDS.map((field) => {
        const { name, label, limit } = field;
        const inputProps = {
          placeholder: invitePlaceholders[name],
          autoComplete: "off",
          count: {
            show: true,
            max: limit,
            strategy: (text: string) => Array.from(text.trim()).length,
          },
        };
        return (
          <Field
            key={name}
            name={name}
            label={`${label}（可选）`}
            validateTrigger="onBlur"
            rules={[
              {
                validator: async (_, value) => {
                  normalizeCustomInviteText(field, value);
                },
              },
            ]}
          >
            {name === "note" ? (
              <Input.TextArea {...inputProps} rows={3} />
            ) : (
              <Input
                {...inputProps}
                suffix={
                  name === "to" && (
                    <Button type="link" size="small" onClick={fillNickname}>
                      填入玩家昵称
                    </Button>
                  )
                }
              />
            )}
          </Field>
        );
      })}
    </>
  );
}

type InvitationSelection = { kind: "use" | "edit"; item: AdminInvitationItem };
const invitationPath = "/admin/invitations";
type EditorProps = {
  player?: GamePlayer;
  players: AdminCatalog["players"];
  record?: AdminInvitationItem;
  imported?: CustomInviteConfig;
  web?: boolean;
  onChanged?: () => void;
  onClose: () => void;
};

export function NfcEntryDrawer({
  player: initialPlayer,
  players,
  record,
  imported,
  web,
  onChanged,
  onClose,
}: EditorProps) {
  const [form] = Form.useForm<Fields>();
  const mode = Form.useWatch("mode", form) ?? (web ? "custom" : "direct");
  const isCustom = mode === "custom";
  const isShort = (Form.useWatch("inviteMode", form) ?? "short") === "short";
  const [owner, setOwner] = useState(record?.player ?? initialPlayer?.id ?? "");
  const player = players.find((p) => p.id === owner);
  const [sources, setSources] = useState(
    record?.fieldSources ?? initialSources(imported ? !!imported.account : !!player),
  );
  const [selection, setSelection] = useState<InvitationSelection | undefined>(
    record ? { kind: "edit", item: record } : undefined,
  );
  const usingSaved = isShort && selection?.kind === "use";
  const editing = isShort && selection?.kind === "edit" ? selection.item : undefined;
  const includeAccount = Form.useWatch("includeAccount", form) ?? !!player;
  const canIncludePassword = !!player && (isShort ? sources.account !== "off" : includeAccount);
  const [result, setResult] = useState<{ link: string; shortTheme?: CustomInviteTheme }>();
  const [error, setError] = useState("");
  const [cloning, setCloning] = useState(false);
  const [saveMessage, setSaveMessage] = useState("");
  const [dirty, setDirty] = useState(!!imported);
  const [busy, setBusy] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const [conflict, setConflict] = useState<string[]>([]);
  const [modal, modalHolder] = Modal.useModal();
  const pending = useRef(false);
  const mounted = useRef(false);
  const attempts = useRef(new Map<string, string>());
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const [listPage, setListPage] = useState(1);
  const invitations = useAdminData<AdminInvitationList>(
    isShort && initialPlayer && !record
      ? invitationPath +
          "?player=" +
          encodeURIComponent(initialPlayer.id) +
          (listPage > 1 ? "&page=" + listPage : "")
      : "",
  );
  const list = invitations.data?.invitations ?? [];
  const missingRoute =
    unavailable || (invitations.error instanceof GameRequestError && invitations.error.status === 404);
  const ready =
    !missingRoute &&
    (!!record || !initialPlayer || (!!invitations.data && !invitations.loading && !invitations.error));
  const query = useAdminData<{ items: AdminAssignmentSummary[] }>("/admin/assignments");
  const tasks =
    query.loading || query.error ? [] : (query.data?.items ?? []).filter((t) => t.player === owner);
  const letters = useAdminData<HomeLetterList>("/admin/home-letters");
  const letterField = isShort ? "homeLetter" : "letterId";
  const letterOptions = (letters.data?.items ?? []).map((letter) => {
    const outside = !!owner && letter.audienceType === "selected" && !letter.recipientIds.includes(owner);
    const eligible =
      letter.status === "published" ||
      (isShort && sources.letterId === "cloud" && letter.status === "draft");
    return {
      value: letter.id,
      label: letter.title + " · " + statusLabels[letter.status] + (outside ? " · 玩家不在受众内" : ""),
      disabled: outside || !eligible,
    };
  });

  function clearResult() {
    setResult(undefined);
    setError("");
    setSaveMessage("");
  }
  function refresh() {
    clearResult();
    if (!isShort) form.setFieldValue("assignmentId", "");
    void query.refresh();
  }
  function fillNickname() {
    if (!player) return;
    clearResult();
    setDirty(isShort);
    form.setFieldValue("to", player.displayName);
    changeSourceIfOff("to");
    void form.validateFields(["to"]).catch(() => {});
  }
  function discardDraft(action: () => void) {
    if (pending.current) return;
    if (!isShort || !dirty) {
      action();
      return;
    }
    modal.confirm({
      title: "放弃未保存的邀请函？",
      content: "邀请函中的文案、首页信或任务修改尚未保存。",
      okText: "放弃修改",
      cancelText: "继续编辑",
      onOk: action,
    });
  }
  function selectOffline() {
    setSelection(undefined);
    setCloning(false);
    setDirty(false);
    clearResult();
    setConflict([]);
    form.setFieldsValue({
      inviteMode: "offline",
      letterId: "",
      initialPassword: "",
      includeAccount: !!player,
    });
  }
  function loadDraft(item?: AdminInvitationItem, use = false) {
    const id = item?.player ?? initialPlayer?.id ?? "";
    setOwner(id);
    setSources(item?.fieldSources ?? initialSources(!!id));
    setDirty(false);
    setCloning(false);
    setConflict([]);
    clearResult();
    setSelection(item ? { kind: use ? "use" : "edit", item } : undefined);
    form.setFieldsValue({ ...draftOf(item), includeAccount: !!id, letterId: "" });
    form.setFields(CUSTOM_INVITE_TEXT_FIELDS.map(({ name }) => ({ name, errors: [] })));
  }
  function changeSourceIfOff(key: InvitationField) {
    setSources((prev) => (prev[key] === "off" ? { ...prev, [key]: "cloud" } : prev));
  }
  function changeSource(key: InvitationField, value: InvitationSource) {
    clearResult();
    setDirty(true);
    setSources({ ...sources, [key]: value });
    if (key === "account") form.setFieldValue("initialPassword", "");
    if (value === "off" && key !== "account")
      form.setFieldValue(key === "letterId" ? "homeLetter" : key, key === "theme" ? "aurora" : "");
  }
  function choosePlayer(id: string) {
    if (id === owner) return;
    const apply = () => {
      clearResult();
      setDirty(isShort);
      setOwner(id);
      form.setFieldsValue({
        initialPassword: "",
        assignmentId: "",
        homeLetter: "",
        letterId: "",
        to: "",
        includeAccount: !!id,
      });
      setSources({
        ...sources,
        account: id ? (owner ? sources.account : "cloud") : "off",
        assignmentId: "cloud",
        letterId: "cloud",
        to: "cloud",
      });
    };
    if (!owner && !dirty && !editing) {
      apply();
      return;
    }
    modal.confirm({
      title: "更换关联玩家？",
      content:
        "将清空密码、称呼、任务和信件。请核对其他私人文案。保存后原卡的密码预填失效，旧卡明文仍可读取，请清理旧卡并按需重置旧口令。",
      okText: "确认更换",
      cancelText: "取消",
      onOk: apply,
    });
  }
  function showCard(item: AdminInvitationItem, password = "") {
    setResult({ link: exportInvitation(item, isCustom, password), shortTheme: item.theme });
  }
  async function openFresh(item: AdminInvitationItem, use: boolean, password = "") {
    if (pending.current || !ready) return;
    pending.current = true;
    setBusy(true);
    clearResult();
    try {
      const fresh = await gameRequest<AdminInvitationItem>(
        invitationPath + "/" + encodeURIComponent(item.id),
      );
      if (!mounted.current) return;
      if (fresh.id !== item.id || fresh.player !== item.player || fresh.code !== item.code)
        throw new Error("邀请函的关联玩家已变化，请刷新列表后重新选用。");
      if (password && fresh.loginRevision !== item.loginRevision)
        throw new Error("登录绑定已更改，请重新选用。");
      loadDraft(fresh, use);
      if (use) showCard(fresh, password);
    } catch (cause) {
      if (mounted.current) setError(cause instanceof Error ? cause.message : "加载邀请链接失败。");
    } finally {
      pending.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  async function writeInvitation(
    changes: Partial<AdminInvitationInput> & { revokeLogin?: boolean },
    item?: AdminInvitationItem,
    password = "",
    toggle = false,
  ) {
    if (pending.current || !ready) return;
    pending.current = true;
    setBusy(true);
    clearResult();
    const path = item ? invitationPath + "/" + encodeURIComponent(item.id) : invitationPath;
    const body = item ? { ...changes, expectedVersion: item.revision } : changes;
    const signature = JSON.stringify([path, body]);
    const requestId = attempts.current.get(signature) ?? createRequestId();
    attempts.current.set(signature, requestId);
    try {
      const saved = await gameRequest<AdminInvitationItem>(
        path,
        { ...body, requestId },
        item ? "PATCH" : "POST",
      );
      attempts.current.delete(signature);
      if (!mounted.current) return;
      if (!toggle || selection?.item.id === saved.id) loadDraft(saved);
      setSaveMessage(
        toggle ? (saved.status === "active" ? "邀请函已启用。" : "邀请函已停用。") : "邀请函已保存。",
      );
      onChanged?.();
      void invitations.refresh();
      if (!toggle && saved.status === "active") {
        if (
          password &&
          (saved.player !== owner ||
            saved.playerAccount !== player?.account ||
            (item && item.loginRevision !== saved.loginRevision))
        ) {
          setError("已保存，登录绑定已变化。请核对后再填写临时密码。");
          return;
        }
        try {
          showCard(saved, password);
        } catch (cause) {
          setError(cause instanceof Error ? cause.message : "请核对写卡字段。");
        }
      }
    } catch (cause) {
      if (!mounted.current) return;
      if (cause instanceof GameRequestError) {
        if (cause.status === 404 && cause.code !== "INVITATION_NOT_FOUND") setUnavailable(true);
        else if (cause.status === 404 || cause.status === 409) {
          setError("邀请函已变化。请刷新列表并核对最新内容，当前表单已保留。");
          if (item && cause.status === 409) {
            try {
              const fresh = await gameRequest<AdminInvitationItem>(path);
              if (mounted.current)
                setConflict([
                  "当前版本 " + fresh.revision + "，原版本 " + item.revision,
                  ...differences(item, fresh).changes,
                  ...(item.status !== fresh.status ? ["启停状态已改变"] : []),
                ]);
            } catch {
              /* Keep the draft if the comparison cannot be loaded. */
            }
          }
        } else setError(cause.status === 403 ? "当前管理员没有修改邀请函的权限。" : cause.message);
      } else
        setError("邀请函操作结果未确认。请先刷新列表，再决定是否重新保存。相同内容重试将复用请求标识。");
    } finally {
      pending.current = false;
      if (mounted.current) setBusy(false);
    }
  }
  function toggleInvitation(item: AdminInvitationItem) {
    const status = item.status === "active" ? "disabled" : "active";
    discardDraft(() =>
      modal.confirm({
        title: status === "active" ? "启用这条短链？" : "停用这条短链？",
        content: "将同时影响此码的直达应用、定制邀请函和所有副本。",
        okText: "确认操作",
        cancelText: "取消",
        onOk: () => writeInvitation({ status }, item, "", true),
      }),
    );
  }

  function generate() {
    clearResult();
    const input: Fields = form.getFieldsValue(true);
    const { assignmentId = "", initialPassword = "", homeLetter = "", letterId = "" } = input;
    if (usingSaved && selection) {
      void openFresh(selection.item, true, initialPassword);
      return;
    }
    if (
      assignmentId &&
      editing?.assignment !== assignmentId &&
      !tasks.some((t) => t.id === assignmentId && !unavailableReason(t))
    ) {
      setError("该任务当前不可用于制卡，请刷新并重新选择。");
      return;
    }
    try {
      const origin = resolveNfcInviteOrigin(import.meta.env.VITE_NFC_INVITE_ORIGIN);
      const target = isShort ? homeLetter : letterId;
      if (
        target &&
        (!editing || editing.homeLetter !== target || sources.letterId !== editing.fieldSources.letterId) &&
        (!letters.data?.supportsDelivery ||
          letters.loading ||
          letters.error ||
          !letterOptions.some((o) => o.value === target && !o.disabled))
      )
        throw new Error("该首页信当前不可用于制卡，请重新选择。");
      if (isShort) {
        const config = configuration(input, player, sources, editing);
        if (!editing) {
          void writeInvitation(config, undefined, initialPassword);
          return;
        }
        const { patch, changes } = differences(editing, config);
        if (!changes.length) {
          void openFresh(editing, true, initialPassword);
          return;
        }
        modal.confirm({
          title: "保存原短链 " + editing.code + "？",
          content: (
            <div className="admin-invite-changes">
              <p>同码的两个入口和所有副本同时生效。原卡需要继续独立使用时，请另存为新短链。</p>
              {changes.map((change) => (
                <p key={change}>{change}</p>
              ))}
              {initialPassword && <p>临时密码只写入新链接，需重写卡或重新分享。</p>}
            </div>
          ),
          okText: "确认保存",
          cancelText: "返回编辑",
          onOk: () => writeInvitation(patch, editing, initialPassword),
        });
        return;
      }
      const entry = {
        account: includeAccount ? player?.account : "",
        initialPassword,
        assignmentId,
        letterId,
      };
      setResult({
        link: isCustom
          ? buildCustomInviteUrl({ ...input, ...entry }, origin)
          : buildNfcEntryUrl(entry, origin),
      });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "邀请内容生成失败。");
    }
  }
  function clone() {
    setSelection(undefined);
    setCloning(true);
    setDirty(true);
    setConflict([]);
    clearResult();
    form.setFieldValue("initialPassword", "");
    setSaveMessage("另存为新短链。保存后生成独立短码，不复制临时密码。");
  }
  const primaryLabel =
    !isShort || usingSaved
      ? "生成链接"
      : editing
        ? "保存原短链"
        : cloning
          ? "另存为新短链"
          : "保存并生成链接";

  return (
    <EditorDrawer
      open
      className="admin-nfc-entry"
      title="生成 NFC 内容"
      width="min(560px, 100%)"
      onClose={() => discardDraft(onClose)}
      closable={!busy}
      keyboard={!busy}
      maskClosable={!busy}
      extra={
        <Space wrap>
          <Button disabled={busy} onClick={() => discardDraft(onClose)}>
            关闭
          </Button>
          <Button type="primary" disabled={isShort && !ready} loading={busy} onClick={() => form.submit()}>
            {primaryLabel}
          </Button>
        </Space>
      }
    >
      {modalHolder}
      {player && (
        <Descriptions
          column={1}
          size="small"
          items={[
            { key: "account", label: "登录账号", children: player.account },
            { key: "name", label: "昵称", children: player.displayName },
          ]}
        />
      )}
      <Form
        className="admin-extra-form"
        name="nfc-entry"
        layout="vertical"
        form={form}
        component="div"
        initialValues={{
          ...draftOf(record),
          ...imported,
          homeLetter: imported?.letterId ?? record?.homeLetter ?? "",
          includeAccount: !!player,
        }}
        disabled={busy}
        scrollToFirstError={{ focus: true }}
        onValuesChange={(changed: Partial<Fields>) => {
          clearResult();
          if (changed.includeAccount === false) form.resetFields(["initialPassword"]);
          if (changed.inviteMode === "offline") {
            if (dirty) form.setFieldValue("inviteMode", "short");
            discardDraft(selectOffline);
          } else if (changed.inviteMode === "short") {
            setSources(initialSources(!!player));
            form.setFieldsValue({ homeLetter: "", initialPassword: "", name: "" });
            setDirty(false);
          } else if (isShort && !changed.mode && changed.initialPassword === undefined) {
            setDirty(true);
            if (changed.homeLetter) changeSourceIfOff("letterId");
            for (const key of fields)
              if (key !== "account" && key !== "letterId" && changed[key]) changeSourceIfOff(key);
          }
        }}
        onFinish={generate}
      >
        <Field
          name="mode"
          initialValue={web ? "custom" : "direct"}
          label="入口形态"
          extra={
            isCustom
              ? "先在浏览器查看邀请函，再点页内按钮打开或安装 App（/invite）。"
              : "碰卡后由系统直接打开 App（/nfc/invite）。"
          }
        >
          <Radio.Group name="nfc-mode" aria-label="入口形态">
            <Radio value="direct">直达应用</Radio>
            <Radio value="custom">定制邀请函网页</Radio>
          </Radio.Group>
        </Field>
        <Field name="inviteMode" initialValue="short" label="链接方式">
          <Radio.Group className="admin-nfc-options" name="nfc-invite-mode" aria-label="链接方式">
            <Radio value="short">
              云端短链（推荐）<small>下次打开时读取最新配置，两个入口共用短码</small>
            </Radio>
            <Radio value="offline">
              纯参数离线链接（不落库）<small>更换内容需重写卡或重新分享</small>
            </Radio>
          </Radio.Group>
        </Field>
        {isShort && initialPlayer && !record && (
          <NfcInvitationList
            items={list}
            loading={invitations.loading || (!invitations.data && !invitations.error)}
            unavailable={missingRoute}
            failed={!!invitations.error}
            busy={busy}
            selection={selection?.item.id}
            onRefresh={() => {
              clearResult();
              void invitations.refresh();
            }}
            onOffline={selectOffline}
            onNew={() => discardDraft(() => loadDraft())}
            onSelect={(item) => discardDraft(() => void openFresh(item, true))}
            onEdit={(item) => discardDraft(() => void openFresh(item, false))}
            onToggle={toggleInvitation}
          />
        )}
        {isShort &&
          !!initialPlayer &&
          !record &&
          invitations.data &&
          invitations.data.total > invitations.data.perPage && (
            <Pagination
              simple
              size="small"
              current={listPage}
              pageSize={invitations.data.perPage}
              total={invitations.data.total}
              onChange={(page) => {
                clearResult();
                setListPage(page);
              }}
              disabled={busy || invitations.loading}
            />
          )}
        {isShort && !missingRoute && (
          <>
            <Alert
              type="info"
              showIcon
              message={
                selection
                  ? (usingSaved ? "正在选用 " : "正在编辑 ") + selection.item.code
                  : cloning
                    ? "另存为新短链"
                    : "新建短链邀请函"
              }
              description="原码编辑和启停会影响两个入口。更换首跳路径或写入链接的内容，需要重写卡或重新分享。"
            />
            {selection && (
              <Space wrap>
                {usingSaved && (
                  <Button onClick={() => void openFresh(selection.item, false)}>编辑原短链</Button>
                )}
                <Button onClick={clone}>另存为新短链</Button>
                {editing && (
                  <Button onClick={() => discardDraft(() => void openFresh(editing, false))}>
                    重新加载
                  </Button>
                )}
                {editing && (
                  <Button
                    danger
                    onClick={() =>
                      discardDraft(() =>
                        modal.confirm({
                          title: "作废旧卡密码预填？",
                          content: "旧卡明文仍可读取，真实密码不会变更。需要时请另行重置密码。",
                          okText: "确认作废",
                          cancelText: "取消",
                          onOk: () => writeInvitation({ revokeLogin: true }, editing),
                        }),
                      )
                    }
                  >
                    作废密码预填
                  </Button>
                )}
              </Space>
            )}
            {!usingSaved && (
              <>
                <Field name="name" label="管理名称（仅后台可见）">
                  <Input autoComplete="off" maxLength={64} placeholder="例如 冬日首发卡" />
                </Field>
                <Field label="关联玩家">
                  <Select
                    aria-label="关联玩家"
                    value={owner}
                    onChange={choosePlayer}
                    showSearch
                    optionFilterProp="label"
                    options={[
                      { label: "公共卡 · 不关联玩家", value: "" },
                      ...players
                        .filter((p) => p.status === "active" || p.id === owner)
                        .map((p) => ({
                          value: p.id,
                          label: p.displayName + " · " + p.account,
                          disabled: p.status !== "active",
                        })),
                    ]}
                  />
                </Field>
                <Checkbox
                  disabled={!player || busy}
                  checked={sources.account !== "off"}
                  onChange={(event) => changeSource("account", event.target.checked ? "cloud" : "off")}
                >
                  预填玩家账号
                </Checkbox>
                <InvitationSources
                  isCustom={isCustom}
                  busy={busy}
                  bound={!!player}
                  sources={sources}
                  changeSource={changeSource}
                />
              </>
            )}
          </>
        )}
        {isCustom && !usingSaved && <CustomInviteFields fillNickname={fillNickname} />}
        {!usingSaved && (letters.loading || letters.error || letters.data?.supportsDelivery) && (
          <Field
            key={letterField}
            name={letterField}
            label="唤起首页信 / 沉浸信（可选）"
            extra={
              letters.loading ? (
                <span role="status">正在加载首页信…</span>
              ) : letters.error ? (
                <Space wrap>
                  首页信加载失败。
                  <Button size="small" onClick={() => void letters.refresh()}>
                    重试加载首页信
                  </Button>
                </Space>
              ) : !letterOptions.some((option) => !option.disabled) ? (
                "暂无可选的首页信，请在「首页信」中检查发布状态和受众。"
              ) : isShort ? (
                "仅已发布的信件会生效，未开放或已读完时直接进入关联场次。"
              ) : (
                "仅可选择已发布的信件。信件 ID 会写入链接，换信需重新写卡。"
              )
            }
          >
            <Select
              showSearch
              loading={letters.loading}
              disabled={busy || letters.loading || !!letters.error}
              options={[{ value: "", label: "不指定首页信" }, ...letterOptions]}
            />
          </Field>
        )}
        {!isShort && (
          <Field name="includeAccount" valuePropName="checked">
            <Checkbox disabled={!player || busy}>写入玩家账号</Checkbox>
          </Field>
        )}
        {!usingSaved && (
          <>
            <div className="admin-section-heading">
              <strong id="nfc-target-label">目标派发任务（可选）</strong>
              <Button onClick={refresh} disabled={busy || query.loading}>
                {query.error ? "重试加载任务" : "刷新任务"}
              </Button>
            </div>
            <div role="radiogroup" aria-labelledby="nfc-target-label">
              <Field name="assignmentId">
                <Radio.Group className="admin-nfc-tasks" name="nfc-target">
                  <Radio value="">不指定场次</Radio>
                  {editing?.assignment && !tasks.some((task) => task.id === editing.assignment) && (
                    <Radio value={editing.assignment} disabled>
                      {editing.sessionTitle || "已绑定任务"}（当前无法选择）
                      <small>任务 ID：{editing.assignment}</small>
                    </Radio>
                  )}
                  {tasks.map((task) => {
                    const reason = unavailableReason(task);
                    return (
                      <Radio key={task.id} value={task.id} disabled={!!reason}>
                        {task.title} · {statusLabels[task.status] ?? "未知状态"}
                        {reason && `（${reason}，不可制卡）`}
                        <small>任务 ID：{task.id}</small>
                      </Radio>
                    );
                  })}
                </Radio.Group>
              </Field>
            </div>
            {query.loading ? (
              <Space role="status">
                <Spin size="small" />
                正在加载派发记录…
              </Space>
            ) : query.error ? (
              <Alert
                type="error"
                showIcon
                message="派发记录加载失败。可继续生成不指定场次的卡片，或重试加载任务。"
              />
            ) : (
              !tasks.length && (
                <Alert type="info" showIcon message="此玩家还没有派发记录。可继续生成不指定场次的卡片。" />
              )
            )}
          </>
        )}
        <Field
          name="initialPassword"
          label="临时密码（可选）"
          extra={
            isShort
              ? "仅在本地写入密码和绑定版本。链接含明文，变更密码后需重新写卡或分享。"
              : includeAccount
                ? "留空则由玩家自行输入密码；填写则作为预填临时密码写入卡片。请使用已为该玩家设置的密码。"
                : "不写入账号时不能单独携带临时密码。"
          }
          validateTrigger="onBlur"
          rules={[
            {
              validator: async (_, value) => {
                if (value !== "") validateNfcPassword(value);
              },
            },
          ]}
        >
          <Input.Password
            disabled={busy || !canIncludePassword}
            visibilityToggle={canIncludePassword}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            onPaste={(event) => {
              // Single-line inputs silently strip pasted line breaks before onChange.
              if (/[\r\n]/.test(event.clipboardData.getData("text"))) {
                event.preventDefault();
                clearResult();
                form.setFields([
                  {
                    name: "initialPassword",
                    value: "",
                    errors: ["临时密码不能包含换行符，本次粘贴已清空。"],
                  },
                ]);
              }
            }}
            iconRender={(visible) => (
              <Button
                type="text"
                size="small"
                aria-label={visible ? "隐藏临时密码" : "显示临时密码"}
                icon={visible ? <EyeOutlined /> : <EyeInvisibleOutlined />}
              />
            )}
          />
        </Field>
      </Form>
      {error && <Alert type="error" showIcon message={error} />}
      {saveMessage && <div role="status">{saveMessage}</div>}
      {conflict.length > 0 && (
        <Alert
          type="warning"
          message="其他管理员已更新"
          description={conflict.map((line) => (
            <p key={line}>{line}</p>
          ))}
        />
      )}
      {result && isShort && selection && (
        <p>
          短码 {selection.item.code} · 后台配置{" "}
          {fields
            .filter(
              (key) =>
                selection.item.fieldSources[key] === "cloud" &&
                (isCustom || ["account", "assignmentId", "letterId"].includes(key)),
            )
            .map((key) => fieldLabels[key])
            .join("、") || "无"}
        </p>
      )}
      {result && <NfcResult key={result.link} {...result} />}
    </EditorDrawer>
  );
}
