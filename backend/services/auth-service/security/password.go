package security

import (
	"crypto/subtle"
	"encoding/base64"
	"fmt"
	"strconv"
	"strings"

	"golang.org/x/crypto/argon2"
)

// VerifyArgon2id accepts PHC strings in the form:
// $argon2id$v=19$m=65536,t=3,p=2$<base64-salt>$<base64-hash>
func VerifyArgon2id(password, encoded string) bool {
	parts := strings.Split(encoded, "$")
	if len(parts) != 6 || parts[1] != "argon2id" || parts[2] != "v=19" {
		return false
	}

	params := map[string]uint32{}
	for _, item := range strings.Split(parts[3], ",") {
		kv := strings.SplitN(item, "=", 2)
		if len(kv) != 2 {
			return false
		}
		n, err := strconv.ParseUint(kv[1], 10, 32)
		if err != nil {
			return false
		}
		params[kv[0]] = uint32(n)
	}
	memory, okM := params["m"]
	iterations, okT := params["t"]
	parallelism, okP := params["p"]
	if !okM || !okT || !okP || memory < 8*parallelism || memory > 256*1024 ||
		iterations == 0 || iterations > 10 || parallelism == 0 || parallelism > 16 {
		return false
	}

	salt, err := base64.RawStdEncoding.DecodeString(parts[4])
	if err != nil {
		salt, err = base64.StdEncoding.DecodeString(parts[4])
		if err != nil {
			return false
		}
	}
	expected, err := base64.RawStdEncoding.DecodeString(parts[5])
	if err != nil {
		expected, err = base64.StdEncoding.DecodeString(parts[5])
		if err != nil {
			return false
		}
	}
	if len(salt) < 8 || len(expected) < 16 || len(expected) > 64 {
		return false
	}

	actual := argon2.IDKey([]byte(password), salt, iterations, memory, uint8(parallelism), uint32(len(expected)))
	return subtle.ConstantTimeCompare(actual, expected) == 1
}

func HashArgon2id(password string) (string, error) {
	if password == "" {
		return "", fmt.Errorf("password cannot be empty")
	}
	const memory uint32 = 64 * 1024
	const iterations uint32 = 3
	const parallelism uint8 = 2
	salt := make([]byte, 16)
	if _, err := randRead(salt); err != nil {
		return "", err
	}
	hash := argon2.IDKey([]byte(password), salt, iterations, memory, parallelism, 32)
	enc := base64.RawStdEncoding
	return fmt.Sprintf("$argon2id$v=19$m=%d,t=%d,p=%d$%s$%s",
		memory, iterations, parallelism, enc.EncodeToString(salt), enc.EncodeToString(hash)), nil
}
