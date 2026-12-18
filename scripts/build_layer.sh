#!/usr/bin/env bash
# Build the Python dependency layer for Lambda (Linux x86_64, Python 3.12) as layer/deps.zip.
# Run on Linux or macOS (or WSL). Windows can't resolve these for Linux because of pywin32 markers.
set -euo pipefail
cd "$(dirname "$0")/.."
rm -rf build/layer && mkdir -p build/layer/python
pip install -q --platform manylinux2014_x86_64 --implementation cp --python-version 3.12 \
  --only-binary=:all: --target build/layer/python -r layer/requirements.txt
find build/layer -name '__pycache__' -prune -exec rm -rf {} +
(cd build/layer && rm -f ../../layer/deps.zip && zip -qr9 ../../layer/deps.zip python)
du -h layer/deps.zip
