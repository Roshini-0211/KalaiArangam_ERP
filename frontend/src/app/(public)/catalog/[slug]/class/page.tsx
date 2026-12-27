"use client";

import * as React from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import {
  CheckCircle2,
  X,
  ArrowRight,
  Phone,
  Mail,
  MapPin,
  Share2,
  Clock,
  CreditCard,
  GraduationCap,
  Sparkles,
  MessageSquare,
  AlertCircle,
  Loader2,
  Send,
} from "lucide-react";
import {
  getPublicFeePlans,
  submitCatalogInquiry,
  type CatalogTenant,
  type CatalogFeePlan,
} from "@/services/finance";
import { toast } from "sonner";

function useShareLink() {
  const share = React.useCallback(async (url: string, title: string) => {
    if (navigator.share) {
      try {
        await navigator.share({ title, url });
      } catch {
        /* user cancelled */
      }
    } else {
      await navigator.clipboard.writeText(url);
      toast.success("Link copied to clipboard");
    }
  }, []);
  return share;
}

export default function CatalogClassPage() {
  const params = useParams();
  const slug = params.slug as string;
  const share = useShareLink();

  const [tenant, setTenant] = React.useState<CatalogTenant | null>(null);
  const [feePlans, setFeePlans] = React.useState<CatalogFeePlan[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [inquiryPlan, setInquiryPlan] = React.useState<CatalogFeePlan | null>(null);
  const [submitting, setSubmitting] = React.useState(false);
  const [submitted, setSubmitted] = React.useState(false);

  const [name, setName] = React.useState("");
  const [phone, setPhone] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [message, setMessage] = React.useState("");

  const [nameErr, setNameErr] = React.useState("");
  const [phoneErr, setPhoneErr] = React.useState("");

  React.useEffect(() => {
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await getPublicFeePlans(slug);
        if (!cancelled) {
          setTenant(res.data.tenant);
          setFeePlans(res.data.feePlans);
        }
      } catch (err) {
        if (!cancelled) {
          const msg =
            err instanceof Error ? err.message : "Something went wrong";
          setError(msg);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    load();
    return () => { cancelled = true; };
  }, [slug]);

  const openInquiry = (plan: CatalogFeePlan) => {
    setName("");
    setPhone("");
    setEmail("");
    setMessage("");
    setNameErr("");
    setPhoneErr("");
    setSubmitted(false);
    setInquiryPlan(plan);
  };

  const validate = (): boolean => {
    let ok = true;
    if (!name.trim()) {
      setNameErr("Name is required");
      ok = false;
    } else {
      setNameErr("");
    }
    if (!phone.trim()) {
      setPhoneErr("Phone number is required");
      ok = false;
    } else if (phone.trim().length < 6) {
      setPhoneErr("Enter a valid phone number");
      ok = false;
    } else {
      setPhoneErr("");
    }
    return ok;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validate() || !inquiryPlan) return;
    setSubmitting(true);
    try {
      await submitCatalogInquiry(slug, {
        name: name.trim(),
        phone: phone.trim(),
        email: email.trim() || undefined,
        feePlanId: inquiryPlan.id,
        message: message.trim() || undefined,
      });
      setSubmitted(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to submit. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleShare = () => {
    const url = typeof window !== "undefined" ? window.location.href : "";
    share(url, `Check out ${tenant?.name || "our classes"}`);
  };

  const fmt = (amount: number, currency: string) =>
    currency === "INR"
      ? `\u20B9${amount.toLocaleString("en-IN")}`
      : `${currency} ${amount.toLocaleString()}`;

  const feeLabel = (type: string) =>
    ({ ONE_TIME: "One-time", MONTHLY: "Monthly", QUARTERLY: "Quarterly", TERM: "Term", YEARLY: "Yearly" }[type] || type);

  const brandColor = tenant?.brand?.primaryColor || "#6366f1";

  /* ── Loading ── */
  if (loading) {
    return (
      <div className="min-h-screen bg-surface flex items-center justify-center">
        <div className="text-center space-y-4">
          <Loader2 size={36} className="mx-auto animate-spin text-primary" />
          <p className="text-text-secondary text-sm">Loading classes...</p>
        </div>
      </div>
    );
  }

  /* ── Error ── */
  if (error || !tenant) {
    return (
      <div className="min-h-screen bg-surface flex items-center justify-center px-4">
        <div className="text-center max-w-sm space-y-4">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-danger/10">
            <AlertCircle size={32} className="text-danger" />
          </div>
          <h1 className="text-xl font-semibold text-text-primary">Something went wrong</h1>
          <p className="text-text-secondary text-sm leading-relaxed">{error || "Institution not found or no public plans available."}</p>
          <Link
            href="/"
            className="inline-flex h-10 items-center gap-2 rounded-[var(--radius-md)] bg-primary px-5 text-sm font-semibold text-primary-foreground transition-colors hover:opacity-90"
          >
            Go Home <ArrowRight size={16} />
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-surface">
      {/* ── Header ── */}
      <header className="sticky top-0 z-40 border-b border-border bg-surface/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3 sm:px-6">
          <Link href="/" className="flex items-center gap-3 min-w-0">
            {tenant.logoUrl ? (
              <img src={tenant.logoUrl} alt={tenant.name} className="h-9 w-9 rounded-[var(--radius-md)] object-cover shrink-0" />
            ) : (
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-primary/10">
                <GraduationCap size={18} className="text-primary" />
              </div>
            )}
            <div className="min-w-0">
              <h1 className="text-sm font-semibold text-text-primary truncate">{tenant.name}</h1>
              {tenant.brand?.tagline && (
                <p className="text-[11px] text-text-secondary truncate">{tenant.brand.tagline}</p>
              )}
            </div>
          </Link>
          <button
            onClick={handleShare}
            className="flex h-9 shrink-0 items-center gap-1.5 rounded-[var(--radius-md)] border border-border px-3 text-xs font-medium text-text-secondary transition-colors hover:bg-surface-overlay sm:text-sm"
          >
            <Share2 size={14} />
            <span className="hidden sm:inline">Share</span>
          </button>
        </div>
      </header>

      {/* ── Hero / Greeting ── */}
      <section
        className="relative overflow-hidden border-b"
        style={{
          background: `linear-gradient(135deg, ${brandColor}12, ${brandColor}06)`,
          borderColor: `${brandColor}18`,
        }}
      >
        <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6 sm:py-16 relative z-10">
          <div className="flex items-center gap-2 mb-3">
            <Sparkles size={16} style={{ color: brandColor }} />
            <span className="text-xs font-semibold uppercase tracking-wider" style={{ color: brandColor }}>
              Welcome
            </span>
          </div>
          <h2 className="text-2xl font-bold text-text-primary sm:text-4xl leading-tight">
            {feePlans.length > 0 && feePlans[0].greeting
              ? feePlans[0].greeting
              : `Explore Classes at ${tenant.name}`}
          </h2>
          <p className="text-text-secondary mt-3 max-w-xl text-sm sm:text-base leading-relaxed">
            Browse our classes below and tap &ldquo;Enquire Now&rdquo; to get started. We&apos;ll reach out to you shortly.
          </p>
          {feePlans.length > 0 && (
            <div className="mt-5 flex items-center gap-4 text-sm text-text-secondary">
              <span className="flex items-center gap-1.5">
                <span className="inline-block h-2 w-2 rounded-full bg-success" />
                {feePlans.length} {feePlans.length === 1 ? "class" : "classes"} available
              </span>
            </div>
          )}
        </div>
        {/* decorative circle */}
        <div
          className="absolute -right-20 -top-20 h-64 w-64 rounded-full opacity-[0.04] pointer-events-none"
          style={{ background: brandColor }}
        />
      </section>

      {/* ── Fee Plans Grid ── */}
      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-12">
        {feePlans.length === 0 ? (
          <div className="text-center py-20 space-y-3">
            <GraduationCap size={44} className="mx-auto text-text-disabled" />
            <h3 className="text-lg font-semibold text-text-primary">No Classes Available</h3>
            <p className="text-text-secondary text-sm">Check back later for new offerings.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {feePlans.map((plan) => (
              <div
                key={plan.id}
                className="group flex flex-col rounded-[var(--radius-lg)] border border-border bg-surface transition-all hover:shadow-[var(--shadow-2)] hover:border-primary/30"
              >
                {/* Card top accent */}
                <div className="h-1.5 rounded-t-[var(--radius-lg)]" style={{ background: brandColor }} />

                <div className="flex flex-col flex-1 p-5">
                  {/* Course badge */}
                  {plan.course && (
                    <span className="mb-2 inline-flex w-fit items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold" style={{ background: `${brandColor}12`, color: brandColor }}>
                      <GraduationCap size={11} />
                      {plan.course.name}
                    </span>
                  )}

                  <h3 className="text-lg font-bold text-text-primary">{plan.name}</h3>

                  {plan.description && (
                    <p className="text-text-secondary mt-1.5 text-sm leading-relaxed line-clamp-2">{plan.description}</p>
                  )}

                  {/* Price */}
                  <div className="mt-4 flex items-baseline gap-1.5">
                    <span className="text-2xl font-bold" style={{ color: brandColor }}>
                      {fmt(plan.totalAmount, plan.currency)}
                    </span>
                    <span className="text-text-secondary text-xs font-medium">/ {feeLabel(plan.feeType)}</span>
                  </div>

                  {/* Features */}
                  {Array.isArray(plan.features) && plan.features.length > 0 && (
                    <ul className="mt-4 space-y-1.5">
                      {plan.features.map((f, i) => (
                        <li key={i} className="flex items-center gap-2 text-sm">
                          {f.included ? (
                            <CheckCircle2 size={14} className="shrink-0 text-success" />
                          ) : (
                            <X size={14} className="shrink-0 text-text-disabled" />
                          )}
                          <span className={f.included ? "text-text-primary" : "text-text-disabled line-through"}>
                            {f.label}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}

                  {/* Meta */}
                  <div className="mt-auto pt-4 space-y-2">
                    <div className="flex flex-wrap gap-3 text-xs text-text-secondary">
                      {plan.installments > 1 && (
                        <span className="flex items-center gap-1">
                          <CreditCard size={12} />
                          {plan.installments} installments
                        </span>
                      )}
                      {plan.durationMonths && (
                        <span className="flex items-center gap-1">
                          <Clock size={12} />
                          {plan.durationMonths} months
                        </span>
                      )}
                    </div>

                    {plan.discounts.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {plan.discounts.map((d) => (
                          <span key={d.id} className="inline-flex items-center rounded-full bg-success/10 px-2 py-0.5 text-[10px] font-semibold text-success">
                            {d.name}: {d.type === "PERCENTAGE" ? `${d.value}% off` : `${fmt(d.value, plan.currency)} off`}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* CTA */}
                <div className="px-5 pb-5">
                  <button
                    onClick={() => openInquiry(plan)}
                    className="flex w-full items-center justify-center gap-2 rounded-[var(--radius-md)] py-2.5 text-sm font-semibold text-white transition-all hover:opacity-90 active:scale-[0.98]"
                    style={{ backgroundColor: brandColor }}
                  >
                    <MessageSquare size={16} />
                    Enquire Now
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </main>

      {/* ── Contact ── */}
      {(tenant.phone || tenant.email || tenant.address) && (
        <div className="border-t border-border bg-surface-raised">
          <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
            <h3 className="text-sm font-semibold text-text-primary mb-4">Contact {tenant.name}</h3>
            <div className="flex flex-wrap gap-5 text-sm text-text-secondary">
              {tenant.phone && (
                <a href={`tel:${tenant.phone}`} className="flex items-center gap-1.5 hover:text-primary transition-colors">
                  <Phone size={14} /> {tenant.phone}
                </a>
              )}
              {tenant.email && (
                <a href={`mailto:${tenant.email}`} className="flex items-center gap-1.5 hover:text-primary transition-colors">
                  <Mail size={14} /> {tenant.email}
                </a>
              )}
              {tenant.address && (
                <span className="flex items-center gap-1.5">
                  <MapPin size={14} />
                  {[tenant.address, tenant.city, tenant.state].filter(Boolean).join(", ")}
                </span>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ── Footer ── */}
      <footer className="border-t border-border py-6 text-center">
        <p className="text-text-disabled text-xs">
          Powered by{" "}
          <Link href="/" className="text-primary font-medium hover:underline">
            KalaiArangam
          </Link>
        </p>
      </footer>

      {/* ── Inquiry Modal ── */}
      {inquiryPlan && (
        <>
          <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm transition-opacity" onClick={() => !submitting && setInquiryPlan(null)} />
          <div className="fixed inset-x-0 bottom-0 z-50 sm:fixed sm:inset-0 sm:flex sm:items-center sm:justify-center sm:p-4">
            <div className="relative w-full max-w-lg rounded-t-2xl border-t border-border bg-surface shadow-2xl sm:rounded-2xl sm:border sm:border-border overflow-hidden max-h-[90vh] flex flex-col">
              {/* Header */}
              <div className="flex items-center justify-between border-b border-border px-5 py-4 shrink-0">
                <div className="min-w-0">
                  <h3 className="text-base font-semibold text-text-primary">
                    {submitted ? "Thank You!" : "Enquire About Plan"}
                  </h3>
                  {!submitted && (
                    <p className="text-xs text-text-secondary mt-0.5 truncate">
                      {inquiryPlan.name} &mdash; {fmt(inquiryPlan.totalAmount, inquiryPlan.currency)}
                    </p>
                  )}
                </div>
                <button
                  onClick={() => !submitting && setInquiryPlan(null)}
                  className="rounded-[var(--radius-sm)] p-1.5 text-text-secondary hover:bg-surface-overlay transition-colors shrink-0 ml-3"
                  disabled={submitting}
                >
                  <X size={18} />
                </button>
              </div>

              {/* Body */}
              <div className="overflow-y-auto flex-1">
                {submitted ? (
                  <div className="p-8 text-center space-y-4">
                    <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-success/10">
                      <CheckCircle2 size={32} className="text-success" />
                    </div>
                    <h4 className="text-lg font-semibold text-text-primary">Inquiry Submitted!</h4>
                    <p className="text-text-secondary text-sm leading-relaxed max-w-xs mx-auto">
                      <strong>{tenant.name}</strong> will contact you soon regarding{" "}
                      <strong>{inquiryPlan.name}</strong>.
                    </p>
                    <button
                      onClick={() => setInquiryPlan(null)}
                      className="inline-flex h-10 items-center gap-2 rounded-[var(--radius-md)] px-6 text-sm font-semibold text-white transition-colors hover:opacity-90"
                      style={{ backgroundColor: brandColor }}
                    >
                      Done
                    </button>
                  </div>
                ) : (
                  <form onSubmit={handleSubmit} className="p-5 space-y-4">
                    {/* Plan summary */}
                    <div className="rounded-[var(--radius-md)] border border-border bg-surface-raised p-3 flex items-center gap-3">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-md)]" style={{ background: `${brandColor}12` }}>
                        <GraduationCap size={18} style={{ color: brandColor }} />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-text-primary truncate">{inquiryPlan.name}</p>
                        <p className="text-xs text-text-secondary">{fmt(inquiryPlan.totalAmount, inquiryPlan.currency)} / {feeLabel(inquiryPlan.feeType)}</p>
                      </div>
                    </div>

                    {/* Name */}
                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-text-primary">
                        Your Name <span className="text-danger">*</span>
                      </label>
                      <input
                        type="text"
                        value={name}
                        onChange={(e) => { setName(e.target.value); if (nameErr) setNameErr(""); }}
                        placeholder="Enter your full name"
                        className={`w-full rounded-[var(--radius-md)] border bg-surface px-3.5 py-2.5 text-sm text-text-primary placeholder:text-text-disabled focus:outline-none focus:ring-1 transition-colors ${
                          nameErr ? "border-danger focus:border-danger focus:ring-danger" : "border-border focus:border-primary focus:ring-primary"
                        }`}
                      />
                      {nameErr && <p className="mt-1 text-xs text-danger">{nameErr}</p>}
                    </div>

                    {/* Phone */}
                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-text-primary">
                        Phone Number <span className="text-danger">*</span>
                      </label>
                      <input
                        type="tel"
                        value={phone}
                        onChange={(e) => { setPhone(e.target.value); if (phoneErr) setPhoneErr(""); }}
                        placeholder="Enter your phone number"
                        className={`w-full rounded-[var(--radius-md)] border bg-surface px-3.5 py-2.5 text-sm text-text-primary placeholder:text-text-disabled focus:outline-none focus:ring-1 transition-colors ${
                          phoneErr ? "border-danger focus:border-danger focus:ring-danger" : "border-border focus:border-primary focus:ring-primary"
                        }`}
                      />
                      {phoneErr && <p className="mt-1 text-xs text-danger">{phoneErr}</p>}
                    </div>

                    {/* Email */}
                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-text-primary">
                        Email <span className="text-text-disabled font-normal">(optional)</span>
                      </label>
                      <input
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="you@example.com"
                        className="w-full rounded-[var(--radius-md)] border border-border bg-surface px-3.5 py-2.5 text-sm text-text-primary placeholder:text-text-disabled focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary transition-colors"
                      />
                    </div>

                    {/* Message */}
                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-text-primary">
                        Message <span className="text-text-disabled font-normal">(optional)</span>
                      </label>
                      <textarea
                        rows={3}
                        value={message}
                        onChange={(e) => setMessage(e.target.value)}
                        placeholder="Any specific questions or preferred timing?"
                        className="w-full rounded-[var(--radius-md)] border border-border bg-surface px-3.5 py-2.5 text-sm text-text-primary placeholder:text-text-disabled focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary resize-none transition-colors"
                      />
                    </div>

                    {/* Submit */}
                    <button
                      type="submit"
                      disabled={submitting}
                      className="flex w-full items-center justify-center gap-2 rounded-[var(--radius-md)] py-3 text-sm font-semibold text-white transition-all hover:opacity-90 active:scale-[0.98] disabled:opacity-50 disabled:active:scale-100"
                      style={{ backgroundColor: brandColor }}
                    >
                      {submitting ? (
                        <>
                          <Loader2 size={16} className="animate-spin" />
                          Submitting...
                        </>
                      ) : (
                        <>
                          <Send size={16} />
                          Submit Inquiry
                        </>
                      )}
                    </button>
                  </form>
                )}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
