#!/usr/bin/env python3
"""`gh` simulado: responde a consulta do topo da main sem rede nem credenciais."""
from __future__ import annotations

import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from fake_common import append_call, read_state, scenario  # noqa: E402


def main() -> int:
    argv = sys.argv[1:]
    data = scenario()
    entry: dict = {"tool": "gh", "kind": "gh.other", "argv": argv}

    if argv[:1] == ["api"]:
        entry["kind"] = "gh.api"
        entry["endpoint"] = argv[1] if len(argv) > 1 else ""
        append_call(entry)

        code = int(data.get("ghExit", 0))
        if code:
            print(f"gh: {data.get('ghError', 'HTTP 500: Internal Server Error')}", file=sys.stderr)
            return code

        # O estado `mainSha` é gravado pelo docker simulado quando o cenário
        # pede que a main avance durante a exportação do OCI.
        main_sha = read_state("mainSha", None) or data.get("mainSha") or os.environ.get("COMMIT_SHA") or ("1" * 40)
        print(main_sha)
        return 0

    append_call(entry)
    print("fake gh: comando não simulado", file=sys.stderr)
    return 96


if __name__ == "__main__":
    raise SystemExit(main())
