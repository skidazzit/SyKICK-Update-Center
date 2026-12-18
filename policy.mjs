export const LOCKED_VERSION = "1.0.0-chat.29";
export const FILES = Object.freeze({
  boot: { file: "SyKICK-Chatbot-boot-selection.bin", address: 0xd000, max: 0x2000 },
  app:  { file: "SyKICK-Chatbot-app.bin", address: 0x20000, max: 0x3f0000 },
  assets: { file: "SyKICK-Chatbot-assets.bin", address: 0x800000, max: 0x800000 },
  full: { file: "SyKICK-Chatbot-full.bin", address: 0, max: 0x1000000 },
  table: { file: "partition-table.bin", address: 0x8000, max: 0x1000 },
});
export function keysFor(mode) {
  if (mode === "fresh") return ["full"];
  if (mode === "update") return ["boot", "app", "assets"];
  throw new Error("Choose an install option.");
}
export function checkDevice(name, size) {
  if (name !== "ESP32-S3" || size !== "16MB") throw new Error("This board did not report ESP32-S3 with 16 MB flash. Nothing was written.");
}
export async function verifyLayout(loader, table, digest) {
  const expected = digest(table);
  let actual;
  try {
    actual = await loader.flashMd5sum(FILES.table.address, table.length);
  } catch {
    throw new Error("Could not verify the partition layout over USB. Nothing was written. Reconnect and retry, or use the Mac updater.");
  }
  if (actual?.toLowerCase() !== expected)
    throw new Error("The partition layout does not match SyKICK Chatbot. Nothing was written. Check your board and existing firmware.");
}
export async function checkFile(bytes, meta, key, crypto) {
  if (!meta || bytes.length !== meta.bytes || bytes.length === 0 || bytes.length > FILES[key].max)
    throw new Error("A firmware download has the wrong size. Nothing was written.");
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  const hex = Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2,"0")).join("");
  if (hex !== meta.sha256) throw new Error("A firmware download failed its SHA-256 check. Nothing was written.");
}
