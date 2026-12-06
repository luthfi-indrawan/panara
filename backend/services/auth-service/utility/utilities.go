package utilities

import (
	"net/http"

	"github.com/gin-gonic/gin"
)

type FieldError struct {
	Field  string `json:"field"`
	Reason string `json:"reason"`
}
type SuccessResponse[T any] struct {
	Code    string `json:"code"`
	Message string `json:"message"`
	Result  T      `json:"result"`
}
type ErrorResponse struct {
	Code    string       `json:"code"`
	Message string       `json:"message"`
	Errors  []FieldError `json:"errors"`
}

func Success[T any](c *gin.Context, status int, code, message string, result T) {
	c.JSON(status, SuccessResponse[T]{Code: code, Message: message, Result: result})
}
func Fail(c *gin.Context, status int, code, message string) {
	c.JSON(status, ErrorResponse{Code: code, Message: message, Errors: nil})
}
func ValidationFail(c *gin.Context, message string, fields []FieldError) {
	c.JSON(http.StatusBadRequest, ErrorResponse{Code: "VALIDATION_ERROR", Message: message, Errors: fields})
}
