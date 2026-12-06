package controller

import (
	"auth-service/types"
	"context"
)

type IController interface {
	UserOAuth(context.Context, *types.RequestUserOAuth, string, string) (*types.ResponseUserOAuth, error)
	AdminLogin(context.Context, *types.RequestAdminLogin, string, string) (*types.ResponseAdminLogin, error)
	Refresh(context.Context, *types.RequestRefresh, string, string) (*types.ResponseRefresh, error)
	Logout(context.Context, *types.RequestLogout, string) (*types.ResponseLogout, error)
	GetSessions(context.Context, *types.RequestGetSessions) (*types.ResponseGetSessions, error)
	DeleteSession(context.Context, *types.RequestDeleteSession) (*types.ResponseDeleteSession, error)
}
