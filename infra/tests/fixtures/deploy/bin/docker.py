#!/usr/bin/env python3
"""`docker` simulado: registra build/push e grava o digest esperado."""
from __future__ import annotations

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from fake_common import append_call, bool_flag, flag_value, flag_values, scenario, write_state  # noqa: E402

DEFAULT_ARCHIVE_BYTES = 120_000_000


def write_archive(dest: str, size_bytes: int) -> None:
    """Cria o arquivo exportado com o tamanho lógico pedido (esparso quando o FS permite)."""
    target = Path(dest)
    target.parent.mkdir(parents=True, exist_ok=True)
    with target.open("wb") as handle:
        handle.truncate(max(0, int(size_bytes)))


def maybe_advance_main(data: dict) -> None:
    """Simula a main avançando enquanto o OCI é exportado."""
    if data.get("advanceMainDuringBuild"):
        write_state("mainSha", data.get("advancedMainSha") or ("2" * 40))


def main() -> int:
    argv = sys.argv[1:]
    data = scenario()
    digest = data.get("digest") or ("sha256:" + "b" * 64)
    first = argv[0] if argv else "other"
    kind = "docker." + first
    if first in ("build", "buildx"):
        kind = "docker." + ("build" if first == "build" else "buildx")
    elif first == "push":
        kind = "docker.push"
    elif first == "manifest":
        kind = "docker.manifest.inspect" if "inspect" in argv else "docker.manifest"
    elif first == "image" and "inspect" in argv:
        kind = "docker.image.inspect"

    entry: dict = {"tool": "docker", "kind": kind, "argv": argv, "digest": digest}
    tags = flag_values(argv, "--tag", "-t")
    if tags:
        entry["tags"] = tags
    platform = flag_value(argv, "--platform")
    if platform:
        entry["platform"] = platform
    entry["push"] = bool_flag(argv, "--push")
    metadata = flag_value(argv, "--metadata-file")
    if metadata:
        entry["metadataFile"] = metadata
    iidfile = flag_value(argv, "--iidfile")
    if iidfile:
        entry["iidFile"] = iidfile
    output = flag_value(argv, "--output")
    dest = ""
    if output:
        entry["output"] = output
        for part in output.split(","):
            part = part.strip()
            if part.startswith("dest="):
                dest = part.split("=", 1)[1]
    if dest:
        entry["dest"] = dest
        entry["archiveBytes"] = int(data.get("imageArchiveBytes", DEFAULT_ARCHIVE_BYTES))
    append_call(entry)

    if kind == "docker.build":
        code = int(data.get("dockerExit", 0))
        if code:
            print("ERROR: docker build failed", file=sys.stderr)
            return code
        if metadata:
            target = Path(metadata)
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_text(json.dumps({"containerimage.digest": digest}), encoding="utf-8")
        if iidfile:
            target = Path(iidfile)
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_text(digest, encoding="utf-8")
        if dest:
            write_archive(dest, entry["archiveBytes"])
            maybe_advance_main(data)
        return 0

    if kind == "docker.buildx":
        code = int(data.get("dockerExit", 0))
        if code:
            print("ERROR: docker buildx build failed", file=sys.stderr)
            return code
        if metadata:
            target = Path(metadata)
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_text(json.dumps({"containerimage.digest": digest}), encoding="utf-8")
        if iidfile:
            target = Path(iidfile)
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_text(digest, encoding="utf-8")
        if dest:
            write_archive(dest, entry["archiveBytes"])
            maybe_advance_main(data)
        print(digest)
        return 0

    if kind == "docker.push":
        code = int(data.get("dockerPushExit", 0))
        if code:
            print("ERROR: docker push failed", file=sys.stderr)
            return code
        print(digest)
        return 0

    if kind == "docker.manifest.inspect":
        existing = data.get("existingDigest")
        if not existing:
            print("ERROR: no such manifest", file=sys.stderr)
            return 1
        print(json.dumps({"schemaVersion": 2}))
        return 0

    if kind == "docker.image.inspect":
        print(json.dumps([{"Size": int(data.get("imageSizeBytes", 150_000_000))}]))
        return 0

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
