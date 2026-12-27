"use client";

import { useState, useRef, useEffect } from "react";
import { Send, CheckCheck, MoreVertical, Pencil, Trash2, X, Check } from "lucide-react";
import { Button, Badge, Modal } from "@/components/ui";
import type { SupportTicket, TicketMessage } from "@/services/support";
import { supportService } from "@/services/support";
import { useAuthStore } from "@/store/auth.store";
import { toast } from "sonner";

interface Props {
  ticket: SupportTicket;
  messages: TicketMessage[];
  onSendMessage: (message: string) => Promise<void>;
  onUpdateMessage?: (messageId: string, newMessage: string) => Promise<void>;
  onDeleteMessage?: (messageId: string) => Promise<void>;
}

const STATUS_CONFIG: Record<string, { label: string; color: string }> = {
  OPEN: { label: "Open", color: "bg-info/10 text-info" },
  IN_PROGRESS: { label: "In Progress", color: "bg-warning/10 text-warning" },
  WAITING: { label: "Waiting", color: "bg-warning/10 text-warning" },
  RESOLVED: { label: "Resolved", color: "bg-success/10 text-success" },
  CLOSED: { label: "Closed", color: "bg-danger/10 text-danger" },
};

export function TicketChat({ ticket, messages, onSendMessage, onUpdateMessage, onDeleteMessage }: Props) {
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const user = useAuthStore((s) => s.user);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const editInputRef = useRef<HTMLTextAreaElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  useEffect(() => {
    if (editingId && editInputRef.current) {
      editInputRef.current.focus();
      editInputRef.current.setSelectionRange(editInputRef.current.value.length, editInputRef.current.value.length);
    }
  }, [editingId]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpenMenuId(null);
      }
    };
    if (openMenuId) {
      document.addEventListener("mousedown", handleClickOutside);
      return () => document.removeEventListener("mousedown", handleClickOutside);
    }
  }, [openMenuId]);

  const handleSend = async () => {
    if (!input.trim() || sending) return;
    setSending(true);
    try {
      await onSendMessage(input.trim());
      setInput("");
    } finally {
      setSending(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const startEditing = (msg: TicketMessage) => {
    setEditText(msg.message);
    setEditingId(msg.id);
    setOpenMenuId(null);
  };

  const cancelEditing = () => {
    setEditingId(null);
    setEditText("");
  };

  const saveEdit = async () => {
    if (!editingId || !editText.trim() || savingEdit) return;
    setSavingEdit(true);
    try {
      if (onUpdateMessage) {
        await onUpdateMessage(editingId, editText.trim());
      } else {
        await supportService.updateMessage(ticket.id, editingId, { message: editText.trim() });
      }
      setEditingId(null);
      setEditText("");
      toast.success("Message updated");
    } catch {
      toast.error("Failed to update message");
    } finally {
      setSavingEdit(false);
    }
  };

  const handleEditKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      saveEdit();
    }
    if (e.key === "Escape") {
      cancelEditing();
    }
  };

  const confirmDelete = async () => {
    if (!deleteConfirmId || deleting) return;
    setDeleting(true);
    try {
      if (onDeleteMessage) {
        await onDeleteMessage(deleteConfirmId);
      } else {
        await supportService.deleteMessage(ticket.id, deleteConfirmId);
      }
      setDeleteConfirmId(null);
      toast.success("Message deleted");
    } catch {
      toast.error("Failed to delete message");
    } finally {
      setDeleting(false);
    }
  };

  const formatTime = (date: string) => {
    return new Date(date).toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" });
  };

  const formatDate = (date: string) => {
    const d = new Date(date);
    const today = new Date();
    if (d.toDateString() === today.toDateString()) return "Today";
    return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  };

  const groupMessagesByDate = (msgs: TicketMessage[]) => {
    const groups: Array<{ date: string; messages: TicketMessage[] }> = [];
    let currentDate = "";
    msgs.forEach((msg) => {
      const msgDate = new Date(msg.createdAt).toDateString();
      if (msgDate !== currentDate) {
        currentDate = msgDate;
        groups.push({ date: formatDate(msg.createdAt), messages: [msg] });
      } else {
        groups[groups.length - 1].messages.push(msg);
      }
    });
    return groups;
  };

  const messageGroups = groupMessagesByDate(messages.filter((m) => !m.isDeleted));

  return (
    <div className="flex flex-col h-full bg-surface-raised">
      {/* Ticket Info Bar */}
      <div className="flex items-center gap-3 px-4 py-2.5 border-b border-border bg-surface">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <p className="text-sm font-medium text-text-primary truncate">{ticket.subject}</p>
            <Badge size="sm" variant="outline">{ticket.category?.name ?? "General"}</Badge>
          </div>
          <p className="text-[10px] text-text-secondary">
            #{ticket.ticketNo} · {ticket.priority.charAt(0) + ticket.priority.slice(1).toLowerCase()} priority
            {ticket.module && ` · Module: ${ticket.module}`}
          </p>
        </div>
        <Badge size="sm" className={STATUS_CONFIG[ticket.status]?.color}>
          {STATUS_CONFIG[ticket.status]?.label ?? ticket.status}
        </Badge>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto px-4 py-3 space-y-4">
        {/* Initial Description */}
        <div className="flex items-start gap-3">
          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-primary/10 shrink-0">
            <span className="text-xs font-bold text-primary">{ticket.user?.name?.charAt(0) ?? "?"}</span>
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 mb-1">
              <span className="text-xs font-semibold text-text-primary">{ticket.user?.name ?? "Unknown"}</span>
              <span className="text-[10px] text-text-disabled">{formatDate(ticket.createdAt)} at {formatTime(ticket.createdAt)}</span>
            </div>
            <div className="rounded-[var(--radius-md)] rounded-tl-none bg-surface border border-border p-3">
              <p className="text-sm text-text-primary whitespace-pre-wrap">{ticket.description}</p>
              {ticket.screenshots && Array.isArray(ticket.screenshots) && ticket.screenshots.length > 0 && (
                <div className="mt-4 pt-3 border-t border-border/60">
                  <p className="text-[11px] font-semibold text-text-secondary mb-2 uppercase tracking-wider">Attachments ({ticket.screenshots.length})</p>
                  <div className="flex flex-wrap gap-2.5">
                    {ticket.screenshots.map((url, i) => (
                      <a
                        key={i}
                        href={url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="relative group overflow-hidden rounded-[var(--radius-sm)] border border-border bg-surface-overlay h-20 w-20 flex items-center justify-center transition-all hover:border-primary/50 hover:shadow-sm"
                      >
                        <img
                          src={url}
                          alt={`Screenshot ${i + 1}`}
                          className="object-cover h-full w-full transition-transform duration-200 group-hover:scale-105"
                        />
                      </a>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Deleted messages rendered separately */}
        {messages.filter((m) => m.isDeleted && m.senderId === user?.id).map((msg) => (
          <div key={msg.id} className="flex items-start gap-2.5 mb-1.5 flex-row-reverse opacity-50">
            <div className="flex h-7 w-7 items-center justify-center rounded-full shrink-0 bg-surface-overlay">
              <span className="text-[10px] font-bold">?</span>
            </div>
            <div className="flex-1 min-w-0 flex flex-col items-end">
              <div className="inline-block rounded-[var(--radius-md)] p-3 max-w-[75%] bg-surface border border-border text-text-disabled">
                <p className="text-xs italic">You deleted this message</p>
                <div className="flex justify-end mt-1">
                  <span className="text-[10px] opacity-60">{formatTime(msg.createdAt)}</span>
                </div>
              </div>
            </div>
          </div>
        ))}

        {/* Message Groups */}
        {messageGroups.map((group) => (
          <div key={group.date}>
            {/* Date Separator */}
            <div className="flex items-center gap-3 my-2">
              <div className="flex-1 h-px bg-border" />
              <span className="text-[10px] font-medium text-text-secondary uppercase">{group.date}</span>
              <div className="flex-1 h-px bg-border" />
            </div>

            {/* Messages */}
            {group.messages.map((msg) => {
              const isMine = msg.senderId === user?.id;
              const isSupport = msg.sender?.role === "SUPER_ADMIN";
              const isEditing = editingId === msg.id;
              return (
                <div key={msg.id} className={`group flex items-start gap-2.5 mb-1.5 ${isMine ? "flex-row-reverse" : ""}`}>
                  <div className={`flex h-7 w-7 items-center justify-center rounded-full shrink-0 ${
                    isMine ? "bg-primary text-primary-foreground" : isSupport ? "bg-success/10" : "bg-surface-overlay"
                  }`}>
                    <span className="text-[10px] font-bold">{msg.sender?.name?.charAt(0) ?? "?"}</span>
                  </div>
                  <div className={`flex-1 min-w-0 ${isMine ? "flex flex-col items-end" : ""}`}>
                    <div className={`flex items-center gap-1.5 mb-0.5 ${isMine ? "flex-row-reverse" : ""}`}>
                      <span className="text-[10px] font-semibold text-text-primary">
                        {isMine ? "You" : msg.sender?.name}
                        {isSupport && <span className="text-success ml-1">Support</span>}
                      </span>
                    </div>

                    {isEditing ? (
                      <div className="w-full max-w-[75%] space-y-2">
                        <textarea
                          ref={editInputRef}
                          value={editText}
                          onChange={(e) => setEditText(e.target.value)}
                          onKeyDown={handleEditKeyDown}
                          rows={2}
                          className="w-full resize-none rounded-[var(--radius-md)] border-2 border-border px-3 py-2.5 text-sm text-text-primary placeholder:text-text-placeholder focus:outline-none focus:border-primary transition-colors"
                          style={{ backgroundColor: "var(--surface)" }}
                        />
                        <div className="flex items-center gap-1.5 justify-end">
                          <button
                            onClick={cancelEditing}
                            className="flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-text-secondary hover:text-text-primary rounded-[var(--radius-sm)] hover:bg-surface-overlay transition-colors"
                          >
                            <X size={12} /> Cancel
                          </button>
                          <button
                            onClick={saveEdit}
                            disabled={!editText.trim() || savingEdit}
                            className="flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-primary-foreground bg-primary hover:bg-primary/90 rounded-[var(--radius-sm)] transition-colors disabled:opacity-50"
                          >
                            <Check size={12} /> Save
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className={`relative inline-block rounded-[var(--radius-md)] p-3 max-w-[75%] ${
                        isMine
                          ? "rounded-tr-none bg-primary text-primary-foreground"
                          : "rounded-tl-none bg-surface border border-border text-text-primary"
                      }`}>
                        <p className="text-sm whitespace-pre-wrap">{msg.message}</p>
                        <div className={`flex items-center gap-1 mt-1.5 ${isMine ? "justify-end" : "justify-start"}`}>
                          <span className={`text-[10px] ${isMine ? "text-primary-foreground/60" : "text-text-disabled"}`}>
                            {formatTime(msg.createdAt)}
                            {msg.updatedAt && <span className="ml-1">· edited</span>}
                          </span>
                        </div>

                        {/* Action Menu - Three Dots (own messages only) */}
                        {isMine && (
                          <div className="absolute top-1 right-1 opacity-20 hover:opacity-100 group-hover:opacity-100 transition-opacity">
                            <div ref={menuRef} className="relative">
                              <button
                                onClick={(e) => { e.stopPropagation(); setOpenMenuId(openMenuId === msg.id ? null : msg.id); }}
                                className="flex h-6 w-6 items-center justify-center rounded-full bg-surface-overlay border border-border text-text-secondary hover:bg-surface-raised transition-colors"
                                aria-label="Message actions"
                              >
                                <MoreVertical size={12} />
                              </button>
                              {openMenuId === msg.id && (
                                <div className="absolute right-0 top-8 z-50 w-36 rounded-[var(--radius-md)] border border-border bg-surface shadow-[var(--shadow-2)] overflow-hidden">
                                  <button
                                    onClick={() => startEditing(msg)}
                                    className="w-full flex items-center gap-2 px-3 py-2 text-xs text-text-primary hover:bg-surface-overlay transition-colors"
                                  >
                                    <Pencil size={12} /> Edit
                                  </button>
                                  <button
                                    onClick={() => { setDeleteConfirmId(msg.id); setOpenMenuId(null); }}
                                    className="w-full flex items-center gap-2 px-3 py-2 text-xs text-danger hover:bg-danger/10 transition-colors"
                                  >
                                    <Trash2 size={12} /> Delete for everyone
                                  </button>
                                </div>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        ))}
        <div ref={chatEndRef} />
      </div>

      {/* Input Area */}
      {ticket.status !== "CLOSED" ? (
        <div className="p-3 border-t border-border bg-surface">
          <div className="flex items-end gap-2">
            <textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Type your message..."
              rows={1}
              className="flex-1 resize-none rounded-[var(--radius-md)] border border-border px-3 py-2.5 text-sm text-text-primary placeholder:text-text-placeholder focus:outline-none focus:ring-2 focus:ring-primary min-h-[40px] max-h-[120px]"
              style={{ backgroundColor: "var(--surface)" }}
            />
            <Button
              size="sm"
              onClick={handleSend}
              loading={sending}
              disabled={!input.trim()}
              className="h-10 w-10 shrink-0"
            >
              <Send size={16} />
            </Button>
          </div>

        </div>
      ) : (
        <div className="p-4 border-t border-border bg-surface text-center">
          <div className="flex items-center justify-center gap-2 text-text-secondary">
            <CheckCheck size={16} />
            <p className="text-xs font-medium">This ticket is closed</p>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      <Modal
        open={!!deleteConfirmId}
        onClose={() => setDeleteConfirmId(null)}
        title="Delete Message"
        size="sm"
        footer={
          <div className="flex gap-2">
            <Button variant="ghost" size="sm" onClick={() => setDeleteConfirmId(null)}>Cancel</Button>
            <Button variant="danger" size="sm" onClick={confirmDelete} loading={deleting}>
              Delete for everyone
            </Button>
          </div>
        }
      >
        <p className="text-sm text-text-secondary">
          This message will be deleted for everyone. This action cannot be undone.
        </p>
      </Modal>
    </div>
  );
}
