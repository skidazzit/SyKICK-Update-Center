// ESP32-S3 reset values follow Espressif esptool 5.7's ESP32S3ROM.
// See https://github.com/espressif/esptool/blob/v5.7.0/esptool/targets/esp32s3.py
const FULL_MASK = 0xffffffff;
const RTC_OPTION1 = 0x6000812c;
const RTC_WDT_CONFIG0 = 0x60008098;
const RTC_WDT_CONFIG1 = 0x6000809c;
const RTC_WDT_PROTECT = 0x600080b0;
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

export async function restartAfterFlash(loader, portInfo, log = () => {}, wait = sleep) {
  if (loader.chip.CHIP_NAME !== "ESP32-S3") throw new Error("Unsupported restart target.");
  // Clear the ROM download latch so the next boot can load the flash image.
  await loader.writeReg(RTC_OPTION1, 0, 1);
  if (portInfo.usbVendorId === 0x303a && portInfo.usbProductId === 0x1001) {
    // The internal USB Serial/JTAG port may acknowledge RTS without restarting.
    // Use the chip's RTC watchdog to reset without relying on modem signals.
    log("Requesting restart over native USB…\n");
    await loader.writeReg(RTC_WDT_PROTECT, 0x50d83aa1, FULL_MASK);
    await loader.writeReg(RTC_WDT_CONFIG1, 2000, FULL_MASK);
    await loader.writeReg(RTC_WDT_CONFIG0, 0xd0000102, FULL_MASK);
    // The port can disappear as soon as the watchdog fires.
    try { await loader.writeReg(RTC_WDT_PROTECT, 0, FULL_MASK); }
    catch { log("USB disconnected while finishing the restart request.\n"); }
    await wait(600);
  } else {
    await loader.after("hard_reset");
  }
}
