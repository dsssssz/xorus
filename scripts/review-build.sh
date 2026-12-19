#!/bin/sh
# Stage the existing build in .wbuild, leaving GitHub Pages in docs untouched.
set -eu
cd "$(dirname "$0")/.."
mkdir -p .wbuild/scripts
for dir in node_modules web shared worker; do
  if [ ! -e ".wbuild/$dir" ]; then ln -s "../$dir" ".wbuild/$dir"; fi
done
cp scripts/build-web.ts .wbuild/scripts/build-web.ts
bun .wbuild/scripts/build-web.ts
