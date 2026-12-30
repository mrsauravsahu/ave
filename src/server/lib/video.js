import { execFileSync, spawn } from "child_process";
import { existsSync, unlinkSync } from "fs";
import path from "path";

/**
 * Returns true if the file is actually a WebM/Matroska container, regardless of
 * its extension. AVE renames uploads to `.mp4`, so we have to look at the bytes.
 */
export function isWebmContainer(inputPath) {
  if (!existsSync(inputPath)) return false;
  try {
    const format = execFileSync(
      "ffprobe",
      ["-v", "error", "-show_entries", "format=format_name", "-of", "csv=p=0", inputPath],
      { encoding: "utf-8", timeout: 30000 }
    )
      .trim()
      .split(/\n/)[0]
      .trim();
    return /\b(webm|matroska)\b/i.test(format);
  } catch {
    return false;
  }
}

/**
 * Transcode any input to an H.264/AAC MP4 with faststart. Resolves when ffmpeg
 * finishes; rejects with stderr output on failure.
 */
export function transcodeToMp4(inputPath, outputPath) {
  return new Promise((resolve, reject) => {
    const args = [
      "-nostdin",
      "-v",
      "error",
      "-y",
      "-i",
      inputPath,
      "-c:v",
      "libx264",
      "-preset",
      "veryfast",
      "-crf",
      "23",
      "-pix_fmt",
      "yuv420p",
      "-c:a",
      "aac",
      "-b:a",
      "128k",
      "-movflags",
      "+faststart",
      outputPath,
    ];
    const proc = spawn("ffmpeg", args);
    let stderr = "";
    proc.stderr.on("data", (d) => {
      stderr += d;
    });
    proc.on("close", (code) => {
      if (code === 0) return resolve();
      reject(new Error(`ffmpeg exited ${code}: ${stderr.trim()}`));
    });
    proc.on("error", (err) => reject(err));
  });
}

/**
 * If `inputPath` is a WebM/Matroska container, transcode it to a real `.mp4`
 * next to the original, delete the original, and return the new path. Otherwise
 * return the original path unchanged.
 */
export async function ensureRealMp4(inputPath) {
  if (!isWebmContainer(inputPath)) return inputPath;
  const outputPath = `${inputPath}.mp4`;
  await transcodeToMp4(inputPath, outputPath);
  try {
    unlinkSync(inputPath);
  } catch {}
  return outputPath;
}

/**
 * Replace the extension of a file name with `.mp4`. Used after converting a
 * webm so the stored name matches the container.
 */
export function asMp4Name(fileName) {
  const ext = path.extname(fileName);
  const stem = ext ? fileName.slice(0, -ext.length) : fileName;
  return `${stem}.mp4`;
}
