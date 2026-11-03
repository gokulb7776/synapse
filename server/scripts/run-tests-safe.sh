#!/usr/bin/env bash
set -e

echo "⏳ Waiting for Neo4j to be healthy (http://localhost:7474)..."
for i in {1..30}; do
  if curl -s -f http://localhost:7474 > /dev/null 2>&1; then
    echo "✅ Neo4j is ready!"
    break
  fi
  sleep 1
done

# Ensure driver can connect cleanly
sleep 2

cd /home/gokulb/project7/server
echo "🧪 Running unit tests (npm test)..."
npm test

echo "🧪 Running integration tests (npm run test:integration)..."
npm run test:integration

echo "📊 Checking demo user note count..."
node scripts/check-demo-count.js
