"""Utilitários compartilhados pelos CLIs falsos do harness de deploy.

Nenhum comando real é executado: os fakes leem o cenário JSON, registram a
chamada em `DEPLOY_FAKE_CALLS` e devolvem respostas determinísticas.
"""
from __future__ import annotations

import json
import os
import sys
from pathlib import Path


def scenario() -> dict:
    path = os.environ.get("DEPLOY_FAKE_SCENARIO")
    if not path:
        return {}
    try:
        return json.loads(Path(path).read_text(encoding="utf-8"))
    except FileNotFoundError:
        return {}
    except ValueError as exc:
        print(f"fake: cenário inválido em {path}: {exc}", file=sys.stderr)
        raise SystemExit(98) from exc


def append_call(entry: dict) -> None:
    path = os.environ.get("DEPLOY_FAKE_CALLS")
    if not path:
        return
    target = Path(path)
    target.parent.mkdir(parents=True, exist_ok=True)
    with target.open("a", encoding="utf-8") as handle:
        handle.write(json.dumps(entry, ensure_ascii=False, sort_keys=True) + "\n")


def state_file(name: str) -> Path:
    root = Path(os.environ.get("DEPLOY_FAKE_STATE", "."))
    root.mkdir(parents=True, exist_ok=True)
    return root / name


def read_state(name: str, default):
    path = state_file(name)
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (FileNotFoundError, ValueError):
        return default


def write_state(name: str, value) -> None:
    state_file(name).write_text(json.dumps(value, ensure_ascii=False), encoding="utf-8")


def fixture_path(relative: str) -> Path:
    root = Path(os.environ.get("DEPLOY_FAKE_FIXTURES", "."))
    return root / relative


def flag_value(argv: list[str], *names: str) -> str | None:
    for index, arg in enumerate(argv):
        for name in names:
            if arg == name and index + 1 < len(argv):
                return argv[index + 1]
            if arg.startswith(name + "="):
                return arg.split("=", 1)[1]
    return None


def flag_values(argv: list[str], *names: str) -> list[str]:
    values: list[str] = []
    for index, arg in enumerate(argv):
        for name in names:
            if arg == name and index + 1 < len(argv):
                values.append(argv[index + 1])
            elif arg.startswith(name + "="):
                values.append(arg.split("=", 1)[1])
    return values


def bool_flag(argv: list[str], name: str) -> bool:
    return any(arg == name or arg.startswith(name + "=") for arg in argv)


def secret_map(raw: str | None) -> dict[str, str]:
    if not raw:
        return {}
    result: dict[str, str] = {}
    for part in raw.split(","):
        part = part.strip()
        if not part:
            continue
        if "=" in part:
            key, value = part.split("=", 1)
            result[key.strip()] = value.strip()
    return result


def normalize_url(url: str) -> str:
    return url.rstrip("/")
