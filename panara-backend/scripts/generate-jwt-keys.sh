#!/usr/bin/env sh
set -eu
mkdir -p keys
openssl genpkey -algorithm RSA -out keys/private.pem -pkeyopt rsa_keygen_bits:3072
openssl rsa -pubout -in keys/private.pem -out keys/public.pem
echo "RS256 keys generated in ./keys"
