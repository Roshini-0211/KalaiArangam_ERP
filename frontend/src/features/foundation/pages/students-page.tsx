"use client";

import { useState, useEffect, useCallback } from "react";
import { Phone, Mail, Building2, GraduationCap, Eye, Plus } from "lucide-react";
import { PageContainer } from "@/components/layout";
import { Card, Table, Badge, Pagination, SearchBar, Button, Modal, Input, Avatar } from "@/components/ui";
import { getStudents, createStudent, type Student } from "@/services/students";
import { getBranches, type Branch } from "@/services/branches";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

export function StudentsPage() {
  const router = useRouter();
  const [students, setStudents] = useState<Student[]>([]);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [branchId, setBranchId] = useState<string>("");
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const pageSize = 10;

  /* Add student modal */
  const [addModal, setAddModal] = useState(false);
  const [addForm, setAddForm] = useState({ name: "", phone: "", email: "" });
  const [addLoading, setAddLoading] = useState(false);

  const fetchBranches = useCallback(async () => {
    try {
      const res = await getBranches();
      setBranches(res.data ?? []);
    } catch {
      setBranches([]);
    }
  }, []);

  const fetchStudents = useCallback(async () => {
    setLoading(true);
    try {
      const res = await getStudents({
        search: search || undefined,
        branchId: branchId || undefined,
        page,
        pageSize,
      });
      setStudents(res.data ?? []);
      setTotal(res.meta?.total ?? 0);
    } catch {
      setStudents([]);
    } finally {
      setLoading(false);
    }
  }, [page, search, branchId]);

  useEffect(() => { fetchBranches(); }, [fetchBranches]);
  useEffect(() => { fetchStudents(); }, [fetchStudents]);

  const handleAddStudent = async () => {
    if (!addForm.name.trim()) { toast.error("Name is required"); return; }
    if (!addForm.phone.trim()) { toast.error("Phone is required"); return; }
    setAddLoading(true);
    try {
      const res = await createStudent({
        name: addForm.name,
        phone: addForm.phone,
        email: addForm.email || undefined,
      });
      toast.success("Student created successfully");
      setAddModal(false);
      setAddForm({ name: "", phone: "", email: "" });
      fetchStudents();
      router.push(`/owner/students/${res.data.id}`);
    } catch {
      toast.error("Failed to create student");
    } finally {
      setAddLoading(false);
    }
  };

  const columns = [
    { key: "name", header: "Student", render: (row: Student) => (
      <button
        onClick={() => router.push(`/owner/students/${row.id}`)}
        className="flex items-center gap-3 hover:opacity-80 transition-opacity"
      >
        <Avatar src={row.photoUrl} name={row.name} size="md" />
        <div className="text-left">
          <p className="font-medium text-text-primary">{row.name}</p>
          <p className="text-xs text-text-secondary">{row.gender || "-"}</p>
        </div>
      </button>
    )},
    { key: "contact", header: "Contact Info", render: (row: Student) => (
      <div>
        <p className="flex items-center gap-1 text-sm text-text-secondary"><Phone size={12}/> {row.phone || "-"}</p>
        <p className="flex items-center gap-1 text-xs text-text-secondary mt-0.5"><Mail size={12}/> {row.email || "-"}</p>
      </div>
    )},
    { key: "course", header: "Course / Batch", render: (row: Student) => {
      const activeEnrollment = row.enrollments?.find((e) => e.status === "ACTIVE");
      if (!activeEnrollment) return <span className="text-sm text-text-secondary">-</span>;
      return (
        <div>
          <p className="text-sm font-medium text-text-primary">{activeEnrollment.batch?.course?.name || activeEnrollment.batch?.name || "-"}</p>
          <p className="text-xs text-text-secondary">{activeEnrollment.batch?.name}</p>
        </div>
      );
    }},
    { key: "branch", header: "Branch", render: (row: Student) => {
      const branchName = row.enrollments?.[0]?.batch?.branch?.name;
      return branchName ? (
        <div className="flex items-center gap-1.5">
          <Building2 size={12} className="text-text-secondary" />
          <span className="text-sm text-text-secondary">{branchName}</span>
        </div>
      ) : (
        <span className="text-sm text-text-secondary">-</span>
      );
    }},
    { key: "enrollment", header: "Enrollment", render: (row: Student) => {
      const activeCount = row.enrollments?.filter((e) => e.status === "ACTIVE").length ?? 0;
      const totalCount = row.enrollments?.length ?? 0;
      return (
        <div className="flex items-center gap-1.5">
          <GraduationCap size={12} className="text-text-secondary" />
          <span className="text-sm text-text-secondary">{activeCount} active / {totalCount} total</span>
        </div>
      );
    }},
    { key: "status", header: "Status", render: (row: Student) => (
      <Badge variant={row.isActive ? "success" : "danger"} size="sm">
        {row.isActive ? "Active" : "Inactive"}
      </Badge>
    )},
    { key: "joinedAt", header: "Joined", render: (row: Student) => (
      <span className="text-sm text-text-secondary">{new Date(row.joinedAt).toLocaleDateString()}</span>
    )},
    { key: "actions", header: "", className: "w-16", render: (row: Student) => (
      <Button size="xs" variant="ghost" onClick={() => router.push(`/owner/students/${row.id}`)} title="View Details">
        <Eye size={14} />
      </Button>
    )},
  ];

  return (
    <PageContainer
      title="Students"
      subtitle="Manage enrolled students and their progress"
      actions={
        <Button size="sm" onClick={() => setAddModal(true)}>
          <Plus size={16} /> Add Student
        </Button>
      }
    >
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3 p-4 pb-0">
          <SearchBar value={search} onChange={(v) => { setSearch(v); setPage(1); }} placeholder="Search students..." className="max-w-xs" />
          {branches.length > 1 && (
            <div className="flex items-center gap-2">
              <Building2 size={14} className="text-text-secondary" />
              <select
                value={branchId}
                onChange={(e) => { setBranchId(e.target.value); setPage(1); }}
                className="h-8 rounded-[var(--radius-sm)] border border-border bg-surface px-2.5 text-xs text-text-primary focus:outline-none focus:ring-2 focus:ring-primary transition-colors"
              >
                <option value="">All Branches</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </select>
            </div>
          )}
        </div>
        <Table
          columns={columns}
          data={students}
          loading={loading}
          emptyTitle="No students found"
          emptyDescription="Add your first student to get started"
        />
        <div className="px-4 py-3">
          <Pagination page={page} pageSize={pageSize} total={total} onPageChange={setPage} />
        </div>
      </Card>

      {/* Add Student Modal */}
      <Modal open={addModal} onClose={() => setAddModal(false)} title="Add Student" size="sm">
        <div className="space-y-4">
          <Input
            label="Full Name *"
            value={addForm.name}
            onChange={(e) => setAddForm((p) => ({ ...p, name: e.target.value }))}
            placeholder="Enter student name"
            required
          />
          <Input
            label="Phone *"
            value={addForm.phone}
            onChange={(e) => setAddForm((p) => ({ ...p, phone: e.target.value }))}
            placeholder="Enter phone number"
            required
          />
          <Input
            label="Email"
            value={addForm.email}
            onChange={(e) => setAddForm((p) => ({ ...p, email: e.target.value }))}
            placeholder="Enter email address"
            type="email"
          />
          <div className="flex justify-end gap-3 pt-2">
            <Button variant="outline" onClick={() => { setAddModal(false); setAddForm({ name: "", phone: "", email: "" }); }}>Cancel</Button>
            <Button onClick={handleAddStudent} loading={addLoading}>Create Student</Button>
          </div>
        </div>
      </Modal>
    </PageContainer>
  );
}
