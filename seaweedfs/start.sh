#!/bin/sh
# Starts SeaweedFS with S3 keys: without a config it lets anyone read and
# write every bucket. The keys come from .env (SEAWEEDFS_ACCESS_KEY / _SECRET_KEY).
set -eu

: "${S3_ACCESS_KEY:?missing}"
: "${S3_SECRET_KEY:?missing}"

umask 077
cat > /tmp/s3.json <<EOF
{
  "identities": [
    {
      "name": "backend",
      "credentials": [{ "accessKey": "${S3_ACCESS_KEY}", "secretKey": "${S3_SECRET_KEY}" }],
      "actions": ["Admin", "Read", "Write", "List", "Tagging"]
    }
  ]
}
EOF
chown seaweed:seaweed /tmp/s3.json

exec /entrypoint.sh server -s3 -s3.config=/tmp/s3.json -dir=/data
