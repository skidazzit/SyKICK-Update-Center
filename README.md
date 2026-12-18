# SyKICK Update Center

[Open the USB updater](https://skidazzit.github.io/SyKICK-Update-Center/). Use desktop Chrome or Edge and the original Waveshare ESP32-S3 Touch AMOLED 1.75 (16 MB), not 1.75C.

Only the browser installer, firmware binaries, and user guides are distributed here. The firmware source repository remains private.

## Publish a release

Use Releases → Draft a new release, target main. Tag v30-rc1 (pre-release) or v30 (stable), matching the app version 1.0.0-chat.30. Include public release notes. Attach the web distribution ZIP as SyKICK-Web.zip before publishing. Do not attach source, debug symbols or the Mac kit. v29-rc1 is built in and needs no attachment.

Required ZIP paths: firmware/release.json, the five binary files named in firmware/, and SyKICK-Chatbot-v30-User-and-Setup-Manual.pdf (match the version). All other archive files are ignored. Keep the existing 16 MB partition map. For RC builds the manifest candidate must equal the tag.

The Pages workflow verifies the public release assets, then publishes the highest version at the root, with older releases available in a selector. Stable wins over RC for the same version. A failed build leaves the previous deployment intact. To retry after fixing a release, run the workflow from Actions.
