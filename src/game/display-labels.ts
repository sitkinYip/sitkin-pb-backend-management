import type { AdminQuestion, GameMinigameJudgeMode, GameMinigameOrientation, GameQuestion } from "./contracts";

export const questionKindLabels: Record<GameQuestion["kind"], string> = {
  text: "填空",
  choice: "单选",
  minigame: "H5 小游戏",
};

export const minigameJudgeLabels: Record<GameMinigameJudgeMode, string> = {
  result: "游戏结果（L1）",
  score: "分数达标（L1）",
  answer: "机关答案（L2）",
};

export const minigameOrientationLabels: Record<GameMinigameOrientation, string> = {
  any: "自适应",
  portrait: "竖屏优先",
  landscape: "横屏优先",
};

export const minigameRejectionLabels: Record<string, string> = {
  MIN_DURATION_NOT_MET: "未达到最短游玩时长",
  LOCKED: "关卡已锁定",
  COOLING_DOWN: "关卡仍在冷却",
  INVALID_INPUT: "机关答案不能为空",
  INVALID_ATTEMPT: "挑战票据已失效",
};

export const minigameOutcomeLabels = { passed: "游戏报告通过", failed: "游戏报告失败" };

export function questionJudgeLabel(question: Pick<AdminQuestion, "kind" | "fuzzyMatch" | "minigame">) {
  const answerLabel = question.fuzzyMatch ? "包含全部关键词" : "精确匹配";
  if (question.kind === "choice") return "精确匹配";
  if (question.kind === "text") return answerLabel;

  const config = question.minigame;
  if (!config) return "未配置";
  const mode = minigameJudgeLabels[config.judgeMode];
  if (config.judgeMode === "answer") return `${mode} · ${answerLabel}`;
  if (config.judgeMode === "score" && config.minScore !== null) return `${mode} · ≥ ${config.minScore}`;
  return mode;
}

export const auditActionLabels: Record<string, string> = {
  create_admin_account: "创建后台账号",
  change_admin_role: "调整后台权限",
  update_admin_profile: "修改管理员资料",
  change_admin_password: "修改管理员密码",
  save_player_title: "保存专属头衔",
  revoke_player_title: "撤销专属头衔",
  save_extra_definition: "保存扩展字段定义",
  dispatch_extra_config: "下发扩展配置",
  revoke_extra_config: "撤销扩展配置",
  create_player: "创建玩家",
  create_invitation: "创建短链邀请函",
  update_invitation: "修改短链邀请函",
  delete_invitation: "删除短链邀请函",
  reset_password: "重置密码",
  adjust_xp: "调整经验",
  enable: "启用玩家",
  disable: "停用玩家",
  save_question: "保存题目",
  save_question_clues: "保存题目通用线索",
  save_session: "保存场次",
  update_session_live_settings: "更新已发布场次展示",
  save_narrative: "保存剧情",
  save_reward: "保存奖品",
  save_rank: "调整等级",
  publish: "发布内容",
  archive: "归档内容",
  delete_narrative: "移出信件 / 祝福（保留历史）",
  archive_question: "移出题库",
  close_session: "永久下线场次",
  assign: "下发场次",
  cancel: "撤回任务",
  extend: "调整截止时间",
  clear_penalty: "解除惩罚",
  complete_level: "人工通过",
  unlock_clue: "解锁线索",
  redeem: "核销奖品",
  undo_redeem: "撤销核销",
  void: "作废奖品",
  claim_details: "更新领取信息",
  manual_grant: "人工发奖",
  send_notification: "发送通知",
  withdraw_notification: "撤回通知",
  update_push_settings: "更新鸿蒙推送范围",
};
export const entityLabels: Record<string, string> = {
  game_admins: "后台账号",
  game_player_level_titles: "用户专属头衔",
  game_extra_definitions: "扩展字段定义",
  game_extra_configs: "扩展配置",
  game_players: "玩家",
  game_invitations: "短链邀请函",
  game_questions: "题目",
  game_question_clues: "题目通用线索",
  game_sessions: "场次",
  game_clues: "场次线索",
  game_assignments: "下发任务",
  game_reward_definitions: "奖品定义",
  game_rewards: "玩家奖品",
  game_narratives: "剧情内容",
  game_level_definitions: "等级",
  game_notifications: "通知",
  game_push_settings: "鸿蒙推送设置",
};
