package response

import (
	"net/http"

	"github.com/gin-gonic/gin"
)

type Envelope struct {
	Code    int         `json:"code"`
	Message string      `json:"message"`
	Result  interface{} `json:"result,omitempty"`
	Error   string      `json:"error,omitempty"`
}

type Metadata struct {
	Page       int   `json:"page"`
	Limit      int   `json:"limit"`
	TotalItems int64 `json:"total_items"`
	TotalPages int   `json:"total_pages"`
	HasNext    bool  `json:"has_next"`
	HasPrev    bool  `json:"has_prev"`
}

type PageResult struct {
	Data     interface{} `json:"data"`
	Metadata Metadata    `json:"metadata"`
}

func Success(c *gin.Context, status int, message string, result interface{}) {
	c.JSON(status, Envelope{Code: status, Message: message, Result: result})
}
func Paginated(c *gin.Context, message string, data interface{}, page, limit int, total int64) {
	pages := 0
	if limit > 0 {
		pages = int((total + int64(limit) - 1) / int64(limit))
	}
	Success(c, http.StatusOK, message, PageResult{Data: data, Metadata: Metadata{
		Page: page, Limit: limit, TotalItems: total, TotalPages: pages,
		HasNext: page < pages, HasPrev: page > 1,
	}})
}
func Error(c *gin.Context, status int, message, detail string) {
	c.AbortWithStatusJSON(status, Envelope{Code: status, Message: message, Error: detail})
}
