#!/usr/bin/env bash
# Runs bench.ts for every scenario, 4 processes at a time (same parallelism as tools/autorun on a 4-core box).
# Usage: tools/world-prototype/run-bench.sh [years]   (from the repo root)
set -u
out=tools/world-prototype/work/bench
mkdir -p "$out"
years=${1:-74}
for seed in 1 2; do
  for sc in baseline asia-tiered world-tiered world-uniform; do
    node_modules/.bin/tsx tools/world-prototype/bench.ts "$sc" "$years" "world-bench-$seed" > "$out/$sc-$seed.json" 2> "$out/$sc-$seed.err" &
  done
  wait
done
cat "$out"/*.json
