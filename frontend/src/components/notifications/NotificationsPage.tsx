"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Bell, CheckCheck, ExternalLink, Loader2 } from "lucide-react";
import { cn } from "@/lib/cn";
import { PageContainer } from "@/components/layout/PageContainer";
import { Card, CardBody } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { useNotificationStore } from "@/store/notification.store";

export function NotificationsPage() {
  const router = useRouter();
  const { notifications, loading, fetchNotifications, markAsRead, markAllAsRead } = useNotificationStore();

  React.useEffect(() => {
    fetchNotifications(1);
  }, [fetchNotifications]);

  const handleClick = async (n: typeof notifications[0]) => {
    if (!n.isRead) await markAsRead(n.id);
    if (n.link) router.push(n.link);
  };

  const timeAgo = (date: string) => {
    const diff = Date.now() - new Date(date).getTime();
    const mins = Math.floor(diff / 60000);
    if (mins < 1) return "just now";
    if (mins < 60) return `${mins}m ago`;
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return `${hrs}h ago`;
    const days = Math.floor(hrs / 24);
    if (days < 7) return `${days}d ago`;
    return new Date(date).toLocaleDateString();
  };

  return (
    <PageContainer
      title="Notifications"
      subtitle="Stay updated with your latest activity"
      actions={
        notifications.some((n) => !n.isRead) ? (
          <Button variant="ghost" size="sm" onClick={markAllAsRead} leftIcon={<CheckCheck size={14} />}>
            Mark all read
          </Button>
        ) : undefined
      }
    >
      {loading && notifications.length === 0 ? (
        <div className="flex items-center justify-center py-24">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
        </div>
      ) : notifications.length === 0 ? (
        <EmptyState
          icon={<Bell size={32} />}
          title="No notifications yet"
          description="We'll notify you when something arrives"
        />
      ) : (
        <Card>
          <CardBody className="pt-0 p-0">
            <div className="px-4 py-3 border-b border-border/50">
              <p className="text-xs font-medium text-text-secondary">
                {notifications.length} notification{notifications.length !== 1 ? "s" : ""}
              </p>
            </div>
            {notifications.map((n) => (
              <button
                key={n.id}
                onClick={() => handleClick(n)}
                className={cn(
                  "flex w-full items-start gap-3 px-4 py-4 text-left transition-colors border-b border-border/50 last:border-0 active:bg-surface-overlay sm:hover:bg-surface-overlay",
                  !n.isRead && "bg-primary/[0.04]",
                )}
              >
                <span className={cn(
                  "mt-1.5 h-3 w-3 shrink-0 rounded-full ring-2 ring-surface",
                  n.isRead ? "bg-border ring-surface" : "bg-primary ring-primary/20",
                )} />
                <div className="flex-1 min-w-0">
                  <div className="flex items-start justify-between gap-2">
                    <p className={cn("text-sm leading-snug", n.isRead ? "text-text-secondary" : "font-semibold text-text-primary")}>{n.title}</p>
                    {n.link && <ExternalLink size={12} className="shrink-0 mt-1 text-text-disabled" />}
                  </div>
                  <p className="text-xs text-text-secondary mt-0.5 line-clamp-3 leading-relaxed">{n.body}</p>
                  <p className="text-[10px] text-text-disabled mt-1.5">{timeAgo(n.createdAt)}</p>
                </div>
              </button>
            ))}
          </CardBody>
        </Card>
      )}
    </PageContainer>
  );
}
