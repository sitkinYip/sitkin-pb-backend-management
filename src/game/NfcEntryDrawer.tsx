import { useEffect, useRef, useState } from "react";
import {
  Alert,
  Button,
  Checkbox,
  Descriptions,
  Form,
  Input,
  Modal,
  QRCode,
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
  AdminInvitationPatchInput,
  GamePlayer,
} from "./contracts";
import type { HomeLetterList } from "./home-letter-form";
import { NfcInvitationList, inviteStyles } from "./NfcInvitationList";
import {
  CUSTOM_INVITE_PATH,
  CUSTOM_INVITE_TEXT_FIELDS,
  CUSTOM_INVITE_THEMES,
  buildCustomInviteUrl,
  buildCloudInviteUrl,
  buildNfcEntryUrl,
  buildShortInviteUrl,
  normalizeCustomInviteText,
  resolveNfcInviteOrigin,
  utf8ByteLength,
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
  if (task.status !== "active" && task.status !== "assigned")
    return "任务状态未知";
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

function CustomInviteFields({
  fillNickname,
  short,
}: {
  fillNickname: () => void;
  short: boolean;
}) {
  return (
    <>
      <Field
        name="theme"
        label="视觉风格"
        initialValue="aurora"
        extra="自适应日/夜模式"
      >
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
          placeholder: short && name === "note"
            ? "写下想对受邀人说的话"
            : invitePlaceholders[name],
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
                  normalizeCustomInviteText(field, value, !short);
                },
              },
            ]}
          >
            {name === "note" ? (
              <Input.TextArea {...inputProps} rows={3} />
            ) : (
              <Input
                {...inputProps}
                suffix={name === "to" && (
                  <Button type="link" size="small" onClick={fillNickname}>
                    填入玩家昵称
                  </Button>
                )}
              />
            )}
          </Field>
        );
      })}
    </>
  );
}

function NfcResult({ link, shortTheme }: { link: string; shortTheme?: CustomInviteTheme }) {
  const [copyStatus, setCopyStatus] = useState("");
  const result = useRef<HTMLElement>(null);
  const { pathname, searchParams: params } = new URL(link);
  const theme = CUSTOM_INVITE_THEMES.find((id) => id === params.get("theme"));
  const isCustom = pathname === CUSTOM_INVITE_PATH;
  const isShort = isCustom && params.has("id");
  const hasPassword = params.has("initialPassword");
  const bytes = utf8ByteLength(link);
  // Above 331 bytes a level-M QR has at least 73 modules. Give dense codes
  // the drawer width and whole-pixel SVG sizing independently of card capacity.
  const denseQr = bytes > 331;
  const longLink = bytes > 480;
  const included = [
    isShort || params.has("code") ? "邀请短码" : isCustom && "视觉风格",
    ...CUSTOM_INVITE_TEXT_FIELDS.filter(({ name }) => params.has(name)).map(
      ({ label }) => label,
    ),
    params.has("account") && "玩家账号",
    hasPassword && "临时密码",
    params.has("assignmentId") && "目标场次",
    params.has("letterId") && "首页信",
  ].filter(Boolean);
  useEffect(() => {
    const svg = result.current?.querySelector<SVGSVGElement>(".ant-qrcode > svg");
    const modules = svg?.viewBox?.baseVal?.width;
    if (svg && modules) {
      // Give each QR module a whole number of device pixels, even in a narrow drawer.
      const step = modules / (window.devicePixelRatio || 1);
      svg.style.width = `max(min(100%, ${step}px), round(down, 100%, ${step}px))`;
    }
    result.current?.focus();
  }, [link]);
  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setCopyStatus("链接已复制。");
    } catch {
      setCopyStatus("浏览器未允许复制，请选中链接后手动复制。");
    }
  }
  return (
    <section
      className="admin-nfc-result"
      aria-label="制卡内容已生成"
      tabIndex={-1}
      ref={result}
    >
      <div>
        链接类型：{isShort
          ? `短链邀请函${shortTheme ? ` · ${inviteStyles[shortTheme].label}` : ""}`
          : theme ? `定制邀请函 · ${inviteStyles[theme].label}` : params.has("code") ? "云端短码直达 App" : "直达应用"}
      </div>
      <strong>
        包含：{included.length ? included.join("、") : "仅打开应用"}
        {included.length > 0 && !hasPassword && "（不含密码）"}
      </strong>
      <label htmlFor="nfc-entry-link">邀请链接</label>
      <Input.TextArea
        id="nfc-entry-link"
        readOnly
        value={link}
        rows={3}
        spellCheck={false}
      />
      <Space wrap>
        <Button onClick={copy}>复制链接</Button>
        {isCustom && !hasPassword && (
          <Button href={link} target="_blank" rel="noreferrer">
            新标签打开预览
          </Button>
        )}
        <span role="status">{copyStatus}</span>
      </Space>
      <span>
        链接占 {bytes} 个 UTF-8 字节。实际 NDEF
        容量以写卡工具读回结果为准。
      </span>
      {longLink && (
        <Alert
          type="info"
          showIcon
          message="链接较长，适合用二维码或微信分享。如需写卡，请核对 NTAG216 等大容量卡的可用空间。"
        />
      )}
      <QRCode
        value={link}
        type={denseQr ? "svg" : "canvas"}
        size={denseQr ? 512 : 224}
        style={denseQr ? { width: "100%", height: "auto" } : undefined}
        color="#000000"
        bgColor="#ffffff"
        aria-label="邀请链接二维码"
      />
    </section>
  );
}

type Fields = Omit<CustomInviteConfig, "account"> & {
  mode: "direct" | "custom" | "cloud";
  homeLetter?: string;
  inviteMode: "short" | "offline";
  includeAccount: boolean;
};

type InvitationSelection = {
  kind: "edit" | "use";
  item: AdminInvitationItem;
};
const invitationPath = "/admin/invitations";

export function NfcEntryDrawer({
  player,
  onClose,
}: {
  player: GamePlayer;
  onClose: () => void;
}) {
  const [form] = Form.useForm<Fields>();
  const mode = Form.useWatch("mode", form);
  const isCustom = mode === "custom";
  const cloud = mode === "cloud";
  const inviteMode = Form.useWatch("inviteMode", form) ?? "short";
  const isShort = cloud || (isCustom && inviteMode === "short");
  const includeAccount = Form.useWatch("includeAccount", form) ?? true;
  const canIncludePassword = isShort || includeAccount;
  const [result, setResult] = useState<{ link: string; shortTheme?: CustomInviteTheme }>();
  const [error, setError] = useState("");
  const [selection, setSelection] = useState<InvitationSelection>();
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const [saveMessage, setSaveMessage] = useState("");
  const [modal, modalHolder] = Modal.useModal();
  const pending = useRef(false);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const invitations = useAdminData<AdminInvitationList>(
    isShort ? `${invitationPath}?player=${encodeURIComponent(player.id)}` : "",
  );
  const list = invitations.data?.invitations ?? [];
  const missingRoute = unavailable || (
    invitations.error instanceof GameRequestError && invitations.error.status === 404
  );
  const ready = !!invitations.data && !invitations.loading && !invitations.error && !missingRoute;
  const usingSaved = isShort && selection?.kind === "use";
  const editing = isShort && selection?.kind === "edit" ? selection.item : undefined;
  const query = useAdminData<{ items: AdminAssignmentSummary[] }>(
    "/admin/assignments",
  );
  const tasks =
    query.loading || query.error
      ? []
      : (query.data?.items ?? []).filter((task) => task.player === player.id);

  const letters = useAdminData<HomeLetterList>("/admin/home-letters");
  // A saved binding may target a draft. Never carry it into a static URL.
  const letterField = isShort ? "homeLetter" : "letterId";
  const letterOptions = (letters.data?.items ?? []).map((letter) => {
    const outsideAudience = letter.audienceType === "selected" && !letter.recipientIds.includes(player.id);
    const eligibleStatus = letter.status === "published" || (isShort && letter.status === "draft");
    return {
      value: letter.id,
      label: `${letter.title} · ${statusLabels[letter.status]}${outsideAudience ? " · 玩家不在受众内" : ""}`,
      disabled: outsideAudience || !eligibleStatus,
    };
  });

  function clearResult() {
    setResult(undefined);
    setError("");
    setSaveMessage("");
  }
  function refresh() {
    clearResult();
    if (!isShort) form.resetFields(["assignmentId"]);
    void query.refresh();
  }
  function fillNickname() {
    clearResult();
    if (isShort) setDirty(true);
    form.setFieldValue("to", player.displayName);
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
    setDirty(false);
    form.setFieldValue("mode", "custom");
    form.setFieldValue("inviteMode", "offline");
    clearResult();
  }

  function loadDraft(item?: AdminInvitationItem) {
    setDirty(false);
    setSelection(item ? { kind: "edit", item } : undefined);
    form.setFieldsValue({
      theme: item?.theme ?? "aurora",
      to: item?.recipient ?? "",
      title: item?.title ?? "",
      note: item?.note ?? "",
      meta: item?.meta ?? "",
      cta: item?.cta ?? "",
      assignmentId: item?.assignment ?? "",
      homeLetter: item?.homeLetter ?? "",
    });
    form.setFields(
      CUSTOM_INVITE_TEXT_FIELDS.map(({ name }) => ({ name, errors: [] })),
    );
  }

  function setDraft(item?: AdminInvitationItem) {
    discardDraft(() => {
      clearResult();
      loadDraft(item);
    });
  }

  function shortResult(item: AdminInvitationItem, initialPassword = "") {
    if (item.player !== player.id)
      throw new Error("邀请函的关联玩家已变化，请刷新列表后重新选用。");
    const origin = resolveNfcInviteOrigin(import.meta.env.VITE_NFC_INVITE_ORIGIN);
    const link = (cloud ? buildCloudInviteUrl : buildShortInviteUrl)({ code: item.code, initialPassword }, origin);
    return { link, shortTheme: item.theme };
  }

  async function drawSaved(item: AdminInvitationItem, initialPassword?: string) {
    if (!ready || item.status !== "active") {
      setError("该邀请函当前不可制卡，请刷新邀请函列表。");
      return;
    }
    try {
      const password = initialPassword ?? (await form.validateFields(["initialPassword"])).initialPassword;
      if (
        !mounted.current ||
        pending.current ||
        form.getFieldValue("mode") !== mode ||
        (!cloud && form.getFieldValue("inviteMode") !== "short")
      ) return;
      setResult(shortResult(item, password));
      setSelection({ kind: "use", item });
      setDirty(false);
    } catch (cause) {
      if (cause instanceof Error) setError(cause.message);
    }
  }

  async function writeInvitation(
    payload: AdminInvitationPatchInput,
    id: string | undefined,
    onSaved: (saved: AdminInvitationItem) => void,
  ) {
    if (pending.current || !ready) return;
    pending.current = true;
    setBusy(true);
    clearResult();
    try {
      const saved = await gameRequest<AdminInvitationItem>(
        id ? `${invitationPath}/${encodeURIComponent(id)}` : invitationPath,
        payload,
        id ? "PATCH" : "POST",
      );
      if (!mounted.current) return;
      onSaved(saved);
      await invitations.refresh();
    } catch (cause) {
      if (!mounted.current) return;
      if (cause instanceof GameRequestError) {
        if (cause.status === 404 && cause.code !== "INVITATION_NOT_FOUND") {
          setUnavailable(true);
        } else if (cause.status === 404 || cause.status === 409) {
          setError("邀请函已变化。请刷新列表并核对最新内容，当前表单已保留。");
        } else if (cause.status === 403) {
          setError("当前管理员没有修改邀请函的权限。");
        } else {
          setError(cause.message);
        }
      } else {
        setError("邀请函操作结果未确认。请先刷新列表，再决定是否重新保存。");
      }
    } finally {
      pending.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  function toggleInvitation(item: AdminInvitationItem) {
    const status = item.status === "active" ? "disabled" : "active";
    void writeInvitation({ status }, item.id, (saved) => {
      if (selection?.item.id === saved.id) {
        if (selection.kind === "use" && status === "disabled") loadDraft(saved);
        else setSelection({ kind: selection.kind, item: saved });
      }
      setSaveMessage(status === "active" ? "邀请函已启用。" : "邀请函已停用。");
    });
  }

  function generate({
    mode, inviteMode, includeAccount, assignmentId = "", initialPassword = "",
    homeLetter = "", letterId = "", ...custom
  }: Fields) {
    clearResult();
    const short = mode === "cloud" || (mode === "custom" && inviteMode === "short");
    if (short && selection?.kind === "use") {
      const current = list.find(({ id }) => id === selection.item.id);
      if (current) void drawSaved(current, initialPassword);
      else setError("邀请函已变化，请从列表重新选用。");
      return;
    }
    if (
      assignmentId &&
      !(short && editing?.assignment === assignmentId) &&
      !tasks.some((task) => task.id === assignmentId && !unavailableReason(task))
    ) {
      setError("该任务当前不可用于制卡，请刷新并重新选择。");
      return;
    }
    try {
      const origin = resolveNfcInviteOrigin(
        import.meta.env.VITE_NFC_INVITE_ORIGIN,
      );
      if (short) {
        const payload: AdminInvitationPatchInput = { theme: custom.theme ?? "aurora" };
        const trimmedPassword = initialPassword.trim();
        for (const field of CUSTOM_INVITE_TEXT_FIELDS) {
          const raw = custom[field.name] ?? "";
          const value = normalizeCustomInviteText(field, raw, false);
          if (
            initialPassword &&
            (raw.includes(initialPassword) || (trimmedPassword && value.includes(trimmedPassword)))
          )
            throw new Error(`${field.label}不能包含临时密码。`);
          payload[field.name === "to" ? "recipient" : field.name] = value;
        }
        if (!editing) payload.player = player.id;
        if (letters.data?.supportsDelivery && (editing?.homeLetter ?? "") !== homeLetter) payload.homeLetter = homeLetter;
        if (!editing || editing.assignment !== assignmentId) payload.assignment = assignmentId;
        void writeInvitation(payload, editing?.id, (saved) => {
          if (saved.player !== player.id) {
            setSelection(undefined);
            setDirty(false);
            setError("邀请函已保存，关联玩家已变化。请在对应玩家下重新选用制卡。");
            return;
          }
          loadDraft(saved);
          setSaveMessage("邀请函已保存。");
          if (saved.status === "active") setResult(shortResult(saved, initialPassword));
        });
        return;
      }
      if (letterId && (!letters.data?.supportsDelivery || letters.loading || letters.error ||
        !letterOptions.some((option) => option.value === letterId && !option.disabled))) {
        throw new Error("该首页信当前不可用于制卡，请重新选择。");
      }
      const entry = {
        account: includeAccount ? player.account : "",
        initialPassword,
        assignmentId,
        letterId,
      };
      setResult({
        link: mode === "custom"
          ? buildCustomInviteUrl({ ...custom, ...entry }, origin)
          : buildNfcEntryUrl(entry, origin),
      });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "邀请内容生成失败。");
    }
  }

  const primaryLabel = !isShort || usingSaved
    ? "生成链接"
    : editing?.status === "disabled" ? "保存邀请函" : "保存并生成链接";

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
          <Button disabled={busy} onClick={() => discardDraft(onClose)}>关闭</Button>
          <Button
            type="primary"
            disabled={isShort && !ready}
            loading={busy}
            onClick={() => form.submit()}
          >
            {primaryLabel}
          </Button>
        </Space>
      }
    >
      {modalHolder}
      <Descriptions
        column={1}
        size="small"
        items={[
          { key: "account", label: "登录账号", children: player.account },
          { key: "name", label: "昵称", children: player.displayName },
        ]}
      />
      <Form
        className="admin-extra-form"
        name="nfc-entry"
        layout="vertical"
        form={form}
        component="div"
        preserve={false}
        clearOnDestroy
        disabled={busy}
        scrollToFirstError={{ focus: true }}
        onValuesChange={(changed: Partial<Fields>) => {
          clearResult();
          if (changed.includeAccount === false)
            form.resetFields(["initialPassword"]);
          if (isShort && changed.mode === "direct") {
            if (dirty) form.setFieldValue("mode", mode);
            discardDraft(() => {
              form.setFieldValue("mode", "direct");
              setSelection(undefined);
              setDirty(false);
            });
          } else if (isShort && changed.inviteMode === "offline") {
            if (dirty) form.setFieldValue("inviteMode", "short");
            discardDraft(selectOffline);
          } else if (changed.mode === "direct" || changed.inviteMode === "offline") {
            setSelection(undefined);
            setDirty(false);
          } else if (
            isShort && (
              changed.theme !== undefined ||
              changed.assignmentId !== undefined ||
              changed.homeLetter !== undefined ||
              CUSTOM_INVITE_TEXT_FIELDS.some(({ name }) => changed[name] !== undefined)
            )
          ) {
            setDirty(true);
          }
        }}
        onFinish={generate}
      >
        <Field
          name="mode"
          label="入口形态"
          initialValue="direct"
          extra={
            cloud ? "碰卡后由 App 读取最新绑定，换信或改场次无需重写卡片。" : isCustom
              ? "先在浏览器查看邀请函，再点页内按钮打开或安装 App（/invite）。"
              : "碰卡后由系统直接打开 App（/nfc/invite）。"
          }
        >
          <Radio.Group name="nfc-mode" aria-label="入口形态">
            <Radio value="cloud">云端短码直达 App（推荐）</Radio>
            <Radio value="direct">直达应用</Radio>
            <Radio value="custom">定制邀请函网页</Radio>
          </Radio.Group>
        </Field>
        {isCustom && (
          <Field name="inviteMode" label="邀请函链接" initialValue="short">
            <Radio.Group className="admin-nfc-options" name="nfc-invite-mode" aria-label="邀请函链接">
              <Radio value="short">
                短链邀请函（推荐）
                <small>约 48 字节起，适配 NTAG215，发卡后可修改文案</small>
              </Radio>
              <Radio value="offline">纯参数离线链接（不落库）</Radio>
            </Radio.Group>
          </Field>
        )}
        {isShort && (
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
            onNew={() => setDraft()}
            onSelect={(item) => discardDraft(() => {
              clearResult();
              void drawSaved(item);
            })}
            onEdit={setDraft}
            onToggle={toggleInvitation}
          />
        )}
        {isShort && !usingSaved && !missingRoute && (
          <Alert
            type="info"
            showIcon
            message={editing ? `正在编辑 ${editing.code}` : "新建短链邀请函"}
            description="此短链关联当前玩家。保存文案或停用邀请函会影响已发出的卡片。"
          />
        )}
        {(isCustom || cloud) && !usingSaved && (
          <CustomInviteFields fillNickname={fillNickname} short={isShort} />
        )}
        {!usingSaved && (letters.loading || letters.error || letters.data?.supportsDelivery) && (
          <Field
            key={letterField}
            name={letterField}
            initialValue=""
            label="唤起首页信 / 沉浸信（可选）"
            extra={
              letters.loading ? <span role="status">正在加载首页信…</span> : letters.error ? (
                <Space wrap>
                  首页信加载失败。
                  <Button size="small" onClick={() => void letters.refresh()}>重试加载首页信</Button>
                </Space>
              ) : !letterOptions.some((option) => !option.disabled)
                ? "暂无可选的首页信，请在「首页信」中检查发布状态和受众。"
                : isShort
                  ? "仅已发布的信件会生效，未开放或已读完时直接进入关联场次。"
                  : "仅可选择已发布的信件。信件 ID 会写入链接，换信需重新写卡。"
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
          <Field name="includeAccount" initialValue={true} valuePropName="checked">
            <Checkbox>写入玩家账号</Checkbox>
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
              <Field name="assignmentId" initialValue="">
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
                <Alert
                  type="info"
                  showIcon
                  message="此玩家还没有派发记录。可继续生成不指定场次的卡片。"
                />
              )
            )}
          </>
        )}
        <Field
          name="initialPassword"
          initialValue=""
          label="临时密码（可选）"
          extra={
            isShort
              ? "请使用该玩家已设置的临时密码。填写后仅在本地拼接到制卡链接，可留空。"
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
            disabled={!canIncludePassword}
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
      {result && <NfcResult key={result.link} {...result} />}
    </EditorDrawer>
  );
}
