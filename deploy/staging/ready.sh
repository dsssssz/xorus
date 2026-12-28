#!/bin/bash
for i in {1..20}; do
  /usr/local/bin/bun --no-env-file server/staging.ts health && exit 0
  sleep 1
done
exit 1
