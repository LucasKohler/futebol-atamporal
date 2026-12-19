#!/usr/bin/env python3
"""`gcloud` simulado: registra chamadas e responde por cenário, sem rede."""
from __future__ import annotations

import json
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from fake_common import (  # noqa: E402
    append_call,
    bool_flag,
    flag_value,
    flag_values,
    scenario,
    secret_map,
)


def positional_after(argv: list[str], token: str) -> str | None:
    try:
        index = argv.index(token)
    except ValueError:
        return None
    for candidate in argv[index + 1 :]:
        if not candidate.startswith("-"):
            return candidate
    return None


def classify(argv: list[str]) -> str:
    if "secrets" in argv and "access" in argv:
        return "secrets.access"
    if "artifacts" in argv and "docker" in argv:
        if "tags" in argv and "list" in argv:
            return "artifacts.tags.list"
        if "images" in argv and "delete" in argv:
            return "images.delete"
        if "images" in argv and "list" in argv:
            return "images.list"
        return "artifacts.images.describe"
    if "builds" in argv and "submit" in argv:
        return "builds.submit"
    if "builds" in argv and "describe" in argv:
        return "builds.describe"
    if "run" in argv and "jobs" in argv and "execute" in argv:
        return "jobs.execute"
    if "run" in argv and "jobs" in argv and ("deploy" in argv or "update" in argv):
        return "jobs.deploy"
    if "run" in argv and "services" in argv and "update-traffic" in argv:
        return "traffic.update"
    if "run" in argv and "revisions" in argv and "describe" in argv:
        return "revisions.describe"
    if "run" in argv and "services" in argv and "describe" in argv:
        return "run.describe"
    if "run" in argv and "services" in argv and "update" in argv and flag_value(argv, "--image"):
        # Atualização do serviço existente com nova imagem (candidata).
        return "run.update"
    if "run" in argv and "deploy" in argv:
        return "run.deploy"
    if "run" in argv and "services" in argv and ("update" in argv or "replace" in argv):
        return "run.services.update"
    if "auth" in argv:
        return "auth"
    if "config" in argv:
        return "config"
    return "other"


def main() -> int:
    argv = sys.argv[1:]
    data = scenario()
    kind = classify(argv)
    entry: dict = {"tool": "gcloud", "kind": kind, "argv": argv}
    entry["project"] = flag_value(argv, "--project") or os.environ.get("CLOUDSDK_CORE_PROJECT")
    entry["region"] = flag_value(argv, "--region")
    entry["format"] = flag_value(argv, "--format")
    entry["image"] = flag_value(argv, "--image")
    secrets = secret_map(flag_value(argv, "--set-secrets"))
    if secrets:
        entry["secrets"] = secrets
    env_vars = flag_values(argv, "--set-env-vars", "--update-env-vars")
    if env_vars:
        entry["envVars"] = env_vars
    job_args = flag_values(argv, "--args")
    if job_args:
        entry["jobArgs"] = job_args
    entry["wait"] = bool_flag(argv, "--wait")
    entry["noTraffic"] = bool_flag(argv, "--no-traffic")
    entry["revisionSuffix"] = flag_value(argv, "--revision-suffix")
    entry["tag"] = flag_value(argv, "--tag")
    entry["toRevisions"] = flag_value(argv, "--to-revisions")
    entry["ingress"] = flag_value(argv, "--ingress")

    if kind in ("jobs.deploy", "jobs.execute"):
        token = "execute" if kind == "jobs.execute" else ("deploy" if "deploy" in argv else "update")
        entry["name"] = positional_after(argv, token)
    elif kind == "run.deploy":
        entry["name"] = positional_after(argv, "deploy")
    elif kind in ("run.describe", "traffic.update", "run.services.update", "run.update"):
        token = "describe" if kind == "run.describe" else ("update-traffic" if kind == "traffic.update" else "update")
        entry["name"] = positional_after(argv, token)
    elif kind.startswith("artifacts."):
        entry["reference"] = next(
            (arg for arg in argv if "/" in arg and not arg.startswith("-") and arg not in argv[:2]),
            None,
        )

    candidate = data.get("candidateRevision", "deploy-api-00002-candidate")
    previous = data.get("previousRevision", "deploy-api-00001-previous")
    digest = data.get("digest") or os.environ.get("DEPLOY_FAKE_DIGEST") or ("sha256:" + "b" * 64)
    entry["digest"] = digest
    entry["candidateRevision"] = candidate
    entry["previousRevision"] = previous

    if kind == "secrets.access":
        append_call(entry)
        print("fake gcloud: leitura de valor de segredo é proibida no harness", file=sys.stderr)
        return 99

    if kind.startswith("artifacts."):
        existing = data.get("existingDigests") or {}
        reference = entry.get("reference") or ""
        found = data.get("existingDigest") or existing.get(reference)
        if not found and existing:
            # Qualquer referência com o mesmo sufixo de tag conta como reuso.
            for key, value in existing.items():
                if key and (key in reference or reference.endswith(key)):
                    found = value
                    break
        entry["found"] = bool(found)
        append_call(entry)
        if not found:
            # Padrão: a mensagem que o gcloud real devolve para tag inexistente.
            missing = data.get("artifactsMissingStderr") or (
                "ERROR: (gcloud.artifacts.docker.images.describe) Image not found."
                "A valid container image can be referenced by tag or digest"
            )
            print(missing, file=sys.stderr)
            return 1
        print(found)
        return int(data.get("artifactsExit", 0))

    if kind == "images.list":
        append_call(entry)
        print("\n".join(data.get("images", [])))
        return 0

    if kind == "images.delete":
        entry["reference"] = positional_after(argv, "delete")
        append_call(entry)
        return int(data.get("imageDeleteExit", 0))

    if kind == "revisions.describe":
        append_call(entry)
        print(f"repo/image@{data.get('servingDigest', '')}")
        return 0

    if kind == "builds.submit":
        append_call(entry)
        code = int(data.get("buildExit", 0))
        if code:
            print("ERROR: (gcloud.builds.submit) build failed", file=sys.stderr)
            return code
        print(f"PUSHED {digest}")
        return 0

    if kind == "builds.describe":
        append_call(entry)
        print(digest)
        return 0

    if kind == "jobs.execute":
        append_call(entry)
        if data.get("missingJob"):
            print(
                f"ERROR: (gcloud.run.jobs.execute) Cannot find job [{entry.get('name')}] in region [{entry.get('region')}].",
                file=sys.stderr,
            )
            return 1
        code = int(data.get("migrateExit", 0))
        if code:
            print("ERROR: (gcloud.run.jobs.execute) job execution failed", file=sys.stderr)
            return code
        if entry["wait"]:
            print("Execution has successfully completed.")
        else:
            print("Execution started.")
        return 0

    if kind == "jobs.deploy":
        append_call(entry)
        if data.get("missingJob"):
            print(
                f"ERROR: (gcloud.run.jobs.update) Cannot find job [{entry.get('name')}] in region [{entry.get('region')}].",
                file=sys.stderr,
            )
            return 1
        failure = data.get("jobUpdateFailure")
        if failure:
            print(failure, file=sys.stderr)
            return int(data.get("jobDeployExit") or 1)
        code = int(data.get("jobDeployExit", 0))
        if code:
            print("ERROR: (gcloud.run.jobs.update) failed", file=sys.stderr)
            return code
        print(f"Job [{entry.get('name')}] has been updated.")
        return 0

    if kind in ("run.deploy", "run.update"):
        append_call(entry)
        if data.get("missingService"):
            print(
                f"ERROR: (gcloud.run.services.update) Cannot find service [{entry.get('name')}] in region [{entry.get('region')}].",
                file=sys.stderr,
            )
            return 1
        failure = data.get("serviceUpdateFailure")
        if failure:
            print(failure, file=sys.stderr)
            return int(data.get("deployExit") or 1)
        code = int(data.get("deployExit", 0))
        if code:
            print("ERROR: (gcloud.run.services.update) revision failed to become ready", file=sys.stderr)
            return code
        fmt = entry.get("format") or ""
        if "json" in fmt:
            print(json.dumps({"status": {"latestCreatedRevisionName": candidate, "url": data.get("serviceUrl", "https://api.example")}}))
        elif "latestCreatedRevisionName" in fmt or "revisionName" in fmt:
            print(candidate)
        else:
            print(f"Service [{entry.get('name')}] revision [{candidate}] has been updated.")
        return 0

    if kind == "run.describe":
        append_call(entry)
        if data.get("missingService"):
            print(
                f"ERROR: (gcloud.run.services.describe) Cannot find service [{entry.get('name')}] in region [{entry.get('region')}].",
                file=sys.stderr,
            )
            return 1
        code = int(data.get("describeExit", 0))
        if code:
            print("ERROR: (gcloud.run.services.describe) not found", file=sys.stderr)
            return code
        fmt = entry.get("format") or ""
        if "json" in fmt:
            print(
                json.dumps(
                    {
                        "status": {
                            "traffic": [{"revisionName": previous, "percent": 100}],
                            "latestCreatedRevisionName": candidate,
                            "url": data.get("serviceUrl", "https://api.example"),
                        }
                    }
                )
            )
        elif "url" in fmt:
            print(data.get("serviceUrl", "https://api.example"))
        elif "traffic" in fmt or "revision" in fmt:
            print(previous)
        else:
            print(f"Service [{entry.get('name')}] status")
        return 0

    if kind == "traffic.update":
        append_call(entry)
        if data.get("missingService"):
            print(
                f"ERROR: (gcloud.run.services.update-traffic) Cannot find service [{entry.get('name')}] in region [{entry.get('region')}].",
                file=sys.stderr,
            )
            return 1
        code = int(data.get("trafficExit", 0))
        if code:
            print("ERROR: (gcloud.run.services.update-traffic) failed", file=sys.stderr)
            return code
        print("Traffic has been updated.")
        return 0

    if kind == "run.services.update":
        append_call(entry)
        if data.get("missingService"):
            print(
                f"ERROR: (gcloud.run.services.update) Cannot find service [{entry.get('name')}] in region [{entry.get('region')}].",
                file=sys.stderr,
            )
            return 1
        code = int(data.get("ingressExit", data.get("serviceUpdateExit", 0)))
        if code:
            print("ERROR: (gcloud.run.services.update) failed", file=sys.stderr)
            return code
        print("Service has been updated.")
        return 0

    if kind == "auth":
        append_call(entry)
        print("fake-access-token")
        return 0

    append_call(entry)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
