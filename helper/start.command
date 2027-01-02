#!/bin/bash
# Double-click to start the resume helper. Close the window to stop it.
cd "$(dirname "$0")" || exit 1
export PATH="$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
# get the latest version of the helper, if there is one
git pull --ff-only -q 2>/dev/null || true
(sleep 2; open "http://localhost:4317") &
# caffeinate keeps the Mac awake while the helper runs
exec caffeinate -i python3 helper.py
