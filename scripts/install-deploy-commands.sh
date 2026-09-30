#!/usr/bin/env bash
set -euo pipefail

repository_root="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
profile_path="${BASH_PROFILE:-$HOME/.bashrc}"
profile_directory="$(dirname -- "$profile_path")"
mkdir -p -- "$profile_directory"
temporary_profile="$(mktemp "$profile_directory/.deploy-profile.XXXXXX")"
trap 'rm -f -- "$temporary_profile"' EXIT

start_marker='# >>> chords-app-v5 deployment commands >>>'
end_marker='# <<< chords-app-v5 deployment commands <<<'
if [[ -f "$profile_path" ]]; then
  awk -v start="$start_marker" -v end="$end_marker" '
    $0 == start { skip = 1; next }
    $0 == end { skip = 0; next }
    !skip { print }
  ' "$profile_path" > "$temporary_profile"
fi

{
  printf '%s\n' "$start_marker"
  printf 'export PATH="%s/scripts:$PATH"\n' "$repository_root"
  printf '%s\n' "$end_marker"
} >> "$temporary_profile"

chmod --reference="$profile_path" "$temporary_profile" 2>/dev/null || chmod 644 "$temporary_profile"
mv -- "$temporary_profile" "$profile_path"
trap - EXIT
printf 'Installed deploy-dev and deploy-prod in %s\n' "$profile_path"
printf 'Run: source %s\n' "$profile_path"
