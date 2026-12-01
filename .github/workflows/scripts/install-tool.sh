#!/usr/bin/env bash
set -euo pipefail

# Pinned upstream release assets. Verify before executing or extracting them.
tool="${1:?Usage: install-tool.sh gitleaks|hadolint|trivy|actionlint|shellcheck|terraform}"
case "$tool" in
  gitleaks)
    url='https://github.com/gitleaks/gitleaks/releases/download/v8.30.1/gitleaks_8.30.1_linux_x64.tar.gz'
    checksum='551f6fc83ea457d62a0d98237cbad105af8d557003051f41f3e7ca7b3f2470eb'
    kind='archive'
    member='gitleaks'
    ;;
  hadolint)
    url='https://github.com/hadolint/hadolint/releases/download/v2.15.1/hadolint-linux-x86_64'
    checksum='c7187db94eeeeca956519a6af171adc31453941a1e777961f6e680f697c8c507'
    kind='binary'
    ;;
  trivy)
    url='https://github.com/aquasecurity/trivy/releases/download/v0.76.2/trivy_0.76.2_Linux-64bit.tar.gz'
    checksum='bc0fc726e017b8927a62b2d3531d7a84ee01769daf5c99ed866dced54089fdbf'
    kind='archive'
    member='trivy'
    ;;
  actionlint)
    url='https://github.com/rhysd/actionlint/releases/download/v1.7.12/actionlint_1.7.12_linux_amd64.tar.gz'
    checksum='8aca8db96f1b94770f1b0d72b6dddcb1ebb8123cb3712530b08cc387b349a3d8'
    kind='archive'
    member='actionlint'
    ;;
  shellcheck)
    url='https://github.com/koalaman/shellcheck/releases/download/v0.11.0/shellcheck-v0.11.0.linux.x86_64.tar.xz'
    checksum='8c3be12b05d5c177a04c29e3c78ce89ac86f1595681cab149b65b97c4e227198'
    kind='archive'
    member='shellcheck-v0.11.0/shellcheck'
    ;;
  terraform)
    url='https://releases.hashicorp.com/terraform/1.17.2/terraform_1.17.2_linux_amd64.zip'
    checksum='e6f16b2f0b137ee5729caa8c4e79a3bae4ee261acd198a1fcfa8584a6296605b'
    kind='zip'
    member='terraform'
    ;;
  *) printf 'Unsupported tool: %s\n' "$tool" >&2; exit 2 ;;
esac

if [[ "$(uname -s)" != Linux || "$(uname -m)" != x86_64 ]]; then
  printf 'This installer supports Linux x86_64 runners only.\n' >&2
  exit 2
fi

temp_dir="$(mktemp -d)"
trap 'rm -rf "$temp_dir"' EXIT
curl --fail --silent --show-error --location --retry 3 \
  --connect-timeout 15 --max-time 180 "$url" --output "$temp_dir/download"
printf '%s  %s\n' "$checksum" "$temp_dir/download" | sha256sum --check --status

install_dir="${CI_TOOLS_DIR:-${RUNNER_TEMP:-/tmp}/chatapp-ci-tools}"
mkdir -p "$install_dir"
if [[ "$kind" == archive ]]; then
  tar -xf "$temp_dir/download" -C "$temp_dir" "$member"
  install -m 0755 "$temp_dir/$member" "$install_dir/$tool"
elif [[ "$kind" == zip ]]; then
  unzip -o -q "$temp_dir/download" "$member" -d "$temp_dir"
  install -m 0755 "$temp_dir/$member" "$install_dir/$tool"
else
  install -m 0755 "$temp_dir/download" "$install_dir/$tool"
fi

if [[ -n "${GITHUB_PATH:-}" ]]; then
  printf '%s\n' "$install_dir" >> "$GITHUB_PATH"
fi
printf 'Installed %s at %s\n' "$tool" "$install_dir/$tool"
