// Generated from sitkin-pb-backend-management/backend/contracts/game.ts.
export type ExtraJson =
  string | number | boolean | ExtraJson[] | { [key: string]: ExtraJson };
export interface GameExtra {
  extra?: Record<string, ExtraJson>;
  extraDisplay?: { key: string; label: string; text: string }[];
}
export interface GameRank {
  id: string;
  order: number;
  name: string;
  defaultName?: string;
  customTitle?: string | null;
  minTotalXp: number;
  visualConfig: unknown;
}
export interface GamePlayer extends GameExtra {
  id: string;
  account: string;
  displayName: string;
  avatar: string;
  mustChangePassword: boolean;
  totalXp: number;
  level: GameRank;
  nextLevel: GameRank | null;
}
export interface GamePresentation {
  backgroundMode?: "inherit" | "custom" | "none";
  hideTitle?: boolean;
  bgmMode?: "inherit" | "custom" | "silent";
  bgmUrl?: string;
  backgroundUrl?: string;
  completionStyle?: "normal" | "finale";
}
export interface GameLivePresentation {
  backgroundMode?: "inherit" | "custom" | "none";
  hideTitle?: boolean;
  bgmMode?: "inherit" | "custom" | "silent";
  bgmUrl?: string;
  backgroundUrl?: string;
}
export interface GameContentBlock {
  text: string;
  hint: string;
  imageUrl: string;
  imageUrls: string[];
  videoUrl: string;
}
export interface GameOption {
  key: string;
  text: string;
  imageUrl: string;
  videoUrl: string;
}
export type GameMinigameJudgeMode = "result" | "score" | "answer";
export type GameMinigameBgmPolicy = "pause_host" | "keep_host";
export type GameMinigameOrientation = "any" | "portrait" | "landscape";
export interface GameMinigameConfig {
  entryUrl: string;
  slug: string;
  versionHash: string;
  judgeMode: GameMinigameJudgeMode;
  minScore: number | null;
  bgmPolicy: GameMinigameBgmPolicy;
  orientation: GameMinigameOrientation;
  allowReplay: boolean;
  actionLabel: string;
  gameConfig: Record<string, unknown>;
}
export interface AdminMinigameConfig extends GameMinigameConfig {
  minDurationMs: number;
}
export interface GameMinigameSubmissionMeta {
  outcome: "passed" | "failed";
  score: number | null;
  summary: string;
  durationMs: number | null;
  stats: Record<string, string | number> | null;
}
export type GameMinigameStartResult = {
  startedAt: string;
  serverTime: string;
} & (
  | { mode: "play"; attemptToken: string; expiresAt: string }
  | { mode: "replay"; attemptToken: null; expiresAt: null }
);
/** 答题请求中的 minigame 字段。 */
export interface GameMinigameSubmitInput {
  attemptToken: string;
  outcome: GameMinigameSubmissionMeta["outcome"];
  score?: number;
  answer?: string;
  summary?: string;
  durationMs?: number;
  stats?: Record<string, string | number>;
}
export interface GameQuestion {
  id: string;
  kind: "text" | "choice" | "minigame";
  title: string;
  placeholder: string;
  content: GameContentBlock[];
  options: GameOption[];
  minigame?: GameMinigameConfig | null;
}
export interface GameAssignmentSummary {
  id: string;
  player: string;
  session: string;
  status: "assigned" | "active" | "completed" | "cancelled";
  order: number;
  startsAt: string;
  endsAt: string;
  startedAt: string;
  completedAt: string;
  previousAssignment: string;
  title: string;
  description: string;
  minLevel: number;
  maxLevel: number | null;
  completedLevels: number;
  totalLevels: number;
}
export interface GameLevel extends GameExtra {
  id: string;
  position: number;
  xp: number;
  autoNext: boolean;
  completedAt: string;
  wrongCount: number;
  cooldownUntil: string;
  locked: boolean;
  presentationOverride: GamePresentation;
  question: GameQuestion | null;
  lastAnswer: string;
  hasPenalty?: boolean;
  lastSubmissionMeta?: GameMinigameSubmissionMeta | null;
}
export interface GameClueContent {
  title: string;
  text: string;
  url: string;
  imageUrls: string[];
  buttonText: string;
  description?: string;
  tips?: string;
}
export interface GameClue {
  trigger:
    | "start"
    | "level_completed"
    | "session_completed"
    | "manual"
    | "question_completed";
  id: string;
  source: "session" | "question";
  definitionId: string;
  question: string;
  sessionLevel: string;
  kind: "text" | "image" | "video" | "link" | "letter" | "bless";
  position: number;
  narrative: string;
  autoPlay: boolean;
  content: GameClueContent;
  unlockedAt: string;
}
export interface GameClueEffect {
  type: "clue";
  clueId: string;
  autoPlay?: boolean;
}
export type GameCompletionTarget =
  { kind: "narrative"; id: string } | { kind: "link"; url: string };
export interface GameAssignment extends GameAssignmentSummary, GameExtra {
  presentation: GamePresentation;
  completionTarget: GameCompletionTarget | null;
  currentIndex: number;
  clues: GameClue[];
  levels: GameLevel[];
  serverTime: string;
  transitionEffects?: GameClueEffect[];
}
export interface GameAnswerResult {
  result: "correct" | "incorrect" | "already_completed";
  xpDelta: number;
  rewardIds: string[];
  effects?: GameClueEffect[];
  assignment: GameAssignment;
  player: GamePlayer;
  nextAttemptToken?: string | null;
  rejectedReason?: string;
}
/** A calendar day never undergoes timezone conversion. Omission retains the original timestamp. */
export type DateDisplayPolicy =
  { mode: "actual" } | { mode: "custom"; date: string } | { mode: "hidden" };
export interface AdminDateSettings {
  override: DateDisplayPolicy | null;
  inherited: DateDisplayPolicy;
  revision: number;
}
export interface AdminDateAction {
  action: "date_display";
  dateDisplay: DateDisplayPolicy | null;
  expectedRevision: number;
  reason: string;
  requestId: string;
}
export interface AdminGrant extends GameReward {
  dateSettings?: AdminDateSettings;
}
export interface GameReward {
  dateDisplay?: DateDisplayPolicy;
  id: string;
  player: string;
  assignment: string;
  quantity: number;
  status: "available" | "redeemed" | "voided";
  claimDetails: string;
  redeemedAt: string;
  created: string;
  snapshot: {
    id: string;
    name: string;
    image: string;
    description: string;
    claimMethod: "staff" | "location" | "locker";
    publicInstructions: string;
  };
}
export interface GameNotification {
  id: string;
  title: string;
  content: string;
  popupTitle: string;
  buttonText: string;
  sentAt: string;
  readAt: string;
  assignmentId: string;
}
export type HomeLetterTemplate =
  "welcome" | "invitation" | "announcement" | "immersive";
export type HomeLetterThemeMode = "auto" | "dark" | "light";
export type HomeLetterHeroType = "none" | "image" | "video" | "lottie";
export type HomeLetterAudienceType = "all" | "selected";
export type HomeLetterFrequencyType =
  "once" | "daily" | "every_launch" | "max_count";
export type HomeLetterStatus = "draft" | "published" | "archived";

export interface GameHomeLetter {
  id: string;
  deliveryScope?: "lobby" | "global";
  triggerMode?: "auto" | "direct";
  bgmUrl?: string;
  bgmLoop?: boolean;
  heroMuted?: boolean;
  template: HomeLetterTemplate;
  /** Only immersive letters can hide the visible title. Missing means false. */
  hideTitle?: boolean;
  themeMode: HomeLetterThemeMode;
  badgeText: string;
  title: string;
  subtitle: string;
  heroType: HomeLetterHeroType;
  heroUrl: string;
  heroPosterUrl: string;
  heroLoop: boolean;
  content: string;
  buttonText: string;
  actionUrl: string;
  dismissible: boolean;
}
export interface HomeLetterAckResult {
  id: string;
  letterId: string;
  viewCount: number;
  lastViewedAt: string;
  lastAction: "cta" | "dismiss";
  lastRequestId: string;
}
export interface GameHome {
  assignments: { items: GameAssignmentSummary[] };
  rewards: { items: GameReward[] };
  notifications: { items: GameNotification[] };
  homeLetters?: { items: GameHomeLetter[] };
}
export type MailboxArchiveCategory = "star_letters" | "session_clues";
export interface StarLetterArchiveItem {
  dateDisplay?: DateDisplayPolicy;
  id: string;
  assignmentId: string;
  contentId: string;
  title: string;
  description: string;
  sessionTitle: string;
  sentAt: string;
  origin: "grant" | "finale";
}
export interface SessionClueArchiveItem {
  dateDisplay?: DateDisplayPolicy;
  id: string;
  assignmentId: string;
  clueId: string;
  sessionTitle: string;
  title: string;
  unlockedAt: string;
}
export type MailboxArchivePage =
  | {
      category: "star_letters";
      items: StarLetterArchiveItem[];
      nextCursor: string | null;
    }
  | {
      category: "session_clues";
      items: SessionClueArchiveItem[];
      nextCursor: string | null;
    };
export interface SessionClueArchiveDetail {
  item: SessionClueArchiveItem;
  clue: GameClue;
}
export const GAME_NOTIFICATION_READ_BATCH_LIMIT = 200;
export interface GameNotificationReadAllInput {
  ids: string[];
}
export interface GameNotificationReadAllResult {
  items: { id: string; readAt: string }[];
}
/** Per-assignment subscription; notification permission alone is not consent. */
export interface GamePushSubscription {
  assignmentId: string;
  subscribed: boolean;
  pushEnabled: boolean;
  revision: number;
}
export interface GamePushSubscriptionInput {
  requestId: string;
  subscribed: boolean;
  pushEnabled: boolean;
  expectedRevision: number;
}
export interface GamePushSubscriptionList {
  items: (GamePushSubscription & { title: string })[];
  subscriptionApproved: boolean;
}
/** One explicit account subscription for personally assigned adventures, story letters and level updates.
 * Includes directed journey letters without a session; excludes generic important, security and promotional notices.
 */
export interface GamePushJourneySubscription {
  scope: "personal_journey_v1";
  subscribed: boolean;
  pushEnabled: boolean;
  revision: number;
  subscriptionApproved: boolean;
}
export interface GamePushJourneySubscriptionInput {
  requestId: string;
  scope: "personal_journey_v1";
  subscribed: boolean;
  pushEnabled: boolean;
  expectedRevision: number;
}
export type AdminNotificationMessagePurpose =
  "journey" | "personal_journey" | "announcement";
export interface GamePenalty {
  type: "lock" | "cooldown";
  seconds?: number;
}
export interface AdminQuestion extends GameQuestion {
  minigame?: AdminMinigameConfig | null;
  seriesKey: string;
  revision: number;
  status: "draft" | "published" | "archived";
  acceptedAnswers: string[];
  fuzzyMatch: boolean;
  groupName: string;
  commonClueCount: number;
  usage?: AdminQuestionUsage;
}
export interface AdminMinigameReference {
  questionId: string;
  title: string;
  status: AdminQuestion["status"];
  revision: number;
}
export interface AdminMinigameRelease {
  id: string;
  minigame: string;
  slug: string;
  versionHash: string;
  entryUrl: string;
  manifestUrl: string;
  protocolVersion: number;
  fileCount: number;
  totalBytes: number;
  publishedAt: string;
  releaseNotes: string;
  status: "active" | "deprecated";
  createdBy: string;
  created: string;
  updated: string;
  isLatest: boolean;
  references: AdminMinigameReference[];
  referenceCount: number;
  onlineReferenceCount: number;
}
interface MinigameLibraryDefaults {
  defaultJudgeMode: GameMinigameJudgeMode;
  defaultMinScore: number | null;
  defaultMinDurationMs: number;
  defaultBgmPolicy: GameMinigameBgmPolicy;
  defaultOrientation: GameMinigameOrientation;
  defaultAllowReplay: boolean;
  defaultActionLabel: string;
  defaultGameConfig: Record<string, unknown>;
}
export interface AdminMinigameEntry extends MinigameLibraryDefaults {
  id: string;
  slug: string;
  name: string;
  description: string;
  status: "active" | "archived";
  latestVersionHash: string;
  createdBy: string;
  created: string;
  updated: string;
  referenceCount: number;
  onlineReferenceCount: number;
  releases: AdminMinigameRelease[];
}
export interface AdminMinigameLibrary {
  items: AdminMinigameEntry[];
}
export interface AdminMinigameReleaseRegisterInput {
  requestId: string;
  entryUrl: string;
  name?: string;
  description?: string;
  releaseNotes?: string;
  protocolVersion?: number;
  fileCount?: number;
  totalBytes?: number;
  publishedAt?: string | null;
  setAsLatest?: boolean;
  defaults?: Partial<MinigameLibraryDefaults>;
}
export interface AdminMinigameUpdateInput extends Partial<MinigameLibraryDefaults> {
  requestId: string;
  name?: string;
  description?: string;
  status?: AdminMinigameEntry["status"];
  latestVersionHash?: string;
}
export interface AdminMinigameReleaseUpdateInput {
  requestId: string;
  releaseNotes?: string;
  status?: AdminMinigameRelease["status"];
  setAsLatest?: boolean;
}
export interface AdminMinigameReleaseUpdateResult {
  minigame: AdminMinigameEntry;
  release: AdminMinigameRelease;
}
export interface AdminMinigameReleaseRegisterResult extends AdminMinigameReleaseUpdateResult {
  existed: boolean;
}
export interface AdminMinigameReleaseDeleteResult {
  id: string;
  minigame: AdminMinigameEntry;
}
export interface AdminQuestionClue {
  id: string;
  question: string;
  position: number;
  kind: "text" | "image" | "video" | "link";
  content: GameClueContent;
  autoPlay: boolean;
  status: "active" | "archived";
  updated: string;
}
export interface AdminQuestionClueInput {
  id?: string;
  position?: number;
  kind: AdminQuestionClue["kind"];
  content: GameClueContent;
  autoPlay?: boolean;
}
export interface AdminQuestionClueSet {
  items: AdminQuestionClue[];
  version: string;
}
export interface AdminQuestionClueSaveInput {
  requestId: string;
  reason: string;
  expectedVersion: string;
  clues: AdminQuestionClueInput[];
}
export interface AdminSessionReference {
  id: string;
  title: string;
  revision: number;
  status: "draft" | "published" | "archived";
}
export interface AdminQuestionUsage {
  online: AdminSessionReference[];
  drafts: AdminSessionReference[];
  historyCount: number;
  canEdit: boolean;
  canDelete: boolean;
}
export interface AdminAssignmentSummary extends GameAssignmentSummary {
  dateSettings?: AdminDateSettings;
  sessionStatus: "draft" | "published" | "archived";
}
export interface AdminAssignment extends GameAssignment {
  sessionStatus: "draft" | "published" | "archived";
}
export type InvitationTheme = "aurora" | "letter" | "frost";
export type InvitationStatus = "active" | "disabled";
export type InvitationField =
  | "account"
  | "assignmentId"
  | "letterId"
  | "theme"
  | "to"
  | "title"
  | "note"
  | "meta"
  | "cta";
export type InvitationSource = "cloud" | "link" | "off";
export type InvitationSources = Record<InvitationField, InvitationSource>;
export interface InvitationConfiguration {
  fieldSources: InvitationSources;
  revision: number;
  loginRevision: number;
}
export interface PublicInvitationView extends InvitationConfiguration {
  code: string;
  theme: InvitationTheme;
  to: string;
  title: string;
  note: string;
  meta: string;
  cta: string;
  account: string;
  assignmentId: string;
  letterId: string;
}
export interface AdminInvitationInput {
  requestId: string;
  name?: string;
  fieldSources?: Partial<InvitationSources>;
  theme: InvitationTheme;
  status?: InvitationStatus;
  recipient?: string;
  to?: string;
  title?: string;
  note?: string;
  meta?: string;
  cta?: string;
  player?: string;
  assignment?: string;
  homeLetter?: string;
}
export type AdminInvitationPatchInput = Partial<AdminInvitationInput> & {
  requestId: string;
  expectedVersion: number;
  revokeLogin?: boolean;
};
export interface AdminInvitationItem extends InvitationConfiguration {
  name: string;
  fixedAccount: string;
  issues: string[];
  id: string;
  code: string;
  status: InvitationStatus;
  theme: InvitationTheme;
  recipient: string;
  title: string;
  note: string;
  meta: string;
  cta: string;
  player: string;
  assignment: string;
  homeLetter: string;
  homeLetterTitle: string;
  playerAccount: string;
  playerNickname: string;
  sessionTitle: string;
  createdBy: string;
  created: string;
  updated: string;
}
export interface AdminInvitationList {
  page: number;
  perPage: number;
  total: number;
  invitations: AdminInvitationItem[];
}
export interface AdminSessionLevel {
  id?: string;
  question: string;
  position?: number;
  xp: number;
  autoNext?: boolean;
  penaltyPolicy?: GamePenalty[];
  presentationOverride?: GamePresentation;
}
export interface AdminClue {
  id?: string;
  position?: number;
  sessionLevel?: string;
  levelIndex?: number;
  trigger: "start" | "level_completed" | "session_completed" | "manual";
  kind: GameClue["kind"];
  content: GameClueContent;
  narrative?: string;
  autoPlay?: boolean;
}
export interface AdminRewardRule {
  id?: string;
  sessionLevel?: string;
  levelIndex?: number;
  trigger: "level_completed" | "session_completed";
  reward: string;
  quantity: number;
}
export interface AdminSession {
  dateDisplay?: DateDisplayPolicy;
  id: string;
  seriesKey: string;
  revision: number;
  status: "draft" | "published" | "archived";
  title: string;
  description: string;
  minLevel: string;
  maxLevel: string;
  presentation: GamePresentation;
  completionTarget: GameCompletionTarget | null;
  levels: AdminSessionLevel[];
  clues: AdminClue[];
  rewardRules: AdminRewardRule[];
  liveSettingsVersion: string;
  assignmentCounts?: {
    total: number;
    assigned: number;
    active: number;
    completed: number;
    cancelled: number;
  };
}
export interface AdminSessionLiveSettingsInput {
  dateDisplay?: DateDisplayPolicy;
  requestId: string;
  reason: string;
  expectedVersion: string;
  title?: string;
  description?: string;
  presentation?: GameLivePresentation;
  levels?: { id: string; presentationOverride: GameLivePresentation }[];
  clues?: {
    id: string;
    position: number;
    content: GameClueContent;
    autoPlay: boolean;
  }[];
}
export interface AdminSessionLiveSettingsResult {
  id: string;
  version: string;
}
export interface AdminRewardDefinition {
  id: string;
  name: string;
  image: string;
  description: string;
  claimMethod: "staff" | "location" | "locker";
  publicInstructions: string;
  active: boolean;
}
export interface AdminNarrative {
  id: string;
  seriesKey: string;
  revision: number;
  status: "draft" | "published" | "archived";
  kind: "letter" | "bless";
  title: string;
  payload: Record<string, unknown>;
}
export interface AdminHomeLetterPushInput {
  requestId: string;
  reason?: string;
  title?: string;
  body?: string;
}
export interface AdminHomeLetterPushResult {
  enqueued: number;
}
export interface AdminHomeLetter extends GameHomeLetter {
  status: HomeLetterStatus;
  priority: number;
  audienceType: HomeLetterAudienceType;
  recipientIds: string[];
  frequencyType: HomeLetterFrequencyType;
  maxCount: number;
  cooldownHours: number;
  startsAt: string;
  endsAt: string;
  createdBy: string;
  created: string;
  updated: string;
  version: string;
  reachedPlayers: number;
  totalViews: number;
}
export type AdminHomeLetterInput = Pick<AdminHomeLetter, "title"> &
  Partial<
    Omit<
      AdminHomeLetter,
      | "id"
      | "title"
      | "createdBy"
      | "created"
      | "updated"
      | "version"
      | "reachedPlayers"
      | "totalViews"
    >
  > & {
    reason?: string;
    expectedVersion?: string;
    requestId?: string;
  };
export interface AdminCatalog {
  capabilities?: {
    playerTitles: boolean;
    extraConfig: boolean;
    minigameQuestions?: boolean;
    minigameLibrary?: boolean;
  };
  players: (GamePlayer & { status: "active" | "disabled" })[];
  ranks: GameRank[];
  questions: AdminQuestion[];
  sessions: AdminSession[];
  rewards: AdminRewardDefinition[];
  narratives: AdminNarrative[];
}
export interface AssignmentBatchResult {
  target: "all" | "selected";
  recipientIds: string[];
  results: {
    playerId: string;
    status:
      "assigned" | "skipped_active" | "skipped_completed" | "skipped_disabled";
    assignmentId?: string;
  }[];
}
export interface PlayerLevelTitle {
  id: string;
  player: string;
  level: string;
  name: string;
  status: "active" | "revoked";
  revision: number;
  updated: string;
}
export type ExtraScope =
  | "global"
  | "rank"
  | "question"
  | "session"
  | "assignment"
  | "session_level"
  | "assignment_level";
export type ExtraContext = "profile" | "assignment" | "level";
export interface ExtraField {
  type: "object" | "array" | "string" | "url" | "number" | "boolean";
  label?: string;
  required?: boolean;
  default?: ExtraJson;
  properties?: Record<string, ExtraField>;
  items?: ExtraField;
  maxLength?: number;
  minimum?: number;
  maximum?: number;
  enum?: string[];
}
export interface ExtraDefinition {
  id: string;
  key: string;
  label: string;
  status: "active" | "disabled";
  revision: number;
  updated: string;
  schema: {
    scopes: ExtraScope[];
    contexts: ExtraContext[];
    visibility: "player" | "admin";
    renderer: "none" | "text";
    fields: ExtraField;
  };
}
export interface ExtraConfig {
  id: string;
  definition: string;
  scopeType: ExtraScope;
  scopeId: string;
  assignment: string;
  player: string;
  targetKey: string;
  recipientKey: string;
  mode: "value" | "suppress";
  status: "active" | "revoked";
  extra: Record<string, ExtraJson>;
  revision: number;
  lastRequestId: string;
  updated: string;
}
export interface ExtraPreview {
  version: string;
  recipientIds: string[];
  skippedIds: string[];
  normalizedExtra: Record<string, ExtraJson>;
  items: { playerId: string; before: ExtraConfig | null; action: string }[];
}

/** Ephemeral editor previews. No persistence, answer keys or recipient data. */
export const EDITOR_PREVIEW_VERSION = 1;
export interface EditorSessionPreview {
  assignment: GameAssignment;
  narratives: Pick<AdminNarrative, "id" | "kind" | "title" | "payload">[];
  issues: string[];
}
export type EditorPreviewDraft =
  | { kind: "home_letter"; value: Omit<GameHomeLetter, "id"> }
  | { kind: "reward"; value: Omit<GameReward["snapshot"], "id"> }
  | { kind: "session"; value: EditorSessionPreview }
  | { kind: "question"; value: GameQuestion }
  | {
      kind: "narrative";
      value: Pick<AdminNarrative, "id" | "kind" | "title" | "payload">;
    }
  | {
      kind: "notification";
      value: Pick<
        GameNotification,
        "title" | "content" | "popupTitle" | "buttonText"
      >;
    };
export interface EditorPreviewMessage {
  type: "sitkin:preview:update";
  version: typeof EDITOR_PREVIEW_VERSION;
  channel: string;
  revision: number;
  reset: number;
  paused?: boolean;
  theme: "light" | "dark";
  state:
    | "single"
    | "queued"
    | "unanswered"
    | "incorrect"
    | "completed"
    | "unread"
    | "read"
    | "popup"
    | "available"
    | "redeemed"
    | "voided";
  draft: EditorPreviewDraft;
}
