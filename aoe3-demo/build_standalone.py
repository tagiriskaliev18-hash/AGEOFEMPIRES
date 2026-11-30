#!/usr/bin/env python3
"""Bundle aoe3-demo/index.html + styles.css + src/*.js into single-file Play_AoE3_Demo.html."""
import pathlib
import re

ROOT = pathlib.Path(__file__).resolve().parent


def build(output_path: pathlib.Path) -> str:
    html = (ROOT / "index.html").read_text(encoding="utf-8")
    css = (ROOT / "styles.css").read_text(encoding="utf-8")

    html = html.replace(
        '<link rel="stylesheet" href="styles.css" />',
        f"<style>\n{css}\n</style>",
    )

    def inline_script(match: re.Match) -> str:
        rel = match.group(1)
        js = (ROOT / rel).read_text(encoding="utf-8")
        # Escape accidental </script> substrings if any
        js = js.replace("</script>", "<\\/script>")
        return f"<script>\n{js}\n</script>"

    html = re.sub(r'<script src="((?:vendor|src)/[^"]+)"></script>', inline_script, html)
    output_path.write_text(html, encoding="utf-8")
    return html


if __name__ == "__main__":
    out = ROOT / "Play_AoE3_Demo.html"
    content = build(out)
    print(f"Built {out} ({len(content):,} bytes)")
