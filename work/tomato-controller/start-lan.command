#!/bin/sh
cd "$(dirname "$0")" || exit 1
if ! command -v node >/dev/null 2>&1; then
  printf '%s\n' 'Установите Node.js 24 с nodejs.org и снова откройте этот файл.'
  exit 1
fi
exec node server.mjs --lan
