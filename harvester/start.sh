#!/bin/sh
set -e
# Volume mount has already overlaid /app/theHarvester with the live source.
# Re-register as editable install so Python uses the mounted code (deps already in image).
pip install -e /app/theHarvester --no-deps --quiet 2>/dev/null || true
exec python -m theHarvester.restfulHarvest -H 0.0.0.0 -p 5000 --rate-limit 100/minute
