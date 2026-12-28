#!/bin/bash
# Run as root on the prepared host. systemd reads passwords from tmpfs without
# shell evaluation, login arguments, or access by the reverse proxy.
set -euo pipefail
cd /opt/xorus/current
for file in /etc/xorus-stage/{network,api,tls}.env /run/xorus-boot.env; do
  [[ $(stat -c '%u:%a' "$file") == 0:600 ]]
done
mountpoint -q /mnt/xorus-vault
systemd-analyze verify /etc/systemd/system/xorus-{stage,edge,archive}.service /etc/systemd/system/xorus-archive.timer
systemd-run --pipe --wait --collect --uid=xorus-stage --working-directory=/opt/xorus/current \
  -p PrivateNetwork=yes -p EnvironmentFile=/etc/xorus-stage/network.env \
  -p EnvironmentFile=/etc/xorus-stage/api.env -p EnvironmentFile=/run/xorus-boot.env \
  --setenv=STAGE_SYSTEMD=1 /usr/local/bin/bun --no-env-file server/staging.ts init
rm -- /run/xorus-boot.env
