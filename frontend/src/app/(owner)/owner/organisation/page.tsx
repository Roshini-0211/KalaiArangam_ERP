"use client";

import { useState, useEffect, useCallback } from "react";
import { Building2, Save, MapPin, Phone, Mail, Globe, Loader2 } from "lucide-react";
import { PageContainer } from "@/components/layout";
import { Card, Button, Input, Select, Badge, Skeleton } from "@/components/ui";
import { getTenant, updateTenant, type Tenant } from "@/services/tenant";
import { getBranches, type Branch } from "@/services/branches";
import { toast } from "sonner";

const industryOptions = [
  { value: "TRAINING", label: "Training / Coaching" },
  { value: "RENTAL", label: "Rental Business" },
  { value: "EVENT", label: "Event Management" },
];

const statusConfig: Record<string, { label: string; variant: "info" | "brand" | "warning" | "success" | "danger" | "outline" }> = {
  ACTIVE: { label: "Active", variant: "success" },
  TRIAL: { label: "Trial", variant: "info" },
  INACTIVE: { label: "Inactive", variant: "danger" },
  SUSPENDED: { label: "Suspended", variant: "warning" },
};

export default function OrganisationPage() {
  const [tenant, setTenant] = useState<Tenant | null>(null);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [editMode, setEditMode] = useState(false);
  const [form, setForm] = useState({
    name: "",
    phone: "",
    email: "",
    website: "",
    industry: "",
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [tenantRes, branchesRes] = await Promise.all([
        getTenant(),
        getBranches(),
      ]);
      const t = tenantRes.data;
      setTenant(t);
      setBranches(branchesRes.data ?? []);
      setForm({
        name: t.name ?? "",
        phone: t.phone ?? "",
        email: t.email ?? "",
        website: t.website ?? "",
        industry: t.industry ?? "",
      });
    } catch {
      toast.error("Failed to load organisation details");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadData(); }, [loadData]);

  const handleSave = async () => {
    if (!form.name.trim()) {
      toast.error("Organisation name is required");
      return;
    }
    if (form.phone && !/^\d{10}$/.test(form.phone.replace(/\D/g, ""))) {
      toast.error("Phone must be a valid 10-digit number");
      return;
    }
    if (form.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) {
      toast.error("Enter a valid email address");
      return;
    }
    if (form.website && !/^https?:\/\/.+/.test(form.website)) {
      toast.error("Website must start with http:// or https://");
      return;
    }
    setSaving(true);
    try {
      await updateTenant({
        name: form.name,
        phone: form.phone,
        email: form.email,
        website: form.website || undefined,
        industry: form.industry,
      });
      toast.success("Organisation details updated");
      setEditMode(false);
      await loadData();
    } catch {
      toast.error("Failed to update organisation details");
    } finally {
      setSaving(false);
    }
  };

  const handleCancel = () => {
    if (tenant) {
      setForm({
        name: tenant.name ?? "",
        phone: tenant.phone ?? "",
        email: tenant.email ?? "",
        website: tenant.website ?? "",
        industry: tenant.industry ?? "",
      });
    }
    setEditMode(false);
  };

  if (loading) {
    return (
      <PageContainer title="Organisation" subtitle="Manage your business profile and branch details">
        <div className="space-y-6">
          <Card>
            <div className="p-6 space-y-4">
              <Skeleton className="h-6 w-48" />
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Skeleton className="h-9 w-full" />
                <Skeleton className="h-9 w-full" />
              </div>
              <Skeleton className="h-9 w-full" />
            </div>
          </Card>
          <Card>
            <div className="p-6 space-y-4">
              <Skeleton className="h-6 w-32" />
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <Skeleton className="h-24 w-full" />
                <Skeleton className="h-24 w-full" />
                <Skeleton className="h-24 w-full" />
              </div>
            </div>
          </Card>
        </div>
      </PageContainer>
    );
  }

  return (
    <PageContainer
      title="Organisation"
      subtitle="Manage your business profile and branch details"
      actions={
        editMode ? (
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={handleCancel} disabled={saving}>
              Cancel
            </Button>
            <Button size="sm" onClick={handleSave} disabled={saving}>
              {saving ? <Loader2 size={16} className="animate-spin mr-1" /> : <Save size={16} />}
              Save Changes
            </Button>
          </div>
        ) : (
          <Button size="sm" onClick={() => setEditMode(true)}>
            Edit Details
          </Button>
        )
      }
    >
      <div className="space-y-6">
        {/* Organisation Details Card */}
        <Card>
          <div className="p-6">
            <div className="flex items-center justify-between mb-6">
              <div className="flex items-center gap-3">
                <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-primary/10">
                  <Building2 size={24} className="text-primary" />
                </div>
                <div>
                  <h3 className="text-lg font-semibold text-text-primary">{tenant?.name}</h3>
                  <p className="text-sm text-text-secondary">{tenant?.slug}</p>
                </div>
              </div>
              {tenant?.status && (
                <Badge variant={statusConfig[tenant.status]?.variant ?? "outline"} size="sm">
                  {statusConfig[tenant.status]?.label ?? tenant.status}
                </Badge>
              )}
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Input
                label="Organisation Name"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                disabled={!editMode}
                required
              />
              <Select
                label="Industry"
                value={form.industry}
                onChange={(e) => setForm({ ...form, industry: e.target.value })}
                disabled={!editMode}
                options={industryOptions}
              />
              <div className="flex items-center gap-2">
                <Phone size={14} className="text-text-secondary shrink-0" />
                <Input
                  label="Phone"
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value.replace(/\D/g, "").slice(0, 10) })}
                  disabled={!editMode}
                  placeholder="10-digit phone number"
                  inputMode="tel"
                  maxLength={10}
                />
              </div>
              <div className="flex items-center gap-2">
                <Mail size={14} className="text-text-secondary shrink-0" />
                <Input
                  label="Email"
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  disabled={!editMode}
                  placeholder="Enter email address"
                />
              </div>
              <div className="flex items-center gap-2 sm:col-span-2">
                <Globe size={14} className="text-text-secondary shrink-0" />
                <Input
                  label="Website"
                  value={form.website}
                  onChange={(e) => setForm({ ...form, website: e.target.value })}
                  disabled={!editMode}
                  placeholder="https://example.com"
                />
              </div>
            </div>
          </div>
        </Card>

        {/* Branches Card */}
        <Card>
          <div className="p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-semibold text-text-primary">Branches</h3>
              <Badge variant="brand" size="sm">{branches.length} total</Badge>
            </div>

            {branches.length === 0 ? (
              <div className="text-center py-8">
                <Building2 size={32} className="mx-auto text-text-secondary mb-2" />
                <p className="text-sm text-text-secondary">No branches configured yet</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {branches.map((branch) => (
                  <div
                    key={branch.id}
                    className={`rounded-xl border p-4 transition-colors ${
                      branch.isDefault
                        ? "border-primary/30 bg-primary/5"
                        : "border-border hover:border-primary/20"
                    }`}
                  >
                    <div className="flex items-start justify-between mb-2">
                      <h4 className="font-medium text-text-primary">{branch.name}</h4>
                      {branch.isDefault && (
                        <Badge variant="brand" size="sm">Default</Badge>
                      )}
                    </div>
                    {branch.code && (
                      <p className="text-xs text-text-secondary mb-2">Code: {branch.code}</p>
                    )}
                    {branch.address && (
                      <div className="flex items-start gap-1.5 text-sm text-text-secondary">
                        <MapPin size={12} className="shrink-0 mt-0.5" />
                        <span>
                          {branch.address}
                          {branch.city && `, ${branch.city}`}
                          {branch.state && `, ${branch.state}`}
                          {branch.pincode && ` - ${branch.pincode}`}
                        </span>
                      </div>
                    )}
                    <div className="mt-3 flex items-center gap-3">
                      {branch.phone && (
                        <span className="flex items-center gap-1 text-xs text-text-secondary">
                          <Phone size={10} /> {branch.phone}
                        </span>
                      )}
                      {branch.email && (
                        <span className="flex items-center gap-1 text-xs text-text-secondary">
                          <Mail size={10} /> {branch.email}
                        </span>
                      )}
                    </div>
                    <div className="mt-2">
                      <Badge variant={branch.isActive ? "success" : "danger"} size="sm">
                        {branch.isActive ? "Active" : "Inactive"}
                      </Badge>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </Card>
      </div>
    </PageContainer>
  );
}
