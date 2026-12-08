# Sourced via BASH_ENV: garante que os fakes vençam binários nativos
# (por exemplo /usr/bin/docker e /usr/bin/curl no WSL). Duplicar a entrada no
# PATH é inofensivo; o importante é ela vir primeiro.
_fake_bin_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PATH="$_fake_bin_dir:$PATH"
export PATH
