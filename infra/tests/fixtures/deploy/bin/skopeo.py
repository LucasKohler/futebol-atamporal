#!/usr/bin/env python3
"""`skopeo` simulado: registra a cópia do OCI e grava o digest publicado."""
from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from fake_common import append_call, scenario  # noqa: E402

BOOL_FLAGS = {
    "--preserve-digests",
    "--quiet",
    "--all",
    "--insecure-policy",
    "--remove-signatures",
}


def positionals(argv: list[str]) -> list[str]:
    """Fontes e destino, ignorando flags booleanas e o valor das flags com argumento."""
    result: list[str] = []
    index = 1
    while index < len(argv):
        arg = argv[index]
        if arg in BOOL_FLAGS:
            index += 1
            continue
        if arg.startswith("--"):
            index += 2
            continue
        result.append(arg)
        index += 1
    return result


def main() -> int:
    argv = sys.argv[1:]
    data = scenario()
    command = argv[0] if argv else ""
    digest = data.get("digest") or ("sha256:" + "b" * 64)
    entry: dict = {
        "tool": "skopeo",
        "kind": "skopeo." + (command or "other"),
        "argv": argv,
        "digest": digest,
        "preserveDigests": "--preserve-digests" in argv,
    }
    digest_file = ""
    for index, arg in enumerate(argv):
        if arg == "--digestfile" and index + 1 < len(argv):
            digest_file = argv[index + 1]
        elif arg.startswith("--digestfile="):
            digest_file = arg.split("=", 1)[1]
    if digest_file:
        entry["digestFile"] = digest_file
    args = positionals(argv)
    if args:
        entry["source"] = args[0]
    if len(args) > 1:
        entry["destination"] = args[1]
    append_call(entry)

    if entry["kind"] != "skopeo.copy":
        print(f"fake skopeo: comando não simulado: {command}", file=sys.stderr)
        return 96

    code = int(data.get("copyExit", 0))
    if code:
        print("ERROR: skopeo copy falhou", file=sys.stderr)
        return code

    if digest_file:
        target = Path(digest_file)
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(digest + "\n", encoding="utf-8")
    print("Copying blob ...")
    print("Copying config ...")
    print("Writing manifest to image destination")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
