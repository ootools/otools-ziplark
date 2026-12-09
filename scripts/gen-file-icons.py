#!/usr/bin/env python3
"""Generate shell/file-icons.css from vscode-material-icon-theme SVGs (MIT).

Source icons: https://github.com/PKief/vscode-material-icon-theme
This is a build-time helper; the generated CSS is committed so the plugin stays
fully offline (data URIs, no network at runtime). Re-run only when upgrading the
icon set or changing the extension -> icon mapping.
"""
import os
import re
import sys
import urllib.parse
import urllib.request

# Local cache directory of downloaded upstream SVGs (see README / session notes).
SRC = os.environ.get("ZL_ICONS_DIR", "/tmp/zl-icons")
OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "shell", "file-icons.css")

# extension -> semantic icon basename (must exist as <name>.svg in SRC)
EXT_MAP = {
    "zip": "zip", "rar": "zip", "7z": "zip", "tar": "zip", "gz": "zip", "tgz": "zip",
    "bz2": "zip", "tbz2": "zip", "xz": "zip", "txz": "zip", "zst": "zip", "tzst": "zip",
    "lz4": "zip", "tlz4": "zip", "z": "zip",
    "iso": "jar", "deb": "jar", "udeb": "jar", "ipk": "jar", "rpm": "jar", "srpm": "jar",
    "cab": "jar", "pkg": "jar", "mpkg": "jar", "xar": "jar", "xip": "jar",
    "safariextz": "jar", "cpio": "jar", "cpgz": "jar", "ar": "jar",
    "jar": "jar", "war": "jar", "ear": "jar", "apk": "jar", "aab": "jar", "ipa": "jar",
    "xapk": "jar", "crx": "jar", "vsix": "jar", "xpi": "jar",
    "whl": "python", "egg": "python", "nupkg": "zip",
    "epub": "document", "cbz": "image", "cbr": "image", "cbt": "image", "cb7": "image",
    "pdf": "pdf", "doc": "word", "docx": "word", "rtf": "word", "odt": "word",
    "xls": "document", "xlsx": "document", "ods": "document", "csv": "document",
    "ppt": "powerpoint", "pptx": "powerpoint", "odp": "powerpoint",
    "txt": "document", "md": "markdown", "markdown": "markdown",
    "yaml": "yaml", "yml": "yaml", "xml": "xml", "json": "json",
    "js": "javascript", "mjs": "javascript", "cjs": "javascript",
    "ts": "typescript", "tsx": "typescript", "html": "html", "htm": "html",
    "css": "css", "scss": "css", "less": "css", "py": "python",
    "java": "java", "go": "go", "rs": "rust",
    "sql": "database", "db": "database", "sqlite": "database",
    "png": "image", "jpg": "image", "jpeg": "image", "gif": "image", "webp": "image",
    "bmp": "image", "ico": "image", "avif": "image", "svg": "svg",
    "mp3": "audio", "wav": "audio", "flac": "audio", "aac": "audio", "ogg": "audio",
    "m4a": "audio", "wma": "audio",
    "mp4": "video", "mov": "video", "mkv": "video", "avi": "video", "webm": "video",
    "flv": "video", "wmv": "video",
}


def load_svg_map():
    result = {}
    for name in os.listdir(SRC):
        if not name.endswith(".svg"):
            continue
        raw = open(os.path.join(SRC, name), encoding="utf-8").read().strip()
        if len(raw) < 50:  # skip 404 error bodies
            continue
        raw = re.sub(r"\s+", " ", raw)
        enc = urllib.parse.quote(raw, safe=":/?=&#%'\"!~*+$,;@()[]{}<>|^`")
        result[name[:-4]] = enc
    return result


def main():
    svg_map = load_svg_map()
    used = sorted(set(EXT_MAP.values()))
    missing = [u for u in used if u not in svg_map]
    if missing:
        sys.exit("missing icons: " + ", ".join(missing))
    by_icon = {}
    for ext, ico in EXT_MAP.items():
        by_icon.setdefault(ico, []).append(ext)

    L = [
        "/* ==========================================================================",
        " * file-icons.css — 多格式文件图标（内嵌 SVG data URI）",
        " * 图标来源：vscode-material-icon-theme (PKief), MIT License,",
        " *   https://github.com/PKief/vscode-material-icon-theme",
        " * 由 scripts/gen-file-icons.py 生成，勿手改。每个图标保留原始多色 Material",
        " * 配色，明暗主题下均清晰。归档族共用 zip 图标语义，具体格式由文件名区分。",
        " * ========================================================================== */",
        "",
        ":root {",
    ]
    for u in used:
        L.append(f'  --fico-{u}: url("data:image/svg+xml,{svg_map[u]}");')
    L += [
        "}",
        "",
        "/* 覆盖 skin.css 的单色 mask：文件图标改用真实多色 SVG（作用在 ::before） */",
        ".ricon::before, .zl-input-icon::before {",
        "  background-color: transparent !important;",
        "  -webkit-mask-image: none !important;",
        "  mask-image: none !important;",
        "  background-repeat: no-repeat;",
        "  background-position: center;",
        "  background-size: contain;",
        "}",
        "",
    ]
    for ico in sorted(by_icon):
        sels = ",\n".join(
            [f".ricon.ext-{ext}::before" for ext in sorted(by_icon[ico])]
            + [f".zl-input-icon.ext-{ext}::before" for ext in sorted(by_icon[ico])]
        )
        L.append(f"{sels} {{ background-image: var(--fico-{ico}) !important; }}")
        L.append("")

    with open(OUT, "w", encoding="utf-8") as fh:
        fh.write("\n".join(L))
    print(f"wrote {OUT}: {len(EXT_MAP)} extensions, {len(by_icon)} icons")


if __name__ == "__main__":
    main()
