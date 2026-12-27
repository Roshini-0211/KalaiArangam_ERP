"use client";

import { useState, useEffect, useCallback } from "react";
import { ChevronRight, MessageSquare, Loader2, RefreshCw, Search, X, User } from "lucide-react";
import { Button, Card, CardBody, Badge, StatCard, Skeleton, EmptyState, Select, Avatar } from "@/components/ui";
import { supportService, type SupportTicket, type SupportStats } from "@/services/support";
import { toast } from "sonner";
import { TicketChat } from "./TicketChat";

const STATUS_CONFIG: Record<string, { label: string; variant: "info" | "warning" | "success" | "danger"; color: string }> = {
  OPEN: { label: "Open", variant: "info", color: "bg-info/10 text-info" },
  IN_PROGRESS: { label: "In Progress", variant: "warning", color: "bg-warning/10 text-warning" },
  WAITING: { label: "Waiting", variant: "warning", color: "bg-warning/10 text-warning" },
  RESOLVED: { label: "Resolved", variant: "success", color: "bg-success/10 text-success" },
  CLOSED: { label: "Closed", variant: "danger", color: "bg-danger/10 text-danger" },
};

const PRIORITY_CONFIG: Record<string, { label: string; variant: "danger" | "warning" | "info" | "outline" }> = {
  CRITICAL: { label: "Critical", variant: "danger" },
  URGENT: { label: "Urgent", variant: "danger" },
  HIGH: { label: "High", variant: "warning" },
  MEDIUM: { label: "Medium", variant: "info" },
  LOW: { label: "Low", variant: "outline" },
};

export function AdminSupportView() {
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [stats, setStats] = useState<SupportStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedTicket, setSelectedTicket] = useState<SupportTicket | null>(null);
  const [messages, setMessages] = useState<any[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [statusFilter, setStatusFilter] = useState("");
  const [search, setSearch] = useState("");

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const [ticketResult, statsData] = await Promise.all([
        supportService.listTickets({ pageSize: 50, status: statusFilter || undefined }),
        supportService.getStats(),
      ]);
      setTickets(ticketResult.data);
      setStats(statsData);
    } catch {
      toast.error("Failed to load support data");
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => { fetchData(); }, [fetchData]);

  const openTicket = async (ticket: SupportTicket) => {
    setSelectedTicket(ticket);
    setLoadingMessages(true);
    try {
      const full = await supportService.getTicket(ticket.id);
      setMessages(full.messages ?? []);
    } catch {
      toast.error("Failed to load ticket details");
    } finally {
      setLoadingMessages(false);
    }
  };

  const handleSendMessage = async (message: string) => {
    if (!selectedTicket) return;
    await supportService.addMessage(selectedTicket.id, { message });
    const full = await supportService.getTicket(selectedTicket.id);
    setMessages(full.messages ?? []);
    setSelectedTicket(full);
    setTickets((prev) => prev.map((t) => (t.id === full.id ? full : t)));
    fetchData();
  };

  const handleUpdateMessage = async (messageId: string, newMessage: string) => {
    if (!selectedTicket) return;
    setMessages((prev) => prev.map((m) =>
      m.id === messageId ? { ...m, message: newMessage, updatedAt: new Date().toISOString() } : m
    ));
    supportService.updateMessage(selectedTicket.id, messageId, { message: newMessage }).catch(() => {});
  };

  const handleDeleteMessage = async (messageId: string) => {
    if (!selectedTicket) return;
    setMessages((prev) => prev.map((m) =>
      m.id === messageId ? { ...m, isDeleted: true } : m
    ));
    supportService.deleteMessage(selectedTicket.id, messageId).catch(() => {});
  };

  const handleStatusChange = async (ticket: SupportTicket, newStatus: string) => {
    try {
      await supportService.updateStatus(ticket.id, { status: newStatus });
      toast.success(`Ticket marked as ${newStatus}`);
      fetchData();
      if (selectedTicket?.id === ticket.id) {
        setSelectedTicket((prev) => prev ? { ...prev, status: newStatus as any } : null);
      }
    } catch {
      toast.error("Failed to update status");
    }
  };

  const filteredTickets = tickets.filter((t) => {
    const matchesSearch = !search || t.subject.toLowerCase().includes(search.toLowerCase()) || t.ticketNo?.toLowerCase().includes(search.toLowerCase()) || t.user?.name?.toLowerCase().includes(search.toLowerCase());
    return matchesSearch;
  });

  if (selectedTicket) {
    return (
      <div className="flex flex-col h-[calc(100vh-10rem)]">
        <div className="flex items-center gap-2 p-3 border-b border-border bg-surface">
          <Button size="xs" variant="ghost" onClick={() => { setSelectedTicket(null); setMessages([]); }}>
            <ChevronRight size={16} className="rotate-180" />
          </Button>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium text-text-primary truncate">{selectedTicket.subject}</p>
            <p className="text-[10px] text-text-secondary">#{selectedTicket.ticketNo} by {selectedTicket.user?.name}</p>
          </div>
          <Select
            value={selectedTicket.status}
            onChange={(e) => handleStatusChange(selectedTicket, e.target.value)}
            options={[
              { value: "OPEN", label: "Open" },
              { value: "IN_PROGRESS", label: "In Progress" },
              { value: "WAITING", label: "Waiting" },
              { value: "RESOLVED", label: "Resolved" },
              { value: "CLOSED", label: "Closed" },
            ]}
            className="w-36"
          />
        </div>
        {loadingMessages ? (
          <div className="flex-1 flex items-center justify-center"><Loader2 size={24} className="animate-spin text-text-secondary" /></div>
        ) : (
          <div className="flex-1 overflow-hidden">
            <TicketChat
              ticket={selectedTicket}
              messages={messages}
              onSendMessage={handleSendMessage}
              onUpdateMessage={handleUpdateMessage}
              onDeleteMessage={handleDeleteMessage}
            />
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Stats */}
      {stats && (
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          <StatCard title="Open" value={stats.open} icon={<MessageSquare size={18} />} className="bg-info/5 border-info/20" />
          <StatCard title="In Progress" value={stats.inProgress} icon={<Loader2 size={18} />} className="bg-warning/5 border-warning/20" />
          <StatCard title="Resolved" value={stats.resolved} icon={<RefreshCw size={18} />} className="bg-success/5 border-success/20" />
          <StatCard title="Closed" value={stats.closed} />
          <StatCard title="Total" value={stats.total} />
        </div>
      )}

      {/* Search & Filter */}
      <div className="flex gap-2">
        <div className="flex-1 relative">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-text-secondary" />
          <input
            type="text"
            placeholder="Search tickets, users..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full h-10 pl-9 pr-3 rounded-[var(--radius-md)] border border-border bg-surface text-sm text-text-primary placeholder:text-text-placeholder focus:outline-none focus:ring-2 focus:ring-primary"
          />
          {search && (
            <button onClick={() => setSearch("")} className="absolute right-3 top-1/2 -translate-y-1/2 text-text-secondary hover:text-text-primary">
              <X size={14} />
            </button>
          )}
        </div>
        <Select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          options={[
            { value: "", label: "All Status" },
            { value: "OPEN", label: "Open" },
            { value: "IN_PROGRESS", label: "In Progress" },
            { value: "WAITING", label: "Waiting" },
            { value: "RESOLVED", label: "Resolved" },
            { value: "CLOSED", label: "Closed" },
          ]}
          className="w-36"
        />
        <Button size="sm" variant="outline" onClick={fetchData} className="shrink-0">
          <RefreshCw size={14} /> Refresh
        </Button>
      </div>

      {/* Ticket List */}
      {loading ? (
        <div className="space-y-3">
          {Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-20 rounded-[var(--radius-md)]" />)}
        </div>
      ) : filteredTickets.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-12 text-text-secondary">
          <MessageSquare size={32} className="mb-3 text-text-disabled" />
          <p className="text-sm font-medium">{search || statusFilter ? "No matching tickets" : "No tickets found"}</p>
          <p className="text-xs mt-1">{statusFilter ? "Try a different filter" : "No support tickets yet"}</p>
        </div>
      ) : (
        <div className="space-y-2">
          {filteredTickets.map((t) => {
            const statusCfg = STATUS_CONFIG[t.status];
            const priorityCfg = PRIORITY_CONFIG[t.priority];
            return (
              <button
                key={t.id}
                onClick={() => openTicket(t)}
                className="w-full flex items-center gap-3 rounded-[var(--radius-md)] border border-border p-4 text-left hover:bg-surface-overlay transition-colors active:scale-[0.99]"
              >
                <Avatar src={null} name={t.user?.name ?? "U"} size="sm" />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-0.5">
                    <p className="text-sm font-medium text-text-primary truncate">{t.subject}</p>
                    <Badge size="sm" variant={statusCfg?.variant ?? "info"}>{statusCfg?.label ?? t.status}</Badge>
                    {priorityCfg && <Badge size="sm" variant={priorityCfg.variant}>{priorityCfg.label}</Badge>}
                  </div>
                  <div className="flex items-center gap-2 text-xs text-text-secondary">
                    <span>#{t.ticketNo}</span>
                    <span className="text-text-disabled">·</span>
                    <span className="flex items-center gap-0.5"><User size={10} /> {t.user?.name ?? "Unknown"}</span>
                    <span className="text-text-disabled">·</span>
                    <span>{new Date(t.createdAt).toLocaleDateString()}</span>
                    {t._count && (
                      <>
                        <span className="text-text-disabled">·</span>
                        <span className="flex items-center gap-0.5"><MessageSquare size={10} /> {t._count.messages}</span>
                      </>
                    )}
                  </div>
                </div>
                <div className="text-xs text-text-disabled shrink-0">
                  {new Date(t.createdAt).toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" })}
                </div>
                <ChevronRight size={16} className="text-text-disabled shrink-0" />
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
