export const isLottieFilename = (name: string) => /\.json$/i.test(name);
export const maxLottieBytes = 10 * 1024 * 1024;

export function parseLottieJson(text: string) {
  let data: unknown;
  try {
    data = JSON.parse(text.replace(/^\uFEFF/, ""));
  } catch {
    throw new Error("Lottie 文件不是有效的 JSON，请检查文件格式。");
  }
  if (!data || typeof data !== "object" || Array.isArray(data))
    throw new Error("Lottie 文件缺少有效的动画数据。");
  const { v, fr, ip, op, layers } = data as Record<string, unknown>;
  if (
    typeof v !== "string" || !v.trim() ||
    typeof fr !== "number" || !Number.isFinite(fr) || fr <= 0 ||
    typeof ip !== "number" || !Number.isFinite(ip) ||
    typeof op !== "number" || !Number.isFinite(op) || op <= ip ||
    !Array.isArray(layers)
  )
    throw new Error("Lottie 动效的 v、fr、ip、op 或 layers 字段缺失或无效。");
  return data as Record<string, unknown>;
}

export async function validateLottieFile(file: File) {
  if (!isLottieFilename(file.name))
    throw new Error("请选择 .json 格式的 Lottie 动效文件。");
  if (file.size > maxLottieBytes)
    throw new Error("Lottie 动效文件不能超过 10 MiB，请压缩后再上传。");
  parseLottieJson(await file.text());
}
