#!/bin/sh
# Runs once when the self-hosted MongoDB volume is created: a least-privilege application user (readWrite on aioeh only).
set -eu
: "${MONGO_APP_PASSWORD:?MONGO_APP_PASSWORD must be set for the self-hosted database}"
mongosh --quiet -u "$MONGO_INITDB_ROOT_USERNAME" -p "$MONGO_INITDB_ROOT_PASSWORD" --authenticationDatabase admin <<JS
db.getSiblingDB('aioeh').createUser({ user: 'aioeh', pwd: '${MONGO_APP_PASSWORD}', roles: [{ role: 'readWrite', db: 'aioeh' }] });
JS
