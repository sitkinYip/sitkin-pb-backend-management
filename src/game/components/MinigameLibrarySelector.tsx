import { useState } from "react";
import { Alert, Button, Select, Typography, type FormInstance } from "antd";
import type { AdminMinigameEntry, AdminMinigameRelease } from "../contracts";
import { libraryDefaultSettings, recommendedRelease, releasesByPublishTime } from "../minigame-library";
import { parseMinigameEntryUrl } from "../minigame-form";
import { displayTime, Field } from "../ui";

type SelectionMessage = { entryUrl: string; text: string };

export function MinigameLibrarySelector({ games, entryUrl, form, readOnly, takeAutomaticDefaults }: {
  games: AdminMinigameEntry[];
  entryUrl: string;
  form: FormInstance;
  readOnly: boolean;
  takeAutomaticDefaults: () => boolean;
}) {
  const [pendingGame, setPendingGame] = useState<{ id: string; forEntry: string }>();
  const [message, setMessage] = useState<SelectionMessage>();
  const entry = parseMinigameEntryUrl(entryUrl);
  const game = (pendingGame?.forEntry === entryUrl ? games.find(({ id }) => id === pendingGame.id) : undefined)
    ?? games.find(({ slug }) => slug === entry?.slug);
  const releases = game ? releasesByPublishTime(game) : [];
  const release = releases.find((item) => item.entryUrl === entryUrl);
  const recommended = game && recommendedRelease(game);
  const canUpgrade = release && recommended && release.id !== recommended.id;

  function selectRelease(next: AdminMinigameRelease, selectedGame: AdminMinigameEntry, allowDefaults = true) {
    const autoApply = allowDefaults && takeAutomaticDefaults();
    form.setFieldsValue({ minigame: {
      ...(autoApply ? libraryDefaultSettings(selectedGame) : {}),
      entryUrl: next.entryUrl,
    } });
    setPendingGame(undefined);
    setMessage({ entryUrl: next.entryUrl, text: autoApply
      ? `已填入「${selectedGame.name}」的默认配置，可继续调整。`
      : "已切换小游戏入口，题目的配置参数已保留。" });
  }

  function selectGame(id: string) {
    const next = games.find((item) => item.id === id);
    if (!next) return;
    const initial = recommendedRelease(next) ?? releasesByPublishTime(next).find(({ status }) => status === "active");
    if (initial) selectRelease(initial, next);
    else {
      setPendingGame({ id, forEntry: entryUrl });
      setMessage(undefined);
    }
  }

  return (
    <section className="admin-minigame-library-selector" aria-labelledby="question-minigame-library-title">
      <Typography.Title id="question-minigame-library-title" level={5}>从小游戏库选择</Typography.Title>
      <div className="admin-field-grid admin-minigame-fields">
        <Field label="选择小游戏" htmlFor="question-library-game">
          <Select
            id="question-library-game"
            value={game?.id}
            disabled={readOnly}
            showSearch
            options={games.map((item) => ({
              value: item.id,
              label: `${item.name} (${item.slug})${item.status === "archived" ? " · 已归档" : ""}`,
            }))}
            onChange={selectGame}
          />
        </Field>
        <Field label="选择版本" htmlFor="question-library-version">
          <Select
            id="question-library-version"
            value={release?.id}
            disabled={readOnly || !releases.length}
            showSearch
            options={releases.map((item) => ({
              value: item.id,
              label: [item.versionHash, item.id === recommended?.id ? "推荐" : "", item.status === "deprecated" ? "已废弃" : "",
                displayTime(item.publishedAt), item.releaseNotes].filter(Boolean).join(" · "),
            }))}
            onChange={(id) => {
              const next = releases.find((item) => item.id === id);
              if (game && next) selectRelease(next, game);
            }}
          />
        </Field>
      </div>
      {game && !release && !recommended && !releases.some(({ status }) => status === "active") && (
        <Typography.Text type="secondary">
          {releases.length ? "该游戏暂无启用版本，可手动选择已废弃的版本。" : "该游戏暂无已登记版本，可手动填写入口 URL。"}
        </Typography.Text>
      )}
      {release?.status === "deprecated" && <Alert type="warning" showIcon message="当前题目入口对应已废弃版本。" />}
      {canUpgrade && (
        <Alert
          type="info"
          showIcon
          message={<>该游戏已有推荐新版 <code>{recommended.versionHash}</code></>}
          description={!readOnly && (
            <Button onClick={() => selectRelease(recommended, game, false)}>切换到推荐版</Button>
          )}
        />
      )}
      {game && release && !readOnly && (
        <div className="admin-minigame-library-template-actions">
          <Button onClick={() => {
            takeAutomaticDefaults();
            form.setFieldsValue({ minigame: libraryDefaultSettings(game) });
            setMessage({ entryUrl, text: `已套用「${game.name}」的默认配置，可继续调整。` });
          }}>套用该游戏默认配置</Button>
          <Typography.Text type="secondary">套用后会替换当前判题、显示和游戏参数。</Typography.Text>
        </div>
      )}
      {message?.entryUrl === entryUrl && <Typography.Text role="status" type="secondary">{message.text}</Typography.Text>}
    </section>
  );
}
