package storage

import (
	"bytes"
	"context"
	"fmt"
	"io"
	"mime"
	"net/http"
	"net/url"
	"path"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/panara/backend/internal/config"
)

type Client struct {
	baseURL, serviceKey, privateBucket string
	httpClient                         *http.Client
}

func NewSupabaseStorage(cfg *config.Config) *Client {
	return &Client{
		baseURL: cfg.SupabaseURL, serviceKey: cfg.SupabaseServiceRoleKey, privateBucket: cfg.RawBucket,
		httpClient: &http.Client{Timeout: 90 * time.Second},
	}
}

func (s *Client) Upload(ctx context.Context, bucket, originalName string, body io.Reader, size int64, contentType string) (string, error) {
	if s.baseURL == "" || s.serviceKey == "" {
		return "", fmt.Errorf("Supabase Storage is not configured")
	}
	ext := path.Ext(originalName)
	name := uuid.NewString() + strings.ToLower(ext)
	objectPath := "uploads/" + time.Now().UTC().Format("2006/01/02") + "/" + name
	endpoint := s.baseURL + "/storage/v1/object/" + url.PathEscape(bucket) + "/" + objectPath
	payload, err := io.ReadAll(io.LimitReader(body, size+1))
	if err != nil {
		return "", err
	}
	if int64(len(payload)) > size {
		return "", fmt.Errorf("file exceeds allowed size")
	}
	if contentType == "" {
		contentType = mime.TypeByExtension(ext)
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, bytes.NewReader(payload))
	if err != nil {
		return "", err
	}
	req.Header.Set("Authorization", "Bearer "+s.serviceKey)
	req.Header.Set("apikey", s.serviceKey)
	req.Header.Set("Content-Type", contentType)
	req.Header.Set("x-upsert", "false")
	res, err := s.httpClient.Do(req)
	if err != nil {
		return "", err
	}
	defer res.Body.Close()
	if res.StatusCode < 200 || res.StatusCode >= 300 {
		b, _ := io.ReadAll(io.LimitReader(res.Body, 4096))
		return "", fmt.Errorf("Supabase Storage upload failed (%d): %s", res.StatusCode, string(b))
	}
	if bucket == s.privateBucket {
		return "supabase://" + bucket + "/" + objectPath, nil
	}
	return s.baseURL + "/storage/v1/object/public/" + url.PathEscape(bucket) + "/" + objectPath, nil
}

func (s *Client) Download(ctx context.Context, bucket, objectRef string) ([]byte, error) {
	if s.baseURL == "" || s.serviceKey == "" {
		return nil, fmt.Errorf("Supabase Storage is not configured")
	}
	targetBucket, objectPath, err := s.resolveBucketAndPath(bucket, objectRef)
	if err != nil {
		return nil, err
	}
	endpoint := s.baseURL + "/storage/v1/object/" + url.PathEscape(targetBucket) + "/" + escapeObjectPath(objectPath)
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, endpoint, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("Authorization", "Bearer "+s.serviceKey)
	req.Header.Set("apikey", s.serviceKey)

	res, err := s.httpClient.Do(req)
	if err != nil {
		return nil, err
	}
	defer res.Body.Close()
	if res.StatusCode < 200 || res.StatusCode >= 300 {
		b, _ := io.ReadAll(io.LimitReader(res.Body, 4096))
		return nil, fmt.Errorf("Supabase Storage download failed (%d): %s", res.StatusCode, string(b))
	}
	return io.ReadAll(res.Body)
}

func (s *Client) resolveBucketAndPath(defaultBucket, objectRef string) (string, string, error) {
	ref := strings.TrimSpace(objectRef)
	if ref == "" {
		return "", "", fmt.Errorf("object path is empty")
	}
	if strings.HasPrefix(ref, "supabase://") {
		trimmed := strings.TrimPrefix(ref, "supabase://")
		parts := strings.SplitN(trimmed, "/", 2)
		if len(parts) != 2 || parts[0] == "" || parts[1] == "" {
			return "", "", fmt.Errorf("invalid supabase storage URI: %s", ref)
		}
		return parts[0], parts[1], nil
	}
	publicPrefix := strings.TrimRight(s.baseURL, "/") + "/storage/v1/object/public/"
	if strings.HasPrefix(ref, publicPrefix) {
		trimmed := strings.TrimPrefix(ref, publicPrefix)
		parts := strings.SplitN(trimmed, "/", 2)
		if len(parts) != 2 || parts[0] == "" || parts[1] == "" {
			return "", "", fmt.Errorf("invalid public storage URL: %s", ref)
		}
		unescapedBucket, err := url.PathUnescape(parts[0])
		if err != nil {
			unescapedBucket = parts[0]
		}
		return unescapedBucket, parts[1], nil
	}
	if defaultBucket == "" {
		return "", "", fmt.Errorf("target bucket is required")
	}
	return defaultBucket, strings.TrimLeft(ref, "/"), nil
}

func escapeObjectPath(objectPath string) string {
	segments := strings.Split(strings.TrimLeft(objectPath, "/"), "/")
	for i, seg := range segments {
		segments[i] = url.PathEscape(seg)
	}
	return strings.Join(segments, "/")
}