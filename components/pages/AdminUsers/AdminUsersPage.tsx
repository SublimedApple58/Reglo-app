"use client";

import { avatarTone } from "@/lib/ui/avatar-tone";
import React from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useAtomValue } from "jotai";

import { companyAtom } from "@/atoms/company.store";
import { FadeIn } from "@/components/ui/fade-in";
import { ExpandingSearch } from "@/components/ui/expanding-search";
import { LineIcon } from "@/components/ui/line-icon";
import { NameAvatar } from "@/components/ui/name-avatar";
import { EmptyState } from "@/components/ui/v2";
import { MENU_CARD, MENU_ITEM, MENU_SEPARATOR } from "@/components/ui/v2/menu";
import { IconCheck, IconChevronLeft, IconChevronRight, IconDots, IconPlus, IconSortAZ } from "@tabler/icons-react";
import { DetailPanel } from "@/components/ui/detail-panel";
import { AdminUsersInviteDialog } from "@/components/pages/AdminUsers/AdminUsersInviteDialog";
import { AdminUsersCreateDialog } from "@/components/pages/AdminUsers/AdminUsersCreateDialog";
import { updateUser, deleteUser } from "@/lib/actions/user.actions";
import {
  sendTestPushToStudent,
  sendBroadcastPush,
  clearPushDevices,
} from "@/lib/actions/autoscuole.actions";
import {
  cancelCompanyInvite,
  resendCompanyInvite,
} from "@/lib/actions/invite.actions";
import { useFeedbackToast } from "@/components/ui/feedback-toast";
import { LoadingDots } from "@/components/ui/loading-dots";
import { UserPhotoCircle } from "@/components/ui/user-photo";
import { cn } from "@/lib/utils";
import {
  ArrowDownAZ,
  Bell,
  ChevronLeft,
  ChevronRight,
  ListFilter,
  MailPlus,
  MoreHorizontal,
  Search,
  Trash2,
  UserPlus,
  X,
} from "lucide-react";
import { TRANSMISSION_LABELS, type Transmission } from "@/lib/autoscuole/license";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

// ─── Types ───────────────────────────────────────────────────────────────────

type AutoscuolaRole = "OWNER" | "INSTRUCTOR_OWNER" | "INSTRUCTOR" | "STUDENT";

type AdminUserRow = {
  id: string;
  name: string;
  email: string;
  autoscuolaRole?: AutoscuolaRole;
  status: "active" | "invited";
  licenseCategory?: string | null;
  transmission?: string | null;
};

// Percorso patente compatto per la lista (es. "B · Manuale"); null se non allievo
// o percorso non impostato.
function licenseLabelOf(row: AdminUserRow): string | null {
  if (!row.licenseCategory) return null;
  const t = TRANSMISSION_LABELS[row.transmission as Transmission];
  return t ? `${row.licenseCategory} · ${t}` : row.licenseCategory;
}

// ─── Constants / helpers ─────────────────────────────────────────────────────

const ROLE_LABELS: Record<AutoscuolaRole, string> = {
  OWNER: "Titolare",
  INSTRUCTOR_OWNER: "Istruttore e Titolare",
  INSTRUCTOR: "Istruttore",
  STUDENT: "Allievo",
};

const ROLE_OPTIONS: AutoscuolaRole[] = [
  "OWNER",
  "INSTRUCTOR_OWNER",
  "INSTRUCTOR",
  "STUDENT",
];

const AVATAR_COLORS = ["#222222", "#3f3f3f", "#6a6a6a", "#460479", "#428bff", "#1a7f50", "#c13515", "#b45309"];



const initialsOf = (name: string) => {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "U";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0].charAt(0)}${parts[parts.length - 1].charAt(0)}`.toUpperCase();
};

function RolePill({ role }: { role: AutoscuolaRole }) {
  const isStudent = role === "STUDENT";
  return (
    <span
      className={cn(
        "whitespace-nowrap rounded-[20px] border px-2.5 py-[3px] text-xs font-semibold",
        isStudent
          ? "border-[#e5e5e5] bg-[#f7f7f7] text-[#6a6a6a]"
          : "border-[#d4d4d4] bg-[#f0f0f0] text-navy-900",
      )}
    >
      {ROLE_LABELS[role]}
    </span>
  );
}

function StatusPill({ status }: { status: "active" | "invited" }) {
  return status === "active" ? (
    <span className="whitespace-nowrap rounded-[20px] border border-[#c5e8d4] bg-[#f0faf4] px-2.5 py-[3px] text-xs font-semibold text-[#1a7f50]">
      Attivo
    </span>
  ) : (
    <span className="whitespace-nowrap rounded-[20px] border border-[#f0e060] bg-[#fffce0] px-2.5 py-[3px] text-xs font-semibold text-[#7a6a00]">
      Invitato
    </span>
  );
}

const panelInputClass =
  "w-full rounded-[14px] border-0 bg-white px-3.5 py-2.5 text-sm font-medium text-foreground shadow-clay-sink outline-none transition focus:shadow-clay-focus";

// ─── Main component ──────────────────────────────────────────────────────────

export function AdminUsersPage({
  users,
  page,
  totalPages,
  total,
  initialQuery,
  roleFilter,
  sort,
}: {
  users: AdminUserRow[];
  page: number;
  totalPages: number;
  total: number;
  initialQuery: string;
  roleFilter: AutoscuolaRole | null;
  sort: "recent" | "name";
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const toast = useFeedbackToast();
  const company = useAtomValue(companyAtom);
  const isAdmin = company?.role === "admin";
  const [isRefetching, startRefetch] = React.useTransition();

  // Toolbar state
  const [searchOpen, setSearchOpen] = React.useState(Boolean(initialQuery));
  const [searchValue, setSearchValue] = React.useState(initialQuery);
  const [createOpen, setCreateOpen] = React.useState(false);
  const [inviteOpen, setInviteOpen] = React.useState(false);
  const [pushOpen, setPushOpen] = React.useState(false);
  const [clearPushOpen, setClearPushOpen] = React.useState(false);
  const [clearingPush, setClearingPush] = React.useState(false);

  // Push dialog state
  const [pushTitle, setPushTitle] = React.useState("");
  const [pushBody, setPushBody] = React.useState("");
  const [pushRole, setPushRole] = React.useState<string>("all");
  const [pushSending, setPushSending] = React.useState(false);

  // Detail panel state
  const [panelOpen, setPanelOpen] = React.useState(false);
  const [activeUser, setActiveUser] = React.useState<AdminUserRow | null>(null);

  React.useEffect(() => {
    setSearchValue(initialQuery);
  }, [initialQuery]);

  const pushParams = React.useCallback(
    (mutate: (params: URLSearchParams) => void) => {
      const params = new URLSearchParams(searchParams.toString());
      mutate(params);
      // startTransition: la lista corrente resta visibile (opacity ridotta)
      // durante il refetch server, senza far scattare il loading.tsx di route.
      startRefetch(() => {
        router.push(`${pathname}?${params.toString()}`);
      });
    },
    [searchParams, router, pathname],
  );

  const goToPage = (next: number) => {
    if (next < 1 || next > Math.max(totalPages, 1) || next === page) return;
    pushParams((params) => params.set("page", String(next)));
  };

  const submitSearch = () => {
    pushParams((params) => {
      if (searchValue.trim()) params.set("query", searchValue.trim());
      else params.delete("query");
      params.set("page", "1");
    });
  };

  // Ricerca mentre si scrive (350 ms dopo l'ultimo tasto), come le liste v2
  const submitRef = React.useRef(submitSearch);
  submitRef.current = submitSearch;
  React.useEffect(() => {
    if (searchValue.trim() === (initialQuery ?? "").trim()) return;
    const t = window.setTimeout(() => submitRef.current(), 350);
    return () => window.clearTimeout(t);
  }, [searchValue, initialQuery]);

  const closeSearch = () => {
    setSearchOpen(false);
    setSearchValue("");
    if (initialQuery) {
      pushParams((params) => {
        params.delete("query");
        params.set("page", "1");
      });
    }
  };

  const setRoleFilter = (role: AutoscuolaRole | null) => {
    pushParams((params) => {
      if (role) params.set("role", role);
      else params.delete("role");
      params.set("page", "1");
    });
  };

  const toggleSort = () => {
    pushParams((params) => {
      if (sort === "name") params.delete("sort");
      else params.set("sort", "name");
      params.set("page", "1");
    });
  };

  const openDetail = (user: AdminUserRow) => {
    setActiveUser(user);
    setPanelOpen(true);
  };

  // Dopo un salvataggio il pannello chiama router.refresh(): `users` arriva
  // aggiornato dal server ma `activeUser` era una copia congelata all'apertura,
  // così il pannello continuava a mostrare il ruolo vecchio e "Salva modifiche"
  // restava attivo — sembrava che la modifica non fosse andata a buon fine.
  React.useEffect(() => {
    setActiveUser((current) => {
      if (!current) return current;
      const fresh = users.find((u) => u.id === current.id);
      // Se la riga è uscita dalla lista (filtro/ricerca) teniamo lo snapshot:
      // chiudere il pannello a sorpresa sarebbe peggio.
      return fresh ?? current;
    });
  }, [users]);

  return (
    <div className="w-full" data-testid="admin-users-page">
      <FadeIn className="mx-auto max-w-[1280px] lg:px-10">
        {/* Testata come Allievi: titolo 32, ricerca che si allarga, filtri e azioni a destra */}
        <div className="flex min-h-12 items-center gap-3">
          <h1 className="mr-auto whitespace-nowrap text-[32px] font-semibold leading-[38px] tracking-[-0.6px] text-ink">Utenti</h1>
          <ExpandingSearch
            value={searchValue}
            onChange={setSearchValue}
            open={searchOpen}
            onOpenChange={(o) => {
              setSearchOpen(o);
              if (!o && !searchValue && initialQuery) closeSearch();
            }}
            placeholder="Cerca per nome o email"
            ariaLabel="Cerca utenti"
          />
          <Button type="button" variant="secondary" onClick={toggleSort} aria-pressed={sort === "name"}>
            <IconSortAZ aria-hidden size={20} stroke={1.6} />
            {sort === "name" ? "A-Z" : "Più recenti"}
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button type="button" variant="secondary">
                <LineIcon name="sliders" size={20} />
                {roleFilter ? ROLE_LABELS[roleFilter] : "Filtri"}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" sideOffset={8} className={cn(MENU_CARD, "w-[240px]")}>
              {ROLE_OPTIONS.map((role) => (
                <DropdownMenuItem
                  key={role}
                  onClick={() => setRoleFilter(roleFilter === role ? null : role)}
                  className={cn(MENU_ITEM, roleFilter === role && "font-medium")}
                >
                  <span className="flex-1">{ROLE_LABELS[role]}</span>
                  {roleFilter === role && <IconCheck aria-hidden size={20} stroke={1.8} />}
                </DropdownMenuItem>
              ))}
              {roleFilter && (
                <>
                  <DropdownMenuSeparator className={MENU_SEPARATOR} />
                  <DropdownMenuItem onClick={() => setRoleFilter(null)} className={MENU_ITEM}>
                    Tutti i ruoli
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
          {isAdmin && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  aria-label="Altre azioni"
                  className="flex size-12 shrink-0 cursor-pointer items-center justify-center rounded-[var(--radius)] text-ink shadow-[inset_0_0_0_1px_#dddddd] transition-shadow duration-200 ease-v2 hover:shadow-[inset_0_0_0_1px_#222222]"
                >
                  <IconDots aria-hidden size={22} stroke={1.6} />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" sideOffset={8} className={cn(MENU_CARD, "w-[260px]")}>
                <DropdownMenuItem onClick={() => setInviteOpen(true)} className={MENU_ITEM}>
                  <LineIcon name="mail" size={22} />
                  Invita utente
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setPushOpen(true)} className={MENU_ITEM}>
                  <LineIcon name="bell" size={22} />
                  Invia notifica push
                </DropdownMenuItem>
                <DropdownMenuSeparator className={MENU_SEPARATOR} />
                <DropdownMenuItem onClick={() => setClearPushOpen(true)} className={cn(MENU_ITEM, "text-danger [&_svg]:text-danger")}>
                  <LineIcon name="trash" size={22} />
                  Reset push token
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
          {isAdmin && (
            <Button type="button" onClick={() => setCreateOpen(true)}>
              <IconPlus aria-hidden size={20} stroke={1.8} />
              Crea utente
            </Button>
          )}
        </div>
        <p className="mt-1 text-t-meta tabular-nums text-ink-2">
          {total} {total === 1 ? "utente" : "utenti"} nell&apos;autoscuola
        </p>

        {/* Intestazione delle colonne, come la tabella Allievi */}
        <div className="mt-8 grid grid-cols-[minmax(0,1.4fr)_minmax(0,1.4fr)_minmax(0,1fr)_24px] items-center gap-6 border-b border-line pb-3 text-[14px] text-ink-2 max-lg:hidden">
          <span className="pl-14">Utente</span>
          <span>Email</span>
          <span>Ruolo</span>
          <span />
        </div>

        {/* Righe — restano visibili (attenuate) durante il refetch */}
        <div className={cn("transition-opacity duration-200 ease-v2", isRefetching && "pointer-events-none opacity-60")}>
          {users.length ? (
            users.map((user) => {
              const role = user.autoscuolaRole ?? "STUDENT";
              const lic = role === "STUDENT" ? licenseLabelOf(user) : null;
              return (
                <button
                  key={user.id}
                  type="button"
                  onClick={() => openDetail(user)}
                  className="group relative grid min-h-[76px] w-full cursor-pointer grid-cols-[minmax(0,1.4fr)_minmax(0,1.4fr)_minmax(0,1fr)_24px] items-center gap-6 border-b border-line py-3 text-left before:absolute before:-inset-x-4 before:inset-y-0 before:-z-0 before:rounded-[var(--radius)] before:bg-tile before:opacity-0 before:transition-opacity before:duration-200 hover:before:opacity-100 max-lg:grid-cols-[minmax(0,1fr)_minmax(0,0.8fr)_24px]"
                >
                  <span className="relative flex min-w-0 items-center gap-4">
                    <UserPhotoCircle userId={user.id} size={40}>
                      <NameAvatar name={user.name} size={40} />
                    </UserPhotoCircle>
                    <span className="min-w-0">
                      <span className="block truncate text-[16px] leading-5 text-ink">{user.name}</span>
                      <span className="mt-0.5 block truncate text-[14px] leading-[18px] text-ink-2 lg:hidden">{user.email}</span>
                    </span>
                  </span>
                  <span className="relative truncate text-[15px] text-ink-2 max-lg:hidden">{user.email}</span>
                  <span className="relative min-w-0">
                    <span className="block truncate text-[15px] text-ink">{ROLE_LABELS[role]}</span>
                    {user.status === "invited" ? (
                      <span className="mt-0.5 block text-[14px] leading-[18px] text-ink">Invito da accettare</span>
                    ) : lic ? (
                      <span className="mt-0.5 block truncate text-[14px] leading-[18px] text-ink-2">{lic}</span>
                    ) : null}
                  </span>
                  <IconChevronRight aria-hidden size={20} stroke={1.6} className="relative text-ink-3" />
                </button>
              );
            })
          ) : (
            <EmptyState icon="persone" title="Nessun utente" text={initialQuery ? `Nessun risultato per «${initialQuery}».` : undefined} />
          )}
        </div>

        {/* Pagine: in fondo, come una tabella di Airbnb */}
        {totalPages > 1 && (
          <div className="mt-8 flex items-center justify-center gap-4">
            <button
              type="button"
              onClick={() => goToPage(page - 1)}
              disabled={page <= 1}
              aria-label="Pagina precedente"
              className="flex size-10 cursor-pointer items-center justify-center rounded-full text-ink transition-colors duration-200 ease-v2 hover:bg-tile disabled:cursor-default disabled:text-ink-off disabled:hover:bg-transparent"
            >
              <IconChevronLeft aria-hidden size={20} stroke={1.6} />
            </button>
            <span className="text-t-meta tabular-nums text-ink">
              {page} di {Math.max(totalPages, 1)}
            </span>
            <button
              type="button"
              onClick={() => goToPage(page + 1)}
              disabled={page >= totalPages}
              aria-label="Pagina successiva"
              className="flex size-10 cursor-pointer items-center justify-center rounded-full text-ink transition-colors duration-200 ease-v2 hover:bg-tile disabled:cursor-default disabled:text-ink-off disabled:hover:bg-transparent"
            >
              <IconChevronRight aria-hidden size={20} stroke={1.6} />
            </button>
          </div>
        )}
      </FadeIn>

      {/* ── Detail panel utente ── */}
      <DetailPanel
        open={panelOpen}
        onOpenChange={setPanelOpen}
        testId="user-detail-panel"
        className="w-[min(520px,92vw)]"
      >
        {activeUser && (
          <UserDetailPanelContent
            key={activeUser.id}
            user={activeUser}
            isAdmin={isAdmin}
            onClose={() => setPanelOpen(false)}
            onChanged={() => router.refresh()}
          />
        )}
      </DetailPanel>

      {/* ── Dialog esistenti ── */}
      <AdminUsersCreateDialog open={createOpen} onOpenChange={setCreateOpen} />
      <AdminUsersInviteDialog open={inviteOpen} onOpenChange={setInviteOpen} />

      {/* Broadcast push */}
      <Dialog open={pushOpen} onOpenChange={setPushOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Invia notifica push</DialogTitle>
            <DialogDescription>
              Invia una notifica push agli utenti della company.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!pushTitle.trim() || !pushBody.trim()) return;
              setPushSending(true);
              const res = await sendBroadcastPush({
                title: pushTitle.trim(),
                body: pushBody.trim(),
                role: pushRole === "all" ? null : (pushRole as "OWNER" | "INSTRUCTOR" | "STUDENT"),
              });
              setPushSending(false);
              if (!res.success) {
                toast.error({ description: res.message ?? "Errore invio push." });
                return;
              }
              const d = res.data!;
              const details = [
                `${d.targeted} destinatari, ${d.sent} ricevute, ${d.failed} fallite, ${d.skipped} senza device`,
                ...(d.errorCodes?.length ? [`Codici: ${d.errorCodes.join(", ")}`] : []),
                ...(d.errorMessages?.length ? [`Errori: ${d.errorMessages.join(", ")}`] : []),
              ].join(" · ");
              (d.failed ? toast.error : toast.success)({ description: details });
              setPushOpen(false);
              setPushTitle("");
              setPushBody("");
              setPushRole("all");
            }}
            className="space-y-4"
          >
            <div className="space-y-2">
              <Label>Destinatari</Label>
              <Select value={pushRole} onValueChange={setPushRole}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Tutti</SelectItem>
                  <SelectItem value="STUDENT">Solo Allievi</SelectItem>
                  <SelectItem value="INSTRUCTOR">Solo Istruttori</SelectItem>
                  <SelectItem value="OWNER">Solo Titolari</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="push-title">Titolo</Label>
              <Input
                id="push-title"
                placeholder="Titolo notifica"
                value={pushTitle}
                onChange={(e) => setPushTitle(e.target.value)}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="push-body">Messaggio</Label>
              <Input
                id="push-body"
                placeholder="Corpo del messaggio"
                value={pushBody}
                onChange={(e) => setPushBody(e.target.value)}
                required
              />
            </div>
            <DialogFooter>
              <Button type="submit" loading={pushSending} className="w-full sm:w-auto">
                <Bell className="h-4 w-4" />
                Invia notifica
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Reset push token (conferma) */}
      <AlertDialog open={clearPushOpen} onOpenChange={setClearPushOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Cancellare tutti i push token?</AlertDialogTitle>
            <AlertDialogDescription>
              Gli utenti dovranno riaprire l&apos;app per ri-registrare il dispositivo alle notifiche.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Annulla</AlertDialogCancel>
            <AlertDialogAction
              disabled={clearingPush}
              onClick={async (e) => {
                e.preventDefault();
                setClearingPush(true);
                const res = await clearPushDevices();
                setClearingPush(false);
                setClearPushOpen(false);
                if (!res.success) {
                  toast.error({ description: res.message ?? "Errore." });
                  return;
                }
                toast.success({ description: `${res.data!.deleted} device token eliminati.` });
              }}
            >
              {clearingPush ? "Cancellazione..." : "Conferma"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

// ─── Detail panel content ────────────────────────────────────────────────────

function UserDetailPanelContent({
  user,
  isAdmin,
  onClose,
  onChanged,
}: {
  user: AdminUserRow;
  isAdmin: boolean;
  onClose: () => void;
  onChanged: () => void;
}) {
  const toast = useFeedbackToast();
  const [name, setName] = React.useState(user.name);
  const [role, setRole] = React.useState<AutoscuolaRole>(user.autoscuolaRole ?? "STUDENT");
  const [saving, setSaving] = React.useState(false);
  const [testPushing, setTestPushing] = React.useState(false);
  const [deleting, setDeleting] = React.useState(false);
  const [deleteOpen, setDeleteOpen] = React.useState(false);
  const [resending, setResending] = React.useState(false);
  const [cancelling, setCancelling] = React.useState(false);
  const [cancelOpen, setCancelOpen] = React.useState(false);

  const isInvited = user.status === "invited";
  const dirty = name.trim() !== user.name || role !== (user.autoscuolaRole ?? "STUDENT");

  const handleSave = async () => {
    if (!name.trim()) {
      toast.error({ description: "Il nome non può essere vuoto." });
      return;
    }
    setSaving(true);
    const res = await updateUser({
      id: user.id,
      name: name.trim(),
      email: user.email,
      autoscuolaRole: role,
    });
    setSaving(false);
    if (!res.success) {
      toast.error({ description: res.message ?? "Impossibile salvare." });
      return;
    }
    toast.success({ description: "Utente aggiornato." });
    onChanged();
  };

  const handleTestPush = async () => {
    setTestPushing(true);
    const res = await sendTestPushToStudent(user.id);
    setTestPushing(false);
    if (!res.success) {
      toast.error({ description: res.message ?? "Errore invio push." });
      return;
    }
    const d = res.data!;
    const details = [
      `${d.sent} inviate, ${d.failed} fallite, ${d.skipped} saltate`,
      ...(d.errorCodes?.length ? [`${d.errorCodes.join(", ")}`] : []),
    ].join(" · ");
    (d.failed ? toast.error : toast.success)({ description: `Push: ${details}` });
  };

  const handleDelete = async () => {
    setDeleting(true);
    const res = await deleteUser(user.id);
    setDeleting(false);
    setDeleteOpen(false);
    if (!res.success) {
      toast.error({ description: res.message ?? "Impossibile eliminare." });
      return;
    }
    toast.success({ description: "Utente eliminato." });
    onClose();
    onChanged();
  };

  const handleResendInvite = async () => {
    setResending(true);
    const res = await resendCompanyInvite({ inviteId: user.id });
    setResending(false);
    if (!res.success) {
      toast.error({ description: res.message ?? "Impossibile reinviare l'invito." });
      return;
    }
    toast.success({ description: "Invito reinviato." });
    onChanged();
  };

  const handleCancelInvite = async () => {
    setCancelling(true);
    const res = await cancelCompanyInvite({ inviteId: user.id });
    setCancelling(false);
    setCancelOpen(false);
    if (!res.success) {
      toast.error({ description: res.message ?? "Impossibile annullare l'invito." });
      return;
    }
    toast.success({ description: "Invito annullato." });
    onClose();
    onChanged();
  };

  return (
    <div>
      {/* Header centrato come il panel Allievi */}
      <div className="border-b border-[#dddddd] px-6 pb-5 pt-6">
        <div className="relative flex flex-col items-center pt-2 text-center">
          <button
            type="button"
            onClick={onClose}
            aria-label="Chiudi"
            className="absolute right-0 top-0 flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-[#f7f7f7] transition-colors hover:bg-[#f2f2f2]"
          >
            <X className="size-3.5 text-[#6a6a6a]" strokeWidth={1.8} />
          </button>
          <UserPhotoCircle userId={user.id} size={64}>
            <div
              className="flex h-16 w-16 items-center justify-center rounded-full"
              style={{ backgroundColor: avatarTone(user.name).bg, color: avatarTone(user.name).fg }}
            >
              <span className="text-lg font-medium">{initialsOf(user.name)}</span>
            </div>
          </UserPhotoCircle>
          <div className="mt-3">
            <div className="text-lg font-bold tracking-[-0.2px] text-foreground">{user.name}</div>
            <div className="mt-0.5 text-[13px] font-medium text-[#929292]">{user.email}</div>
          </div>
          <div className="mt-3 flex items-center gap-1.5">
            <RolePill role={user.autoscuolaRole ?? "STUDENT"} />
            <StatusPill status={user.status} />
          </div>
        </div>
      </div>

      <div className="space-y-7 p-6">
        {isInvited ? (
          <>
            <div>
              <div className="mb-4 text-xs font-semibold text-[#929292]">Invito in attesa</div>
              <p className="text-[13px] font-medium leading-relaxed text-[#6a6a6a]">
                L&apos;utente non ha ancora accettato l&apos;invito ricevuto via email. Puoi
                reinviarlo oppure annullarlo.
              </p>
            </div>
            {isAdmin && (
              <div className="flex flex-col gap-2">
                <Button
                  type="button"
                  onClick={handleResendInvite}
                  loading={resending}
                  className="w-full"
                >
                  Reinvia invito
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setCancelOpen(true)}
                  disabled={cancelling}
                  className="w-full"
                >
                  Annulla invito
                </Button>
              </div>
            )}
          </>
        ) : (
          <>
            {/* Anagrafica */}
            <div>
              <div className="mb-4 text-xs font-semibold text-[#929292]">Anagrafica</div>
              <div className="space-y-4">
                <div>
                  <div className="mb-1.5 text-[13px] font-semibold text-foreground">Nome e cognome</div>
                  <input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    disabled={!isAdmin}
                    className={cn(panelInputClass, !isAdmin && "opacity-60")}
                    placeholder="Nome utente"
                  />
                </div>
                <div>
                  <div className="mb-1.5 text-[13px] font-semibold text-foreground">Email</div>
                  <div className="text-sm font-medium text-[#6a6a6a]">{user.email}</div>
                  <div className="mt-1 text-xs font-medium text-[#b2b2b2]">
                    L&apos;email non è modificabile.
                  </div>
                </div>
                <div>
                  <div className="mb-1.5 text-[13px] font-semibold text-foreground">Ruolo autoscuola</div>
                  <Select
                    value={role}
                    onValueChange={(v) => setRole(v as AutoscuolaRole)}
                    disabled={!isAdmin}
                  >
                    <SelectTrigger className="h-11 w-full rounded-[14px] border-0 bg-white text-sm font-medium shadow-clay-sink focus-visible:shadow-clay-focus data-[state=open]:shadow-clay-focus">
                      <SelectValue />
                    </SelectTrigger>
                    {/* Il DetailPanel è z-[200]: col default z-50 il menu si apre
                        DIETRO al pannello e sembra che la select non risponda.
                        Stessa convenzione della sezione Allievi. */}
                    <SelectContent className="z-[300]">
                      {ROLE_OPTIONS.map((r) => (
                        <SelectItem key={r} value={r}>{ROLE_LABELS[r]}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {!isAdmin && (
                    <div className="mt-1 text-xs font-medium text-[#b2b2b2]">
                      Solo i titolari possono modificare nome e ruolo.
                    </div>
                  )}
                </div>
                {isAdmin && (
                  <Button
                    type="button"
                    onClick={handleSave}
                    loading={saving}
                    disabled={!saving && !dirty}
                    className="w-full"
                  >
                    Salva modifiche
                  </Button>
                )}
              </div>
            </div>

            {/* Azioni */}
            {isAdmin && (
              <div className="border-t border-[#f2f2f2] pt-6">
                <div className="mb-4 text-xs font-semibold text-[#929292]">Azioni</div>
                <div className="space-y-3.5">
                  <button
                    type="button"
                    onClick={handleTestPush}
                    disabled={testPushing}
                    className="flex cursor-pointer items-center gap-2 text-[13px] font-semibold text-[#222222] underline decoration-[1.5px] underline-offset-[3px] hover:decoration-2 disabled:opacity-60"
                  >
                    {testPushing ? (
                      <LoadingDots className="min-h-[19px] scale-[0.8]" />
                    ) : (
                      "Invia notifica di prova"
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteOpen(true)}
                    disabled={deleting}
                    className="flex cursor-pointer items-center gap-2 text-[13px] font-semibold text-[#c13515] hover:underline disabled:opacity-60"
                  >
                    Elimina utente
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* Conferma eliminazione */}
      <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <AlertDialogContent className="z-[300]">
          <AlertDialogHeader>
            <AlertDialogTitle>Eliminare {user.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              {(user.autoscuolaRole ?? "STUDENT") === "STUDENT"
                ? "L'allievo verrà rimosso dall'autoscuola e passerà tra gli Ex allievi: nome, guide e saldo restano visibili all'ufficio."
                : "L'utente verrà rimosso dall'autoscuola. L'operazione non è reversibile."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Annulla</AlertDialogCancel>
            <AlertDialogAction
              disabled={deleting}
              onClick={(e) => {
                e.preventDefault();
                handleDelete();
              }}
              className="bg-[#c13515] hover:bg-[#a52d12]"
            >
              {deleting ? "Eliminazione..." : "Elimina"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Conferma annulla invito */}
      <AlertDialog open={cancelOpen} onOpenChange={setCancelOpen}>
        <AlertDialogContent className="z-[300]">
          <AlertDialogHeader>
            <AlertDialogTitle>Annullare l&apos;invito?</AlertDialogTitle>
            <AlertDialogDescription>
              L&apos;utente non potrà più accettare questo invito.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Chiudi</AlertDialogCancel>
            <AlertDialogAction
              disabled={cancelling}
              onClick={(e) => {
                e.preventDefault();
                handleCancelInvite();
              }}
            >
              {cancelling ? "Annullando..." : "Annulla invito"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
