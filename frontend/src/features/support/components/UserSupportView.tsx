"use client";

import { useState, useEffect, useCallback } from "react";
import { Plus, MessageSquare, ChevronRight, Ticket, Loader2, Clock, Search, X, Upload, Trash2, FileImage } from "lucide-react";
import { PageContainer } from "@/components/layout";
import { Button, Card, CardBody, Badge, Modal, Input, Textarea, Select, Skeleton, Avatar } from "@/components/ui";
import { supportService, type SupportTicket, type SupportCategory } from "@/services/support";
import { useAuthStore } from "@/store/auth.store";
import { toast } from "sonner";
import { TicketChat } from "./TicketChat";

const ROLE_MODULES: Record<string, { value: string; label: string }[]> = {
  OWNER: [
    { value: "Dashboard", label: "Dashboard (Home)" },
    { value: "Access Requests", label: "Access Requests" },
    { value: "Leads", label: "Leads" },
    { value: "Followups", label: "Follow-ups" },
    { value: "Programs", label: "Programs" },
    { value: "Batches", label: "Batches" },
    { value: "Schedules", label: "Schedules" },
    { value: "Students", label: "Students" },
    { value: "Enrollments", label: "Enrollments" },
    { value: "Attendance", label: "Attendance" },
    { value: "Progress", label: "Progress" },
    { value: "Certificates", label: "Certificates" },
    { value: "Fee Plans", label: "Fee Plans" },
    { value: "Invoices", label: "Invoices" },
    { value: "Payments", label: "Payments" },
    { value: "Reports", label: "Reports" },
    { value: "Users", label: "Users" },
    { value: "Organisation", label: "Organisation" },
    { value: "Subscription", label: "Subscription" },
    { value: "Support", label: "Support" },
  ],
  BRANCH_MANAGER: [
    { value: "Dashboard", label: "Dashboard (Home)" },
    { value: "Access Requests", label: "Access Requests" },
    { value: "Leads", label: "Leads" },
    { value: "Followups", label: "Follow-ups" },
    { value: "Programs", label: "Programs" },
    { value: "Batches", label: "Batches" },
    { value: "Schedules", label: "Schedules" },
    { value: "Staff", label: "Staff" },
    { value: "Students", label: "Students" },
    { value: "Enrollments", label: "Enrollments" },
    { value: "Attendance", label: "Attendance" },
    { value: "Progress", label: "Progress" },
    { value: "Certificates", label: "Certificates" },
    { value: "Transfers", label: "Transfers" },
    { value: "Waitlists", label: "Waitlists" },
    { value: "Renewals", label: "Renewals" },
    { value: "Fee Plans", label: "Fee Plans" },
    { value: "Invoices", label: "Invoices" },
    { value: "Payments", label: "Payments" },
    { value: "Tasks", label: "Tasks" },
    { value: "Documents", label: "Documents" },
    { value: "Reports", label: "Reports" },
    { value: "Support", label: "Support" },
  ],
  STAFF: [
    { value: "Dashboard", label: "Dashboard (Home)" },
    { value: "Leads", label: "Leads" },
    { value: "Followups", label: "Follow-ups" },
    { value: "Programs", label: "Programs" },
    { value: "Batches", label: "Batches" },
    { value: "Schedules", label: "Schedules" },
    { value: "Staff", label: "Staff" },
    { value: "Students", label: "Students" },
    { value: "Enrollments", label: "Enrollments" },
    { value: "Attendance", label: "Attendance" },
    { value: "Progress", label: "Progress" },
    { value: "Certificates", label: "Certificates" },
    { value: "Transfers", label: "Transfers" },
    { value: "Waitlists", label: "Waitlists" },
    { value: "Renewals", label: "Renewals" },
    { value: "Fee Plans", label: "Fee Plans" },
    { value: "Invoices", label: "Invoices" },
    { value: "Payments", label: "Payments" },
    { value: "Tasks", label: "Tasks" },
    { value: "Documents", label: "Documents" },
    { value: "Access Requests", label: "Access Requests" },
    { value: "Reports", label: "Reports" },
    { value: "Support", label: "Support" },
  ],
  STUDENT: [
    { value: "Dashboard", label: "Dashboard (Home)" },
    { value: "My Request", label: "My Request" },
    { value: "My Courses", label: "My Courses" },
    { value: "Attendance", label: "Attendance" },
    { value: "Fees", label: "Fees" },
    { value: "Progress", label: "Progress" },
    { value: "Certificates", label: "Certificates" },
    { value: "Notifications", label: "Notifications" },
    { value: "Support", label: "Support" },
  ],
  CLIENT: [
    { value: "Dashboard", label: "Dashboard (Home)" },
    { value: "Bookings", label: "Bookings" },
    { value: "Contracts", label: "Contracts" },
    { value: "Documents", label: "Documents" },
    { value: "Events", label: "Events" },
    { value: "Invoices", label: "Invoices" },
    { value: "Payments", label: "Payments" },
    { value: "Due Tracking", label: "Due Tracking" },
    { value: "Quotations", label: "Quotations" },
  ],
};

const STATUS_CONFIG: Record<string, { label: string; variant: "info" | "warning" | "success" | "danger"; color: string }> = {
  OPEN: { label: "Open", variant: "info", color: "bg-info/10 text-info" },
  IN_PROGRESS: { label: "In Progress", variant: "warning", color: "bg-warning/10 text-warning" },
  WAITING: { label: "Waiting", variant: "warning", color: "bg-warning/10 text-warning" },
  RESOLVED: { label: "Resolved", variant: "success", color: "bg-success/10 text-success" },
  CLOSED: { label: "Closed", variant: "danger", color: "bg-danger/10 text-danger" },
};

export function UserSupportView({ basePath = "/student/support" }: { basePath?: string }) {
  const user = useAuthStore((s) => s.user);
  const userRole = user?.role || "STUDENT";
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [categories, setCategories] = useState<SupportCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedTicket, setSelectedTicket] = useState<SupportTicket | null>(null);
  const [messages, setMessages] = useState<any[]>([]);
  const [showCreate, setShowCreate] = useState(false);
  const [newTicket, setNewTicket] = useState({
    subject: "",
    description: "",
    categoryId: "",
    priority: "MEDIUM",
    module: "",
  });
  const [screenshots, setScreenshots] = useState<string[]>([]);
  const [creating, setCreating] = useState(false);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files) return;

    const validFiles = Array.from(files).filter((file) => file.type.startsWith("image/"));
    if (validFiles.length !== files.length) {
      toast.error("Only image files are allowed");
    }

    const promises = validFiles.map((file) => {
      return new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result as string);
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
    });

    Promise.all(promises)
      .then((base64s) => {
        setScreenshots((prev) => [...prev, ...base64s]);
      })
      .catch(() => {
        toast.error("Failed to read image files");
      });
  };

  const removeScreenshot = (index: number) => {
    setScreenshots((prev) => prev.filter((_, i) => i !== index));
  };

  const handleCloseCreate = () => {
    setShowCreate(false);
    setNewTicket({
      subject: "",
      description: "",
      categoryId: "",
      priority: "MEDIUM",
      module: "",
    });
    setScreenshots([]);
  };
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");

  const fetchTickets = useCallback(async () => {
    setLoading(true);
    try {
      const result = await supportService.listTickets({ pageSize: 50 });
      setTickets(result.data);
    } catch {
      toast.error("Failed to load tickets");
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchCategories = useCallback(async () => {
    try {
      const cats = await supportService.getCategories();
      setCategories(cats);
    } catch {}
  }, []);

  useEffect(() => { fetchTickets(); fetchCategories(); }, [fetchTickets, fetchCategories]);

  const handleCreate = async () => {
    if (!newTicket.subject.trim() || !newTicket.description.trim()) {
      toast.error("Subject and description are required");
      return;
    }
    setCreating(true);
    try {
      const ticket = await supportService.createTicket({
        subject: newTicket.subject,
        description: newTicket.description,
        categoryId: newTicket.categoryId || undefined,
        priority: newTicket.priority,
        module: newTicket.module || undefined,
        screenshots: screenshots.length > 0 ? screenshots : undefined,
      });
      toast.success("Ticket created");
      setShowCreate(false);
      setNewTicket({
        subject: "",
        description: "",
        categoryId: "",
        priority: "MEDIUM",
        module: "",
      });
      setScreenshots([]);
      setTickets((prev) => [ticket, ...prev]);
      setSelectedTicket(ticket);
      setMessages([]);
    } catch {
      toast.error("Failed to create ticket");
    } finally {
      setCreating(false);
    }
  };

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

  const filteredTickets = tickets.filter((t) => {
    const matchesSearch = !search || t.subject.toLowerCase().includes(search.toLowerCase()) || t.ticketNo?.toLowerCase().includes(search.toLowerCase());
    const matchesStatus = !statusFilter || t.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  const modulesForRole = ROLE_MODULES[userRole] || [
    { value: "Dashboard", label: "Dashboard (Home)" },
    { value: "Support", label: "Support" },
    { value: "General", label: "General / Other" },
  ];
  const moduleOptions = modulesForRole.some((m) => m.value === "General")
    ? modulesForRole
    : [...modulesForRole, { value: "General", label: "General / Other" }];

  const openCount = tickets.filter((t) => t.status === "OPEN" || t.status === "IN_PROGRESS").length;

  if (selectedTicket) {
    return (
      <div className="flex flex-col h-[calc(100vh-10rem)]">
        <div className="flex items-center gap-3 p-3 border-b border-border bg-surface">
          <Button size="xs" variant="ghost" onClick={() => { setSelectedTicket(null); setMessages([]); }}>
            <ChevronRight size={16} className="rotate-180" />
          </Button>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium text-text-primary truncate">{selectedTicket.subject}</p>
            <p className="text-[10px] text-text-secondary">#{selectedTicket.ticketNo}</p>
          </div>
          <Badge size="sm" variant={STATUS_CONFIG[selectedTicket.status]?.variant ?? "info"}>
            {STATUS_CONFIG[selectedTicket.status]?.label ?? selectedTicket.status}
          </Badge>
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
      {/* Header with Stats */}
      <div className="grid grid-cols-3 gap-3">
        <div className="rounded-[var(--radius-md)] border border-border p-3 text-center">
          <p className="text-lg font-bold text-text-primary">{tickets.length}</p>
          <p className="text-[10px] text-text-secondary uppercase">Total</p>
        </div>
        <div className="rounded-[var(--radius-md)] border border-info/30 bg-info/5 p-3 text-center">
          <p className="text-lg font-bold text-info">{openCount}</p>
          <p className="text-[10px] text-text-secondary uppercase">Active</p>
        </div>
        <div className="rounded-[var(--radius-md)] border border-success/30 bg-success/5 p-3 text-center">
          <p className="text-lg font-bold text-success">{tickets.filter((t) => t.status === "RESOLVED").length}</p>
          <p className="text-[10px] text-text-secondary uppercase">Resolved</p>
        </div>
      </div>

      {/* Search & Filter */}
      <div className="flex gap-2">
        <div className="flex-1 relative">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-text-secondary" />
          <input
            type="text"
            placeholder="Search tickets..."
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
            { value: "", label: "All" },
            { value: "OPEN", label: "Open" },
            { value: "IN_PROGRESS", label: "In Progress" },
            { value: "RESOLVED", label: "Resolved" },
            { value: "CLOSED", label: "Closed" },
          ]}
          className="w-32"
        />
        <Button onClick={() => setShowCreate(true)} className="shrink-0">
          <Plus size={16} /> New
        </Button>
      </div>

      {/* Ticket List */}
      {loading ? (
        <div className="space-y-3">
          {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-20 rounded-[var(--radius-md)]" />)}
        </div>
      ) : filteredTickets.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-12 text-text-secondary">
          <Ticket size={32} className="mb-3 text-text-disabled" />
          <p className="text-sm font-medium">{search || statusFilter ? "No matching tickets" : "No tickets yet"}</p>
          <p className="text-xs mt-1 mb-4">Create a support ticket to get help</p>
          {!search && !statusFilter && <Button size="sm" onClick={() => setShowCreate(true)}>Create Ticket</Button>}
        </div>
      ) : (
        <div className="space-y-2">
          {filteredTickets.map((t) => {
            const statusCfg = STATUS_CONFIG[t.status];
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
                  </div>
                  <div className="flex items-center gap-2 text-xs text-text-secondary">
                    <span>#{t.ticketNo}</span>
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
                <Badge size="sm" variant={statusCfg?.variant ?? "info"}>{statusCfg?.label ?? t.status}</Badge>
              </button>
            );
          })}
        </div>
      )}

      {/* Create Modal */}
      <Modal
        open={showCreate}
        onClose={handleCloseCreate}
        title="New Support Ticket"
        size="md"
        footer={
          <>
            <Button variant="ghost" onClick={handleCloseCreate}>Cancel</Button>
            <Button onClick={handleCreate} loading={creating}>Submit Ticket</Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            {categories.length > 0 && (
              <Select
                label="Category"
                placeholder="Select category (optional)"
                value={newTicket.categoryId}
                onChange={(e) => setNewTicket((p) => ({ ...p, categoryId: e.target.value }))}
                options={categories.map((c) => ({ value: c.id, label: c.name }))}
              />
            )}
            <Select
              label="Priority"
              value={newTicket.priority}
              onChange={(e) => setNewTicket((p) => ({ ...p, priority: e.target.value }))}
              options={[
                { value: "LOW", label: "Low" },
                { value: "MEDIUM", label: "Medium" },
                { value: "HIGH", label: "High" },
                { value: "CRITICAL", label: "Critical" },
              ]}
            />
          </div>

          <Select
            label="Page/Module where error occurred"
            placeholder="Select page/module (optional)"
            value={newTicket.module}
            onChange={(e) => setNewTicket((p) => ({ ...p, module: e.target.value }))}
            options={moduleOptions}
          />

          <Input
            label="Subject"
            required
            placeholder="Brief description of the issue"
            value={newTicket.subject}
            onChange={(e) => setNewTicket((p) => ({ ...p, subject: e.target.value }))}
          />
          <Textarea
            label="Description"
            required
            placeholder="Provide details about your issue..."
            rows={4}
            value={newTicket.description}
            onChange={(e) => setNewTicket((p) => ({ ...p, description: e.target.value }))}
          />

          {/* Screenshot Upload Zone */}
          <div className="space-y-2">
            <label className="text-xs font-semibold text-text-secondary uppercase tracking-wider block">Screenshots</label>
            <div className="flex flex-col gap-3">
              <label className="border-2 border-dashed border-border hover:border-primary/50 hover:bg-surface-raised transition-all rounded-[var(--radius-md)] p-4 flex flex-col items-center justify-center cursor-pointer group gap-1">
                <Upload size={20} className="text-text-secondary group-hover:text-primary transition-colors" />
                <span className="text-xs font-medium text-text-primary">Click to select screenshots</span>
                <span className="text-[10px] text-text-disabled">Supports PNG, JPG, JPEG, GIF (Images only)</span>
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  onChange={handleFileChange}
                  className="hidden"
                />
              </label>

              {screenshots.length > 0 && (
                <div className="grid grid-cols-4 gap-2 border border-border/60 bg-surface-overlay/30 rounded-[var(--radius-md)] p-2">
                  {screenshots.map((base64, index) => (
                    <div key={index} className="relative group aspect-square rounded border border-border bg-surface overflow-hidden">
                      <img src={base64} alt={`Screenshot preview ${index + 1}`} className="object-cover h-full w-full" />
                      <button
                        type="button"
                        onClick={() => removeScreenshot(index)}
                        className="absolute top-1 right-1 h-5 w-5 bg-danger hover:bg-danger-hover text-white rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity duration-200 shadow-sm"
                      >
                        <X size={12} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </Modal>
    </div>
  );
}
