# MLT Editor - XML-Based Command Line Video Editing

**Date:** 2026-03-28
**Topic:** Using MLT (Media Lovin' Toolkit) for local command-line video editing with XML producers

---

## What is MLT?

**MLT** (Media Lovin' Toolkit) is an open source LGPL multimedia framework designed for television broadcasting. It's the engine behind many popular video editors like ShotCut, Kdenlive, and OpenShot.

- **Core tool:** `melt` - a command-line video editor
- **Format:** MLT XML (`.mlt`) for project persistence
- **Key feature:** Frame-accurate processing and editing
- **Languages:** C++ core with Python, Lua, Perl, PHP bindings

**Official Docs:** https://www.mltframework.org/docs/

**MLT XML Format:** https://www.mltframework.org/docs/mltxml/

---

## XML Producer Command Line Syntax

The modern MLT CLI uses **XML producers** as the primary method for loading clips and defining service networks.

### Basic Producer Property

```bash
melt file -producer xml:clip.mlt -consumer avformat:output.mp4
```

**XML Producer Input Format:**

```xml
<mlt>
  <producer id="0" mlt_service="avcodec:video">
    <property name="resource">video.mp4</property>
  </producer>
  <producer id="1" mlt_service="avcodec:audio">
    <property name="resource">audio.mp3</property>
  </producer>
  <entry producer="0" in="0" out="2999"/>
  <entry producer="1" in="0" out="2999"/>
</mlt>
```

---

## Command-Line Editing with `melt`

### Frame-Accurate Positioning

MLT uses **frames**, not time, for precise cuts. The `<entry>` element specifies frame positions:

```bash
# Create MLT XML with specific frame cuts
melt video.mp4 -profile 24fps -consumer xml:project.mlt
```

**MLT XML example with frame positions:**

```xml
<mlt version="7.26" profile="dv_pal">
  <producer id="0" mlt_service="avcodec:video">
    <property name="resource">video.mp4</property>
  </producer>
  <entry producer="0" in="12345" out="67890"/>
</mlt>
```

**Important:** The last frame is `total_frames - 1`. To include the final frame, set `out` to `total_frames - 1`.

---

## Multiple Clips with XML Producer

Concatenate clips using a playlist with multiple `<entry>` elements:

```xml
<mlt>
  <producer id="0" mlt_service="avcodec:video">
    <property name="resource">video.mp4</property>
  </producer>
  <playlist id="0">
    <entry producer="0" in="0" out="100"/>
    <entry producer="0" in="105" out="200"/>
    <entry producer="0" in="205" out="300"/>
  </playlist>
</mlt>
```

Command line:

```bash
melt project.mlt -producer xml:playlist0 -consumer avformat:output.mp4
```

---

## Multiple Cut Points per Clip (XML Playlist)

The XML producer supports multiple `<entry>` elements within a `<playlist>` to create multiple cuts from a single clip:

```xml
<mlt>
  <producer id="0" mlt_service="avcodec:video">
    <property name="resource">video.mp4</property>
  </producer>
  <playlist id="0">
    <entry producer="0" in="50" out="100"/>
    <entry producer="0" in="105" out="200"/>
  </playlist>
</mlt>
```

This creates **two separate segments** from the same clip at different time positions.

---

## XML Producer with Filters

Apply filters to MLT producer output:

```bash
melt video.mp4 -profile 24fps \
  -producer xml:clip.mlt \
  -filter greyscale \
  -consumer avformat:output.mp4
```

**MLT XML with filter:**

```xml
<mlt>
  <producer id="0" mlt_service="avcodec:video">
    <property name="resource">video.mp4</property>
  </producer>
  <entry producer="0" in="0" out="100"/>
</mlt>
```

Apply filter at specific cut point:

```bash
melt video.mp4 -profile 24fps \
  -attach-cut greyscale:in=0,out=50 \
  -producer xml:clip.mlt \
  -consumer avformat:output.mp4
```

---

## Time-Affecting Links with XML

MLT's time-affecting links let you chain multiple XML producer clips together:

```xml
<mlt>
  <producer id="0" mlt_service="avcodec:video">
    <property name="resource">clip1.mp4</property>
  </producer>
  <producer id="1" mlt_service="avcodec:video">
    <property name="resource">clip2.mp4</property>
  </producer>
  <producer id="2" mlt_service="avcodec:video">
    <property name="resource">clip3.mp4</property>
  </producer>

  <playlist id="0">
    <entry producer="0" in="0" out="100"/>
    <entry producer="1" in="0" out="80"/>
    <entry producer="2" in="0" out="60"/>
  </playlist>
</mlt>
```

Command line with named segments:

```bash
melt project.mlt \
  -producer xml:playlist0 name=clip1 \
  -producer xml:playlist0 name=clip2 \
  -producer xml:playlist0 name=clip3 \
  -consumer avformat:output.mp4
```

---

## Extract Sub-clips from MLT Projects

Import and export sub-clips with specific cut points using the XML producer:

```bash
# Open an MLT project and extract a specific segment
melt project.mlt -producer xml:playlist0 -consumer avformat:segment.mp4
```

**MLT XML for extracting a sub-clip:**

```xml
<mlt>
  <producer id="0" mlt_service="avcodec:video">
    <property name="resource">video.mp4</property>
  </producer>
  <entry producer="0" in="5000" out="5500"/>
</mlt>
```

---

## Frame Rate Considerations with XML Producer

Set processing profile for accurate timing with XML producers:

```bash
# 24fps profile for accurate timing
melt video.mp4 -profile 24fps \
  -producer xml:clip.mlt \
  -consumer avformat:output.mp4

# Mismatched frame rates require profile specification
melt video.mp4 -profile 30fps \
  -producer xml:clip.mlt \
  -consumer avformat:output.mp4
```

---

## Key Commands Reference

| Option | Description |
|--------|-------------|
| `-producer xml:filename.mlt` | Load MLT XML as producer (new syntax) |
| `-attach-cut filter:in=X,out=Y` | Apply filter to specific cut segments |
| `-mix length` | Add mix between two cuts |
| `-mixer transition` | Add transition to mix |
| `-profile fps` | Set processing settings (fps) |
| `-serialise file.mlt` | Save project to MLT XML file |
| `-query consumers` | Output consumer properties |
| `-query producers` | Output producer properties |

---

## MLT XML Structure Reference

**Root Element:**
```xml
<mlt version="7.26" profile="dv_pal">
```

**Producer Element:**
```xml
<producer id="0" mlt_service="avcodec:video">
  <property name="resource">video.mp4</property>
</producer>
```

**Link/Entry Element with in/out properties:**
```xml
<entry producer="0" in="0" out="2999"/>
```

*"in/out restricts the amount of the clip available"*

**Playlist Element:**
```xml
<playlist id="0">
  <entry producer="0" in="0" out="2999"/>
</playlist>
```

**Filter with properties:**
```xml
<filter id="0" mlt_service="greyscale" in="0" out="100"/>
```

**Mix/Traition:**
```xml
<mixer id="0" mlt_service="luma" in="0" out="24"/>
```

**Multitrack:**
```xml
<tractor id="0">
  <multitrack>
    <track producer="playlist0"/>
  </multitrack>
  <filter mlt_service="greyscale" track="0"/>
</tractor>
```

---

## Pros/Cons for Use Cases

**✅ Pros:**
- XML-based project format for version control
- Frame-accurate cut operations via `<entry in="X" out="Y"/>`
- Open source (LGPL license)
- Cross-platform (Linux, macOS, Windows)
- Supports multi-core/GPU processing
- Flexible per-segment effects with `-attach-cut`
- Extensible via plugins (frei0r filters)

**⚠️ Cons:**
- Steeper learning curve than MoviePy
- CLI-only or minimal GUI (unlike Kdenlive/ShotCut)
- Python bindings are in alpha (VidPy)
- More complex than raw ffmpeg for basic tasks
- Requires MLT XML knowledge for advanced cuts

---

## Recommended Learning Resources

1. **Official Documentation:** https://www.mltframework.org/docs/
2. **MLT XML Docs:** https://www.mltframework.org/docs/mltxml/
3. **GitHub:** https://github.com/mltframework/mlt
4. **Melt Manual:** https://www.mltframework.org/docs/melt/
5. **FAQ:** https://www.mltframework.org/faq/
6. **Video Tutorials (MetalX):** https://www.mltframework.org/blog/video_tutorial_series_by_kris_occhipinti_metalx/

---

## Example Workflow: Automated Multi-Clip Assembly

```xml
<!-- assemble.mlt -->
<mlt>
  <producer id="0" mlt_service="avcodec:video">
    <property name="resource">source.mp4</property>
  </producer>
  <producer id="1" mlt_service="avcodec:video">
    <property name="resource">overlays/overlay1.mp4</property>
  </producer>
  <producer id="2" mlt_service="avcodec:video">
    <property name="resource">overlays/overlay2.mp4</property>
  </producer>

  <playlist id="0">
    <entry producer="0" in="0" out="100"/>
    <entry producer="1" in="0" out="50"/>
    <entry producer="0" in="100" out="150"/>
    <entry producer="2" in="0" out="30"/>
    <entry producer="0" in="150" out="180"/>
  </playlist>
</mlt>
```

```bash
#!/bin/bash
# assemble.sh - Automate video assembly with MLT

melt assemble.mlt \
  -producer xml:playlist0 \
  -filter invert \
  -attach-cut greyscale:in=0,out=25 \
  -mixer luma:in=0,out=24 \
  -consumer avformat:final.mp4
```

---

**Note:** For Python-based video editing with MLT, consider `VidPy` (alpha stage) at https://github.com/antiboredom/vidpy


Related: [[rendering]], [[pipeline]], [[README]], [[backlog]]
