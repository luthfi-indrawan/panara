import React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Monitor, Smartphone, Trash2 } from "lucide-react";
import { authService } from "@/services/auth.service";
import { formatDateTimeWIB } from "@/lib/format";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import {
  EditorialSkeleton,
  ErrorState,
  EmptyState,
} from "@/components/ui/States";

export function SessionsPanel() {
  const queryClient = useQueryClient();

  const {
    data: sessions = [],
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ["auth-sessions"],
    queryFn: () => authService.getActiveSessions(),
  });

  const revokeMutation = useMutation({
    mutationFn: (sessionId) => authService.revokeSession(sessionId),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ["auth-sessions"] }),
  });

  if (isLoading) return <EditorialSkeleton rows={3} />;
  if (isError) return <ErrorState error={error} onRetry={refetch} />;
  if (!sessions.length) {
    return <EmptyState title="Tidak ada sesi aktif" />;
  }

  return (
    <div className="divide-y divide-hairline">
      {sessions.map((s) => {
        const isMobile = /mobile|android|iphone/i.test(s.user_agent || "");
        const Icon = isMobile ? Smartphone : Monitor;
        return (
          <div
            key={s.session_id}
            className="py-4 flex flex-wrap items-center justify-between gap-4"
          >
            <div className="flex items-start gap-3 min-w-0">
              <span className="p-2 bg-surface-subtle rounded-[2px] text-navy shrink-0">
                <Icon className="w-4 h-4" />
              </span>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <p className="text-sm font-medium text-ink-primary truncate max-w-md">
                    {s.user_agent || "Perangkat tidak diketahui"}
                  </p>
                  {s.is_current_session && (
                    <Badge variant="normal">Sesi Ini</Badge>
                  )}
                </div>
                <p className="text-xs font-mono text-ink-muted mt-0.5">
                  IP: {s.ip_address || "-"} · Login:{" "}
                  {formatDateTimeWIB(s.created_at)}
                </p>
              </div>
            </div>
            {!s.is_current_session && (
              <Button
                variant="subtle"
                size="sm"
                disabled={revokeMutation.isPending}
                onClick={() => revokeMutation.mutate(s.session_id)}
              >
                <Trash2 className="w-3.5 h-3.5 text-anomaly-high" />
                Cabut Sesi
              </Button>
            )}
          </div>
        );
      })}
    </div>
  );
}
