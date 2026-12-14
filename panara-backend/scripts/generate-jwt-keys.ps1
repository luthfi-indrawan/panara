New-Item -ItemType Directory -Force keys | Out-Null
openssl genpkey -algorithm RSA -out keys/private.pem -pkeyopt rsa_keygen_bits:3072
openssl rsa -pubout -in keys/private.pem -out keys/public.pem
Write-Host "RS256 keys generated in ./keys"
