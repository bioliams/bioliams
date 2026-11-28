# Fonts shipped with the app

**Vazirmatn** (`Vazirmatn-arabic.woff2`) — the Persian/Arabic subset of the
variable font, weights 100–900. By Saber Rastikerdar,
https://github.com/rastikerdar/vazirmatn, licensed under the SIL Open Font
License 1.1 (https://openfontlicense.org), which allows bundling and
redistribution with software.

It's shipped here rather than fetched from Google Fonts at build time
because builds on servers in Iran can't reach Google Fonts — when that
download failed, Next.js silently fell back and Persian text rendered in
whatever font the device had.
