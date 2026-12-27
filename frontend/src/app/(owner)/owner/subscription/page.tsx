"use client";

import * as React from "react";
import {
  CreditCard, CheckCircle2, XCircle, PauseCircle, PlayCircle,
  Clock, Shield, Layers, Users, Building2, GraduationCap,
  ExternalLink, RotateCcw, AlertTriangle, FileText, Loader2,
} from "lucide-react";
import { PageContainer } from "@/components/layout/PageContainer";
import { Card, CardHeader, CardTitle, CardBody, StatCard } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Table, type Column } from "@/components/ui/Table";
import { Pagination } from "@/components/ui/Pagination";
import { SkeletonTable } from "@/components/ui/Skeleton";
import { EmptyState } from "@/components/ui/EmptyState";
import { ConfirmModal } from "@/components/ui/Modal";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import {
  subscriptionService,
  type CurrentSubscription,
  type Plan,
  type SubscriptionHistory,
  type SubscriptionInvoice,
  type SubscriptionStatus,
} from "@/services/subscription.service";
import { paymentService } from "@/services/payment";
import { useSubscriptionStore } from "@/store/subscription.store";

const statusVariant: Record<SubscriptionStatus, "success" | "warning" | "danger" | "info" | "secondary"> = {
  TRIAL: "info",
  ACTIVE: "success",
  PAST_DUE: "warning",
  CANCELLED: "danger",
  EXPIRED: "secondary",
  PAUSED: "secondary",
};

const statusLabel: Record<SubscriptionStatus, string> = {
  TRIAL: "Trial",
  ACTIVE: "Active",
  PAST_DUE: "Past Due",
  CANCELLED: "Cancelled",
  EXPIRED: "Expired",
  PAUSED: "Paused",
};

export default function OwnerSubscriptionPage() {
  const router = useRouter();
  const [current, setCurrent] = React.useState<CurrentSubscription | null>(null);
  const [plans, setPlans] = React.useState<Plan[]>([]);
  const [history, setHistory] = React.useState<SubscriptionHistory[]>([]);
  const [invoices, setInvoices] = React.useState<SubscriptionInvoice[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [actionLoading, setActionLoading] = React.useState<string | null>(null);
  const refreshSubscription = useSubscriptionStore((s) => s.refreshSubscription);

  const [confirmAction, setConfirmAction] = React.useState<{
    open: boolean;
    type: "cancel" | "pause" | "resume" | "activate" | "razorpay-setup" | "sync";
    planId?: string;
    planName?: string;
  }>({ open: false, type: "cancel" });

  const loadAll = React.useCallback(async () => {
    setLoading(true);
    try {
      const [currentRes, plansRes, historyRes, invoicesRes] = await Promise.allSettled([
        subscriptionService.getCurrent(),
        subscriptionService.getPlans(),
        subscriptionService.getHistory(),
        subscriptionService.getInvoices(),
      ]);
      if (currentRes.status === "fulfilled") setCurrent(currentRes.value);
      if (plansRes.status === "fulfilled") setPlans(plansRes.value);
      if (historyRes.status === "fulfilled") setHistory(historyRes.value);
      if (invoicesRes.status === "fulfilled") setInvoices(invoicesRes.value);
    } catch {
      toast.error("Failed to load subscription data");
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => { loadAll(); }, [loadAll]);

  const needsSubscription = !current || current.status === "EXPIRED" || current.status === "CANCELLED";

  const handleConfirm = async () => {
    const { type, planId } = confirmAction;
    setActionLoading(type);
    setConfirmAction((p) => ({ ...p, open: false }));
    try {
      switch (type) {
        case "activate":
          if (!planId) return;
          await subscriptionService.activate(planId);
          toast.success("Plan activated successfully");
          break;
        case "razorpay-setup": {
          if (!planId) return;
          const { razorpaySubscriptionId } = await subscriptionService.setupRazorpaySubscription(planId);
          try {
            await paymentService.openRazorpaySubscriptionCheckout(
              razorpaySubscriptionId,
              {
                name: "Kalai Arangam",
                description: "Set up AutoPay for subscription",
              },
            );
            toast.success("AutoPay mandate authorized! Your subscription is being activated...");
            // Sync and refresh subscription data after a brief delay for webhook processing
            setTimeout(async () => {
              try {
                await subscriptionService.syncStatus();
                await refreshSubscription();
                toast.success("Subscription activated successfully!");
              } catch {
                // silent - store updated via webhook eventually
              }
            }, 3000);
          } catch (err: unknown) {
            const message = err instanceof Error ? err.message : "AutoPay setup was cancelled";
            toast.error(message);
            return;
          }
          break;
        }
        case "cancel":
          await subscriptionService.cancel();
          toast.success("Subscription cancelled");
          break;
        case "pause":
          await subscriptionService.pause();
          toast.success("Subscription paused");
          break;
        case "resume":
          await subscriptionService.resume();
          toast.success("Subscription resumed");
          break;
        case "sync":
          await subscriptionService.syncStatus();
          toast.success("Subscription status synced");
          break;
      }
      await loadAll();
    } catch {
      toast.error(`Failed to ${type.replace("-", " ")}`);
    } finally {
      setActionLoading(null);
    }
  };

  const historyColumns: Column<SubscriptionHistory>[] = [
    { key: "action", header: "Action", render: (r) => <span className="capitalize">{r.action.replace(/_/g, " ")}</span> },
    { key: "details", header: "Details", render: (r) => r.details ?? "—" },
    {
      key: "createdAt", header: "Date",
      render: (r) => new Date(r.createdAt).toLocaleString(),
    },
  ];

  const invoiceColumns: Column<SubscriptionInvoice>[] = [
    { key: "invoiceNumber", header: "Invoice #" },
    {
      key: "amount", header: "Amount",
      render: (r) => `₹${(r.amount / 100).toLocaleString()}`,
    },
    { key: "status", header: "Status", render: (r) => <Badge variant={r.status === "paid" ? "success" : "warning"} size="sm">{r.status}</Badge> },
    {
      key: "paidAt", header: "Paid At",
      render: (r) => r.paidAt ? new Date(r.paidAt).toLocaleDateString() : "—",
    },
    {
      key: "dueDate", header: "Due Date",
      render: (r) => r.dueDate ? new Date(r.dueDate).toLocaleDateString() : "—",
    },
  ];

  const canManage = current?.status === "ACTIVE" || current?.status === "PAST_DUE";
  const canCancel = current?.status === "ACTIVE" || current?.status === "PAST_DUE";

  return (
    <PageContainer
      title="Subscription"
      subtitle="Manage your plan, billing, and AutoPay"
      actions={
        current?.status === "PAST_DUE" ? (
          <Button
            variant="danger"
            leftIcon={<AlertTriangle size={16} />}
            onClick={() => setConfirmAction({ open: true, type: "sync" })}
            loading={actionLoading === "sync"}
          >
            Sync Status
          </Button>
        ) : needsSubscription ? undefined : current?.autoRenew ? (
          <Badge variant="success" size="md">
            <CheckCircle2 size={12} /> AutoPay Active
          </Badge>
        ) : (
          <Badge variant="warning" size="md">
            <AlertTriangle size={12} /> No AutoPay
          </Badge>
        )
      }
    >
      {loading ? (
        <div className="space-y-6">
          <SkeletonTable rows={1} />
          <SkeletonTable rows={4} />
        </div>
      ) : (
        <>
          {/* Current Subscription Card */}
          {current && !needsSubscription && (
            <Card className="mb-6">
              <CardBody>
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                  <div className="flex items-start gap-4">
                    <div className="rounded-[var(--radius-md)] bg-primary/10 p-3">
                      <Shield size={24} className="text-primary" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <h2 className="text-lg font-bold text-text-primary">{current.plan.name}</h2>
                        <Badge variant={statusVariant[current.status]} size="sm">
                          {statusLabel[current.status]}
                        </Badge>
                        {current.autoRenew && <Badge variant="success" size="sm"><CheckCircle2 size={10} /> Auto-Renew</Badge>}
                      </div>
                      <p className="mt-1 text-sm text-text-secondary">
                        {current.plan.interval === "MONTHLY" ? "Monthly" : "Yearly"} billing
                        &middot; ₹{current.plan.price.toLocaleString()}/{current.plan.interval === "MONTHLY" ? "mo" : "yr"}
                      </p>
                      {current.daysRemaining != null && (
                        <p className="mt-1 text-xs text-text-secondary">
                          {current.status === "TRIAL"
                            ? `Trial ends in ${current.daysRemaining} days`
                            : `${current.daysRemaining} days remaining`}
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {current.status === "ACTIVE" && (
                      <>
                        <Button
                          variant="outline"
                          size="sm"
                          leftIcon={<PauseCircle size={14} />}
                          onClick={() => setConfirmAction({ open: true, type: "pause" })}
                          loading={actionLoading === "pause"}
                        >
                          Pause
                        </Button>
                        {!current.autoRenew && (
                          <Button
                            variant="primary"
                            size="sm"
                            leftIcon={<CreditCard size={14} />}
                            onClick={() => {
                              if (!current) return;
                              setConfirmAction({ open: true, type: "razorpay-setup", planId: current.planId, planName: current.plan.name });
                            }}
                            loading={actionLoading === "razorpay-setup"}
                          >
                            Set Up AutoPay
                          </Button>
                        )}
                      </>
                    )}
                    {current.status === "PAST_DUE" && (
                      <Button
                        variant="primary"
                        size="sm"
                        leftIcon={<CreditCard size={14} />}
                        onClick={() => setConfirmAction({ open: true, type: "razorpay-setup", planId: current.planId, planName: current.plan.name })}
                        loading={actionLoading === "razorpay-setup"}
                      >
                        Pay Now
                      </Button>
                    )}
                    {current.status === "PAUSED" && (
                      <Button
                        variant="primary"
                        size="sm"
                        leftIcon={<PlayCircle size={14} />}
                        onClick={() => setConfirmAction({ open: true, type: "resume" })}
                        loading={actionLoading === "resume"}
                      >
                        Resume
                      </Button>
                    )}
                    {canCancel && (
                      <Button
                        variant="outline"
                        size="sm"
                        leftIcon={<XCircle size={14} />}
                        onClick={() => setConfirmAction({ open: true, type: "cancel" })}
                        loading={actionLoading === "cancel"}
                        className="text-danger"
                      >
                        Cancel
                      </Button>
                    )}
                  </div>
                </div>

                {/* Plan Features */}
                {current.plan.features.length > 0 && (
                  <div className="mt-6 border-t border-border pt-4">
                    <h4 className="text-xs font-semibold uppercase tracking-wide text-text-secondary mb-3">Plan Features</h4>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {current.plan.features.map((f) => (
                        <div key={f.id} className="flex items-center gap-2">
                          {f.isEnabled ? (
                            <CheckCircle2 size={14} className="shrink-0 text-success" />
                          ) : (
                            <XCircle size={14} className="shrink-0 text-text-disabled" />
                          )}
                          <span className="text-sm text-text-primary">{f.feature}</span>
                          {f.value && <span className="text-xs text-text-secondary">({f.value})</span>}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Limits */}
                <div className="mt-4 grid grid-cols-3 gap-4">
                  {current.plan.maxUsers != null && (
                    <div className="rounded-[var(--radius-sm)] bg-surface-raised p-3 text-center">
                      <Users size={16} className="mx-auto mb-1 text-primary" />
                      <p className="text-lg font-bold text-text-primary">{current.plan.maxUsers}</p>
                      <p className="text-[10px] uppercase tracking-wider text-text-secondary">Max Users</p>
                    </div>
                  )}
                  {current.plan.maxBranches != null && (
                    <div className="rounded-[var(--radius-sm)] bg-surface-raised p-3 text-center">
                      <Building2 size={16} className="mx-auto mb-1 text-primary" />
                      <p className="text-lg font-bold text-text-primary">{current.plan.maxBranches}</p>
                      <p className="text-[10px] uppercase tracking-wider text-text-secondary">Max Branches</p>
                    </div>
                  )}
                  {current.plan.maxStudents != null && (
                    <div className="rounded-[var(--radius-sm)] bg-surface-raised p-3 text-center">
                      <GraduationCap size={16} className="mx-auto mb-1 text-primary" />
                      <p className="text-lg font-bold text-text-primary">{current.plan.maxStudents}</p>
                      <p className="text-[10px] uppercase tracking-wider text-text-secondary">Max Students</p>
                    </div>
                  )}
                </div>
              </CardBody>
            </Card>
          )}

          {/* Plans Grid */}
          {plans.length > 0 && (
            <Card className="mb-6">
              <CardHeader>
                <CardTitle>
                  {needsSubscription ? "Choose a Plan" : "Available Plans"}
                </CardTitle>
              </CardHeader>
              <CardBody className="pt-0">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {plans.map((plan) => {
                    const isCurrentPlan = current?.planId === plan.id;
                    return (
                      <Card
                        key={plan.id}
                        variant={isCurrentPlan ? "default" : "default"}
                        className={`relative p-5 ${isCurrentPlan ? "ring-2 ring-primary" : ""}`}
                      >
                        {isCurrentPlan && (
                          <Badge variant="brand" size="sm" className="absolute top-3 right-3">
                            Current
                          </Badge>
                        )}
                        <h3 className="text-base font-bold text-text-primary">{plan.name}</h3>
                        <p className="mt-1 text-2xl font-bold text-text-primary tabular-nums">
                          ₹{plan.price.toLocaleString()}
                          <span className="text-sm font-normal text-text-secondary">
                            /{plan.interval === "MONTHLY" ? "mo" : "yr"}
                          </span>
                        </p>
                        {plan.description && (
                          <p className="mt-2 text-sm text-text-secondary">{plan.description}</p>
                        )}
                        <div className="mt-4 space-y-1.5">
                          {plan.features.map((f) => (
                            <div key={f.id} className="flex items-center gap-2">
                              {f.isEnabled ? (
                                <CheckCircle2 size={14} className="shrink-0 text-success" />
                              ) : (
                                <XCircle size={14} className="shrink-0 text-text-disabled" />
                              )}
                              <span className="text-xs text-text-primary">{f.feature}</span>
                            </div>
                          ))}
                        </div>
                        <div className="mt-4 flex items-center gap-2 text-xs text-text-secondary">
                          {plan.maxUsers != null && <span><Users size={12} className="inline" /> {plan.maxUsers} users</span>}
                          {plan.maxBranches != null && <span><Building2 size={12} className="inline" /> {plan.maxBranches} branches</span>}
                          {plan.maxStudents != null && <span><GraduationCap size={12} className="inline" /> {plan.maxStudents} students</span>}
                        </div>
                        <div className="mt-4 space-y-2">
                          {isCurrentPlan ? null : needsSubscription ? (
                            <Button
                              className="w-full"
                              size="sm"
                              leftIcon={<CreditCard size={14} />}
                              onClick={() => setConfirmAction({ open: true, type: "activate", planId: plan.id, planName: plan.name })}
                              loading={actionLoading === "activate" && confirmAction.planId === plan.id}
                            >
                              Activate Plan
                            </Button>
                          ) : (
                            <Button
                              className="w-full"
                              size="sm"
                              leftIcon={<CreditCard size={14} />}
                              onClick={() => setConfirmAction({ open: true, type: "razorpay-setup", planId: plan.id, planName: plan.name })}
                              loading={actionLoading === "razorpay-setup" && confirmAction.planId === plan.id}
                            >
                              Set Up AutoPay
                            </Button>
                          )}
                        </div>
                      </Card>
                    );
                  })}
                </div>
              </CardBody>
            </Card>
          )}

          {/* Subscription History */}
          <div className="mb-6">
            <h3 className="mb-3 text-base font-semibold text-text-primary">Subscription History</h3>
            <Card>
              {history.length === 0 ? (
                <CardBody>
                  <EmptyState title="No history available" description="Subscription events will appear here." />
                </CardBody>
              ) : (
                <Table columns={historyColumns} data={history} loading={false} />
              )}
            </Card>
          </div>

          {/* Subscription Invoices */}
          <div className="mb-6">
            <h3 className="mb-3 text-base font-semibold text-text-primary">Billing Invoices</h3>
            <Card>
              {invoices.length === 0 ? (
                <CardBody>
                  <EmptyState title="No invoices yet" description="Invoices will appear after your first billing cycle." />
                </CardBody>
              ) : (
                <>
                  <Table columns={invoiceColumns} data={invoices} loading={false} />
                </>
              )}
            </Card>
          </div>
        </>
      )}

      {/* Confirm Modal */}
      <ConfirmModal
        open={confirmAction.open}
        onClose={() => setConfirmAction((p) => ({ ...p, open: false }))}
        onConfirm={handleConfirm}
        title={
          confirmAction.type === "cancel" ? "Cancel Subscription" :
          confirmAction.type === "pause" ? "Pause Subscription" :
          confirmAction.type === "resume" ? "Resume Subscription" :
          confirmAction.type === "razorpay-setup" ? "Set Up AutoPay" :
          confirmAction.type === "sync" ? "Sync Subscription Status" :
          "Activate Plan"
        }
        description={
          confirmAction.type === "cancel" ? "Your subscription will be cancelled at the end of the current billing period. You will lose access to premium features." :
          confirmAction.type === "pause" ? "Your subscription will be paused immediately. You can resume anytime." :
          confirmAction.type === "resume" ? "Your subscription will be reactivated." :
          confirmAction.type === "razorpay-setup" ? `A secure popup will open to set up AutoPay for ${confirmAction.planName ?? "your plan"}. Your card or UPI details will be collected securely by Razorpay.` :
          confirmAction.type === "sync" ? "This will sync your subscription status with Razorpay. Any recent changes will be reflected." :
          `Activate ${confirmAction.planName ?? "the selected plan"} for your business.`
        }
        intent={
          confirmAction.type === "cancel" ? "danger" :
          confirmAction.type === "pause" ? "warning" :
          "info"
        }
        confirmLabel={
          confirmAction.type === "cancel" ? "Cancel Subscription" :
          confirmAction.type === "pause" ? "Pause" :
          confirmAction.type === "resume" ? "Resume" :
          confirmAction.type === "razorpay-setup" ? "Set Up AutoPay" :
          confirmAction.type === "sync" ? "Sync Now" :
          "Activate"
        }
        loading={actionLoading === confirmAction.type}
      />
    </PageContainer>
  );
}
