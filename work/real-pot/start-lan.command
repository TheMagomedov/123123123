#!/bin/sh
set -e
cd "$(dirname "$0")"
if [ ! -x .venv/bin/python ]; then python3 -m venv .venv; fi
.venv/bin/python -m pip install --no-index --find-links lib pyserial==3.5
exec .venv/bin/python app.py --lan
