#!/bin/sh
# Copies the project to hightide, builds the image there, and (re)starts the container.
set -eu
cd "$(dirname "$0")"
host=${1:-hightide}
dir=yale-menus

ssh "$host" "mkdir -p $dir && chmod 700 $dir"
rsync -az --delete --exclude .git --exclude .env --exclude node_modules --exclude dist --exclude data \
  --exclude test-results --exclude playwright-report --exclude .impeccable ./ "$host:$dir/"
ssh "$host" "umask 077; cat > $dir/.env" < .env
ssh "$host" "cd $dir && docker build -q -t yale-menus:latest . && docker compose up -d --no-build"
