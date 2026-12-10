import type { ApiDocMeta } from "./parser";

/** 接口文档分类元数据单一来源，供前端目录与自动化测试共用。 */
export const apiDocMetas: ApiDocMeta[] = [
  {
    id: "overview-and-auth",
    title: "总览、认证与公共协议",
    shortTitle: "总览与公共协议",
    summary:
      "根地址、Token 鉴权、统一错误码、幂等命令、原生登录、公开邀请函与首次超管激活。",
    audience: "common",
    sourcePath: "docs/api/01-overview-and-auth.md",
  },
  {
    id: "player-account-and-home",
    title: "玩家账号、首页与来信归档",
    shortTitle: "账号、首页与归档",
    summary:
      "玩家资料与改密、首页聚合与首页信回执、奖品、通知已读以及星海信笺与场次线索归档。",
    audience: "player",
    sourcePath: "docs/api/02-player-account-and-home.md",
  },
  {
    id: "player-gameplay",
    title: "玩家场次、答题与 H5 小游戏",
    shortTitle: "场次、答题与小游戏",
    summary:
      "场次列表与详情、首次入场、H5 小游戏签票开局、答题结算与已解锁叙事正文读取。",
    audience: "player",
    sourcePath: "docs/api/03-player-gameplay.md",
  },
  {
    id: "push-and-progress-watch",
    title: "鸿蒙推送、订阅与进度观察",
    shortTitle: "鸿蒙推送与进度订阅",
    summary:
      "设备注册解绑、账号级旅途订阅、跨账号进度观察，以及管理端推送白名单与进度授权。",
    audience: "common",
    sourcePath: "docs/api/04-push-and-progress-watch.md",
  },
  {
    id: "admin-accounts-and-audit",
    title: "后台账号、权限与审计",
    shortTitle: "后台账号与审计",
    summary:
      "管理员自助资料与改密、超管账号角色管理、全量运营目录与能力位、只读审计日志。",
    audience: "admin",
    sourcePath: "docs/api/05-admin-accounts-and-audit.md",
  },
  {
    id: "admin-content-and-minigames",
    title: "题库、场次、叙事与小游戏库",
    shortTitle: "题库、场次与小游戏库",
    summary:
      "题库与通用线索、场次编排与线上展示微调、信件与祝福、H5 小游戏版本台账管理。",
    audience: "admin",
    sourcePath: "docs/api/06-admin-content-and-minigames.md",
  },
  {
    id: "admin-operations-and-rewards",
    title: "玩家运营、场次下发与奖品投放",
    shortTitle: "运营、下发与投放",
    summary:
      "玩家与等级维护、场次下发与现场控制、奖品定义与核销、通知、首页信与短链邀请函。",
    audience: "admin",
    sourcePath: "docs/api/07-admin-operations-and-rewards.md",
  },
  {
    id: "admin-extra-config-and-titles",
    title: "专属头衔与通用扩展配置",
    shortTitle: "头衔与扩展配置",
    summary:
      "玩家专属等级头衔、JSON 扩展字段定义、配置分页查询、影响预览、下发撤销与生效排查。",
    audience: "admin",
    sourcePath: "docs/api/08-admin-extra-config-and-titles.md",
  },
];
