import { ALIST_CONFIG } from "../config/alist";
import { AlistError, alistRequest, alistSession } from "./alist-session";
import { createUploadFilename } from "./upload-filename";
import { isLottieFilename, validateLottieFile } from "./lottie";

export type MediaType = "img" | "video" | "audio" | "lottie";
export const mediaTypes = {
  img: {
    label: "图片",
    accept: "image/*",
    directory: ALIST_CONFIG.OSS_PATH_IMG,
  },
  video: {
    label: "视频",
    accept: "video/*",
    directory: ALIST_CONFIG.OSS_PATH_VIDEO,
  },
  audio: {
    label: "音频",
    accept: "audio/*",
    directory: ALIST_CONFIG.OSS_PATH_AUDIO,
  },
  lottie: {
    label: "Lottie 动效",
    accept: ".json,application/json",
    directory: ALIST_CONFIG.OSS_PATH_LOTTIE,
  },
};

export interface AlistFileItem {
  name: string;
  size: number;
  is_dir: boolean;
  modified: string;
}
export interface UploadReceipt {
  url: string;
  filename: string;
  taskId?: string;
  confirmByPath?: boolean;
  interrupted?: boolean;
}
export interface AlistDirectory {
  files: AlistFileItem[];
  writable: boolean;
}

function pathSegments(...parts: string[]) {
  return parts.flatMap((p) => p.split("/").filter(Boolean));
}
function directory(type: MediaType) {
  return (
    "/" +
    pathSegments(
      ALIST_CONFIG.FILE_OSS_PATH,
      ALIST_CONFIG.OSS_PATH,
      mediaTypes[type].directory,
    ).join("/")
  );
}
function publicUrl(filename: string, type: MediaType) {
  const parts = [
    ...pathSegments(ALIST_CONFIG.OSS_PATH, mediaTypes[type].directory),
    filename,
  ];
  return (
    ALIST_CONFIG.OSS_URL.replace(/\/+$/, "") +
    "/" +
    parts.map(encodeURIComponent).join("/")
  );
}
function directoryError(type: MediaType, error: unknown) {
  if (type === "lottie" && error instanceof AlistError &&
      ![401, 403].includes(error.code) &&
      (error.code === 404 || /not found|does not exist|no such (file|directory)|目录不存在/i.test(error.message)))
    return new AlistError(404, "Lottie 动效目录不存在，请在 AList 创建 " + directory(type) + " 后重试。");
  return error;
}
function post(body: object, signal?: AbortSignal): RequestInit {
  return {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal,
  };
}
function delay(ms: number, signal: AbortSignal) {
  signal.throwIfAborted();
  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", abort);
      resolve();
    }, ms);
    function abort() {
      clearTimeout(timer);
      reject(signal.reason);
    }
    signal.addEventListener("abort", abort, { once: true });
  });
}

async function taskResult(
  receipt: UploadReceipt,
  type: MediaType,
  signal: AbortSignal,
) {
  type Task = { id: string; state: string | number; error?: string };
  let task: Task | undefined;
  if (receipt.taskId) {
    try {
      task = await alistRequest<Task>(
        "/api/task/upload/info?tid=" + encodeURIComponent(receipt.taskId),
        { method: "POST", signal },
      );
    } catch (error) {
      signal.throwIfAborted();
      if (!(error instanceof AlistError) || error.code === 401) throw error;
      // Older servers or accounts without task visibility can still confirm this exact object.
    }
  }
  if (task && task.id === receipt.taskId) {
    if ([2, "succeeded"].includes(task.state)) return true;
    if ([4, 7, "failed", "canceled", "cancelled"].includes(task.state))
      throw new AlistError(422, task.error || "AList 上传任务已失败或取消");
    return false;
  }
  try {
    const file = await alistRequest<AlistFileItem>(
      "/api/fs/get",
      post({ path: directory(type) + "/" + receipt.filename }, signal),
    );
    return file?.name === receipt.filename && file.is_dir === false;
  } catch (error) {
    signal.throwIfAborted();
    if (!(error instanceof AlistError) || error.code === 401) throw error;
    return false;
  }
}

export const alistService = {
  getUploadPath: (filename: string, type: MediaType) =>
    directory(type) + "/" + filename,
  getPublicUrl: publicUrl,

  async listDirectory(
    type: MediaType,
    refresh = false,
    signal?: AbortSignal,
  ): Promise<AlistDirectory> {
    const data = await alistRequest<{
      content: AlistFileItem[] | null;
      write: boolean;
    }>(
      "/api/fs/list",
      post(
        { path: directory(type), password: "", page: 1, per_page: 0, refresh },
        signal,
      ),
    ).catch((error: unknown) => { throw directoryError(type, error); });
    if (!data || !(Array.isArray(data.content) || data.content === null))
      throw new Error("资源库返回的目录无效，请重试");
    const files = (data.content ?? []).filter(
      (entry) =>
        entry && entry.is_dir === false && typeof entry.name === "string" &&
        (type !== "lottie" || isLottieFilename(entry.name)),
    );
    files.sort(
      (a, b) =>
        Date.parse(b.modified) - Date.parse(a.modified) ||
        a.name.localeCompare(b.name),
    );
    return { files, writable: data.write !== false };
  },

  async uploadFile(
    file: File,
    type: MediaType,
    signal?: AbortSignal,
  ): Promise<UploadReceipt> {
    if (type === "lottie") {
      await validateLottieFile(file);
      signal?.throwIfAborted();
    }
    const filename = createUploadFilename(file);
    const large = file.size > 50 * 1024 * 1024;
    const receipt = { filename, url: publicUrl(filename, type) };
    let data: { task?: { id: string } } | null;
    try {
      data = await alistRequest("/api/fs/put", {
        method: "PUT",
        signal,
        body: file,
        headers: {
          "File-Path": encodeURIComponent(directory(type) + "/" + filename),
          "Content-Type": type === "lottie" ? "application/json" : file.type || "application/octet-stream",
          ...(large ? { "As-Task": "true" } : {}),
        },
      });
    } catch (error) {
      // A lost reply or another request expiring the session can interrupt an accepted PUT.
      // Check this unique object key instead of sending the file again.
      if (
        error instanceof AlistError &&
        ([0, 502, 503, 504].includes(error.code) ||
          (error.code === 401 && signal?.reason === error))
      )
        return { ...receipt, confirmByPath: true, interrupted: true };
      throw directoryError(type, error);
    }
    const taskId =
      (typeof data?.task?.id === "string" && data.task.id) || undefined;
    return {
      ...receipt,
      taskId,
      confirmByPath: !taskId && (large || Boolean(data?.task)),
    };
  },

  async waitForUpload(
    receipt: UploadReceipt,
    type: MediaType,
    signal: AbortSignal,
  ): Promise<boolean> {
    if (!receipt.taskId && !receipt.confirmByPath) return true;
    const scope = AbortSignal.any([signal, alistSession.signal()]);
    const deadline = Date.now() + 120_000;
    while (Date.now() < deadline) {
      await delay(3000, scope);
      if (await taskResult(receipt, type, scope)) return true;
    }
    return false;
  },
};
