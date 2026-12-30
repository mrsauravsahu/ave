 Fonts

Drop font files here (subfolders are fine) and AVE offers them in the font
picker, next to the ones the system already has. Nothing is installed on the
machine.

## Formats

`.ttf`, `.otf`, `.ttc`, `.otc`. A `.woff2` will not work: it is a web format
that neither fontconfig nor pango reads.

## How it works

- `GET /api/fonts` lists the system families (`fc-list`) plus the families of
  the files here (`fc-query`). Adding, replacing or removing a file shows up
  without a restart: the list is rebuilt when the directory changes.
- melt draws text with Qt by default, and Qt on macOS only sees installed
  fonts. So when a render's `config.mlt` uses a family from this directory,
  melt runs with its Qt module skipped (`MLT_REPOSITORY_DENY=libmltqt6`), and
  its text filters fall back to pango on fontconfig (`PANGOCAIRO_BACKEND=fc`),
  with `FONTCONFIG_FILE` pointing at a generated `.fonts.conf` that reads the
  system fonts plus this directory.
- Renders that only use system fonts keep the Qt path, unchanged.
- The family name is the one fontconfig reports. Check it with
  `fc-query --format='%{family}\n' MyFont.ttf`.

## Picking a font

- Project page, "Default font": the font the subtitles and the text overlays
  use.
- Editor toolbar, "Font": the project default, and a per-overlay font when an
  overlay sets its own.
- The project default is written into `config.mlt` as the `family` property
  of the subtitle filter and of each text overlay filter, which is what melt
  renders.

## Notes

- The browser preview in the UI shows the fonts *your browser* has, not the
  fonts the renderer has. A font that is only in this directory previews in
  the fallback face and renders in the right one.
- The font files in this directory are ignored by git: they are local to this
  machine, not shared.
