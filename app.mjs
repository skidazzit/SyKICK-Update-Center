import {ESPLoader, Transport} from "./vendor/esptool.js";
import {FILES, LOCKED_VERSION, keysFor, checkDevice, verifyLayout, checkFile} from "./policy.mjs?v=2";
import {restartAfterFlash} from "./restart.mjs?v=3";
const byId = id => document.getElementById(id);
const [screen, progress, start, choices, board, erase, eraseRow, log] =
  ["status","progress","start","choices","board","erase","erase-row","log"].map(byId);
const mode = () => document.querySelector("input[name=mode]:checked").value;
const supported = window.isSecureContext && "serial" in navigator && !!crypto.subtle;
let busy = false;
function status(text, error=false) { screen.textContent = text; screen.toggleAttribute("data-error",error); }
function refresh() {
  const fresh = mode() === "fresh";
  eraseRow.hidden = !fresh;
  start.textContent = fresh ? "Connect and install" : "Connect and update";
  start.disabled = busy || !supported || !board.checked || (fresh && !erase.checked);
}
choices.addEventListener("change", e => { if (e.target.name === "mode") erase.checked = false; refresh(); });
status(supported ? "Connect your bot, confirm its model, then select the USB port." :
  "Web Serial is unavailable. Open this page directly over HTTPS in desktop Chrome or Edge, or use the Mac kit.", !supported);
refresh();

function append(message) {
  log.textContent = (log.textContent + message).slice(-10000);
  log.scrollTop = log.scrollHeight;
}
async function fetchChecked(key, manifest) {
  const response = await fetch("./firmware/" + FILES[key].file, {cache:"no-store", signal:AbortSignal.timeout(45000)});
  if (!response.ok) throw new Error("Firmware download failed. Check your connection and try again.");
  const data = new Uint8Array(await response.arrayBuffer());
  await checkFile(data, manifest.files?.[key], key, crypto);
  return {data, address:FILES[key].address};
}
start.addEventListener("click", async () => {
  if (start.disabled) return;
  busy = true;
  choices.disabled = true;
  refresh();
  const selected = mode();
  let transport, writing = false;
  log.textContent = "";
  progress.hidden = true;
  progress.value = 0;
  try {
    status("Choose your bot’s USB serial port.");
    const port = await navigator.serial.requestPort();
    status("Downloading and verifying v29 firmware…");
    const response = await fetch("./firmware/release.json",{cache:"no-store",signal:AbortSignal.timeout(15000)});
    if (!response.ok) throw new Error("The release manifest could not be downloaded.");
    const manifest = await response.json();
    if (manifest.version !== LOCKED_VERSION) throw new Error("Firmware version does not match this page. Reload before trying again.");
    const files = await Promise.all(keysFor(selected).map(key => fetchChecked(key, manifest)));
    const table = selected === "update" ? (await fetchChecked("table",manifest)).data : null;
    status("Checking the connected board…");
    transport = new Transport(port, false);
    const loader = new ESPLoader({transport, baudrate:115200, terminal:{
      clean: () => { log.textContent = ""; }, write: append, writeLine: data => append(data+"\n"),
    }});
    await loader.main();
    if (loader.chip.CHIP_NAME !== "ESP32-S3") checkDevice(loader.chip.CHIP_NAME, "");
    checkDevice(loader.chip.CHIP_NAME, await loader.detectFlashSize());
    if (!window.CryptoJS?.MD5) throw new Error("The flash verifier did not load. Reload before trying again.");
    const digest = bytes => window.CryptoJS.MD5(window.CryptoJS.lib.WordArray.create(bytes)).toString();
    if (table) {
      status("Verifying the existing partition layout…");
      append("Verifying the partition layout at 0x8000…\n");
      await verifyLayout(loader, table, digest);
      append("Partition layout verified.\n");
    }
    status(selected === "fresh" ? "Erasing and writing v29. Keep the cable connected." : "Writing v29. Keep the cable connected.");
    progress.hidden = false;
    writing = true;
    await loader.writeFlash({
      fileArray:files, flashMode:"keep", flashFreq:"keep", flashSize:"keep",
      eraseAll:selected==="fresh", compress:true,
      calculateMD5Hash: digest,
      reportProgress: (index,written,total) => {
        const before = files.slice(0,index).reduce((n,f)=>n+f.data.length,0);
        const all = files.reduce((n,f)=>n+f.data.length,0);
        progress.value = Math.min(99, (before+files[index].data.length*(written/total))*100/all);
      },
    });
    progress.value = 100;
    status("Firmware verified. Requesting a restart…");
    try {
      await restartAfterFlash(loader, port.getInfo(), append);
      status("Firmware verified. Restart requested. If the display stays dark, reset the board once. No need to flash again.");
    } catch (err) {
      append("Could not confirm restart request: " + (err?.message || "Serial connection closed.") + "\n");
      status("Firmware verified. Auto-restart could not be confirmed. Reset the board once. No need to flash again.", true);
    }
  } catch (err) {
    append((err?.message || "Could not update.") + "\n");
    status(err?.name === "NotFoundError" ? "No port selected. You can try again." :
      (writing ? "The write did not finish. Reconnect and retry. " : "") + (err?.message || "Could not update."), true);
  } finally {
    if (transport) { try { await transport.disconnect(); } catch { /* The board may have reset. */ } }
    busy = false;
    choices.disabled = false;
    refresh();
  }
});
