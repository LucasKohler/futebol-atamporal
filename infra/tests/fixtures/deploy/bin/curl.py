#!/usr/bin/env python3
"""`curl` simulado: reproduz sequências HTTP de fixtures, inclusive cold start."""
from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from fake_common import (  # noqa: E402
    append_call,
    fixture_path,
    normalize_url,
    read_state,
    scenario,
    write_state,
)

LONG_VALUE = {
    "--output": "output",
    "--write-out": "write_out",
    "--header": "header",
    "--request": "method",
    "--data": "data",
    "--data-raw": "data",
    "--retry": "retry",
    "--retry-delay": "retry_delay",
    "--retry-max-time": "retry_max_time",
    "--max-time": "max_time",
    "--connect-timeout": "connect_timeout",
    "--url": "url",
}
SHORT_VALUE = {
    "o": "output",
    "w": "write_out",
    "H": "header",
    "X": "method",
    "d": "data",
    "m": "max_time",
}
LONG_BOOL = {
    "--fail": "fail",
    "--fail-with-body": "fail",
    "--silent": "silent",
    "--show-error": "show_error",
    "--location": "location",
    "--insecure": "insecure",
    "--retry-all-errors": "retry_all_errors",
    "--retry-connrefused": "retry_connrefused",
}
SHORT_BOOL = {"f": "fail", "s": "silent", "S": "show_error", "L": "location", "k": "insecure"}


def assign(options: dict, key: str, value: str) -> None:
    if key == "header":
        options.setdefault("headers", []).append(value)
    else:
        options[key] = value


def parse_args(argv: list[str]) -> tuple[dict, str]:
    options: dict = {"headers": []}
    url = ""
    index = 0
    while index < len(argv):
        arg = argv[index]
        if arg == "--":
            index += 1
            if index < len(argv):
                url = argv[index]
                index += 1
            continue
        if arg in LONG_VALUE:
            if index + 1 >= len(argv):
                raise SystemExit(f"fake curl: opção {arg} sem valor")
            assign(options, LONG_VALUE[arg], argv[index + 1])
            index += 2
            continue
        if arg in LONG_BOOL:
            options[LONG_BOOL[arg]] = True
            index += 1
            continue
        if arg.startswith("--") and "=" in arg:
            name, value = arg.split("=", 1)
            if name in LONG_VALUE:
                assign(options, LONG_VALUE[name], value)
            index += 1
            continue
        if arg.startswith("--"):
            # Opções longas desconhecidas (ex.: --compressed) não têm valor.
            index += 1
            continue
        if arg.startswith("-") and len(arg) > 1:
            chars = arg[1:]
            position = 0
            consumed_next = False
            while position < len(chars):
                char = chars[position]
                if char in SHORT_VALUE:
                    value = chars[position + 1 :]
                    if not value:
                        if index + 1 >= len(argv):
                            raise SystemExit(f"fake curl: opção -{char} sem valor")
                        value = argv[index + 1]
                        consumed_next = True
                    assign(options, SHORT_VALUE[char], value)
                    break
                if char in SHORT_BOOL:
                    options[SHORT_BOOL[char]] = True
                position += 1
            index += 2 if consumed_next else 1
            continue
        url = arg
        index += 1
    return options, url


def select_response(data: dict, url: str) -> tuple[dict, int, str]:
    http = data.get("http") or {}
    normalized = normalize_url(url)
    sequence = http.get(url) or http.get(normalized)
    if sequence is None:
        for key, value in http.items():
            if key and normalized.endswith(normalize_url(key)):
                sequence = value
                break
    if sequence is None:
        sequence = data.get("defaultHttp") or [{"status": 200, "body": "Healthy\n"}]
    if isinstance(sequence, dict):
        sequence = [sequence]
    counts = read_state("http-count.json", {})
    attempt = int(counts.get(normalized, 0))
    counts[normalized] = attempt + 1
    write_state("http-count.json", counts)
    response = sequence[min(attempt, len(sequence) - 1)]
    body = response.get("body", "")
    if "bodyFile" in response:
        body = fixture_path(response["bodyFile"]).read_text(encoding="utf-8")
    return response, attempt, body


def main() -> int:
    argv = sys.argv[1:]
    data = scenario()
    options, url = parse_args(argv)
    if not url:
        print("fake curl: URL ausente", file=sys.stderr)
        return 2
    try:
        retries = max(0, int(options.get("retry", 0) or 0))
    except (TypeError, ValueError):
        retries = 0
    attempts: list[int] = []
    response: dict = {}
    body = ""
    for attempt_index in range(retries + 1):
        response, attempt, body = select_response(data, url)
        status = int(response.get("status", 200))
        attempts.append(status)
        if status < 500 or attempt_index == retries:
            break
    status = int(response.get("status", 200))
    entry = {
        "tool": "curl",
        "kind": "http",
        "url": url,
        "status": status,
        "attempt": attempt,
        "attempts": attempts,
        "argv": argv,
    }
    append_call(entry)

    output = options.get("output")
    if output:
        target = Path(output)
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(body, encoding="utf-8")
    else:
        sys.stdout.write(body)

    write_out = options.get("write_out")
    if write_out:
        rendered = (
            write_out.replace("%{http_code}", str(status))
            .replace("%{response_code}", str(status))
            .replace("%{url_effective}", url)
            .replace("\\n", "\n")
            .replace("\\t", "\t")
        )
        sys.stdout.write(rendered)

    if options.get("fail") and status >= 400:
        if options.get("show_error") and not options.get("silent"):
            print(f"fake curl: HTTP {status}", file=sys.stderr)
        return 22
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
