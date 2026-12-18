import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { userService } from "@/services/user.service";
import { extractApiError } from "@/lib/utils";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Badge } from "@/components/ui/Badge";
import { Modal } from "@/components/ui/Modal";
import { Pagination } from "@/components/ui/Pagination";
import {
  EditorialSkeleton,
  EmptyState,
  ErrorState,
} from "@/components/ui/States";

const PASSWORD_POLICY =
  /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{12,}$/;

export default function AdminManagementPage() {
  const { profile } = useAuth();
  const queryClient = useQueryClient();

  const [page, setPage] = useState(1);
  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState({
    region_code: "",
    email: "",
    password: "",
    full_name: "",
    nip: "",
    department_name: "",
  });
  const [formError, setFormError] = useState("");

  const adminsQuery = useQuery({
    queryKey: ["admin-users-list", page],
    queryFn: () => userService.listAdmins({ page, limit: 20 }),
  });

  const createMutation = useMutation({
    mutationFn: () => userService.createAdmin(form),
    onSuccess: () => {
      setCreateOpen(false);
      setForm({
        region_code: "",
        email: "",
        password: "",
        full_name: "",
        nip: "",
        department_name: "",
      });
      setFormError("");
      queryClient.invalidateQueries({ queryKey: ["admin-users-list"] });
    },
    onError: (err) => setFormError(extractApiError(err).display),
  });

  const statusMutation = useMutation({
    mutationFn: ({ id, isActive }) =>
      userService.updateAdminStatus(id, {
        is_active: isActive,
        reason: isActive
          ? "Reaktivasi akun"
          : "Penonaktifan oleh administrator",
      }),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ["admin-users-list"] }),
  });

  const handleCreate = (e) => {
    e.preventDefault();
    if (!PASSWORD_POLICY.test(form.password)) {
      setFormError(
        "Kata sandi wajib min. 12 karakter dengan kombinasi huruf besar, huruf kecil, angka, dan simbol.",
      );
      return;
    }
    createMutation.mutate();
  };

  return (
    <div className="space-y-6">
      <div className="border-b border-hairline pb-4 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-ink-primary">
            Manajemen Operator Admin
          </h1>
          <p className="text-sm text-ink-secondary mt-0.5">
            Daftarkan atau nonaktifkan akun Admin di bawah hierarki wilayah
            Anda.
          </p>
        </div>
        <Button
          onClick={() => {
            setFormError("");
            setCreateOpen(true);
          }}
        >
          <Plus className="w-4 h-4" /> Tambah Admin
        </Button>
      </div>

      {adminsQuery.isLoading && <EditorialSkeleton rows={5} />}
      {adminsQuery.isError && (
        <ErrorState error={adminsQuery.error} onRetry={adminsQuery.refetch} />
      )}
      {adminsQuery.data?.data?.length === 0 && (
        <EmptyState title="Belum ada operator Admin" />
      )}
      {adminsQuery.data?.data?.length > 0 && (
        <div className="overflow-x-auto bg-pure-white border border-hairline rounded-[4px]">
          <table className="w-full text-sm text-left border-collapse">
            <thead>
              <tr className="border-b border-ink-primary text-[11px] uppercase tracking-[0.06em] text-ink-muted bg-surface-subtle/50">
                <th className="py-3 px-4">Nama / Email</th>
                <th className="py-3 px-4">OPD</th>
                <th className="py-3 px-4">Wilayah</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-hairline">
              {adminsQuery.data.data.map((a) => {
                const isSelf = a.id === profile?.id;
                return (
                  <tr key={a.id}>
                    <td className="py-3 px-4">
                      <p className="font-medium text-ink-primary">
                        {a.full_name}
                      </p>
                      <p className="text-xs text-ink-muted">{a.email}</p>
                    </td>
                    <td className="py-3 px-4 text-xs text-ink-secondary">
                      {a.department_name}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs">
                      {a.region?.region_code} — {a.region?.name}
                    </td>
                    <td className="py-3 px-4">
                      <Badge variant={a.is_active ? "normal" : "danger"}>
                        {a.is_active ? "AKTIF" : "NONAKTIF"}
                      </Badge>
                    </td>
                    <td className="py-3 px-4 text-right">
                      {isSelf ? (
                        <span className="text-[11px] text-ink-muted">
                          Akun Anda
                        </span>
                      ) : (
                        <Button
                          variant={a.is_active ? "danger" : "subtle"}
                          size="sm"
                          disabled={statusMutation.isPending}
                          onClick={() =>
                            statusMutation.mutate({
                              id: a.id,
                              isActive: !a.is_active,
                            })
                          }
                        >
                          {a.is_active ? "Nonaktifkan" : "Aktifkan"}
                        </Button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <Pagination
        metadata={adminsQuery.data?.metadata}
        onPageChange={setPage}
      />

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Daftarkan Admin Instansi Baru"
      >
        <form onSubmit={handleCreate} className="space-y-3">
          <Input
            label="Kode Wilayah Kemendagri"
            required
            placeholder="Contoh: 32.75"
            value={form.region_code}
            onChange={(e) =>
              setForm((f) => ({ ...f, region_code: e.target.value }))
            }
          />
          <Input
            label="Nama Lengkap"
            required
            value={form.full_name}
            onChange={(e) =>
              setForm((f) => ({ ...f, full_name: e.target.value }))
            }
          />
          <Input
            label="Email Dinas"
            type="email"
            required
            value={form.email}
            onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
          />
          <Input
            label="Kata Sandi"
            type="password"
            required
            value={form.password}
            onChange={(e) =>
              setForm((f) => ({ ...f, password: e.target.value }))
            }
            hint="Min. 12 karakter (huruf besar, kecil, angka, simbol)."
          />
          <Input
            label="NIP"
            value={form.nip}
            onChange={(e) => setForm((f) => ({ ...f, nip: e.target.value }))}
          />
          <Input
            label="Nama OPD / Instansi"
            value={form.department_name}
            onChange={(e) =>
              setForm((f) => ({ ...f, department_name: e.target.value }))
            }
          />
          {formError && (
            <p className="text-xs text-anomaly-high">{formError}</p>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="subtle" onClick={() => setCreateOpen(false)}>
              Batal
            </Button>
            <Button type="submit" disabled={createMutation.isPending}>
              Daftarkan
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
