'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import Decimal from 'decimal.js';
import { motion, AnimatePresence } from 'framer-motion';
import {
  MapPin,
  Plus,
  Search,
  ArrowUpRight,
  RotateCcw,
  X,
  AlertCircle,
  PackageCheck,
  CheckCircle2,
  Clock,
  XCircle,
  Edit3,
  Lock,
  Unlock,
} from 'lucide-react';
import {
  createSiteAction,
  deleteSiteAction,
  deleteSiteEntryAction,
  toggleSiteStatusAction,
} from '@/lib/actions/sites';
import {
  reviewEmployeeReturnRequestAction,
  toggleIssueCompletionAction,
} from '@/lib/actions/transactions';
import { EditIssueEntryModal } from '@/components/transactions/edit-issue-entry-modal';
import { EditReturnEntryModal } from '@/components/transactions/edit-return-entry-modal';
import {
  BreakdownModal,
  type BreakdownItem,
} from '@/components/ui/breakdown-modal';
import type {
  Employee,
  EmployeeReturnRequest,
  IssueTransaction,
  IssueWithBalance,
  PipeWithActiveCalibration,
  ReturnTransaction,
  Site,
} from '@/lib/supabase/types';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input, Textarea } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { IssueClient } from '@/components/transactions/issue-client';
import { ReturnClient } from '@/components/transactions/return-client';
import { formatDateTimeInTz, formatLengthFt, formatWeightG } from '@/lib/utils/format';

interface SitePermissions {
  canAddSite: boolean;
  canToggleSiteStatus: boolean;
  canDeleteSite: boolean;
  canIssueMaterial: boolean;
  canReturnMaterial: boolean;
  canEditIssueEntry: boolean;
  canEditReturnEntry: boolean;
  canDeleteIssueEntry: boolean;
  canToggleIssueCompletion: boolean;
  canReviewReturnRequests: boolean;
  showReturnRequests: boolean;
}

interface SitesClientProps {
  initialSites: Site[];
  employees: Employee[];
  pipes: PipeWithActiveCalibration[];
  openIssues: IssueWithBalance[];
  issues: IssueTransaction[];
  returns: ReturnTransaction[];
  returnRequests?: EmployeeReturnRequest[];
  returnToleranceG: string;
  timezone: string;
  precision: number;
  requireRollSelection?: boolean;
  canTransact: boolean;
  isAdmin?: boolean;
  permissions?: Partial<SitePermissions>;
}

export function SitesClient({
  initialSites,
  employees,
  pipes,
  openIssues,
  issues: initialIssues,
  returns: initialReturns,
  returnRequests: initialReturnRequests = [],
  returnToleranceG,
  timezone,
  precision,
  requireRollSelection = false,
  canTransact,
  isAdmin = false,
  permissions,
}: SitesClientProps) {
  const allowAddSite = permissions?.canAddSite ?? canTransact;
  const allowToggleSiteStatus = permissions?.canToggleSiteStatus ?? isAdmin;
  const allowDeleteSite = permissions?.canDeleteSite ?? canTransact;
  const allowIssue = permissions?.canIssueMaterial ?? canTransact;
  const allowReturn = permissions?.canReturnMaterial ?? canTransact;
  const allowEditIssue = permissions?.canEditIssueEntry ?? isAdmin;
  const allowEditReturn = permissions?.canEditReturnEntry ?? isAdmin;
  const allowDeleteIssue = permissions?.canDeleteIssueEntry ?? canTransact;
  const allowToggleCompletion = permissions?.canToggleIssueCompletion ?? (canTransact || isAdmin);
  const allowReviewReturnRequests = permissions?.canReviewReturnRequests ?? canTransact;
  const showReturnRequests = permissions?.showReturnRequests ?? true;
  const router = useRouter();
  const [addedSites, setAddedSites] = useState<Site[]>([]);
  const [siteStatusOverrides, setSiteStatusOverrides] = useState<
    Record<string, 'active' | 'inactive'>
  >({});
  const [deletedSiteNames, setDeletedSiteNames] = useState<Set<string>>(new Set());
  const [deletedIssueIds, setDeletedIssueIds] = useState<Set<string>>(new Set());
  const [editedIssueMap, setEditedIssueMap] = useState<
    Record<string, IssueTransaction>
  >({});
  const [editingIssue, setEditingIssue] = useState<IssueTransaction | null>(null);
  const [editedReturnMap, setEditedReturnMap] = useState<
    Record<string, ReturnTransaction>
  >({});
  const [editingReturn, setEditingReturn] = useState<ReturnTransaction | null>(null);
  const [closedModalOpen, setClosedModalOpen] = useState(false);
  const [closedSearch, setClosedSearch] = useState('');
  const [togglingSiteName, setTogglingSiteName] = useState<string | null>(null);
  const [completionTarget, setCompletionTarget] = useState<{
    id: string;
    txNumber: string;
    nextCompleted: boolean;
  } | null>(null);
  const [completionSaving, setCompletionSaving] = useState(false);
  const [completionError, setCompletionError] = useState<string | null>(null);
  const [breakdown, setBreakdown] = useState<{
    title: string;
    subtitle?: string;
    items: BreakdownItem[];
  } | null>(null);

  const sites = useMemo(() => {
    const map = new Map<string, Site>();
    for (const s of initialSites) {
      if (!deletedSiteNames.has(s.site_name)) {
        const override = siteStatusOverrides[s.site_name];
        map.set(s.site_name, override ? { ...s, status: override } : s);
      }
    }
    for (const s of addedSites) {
      if (!deletedSiteNames.has(s.site_name)) {
        const override = siteStatusOverrides[s.site_name];
        map.set(s.site_name, override ? { ...s, status: override } : s);
      }
    }
    return Array.from(map.values());
  }, [initialSites, addedSites, deletedSiteNames, siteStatusOverrides]);

  const issues = useMemo(
    () =>
      initialIssues
        .filter(
          (i) =>
            !deletedIssueIds.has(i.id) &&
            !deletedSiteNames.has(i.site_name || '')
        )
        .map((i) => editedIssueMap[i.id] || i),
    [initialIssues, deletedIssueIds, deletedSiteNames, editedIssueMap]
  );
  const [search, setSearch] = useState('');

  const { openSiteNames, closedSiteNames } = useMemo(() => {
    const map = new Map<
      string,
      { name: string; location: string | null; status: 'active' | 'inactive' }
    >();
    for (const s of sites) {
      map.set(s.site_name, {
        name: s.site_name,
        location: s.location,
        status: s.status,
      });
    }
    for (const i of issues) {
      if (i.site_name && !map.has(i.site_name)) {
        const override = siteStatusOverrides[i.site_name];
        map.set(i.site_name, {
          name: i.site_name,
          location: null,
          status: override || 'active',
        });
      }
    }
    const all = Array.from(map.values()).sort((a, b) =>
      a.name.localeCompare(b.name)
    );
    return {
      openSiteNames: all.filter((s) => s.status !== 'inactive'),
      closedSiteNames: all.filter((s) => s.status === 'inactive'),
    };
  }, [sites, issues, siteStatusOverrides]);

  const allSiteNames = openSiteNames;

  const [selectedSite, setSelectedSite] = useState<string>('');

  // Add site modal
  const [addSiteOpen, setAddSiteOpen] = useState(false);
  const [newSiteName, setNewSiteName] = useState('');
  const [newLocation, setNewLocation] = useState('');
  const [newNotes, setNewNotes] = useState('');
  const [siteSaving, setSiteSaving] = useState(false);
  const [siteError, setSiteError] = useState<string | null>(null);

  // Direct Issue / Return modal inside selected site
  const [directModal, setDirectModal] = useState<'issue' | 'return' | null>(null);

  // Delete confirmation modal (for site or entry)
  const [deleteTarget, setDeleteTarget] = useState<
    | { kind: 'site'; siteName: string }
    | { kind: 'entry'; issueId: string; txNumber: string }
    | null
  >(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const [returnRequests, setReturnRequests] =
    useState<EmployeeReturnRequest[]>(initialReturnRequests);
  const [reviewingId, setReviewingId] = useState<string | null>(null);
  const [rejectTarget, setRejectTarget] = useState<EmployeeReturnRequest | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [reviewError, setReviewError] = useState<string | null>(null);

  const employeeNameMap = useMemo(() => {
    const m = new Map<string, string>();
    for (const e of employees) {
      m.set(e.id, e.full_name);
    }
    return m;
  }, [employees]);

  const siteReturnRequests = useMemo(
    () => returnRequests.filter((r) => r.site_name === selectedSite),
    [returnRequests, selectedSite]
  );

  async function handleVerifyRequest(req: EmployeeReturnRequest) {
    setReviewingId(req.id);
    setReviewError(null);
    const res = await reviewEmployeeReturnRequestAction(req.id, 'verified');
    setReviewingId(null);
    if (!res.ok) {
      setReviewError(res.error);
      return;
    }
    setReturnRequests((prev) =>
      prev.map((r) => (r.id === req.id ? res.data : r))
    );
    router.refresh();
  }

  async function handleConfirmReject(e: React.FormEvent) {
    e.preventDefault();
    if (!rejectTarget) return;
    setReviewingId(rejectTarget.id);
    setReviewError(null);
    const res = await reviewEmployeeReturnRequestAction(
      rejectTarget.id,
      'rejected',
      rejectReason
    );
    setReviewingId(null);
    if (!res.ok) {
      setReviewError(res.error);
      return;
    }
    setReturnRequests((prev) =>
      prev.map((r) => (r.id === rejectTarget.id ? res.data : r))
    );
    setRejectTarget(null);
    setRejectReason('');
    router.refresh();
  }

  async function handleConfirmCompletionToggle() {
    if (!completionTarget) return;
    setCompletionSaving(true);
    setCompletionError(null);
    const res = await toggleIssueCompletionAction(
      completionTarget.id,
      completionTarget.nextCompleted
    );
    setCompletionSaving(false);
    if (!res.ok) {
      setCompletionError(res.error);
      return;
    }
    setEditedIssueMap((prev) => ({ ...prev, [res.data.id]: res.data }));
    setCompletionTarget(null);
    router.refresh();
  }

  const pipeTypeMap = useMemo(() => {
    const m = new Map<string, string>();
    for (const p of pipes) {
      m.set(p.id, p.material_type || '—');
    }
    return m;
  }, [pipes]);

  const pipeCalMap = useMemo(() => {
    const m = new Map<string, string>();
    for (const p of pipes) {
      if (p.active_calibration?.grams_per_foot) {
        m.set(p.id, p.active_calibration.grams_per_foot);
      }
    }
    return m;
  }, [pipes]);

  const [slipMap, setSlipMap] = useState<
    Record<string, { slipFt: string; slipG: string }>
  >(() => {
    if (typeof window === 'undefined') return {};
    try {
      const raw = window.localStorage.getItem('umiya_site_slip_data');
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });

  function updateSlipEntry(
    site: string,
    pipeId: string,
    field: 'slipFt' | 'slipG',
    val: string
  ) {
    const key = `${site}::${pipeId}`;
    const calStr = pipeCalMap.get(pipeId);

    setSlipMap((prev) => {
      const cur = prev[key] || { slipFt: '', slipG: '' };
      const next = { ...cur, [field]: val };

      if (calStr) {
        try {
          const cal = new Decimal(calStr);
          if (cal.gt(0)) {
            if (field === 'slipFt') {
              if (!val.trim()) {
                next.slipG = '';
              } else {
                const f = new Decimal(val.trim());
                if (f.isFinite() && f.gte(0)) {
                  next.slipG = f.times(cal).toDecimalPlaces(1, Decimal.ROUND_HALF_UP).toString();
                }
              }
            } else {
              if (!val.trim()) {
                next.slipFt = '';
              } else {
                const g = new Decimal(val.trim());
                if (g.isFinite() && g.gte(0)) {
                  next.slipFt = g.div(cal).toDecimalPlaces(precision, Decimal.ROUND_HALF_UP).toString();
                }
              }
            }
          }
        } catch {
          // ignore partial input
        }
      }

      const updated = { ...prev, [key]: next };
      try {
        window.localStorage.setItem('umiya_site_slip_data', JSON.stringify(updated));
      } catch {
        // ignore storage errors
      }
      return updated;
    });
  }

  const returns = useMemo(
    () =>
      initialReturns
        .filter((r) => !deletedIssueIds.has(r.issue_transaction_id))
        .map((r) => editedReturnMap[r.id] || r),
    [initialReturns, deletedIssueIds, editedReturnMap]
  );

  const returnsByIssue = useMemo(() => {
    const m = new Map<string, ReturnTransaction[]>();
    for (const r of returns) {
      if (r.status !== 'posted') continue;
      const arr = m.get(r.issue_transaction_id) || [];
      arr.push(r);
      m.set(r.issue_transaction_id, arr);
    }
    return m;
  }, [returns]);

  const siteReturnEntries = useMemo(() => {
    if (!selectedSite) return [];
    const issueMap = new Map(issues.map((i) => [i.id, i]));
    return returns
      .filter((r) => {
        const parent = issueMap.get(r.issue_transaction_id);
        return parent && (parent.site_name || '') === selectedSite;
      })
      .map((r) => {
        const parent = issueMap.get(r.issue_transaction_id)!;
        return {
          raw: r,
          parentTxNumber: parent.transaction_number,
          employeeName: parent.employee_name_snapshot,
          pipeLabel: `${parent.pipe_code_snapshot} · ${parent.pipe_name_snapshot}`,
        };
      })
      .sort(
        (a, b) =>
          new Date(b.raw.created_at).getTime() -
          new Date(a.raw.created_at).getTime()
      );
  }, [returns, issues, selectedSite]);

  const filteredSiteList = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allSiteNames.filter(
      (s) =>
        !q ||
        s.name.toLowerCase().includes(q) ||
        (s.location || '').toLowerCase().includes(q)
    );
  }, [allSiteNames, search]);

  const siteEntries = useMemo(() => {
    if (!selectedSite) return [];
    return issues
      .filter((i) => (i.site_name || '') === selectedSite)
      .map((i) => {
        const issueReturns = returnsByIssue.get(i.id) || [];
        const returnedWeightG = issueReturns.reduce(
          (sum, r) => sum + Number(r.returned_weight_g),
          0
        );
        const returnedLengthFt = issueReturns.reduce(
          (sum, r) => sum + Number(r.returned_length_ft),
          0
        );
        const returnCount = issueReturns.length;
        const entryStatus: 'pending' | 'complete' | 'reversed' =
          i.status === 'reversed'
            ? 'reversed'
            : i.is_completed === true
              ? 'complete'
              : i.is_completed === false
                ? 'pending'
                : returnCount === 0
                  ? 'pending'
                  : 'complete';

        return {
          id: i.id,
          txNumber: i.transaction_number,
          employeeId: i.employee_id,
          employeeName: i.employee_name_snapshot,
          pipeId: i.pipe_specification_id,
          pipeLabel: `${i.pipe_code_snapshot} · ${i.pipe_name_snapshot}`,
          materialType: pipeTypeMap.get(i.pipe_specification_id) || '—',
          issuedWeightG: Number(i.net_weight_g),
          issuedLengthFt: Number(i.calculated_length_ft),
          returnedWeightG,
          returnedLengthFt,
          returnCount,
          entryStatus,
          status: i.status,
          createdAt: i.created_at,
          createdByName: i.created_by_name_snapshot || null,
        };
      })
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }, [issues, selectedSite, returnsByIssue, pipeTypeMap]);

  const siteTotals = useMemo(() => {
    let totalIssuedG = 0;
    let totalIssuedFt = 0;
    let totalReturnedG = 0;
    let totalReturnedFt = 0;
    let pendingCount = 0;

    const byMaterial = new Map<
      string,
      {
        pipeId: string;
        pipeLabel: string;
        materialType: string;
        issuedG: number;
        issuedFt: number;
        returnedG: number;
        returnedFt: number;
      }
    >();

    for (const e of siteEntries) {
      if (e.status === 'reversed') continue;
      totalIssuedG += e.issuedWeightG;
      totalIssuedFt += e.issuedLengthFt;
      totalReturnedG += e.returnedWeightG;
      totalReturnedFt += e.returnedLengthFt;
      if (e.entryStatus === 'pending') pendingCount += 1;

      const prev = byMaterial.get(e.pipeId) || {
        pipeId: e.pipeId,
        pipeLabel: e.pipeLabel,
        materialType: e.materialType,
        issuedG: 0,
        issuedFt: 0,
        returnedG: 0,
        returnedFt: 0,
      };
      byMaterial.set(e.pipeId, {
        ...prev,
        issuedG: prev.issuedG + e.issuedWeightG,
        issuedFt: prev.issuedFt + e.issuedLengthFt,
        returnedG: prev.returnedG + e.returnedWeightG,
        returnedFt: prev.returnedFt + e.returnedLengthFt,
      });
    }

    return {
      entryCount: siteEntries.length,
      pendingCount,
      totalIssuedG,
      totalIssuedFt,
      totalReturnedG,
      totalReturnedFt,
      netG: Math.max(0, totalIssuedG - totalReturnedG),
      netFt: Math.max(0, totalIssuedFt - totalReturnedFt),
      materials: Array.from(byMaterial.values()).sort((a, b) =>
        a.pipeLabel.localeCompare(b.pipeLabel)
      ),
    };
  }, [siteEntries]);

  async function handleCreateSite(e: React.FormEvent) {
    e.preventDefault();
    setSiteSaving(true);
    setSiteError(null);

    const res = await createSiteAction({
      site_name: newSiteName,
      location: newLocation,
      notes: newNotes,
    });

    setSiteSaving(false);
    if (!res.ok) {
      setSiteError(res.error);
      return;
    }

    setAddedSites((prev) => [...prev, res.data]);
    setDeletedSiteNames((prev) => {
      const next = new Set(prev);
      next.delete(res.data.site_name);
      return next;
    });
    setSelectedSite(res.data.site_name);
    setNewSiteName('');
    setNewLocation('');
    setNewNotes('');
    setAddSiteOpen(false);
    router.refresh();
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    setDeleteError(null);

    if (deleteTarget.kind === 'site') {
      const targetName = deleteTarget.siteName;
      const res = await deleteSiteAction(targetName);
      setDeleting(false);
      if (!res.ok) {
        setDeleteError(res.error);
        return;
      }
      setDeletedSiteNames((prev) => new Set(prev).add(targetName));
      if (selectedSite === targetName) {
        const nextSite =
          sites.find((s) => s.site_name !== targetName)?.site_name ||
          issues.find((i) => i.site_name && i.site_name !== targetName)?.site_name ||
          '';
        setSelectedSite(nextSite);
      }
      setDeleteTarget(null);
      router.refresh();
    } else {
      const targetId = deleteTarget.issueId;
      const res = await deleteSiteEntryAction(targetId);
      setDeleting(false);
      if (!res.ok) {
        setDeleteError(res.error);
        return;
      }
      setDeletedIssueIds((prev) => new Set(prev).add(targetId));
      setDeleteTarget(null);
      router.refresh();
    }
  }

  async function handleToggleSiteStatus(
    siteName: string,
    nextStatus: 'active' | 'inactive'
  ) {
    setTogglingSiteName(siteName);
    const res = await toggleSiteStatusAction(siteName, nextStatus);
    setTogglingSiteName(null);
    if (!res.ok) {
      setReviewError(res.error);
      return;
    }

    setSiteStatusOverrides((prev) => ({
      ...prev,
      [siteName]: nextStatus,
    }));

    if (nextStatus === 'inactive' && selectedSite === siteName) {
      const nextOpen =
        openSiteNames.find((s) => s.name !== siteName)?.name || '';
      setSelectedSite(nextOpen);
    } else if (nextStatus === 'active') {
      setSelectedSite(siteName);
      setClosedModalOpen(false);
    }
    router.refresh();
  }

  function openSiteBreakdown(opts: {
    title: string;
    subtitle?: string;
    kind: 'issue' | 'return' | 'all';
    pipeId?: string;
  }) {
    const items: BreakdownItem[] = [];
    for (const e of siteEntries) {
      if (e.status === 'reversed') continue;
      if (opts.pipeId && e.pipeId !== opts.pipeId) continue;
      if (opts.kind === 'all' || opts.kind === 'issue') {
        items.push({
          id: e.id,
          createdAt: e.createdAt,
          txNumber: e.txNumber,
          kind: 'issue',
          employeeName: e.employeeName,
          siteName: selectedSite,
          materialLabel: e.pipeLabel,
          weightG: e.issuedWeightG,
          lengthFt: e.issuedLengthFt,
        });
      }
      if (opts.kind === 'all' || opts.kind === 'return') {
        const rets = returnsByIssue.get(e.id) || [];
        for (const r of rets) {
          items.push({
            id: r.id,
            createdAt: r.created_at,
            txNumber: r.transaction_number,
            kind: 'return',
            employeeName: e.employeeName,
            siteName: selectedSite,
            materialLabel: e.pipeLabel,
            weightG: Number(r.returned_weight_g),
            lengthFt: Number(r.returned_length_ft),
          });
        }
      }
    }
    items.sort(
      (a, b) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
    setBreakdown({
      title: opts.title,
      subtitle: opts.subtitle,
      items,
    });
  }

  const selectedSiteIsClosed = useMemo(
    () => closedSiteNames.some((s) => s.name === selectedSite),
    [closedSiteNames, selectedSite]
  );

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Site Selector Sidebar Card */}
        <Card className="lg:col-span-4 xl:col-span-3">
          <CardHeader className="border-b border-[#E7E2DA] space-y-3">
            <div className="flex items-center justify-between gap-2">
              <CardTitle className="text-base">
                Open Sites ({openSiteNames.length})
              </CardTitle>
              {allowAddSite && (
                <Button size="sm" onClick={() => setAddSiteOpen(true)}>
                  <Plus className="h-3.5 w-3.5" />
                  Add Site
                </Button>
              )}
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setClosedModalOpen(true)}
              className="w-full justify-between text-xs border-[#E7E2DA] text-slate-700"
            >
              <span className="flex items-center gap-1.5">
                <Lock className="h-3.5 w-3.5 text-slate-500" />
                Closed Sites
              </span>
              <Badge variant="default">{closedSiteNames.length}</Badge>
            </Button>
            <div className="relative">
              <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-3" />
              <Input
                placeholder="Search site..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="h-9 pl-8 text-xs"
              />
            </div>
          </CardHeader>
          <CardContent className="p-2 max-h-[420px] overflow-y-auto space-y-1">
            {filteredSiteList.length === 0 ? (
              <p className="p-4 text-xs text-slate-500 text-center">
                No sites found. Add a site or issue material with a site name.
              </p>
            ) : (
              filteredSiteList.map((s) => {
                const active = selectedSite === s.name;
                return (
                  <div
                    key={s.name}
                    className={`flex items-center justify-between gap-1 rounded-xl transition-colors ${
                      active
                        ? 'bg-slate-900 text-white shadow-sm'
                        : 'text-slate-700 hover:bg-[#F3EFE9]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedSite(s.name)}
                      className="flex-1 min-w-0 flex items-start gap-2.5 px-3 py-2.5 text-left cursor-pointer"
                    >
                      <MapPin
                        className={`h-4 w-4 mt-0.5 shrink-0 ${
                          active ? 'text-[#E38B5B]' : 'text-slate-400'
                        }`}
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-semibold truncate">{s.name}</p>
                        {s.location && (
                          <p
                            className={`text-[11px] truncate ${
                              active ? 'text-slate-300' : 'text-slate-500'
                            }`}
                          >
                            {s.location}
                          </p>
                        )}
                      </div>
                    </button>
                    {allowDeleteSite && (
                      <button
                        type="button"
                        title={`Delete site ${s.name}`}
                        aria-label={`Delete site ${s.name}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          setDeleteError(null);
                          setDeleteTarget({ kind: 'site', siteName: s.name });
                        }}
                        className={`mr-2 p-1.5 rounded-lg transition-colors cursor-pointer shrink-0 ${
                          active
                            ? 'text-slate-300 hover:text-red-300 hover:bg-white/10'
                            : 'text-slate-400 hover:text-red-600 hover:bg-red-50'
                        }`}
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                );
              })
            )}
          </CardContent>
        </Card>

        {/* Selected Site Data Panel */}
        <div className="lg:col-span-8 xl:col-span-9 space-y-5 min-w-0">
          {!selectedSite ? (
            <Card className="border-dashed border-[#D9C7B8]">
              <CardContent className="py-14 text-center space-y-2">
                <MapPin className="h-8 w-8 mx-auto text-slate-300" />
                <p className="text-sm font-semibold text-slate-800">No Site Selected</p>
                <p className="text-xs text-slate-500">
                  Select a site from the left or click &ldquo;Add Site&rdquo; to begin tracking site-wise material issues and returns.
                </p>
              </CardContent>
            </Card>
          ) : (
            <>
              {/* Site Header & Direct Issue / Return Buttons */}
              <Card>
                <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <MapPin className="h-5 w-5 text-[#B85D32]" />
                      <CardTitle className="text-xl">{selectedSite}</CardTitle>
                      <Badge variant={selectedSiteIsClosed ? 'warning' : 'success'}>
                        {selectedSiteIsClosed ? 'Closed' : 'Open'}
                      </Badge>
                    </div>
                    <CardDescription className="mt-0.5">
                      Site-wise material calculation, direct issue/return, and pending/complete status
                    </CardDescription>
                  </div>
                  {(allowIssue || allowReturn || allowToggleSiteStatus) && (
                    <div className="flex flex-wrap items-center gap-2">
                      {allowIssue && (
                        <Button
                          variant="primary"
                          size="sm"
                          onClick={() => setDirectModal('issue')}
                        >
                          <ArrowUpRight className="h-4 w-4" />
                          Direct Issue to Site
                        </Button>
                      )}
                      {allowReturn && (
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => setDirectModal('return')}
                        >
                          <RotateCcw className="h-4 w-4" />
                          Direct Return from Site
                        </Button>
                      )}
                      {allowToggleSiteStatus && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={togglingSiteName === selectedSite}
                          onClick={() =>
                            handleToggleSiteStatus(
                              selectedSite,
                              selectedSiteIsClosed ? 'active' : 'inactive'
                            )
                          }
                          className={
                            selectedSiteIsClosed
                              ? 'border-emerald-300 text-emerald-700 hover:bg-emerald-50'
                              : 'border-amber-300 text-amber-800 hover:bg-amber-50'
                          }
                        >
                          {selectedSiteIsClosed ? (
                            <Unlock className="h-3.5 w-3.5" />
                          ) : (
                            <Lock className="h-3.5 w-3.5" />
                          )}
                          {togglingSiteName === selectedSite
                            ? selectedSiteIsClosed
                              ? 'Opening...'
                              : 'Closing...'
                            : selectedSiteIsClosed
                              ? 'Open Site'
                              : 'Close Site'}
                        </Button>
                      )}
                    </div>
                  )}
                </CardHeader>
              </Card>

              {/* Site Calculation Summary */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <Card>
                  <CardContent className="p-4">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      Pending Returns
                    </p>
                    <p className="font-mono text-2xl font-bold text-amber-700 mt-1">
                      {siteTotals.pendingCount}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      of {siteTotals.entryCount} entries
                    </p>
                  </CardContent>
                </Card>
                <Card
                  onClick={() =>
                    openSiteBreakdown({
                      title: `${selectedSite} — Total Issued Breakdown`,
                      kind: 'issue',
                    })
                  }
                  className="cursor-pointer hover:border-[#B85D32]/60 transition-colors"
                >
                  <CardContent className="p-4">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      Total Issued
                    </p>
                    <p className="font-mono text-lg font-bold text-slate-900 mt-1 underline decoration-[#B85D32]/40 underline-offset-4">
                      {formatLengthFt(siteTotals.totalIssuedFt, precision)}
                    </p>
                    <p className="font-mono text-sm font-semibold text-slate-700">
                      {formatWeightG(siteTotals.totalIssuedG)}
                    </p>
                    <p className="mt-1 text-[10px] text-[#B85D32] font-medium">
                      Click for breakdown →
                    </p>
                  </CardContent>
                </Card>
                <Card
                  onClick={() =>
                    openSiteBreakdown({
                      title: `${selectedSite} — Total Returned Breakdown`,
                      kind: 'return',
                    })
                  }
                  className="cursor-pointer hover:border-emerald-500/60 transition-colors"
                >
                  <CardContent className="p-4">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      Total Returned
                    </p>
                    <p className="font-mono text-lg font-bold text-emerald-700 mt-1 underline decoration-emerald-500/40 underline-offset-4">
                      {formatLengthFt(siteTotals.totalReturnedFt, precision)}
                    </p>
                    <p className="font-mono text-sm font-semibold text-emerald-700/80">
                      {formatWeightG(siteTotals.totalReturnedG)}
                    </p>
                    <p className="mt-1 text-[10px] text-emerald-700 font-medium">
                      Click for breakdown →
                    </p>
                  </CardContent>
                </Card>
                <Card
                  onClick={() =>
                    openSiteBreakdown({
                      title: `${selectedSite} — Net Used Breakdown`,
                      kind: 'all',
                    })
                  }
                  className="cursor-pointer hover:border-[#B85D32]/60 transition-colors"
                >
                  <CardContent className="p-4">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      Net Used at Site
                    </p>
                    <p className="font-mono text-lg font-bold text-[#9F4D27] mt-1 underline decoration-[#B85D32]/40 underline-offset-4">
                      {formatLengthFt(siteTotals.netFt, precision)}
                    </p>
                    <p className="font-mono text-sm font-semibold text-[#9F4D27]/80">
                      {formatWeightG(siteTotals.netG)}
                    </p>
                    <p className="mt-1 text-[10px] text-[#B85D32] font-medium">
                      Click for breakdown →
                    </p>
                  </CardContent>
                </Card>
              </div>

              {/* Material-wise Calculation & Compare to Slip Data */}
              <Card>
                <CardHeader className="border-b border-[#E7E2DA]">
                  <CardTitle className="text-base flex items-center gap-2">
                    <PackageCheck className="h-4 w-4 text-[#B85D32]" />
                    Material-wise Calculation &amp; Slip Comparison ({selectedSite})
                  </CardTitle>
                  <CardDescription>
                    Enter optional slip usage (ft or g) to compare against actual entry net usage
                  </CardDescription>
                </CardHeader>
                <CardContent className="p-0">
                  {siteTotals.materials.length === 0 ? (
                    <p className="p-6 text-xs text-slate-500 text-center">
                      No materials issued to this site yet.
                    </p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs text-left">
                        <thead className="bg-[#FAF8F5] uppercase text-slate-500 border-b border-[#E7E2DA]">
                          <tr>
                            <th className="px-4 py-2.5 font-semibold">Material</th>
                            <th className="px-4 py-2.5 font-semibold">Type</th>
                            <th className="px-4 py-2.5 font-semibold text-right">Issued</th>
                            <th className="px-4 py-2.5 font-semibold text-right">Returned</th>
                            <th className="px-4 py-2.5 font-semibold text-right">Net Used (Entry)</th>
                            <th className="px-4 py-2.5 font-semibold">Slip Data (Optional)</th>
                            <th className="px-4 py-2.5 font-semibold text-right">Compare / Difference</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E7E2DA]">
                          {siteTotals.materials.map((m) => {
                            const netFt = Math.max(0, m.issuedFt - m.returnedFt);
                            const netG = Math.max(0, m.issuedG - m.returnedG);
                            const slip = slipMap[`${selectedSite}::${m.pipeId}`] || {
                              slipFt: '',
                              slipG: '',
                            };
                            const hasSlipFt =
                              slip.slipFt.trim() !== '' && !Number.isNaN(Number(slip.slipFt));
                            const hasSlipG =
                              slip.slipG.trim() !== '' && !Number.isNaN(Number(slip.slipG));
                            const diffFt = hasSlipFt ? netFt - Number(slip.slipFt) : null;
                            const diffG = hasSlipG ? netG - Number(slip.slipG) : null;
                            const isMatched =
                              (diffFt !== null && Math.abs(diffFt) < 0.01) ||
                              (diffFt === null && diffG !== null && Math.abs(diffG) < 0.5);

                            return (
                              <tr key={m.pipeId}>
                                <td className="px-4 py-2.5 font-medium text-slate-800">
                                  {m.pipeLabel}
                                </td>
                                <td className="px-4 py-2.5 text-slate-600">
                                  {m.materialType}
                                </td>
                                <td className="px-4 py-2.5 text-right font-mono whitespace-nowrap">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      openSiteBreakdown({
                                        title: `${m.pipeLabel} — Issued (${selectedSite})`,
                                        kind: 'issue',
                                        pipeId: m.pipeId,
                                      })
                                    }
                                    className="text-right cursor-pointer hover:underline text-slate-900"
                                  >
                                    <p className="font-semibold">
                                      {formatLengthFt(m.issuedFt, precision)}
                                    </p>
                                    <p className="text-slate-600 font-medium">
                                      {formatWeightG(m.issuedG)}
                                    </p>
                                  </button>
                                </td>
                                <td className="px-4 py-2.5 text-right font-mono whitespace-nowrap">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      openSiteBreakdown({
                                        title: `${m.pipeLabel} — Returned (${selectedSite})`,
                                        kind: 'return',
                                        pipeId: m.pipeId,
                                      })
                                    }
                                    className="text-right cursor-pointer hover:underline text-emerald-700"
                                  >
                                    <p className="font-semibold">
                                      {formatLengthFt(m.returnedFt, precision)}
                                    </p>
                                    <p className="text-emerald-700/80 font-medium">
                                      {formatWeightG(m.returnedG)}
                                    </p>
                                  </button>
                                </td>
                                <td className="px-4 py-2.5 text-right font-mono whitespace-nowrap">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      openSiteBreakdown({
                                        title: `${m.pipeLabel} — Net Used (${selectedSite})`,
                                        kind: 'all',
                                        pipeId: m.pipeId,
                                      })
                                    }
                                    className="text-right cursor-pointer hover:underline text-[#9F4D27]"
                                  >
                                    <p className="font-semibold">
                                      {formatLengthFt(netFt, precision)}
                                    </p>
                                    <p className="text-[#9F4D27]/80 font-medium">
                                      {formatWeightG(netG)}
                                    </p>
                                  </button>
                                </td>
                                <td className="px-4 py-2.5 min-w-[180px]">
                                  <div className="grid grid-cols-2 gap-1.5">
                                    <Input
                                      type="number"
                                      step="any"
                                      min="0"
                                      placeholder="Slip ft"
                                      aria-label={`Slip length for ${m.pipeLabel}`}
                                      value={slip.slipFt}
                                      onChange={(e) =>
                                        updateSlipEntry(
                                          selectedSite,
                                          m.pipeId,
                                          'slipFt',
                                          e.target.value
                                        )
                                      }
                                      className="h-8 px-2 text-xs font-mono"
                                    />
                                    <Input
                                      type="number"
                                      step="any"
                                      min="0"
                                      placeholder="Slip g"
                                      aria-label={`Slip weight for ${m.pipeLabel}`}
                                      value={slip.slipG}
                                      onChange={(e) =>
                                        updateSlipEntry(
                                          selectedSite,
                                          m.pipeId,
                                          'slipG',
                                          e.target.value
                                        )
                                      }
                                      className="h-8 px-2 text-xs font-mono"
                                    />
                                  </div>
                                </td>
                                <td className="px-4 py-2.5 text-right font-mono whitespace-nowrap">
                                  {diffFt === null && diffG === null ? (
                                    <span className="text-slate-400">—</span>
                                  ) : isMatched ? (
                                    <Badge variant="success">Matched</Badge>
                                  ) : (
                                    <div>
                                      {diffFt !== null && (
                                        <p
                                          className={`font-semibold ${
                                            diffFt > 0 ? 'text-red-700' : 'text-emerald-700'
                                          }`}
                                        >
                                          {diffFt > 0 ? '+' : ''}
                                          {diffFt.toFixed(precision)} ft
                                        </p>
                                      )}
                                      {diffG !== null && (
                                        <p
                                          className={`text-[11px] font-medium ${
                                            diffG > 0 ? 'text-red-600' : 'text-emerald-700/80'
                                          }`}
                                        >
                                          {diffG > 0 ? '+' : ''}
                                          {formatWeightG(diffG)}
                                        </p>
                                      )}
                                      <p className="text-[10px] font-sans text-slate-500">
                                        {(diffFt ?? diffG ?? 0) > 0
                                          ? 'Entry > Slip'
                                          : 'Entry < Slip'}
                                      </p>
                                    </div>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </CardContent>
              </Card>

              {/* Employee Return Requests for this Site */}
              {showReturnRequests && siteReturnRequests.length > 0 && (
                <Card>
                  <CardHeader className="border-b border-[#E7E2DA]">
                    <CardTitle className="text-base flex items-center gap-2">
                      <RotateCcw className="h-4 w-4 text-[#B85D32]" />
                      Employee Return Requests ({siteReturnRequests.length})
                    </CardTitle>
                    <CardDescription>
                      Verify or reject material return entries submitted by employees for {selectedSite}
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="p-0">
                    {reviewError && (
                      <div className="m-4 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700 flex items-center gap-2">
                        <AlertCircle className="h-4 w-4 shrink-0" />
                        <span>{reviewError}</span>
                      </div>
                    )}
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs text-left">
                        <thead className="bg-[#FAF8F5] uppercase text-slate-500 border-b border-[#E7E2DA]">
                          <tr>
                            <th className="px-4 py-2.5 font-semibold">Date/Time</th>
                            <th className="px-4 py-2.5 font-semibold">Employee</th>
                            <th className="px-4 py-2.5 font-semibold">Material</th>
                            <th className="px-4 py-2.5 font-semibold text-right">Return Amount</th>
                            <th className="px-4 py-2.5 font-semibold">Notes</th>
                            <th className="px-4 py-2.5 font-semibold">Status</th>
                            {allowReviewReturnRequests && (
                              <th className="px-4 py-2.5 font-semibold text-right">Action</th>
                            )}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E7E2DA]">
                          {siteReturnRequests.map((req) => (
                            <tr key={req.id} className="hover:bg-[#FAF8F5]/60">
                              <td className="px-4 py-2.5 text-slate-500 whitespace-nowrap">
                                {formatDateTimeInTz(req.created_at, timezone)}
                              </td>
                              <td className="px-4 py-2.5 font-medium text-slate-800">
                                {employeeNameMap.get(req.employee_id || '') || 'Employee'}
                              </td>
                              <td className="px-4 py-2.5 text-slate-700">
                                {req.pipe_code_snapshot} · {req.pipe_name_snapshot}
                              </td>
                              <td className="px-4 py-2.5 text-right font-mono whitespace-nowrap">
                                <p className="font-semibold text-slate-900">
                                  {formatLengthFt(req.requested_length_ft, precision)}
                                </p>
                                <p className="text-slate-600">
                                  {formatWeightG(req.requested_weight_g)}
                                </p>
                              </td>
                              <td className="px-4 py-2.5 text-slate-600">
                                {req.notes || '—'}
                                {req.status === 'rejected' && req.rejection_reason && (
                                  <p className="text-red-600 mt-0.5">
                                    Reason: {req.rejection_reason}
                                  </p>
                                )}
                              </td>
                              <td className="px-4 py-2.5">
                                {req.status === 'verified' ? (
                                  <Badge variant="success">
                                    <CheckCircle2 className="h-3 w-3" /> Verified
                                  </Badge>
                                ) : req.status === 'rejected' ? (
                                  <Badge variant="danger">
                                    <XCircle className="h-3 w-3" /> Rejected
                                  </Badge>
                                ) : (
                                  <Badge variant="warning">
                                    <Clock className="h-3 w-3" /> Pending
                                  </Badge>
                                )}
                              </td>
                              {allowReviewReturnRequests && (
                                <td className="px-4 py-2.5 text-right whitespace-nowrap">
                                  {req.status === 'pending' ? (
                                    <div className="inline-flex items-center gap-1.5">
                                      <Button
                                        type="button"
                                        size="sm"
                                        disabled={reviewingId === req.id}
                                        onClick={() => handleVerifyRequest(req)}
                                        className="h-7 px-2.5 text-xs bg-emerald-600 hover:bg-emerald-700 text-white"
                                      >
                                        <CheckCircle2 className="h-3.5 w-3.5" />
                                        Verify
                                      </Button>
                                      <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        disabled={reviewingId === req.id}
                                        onClick={() => {
                                          setRejectReason('');
                                          setReviewError(null);
                                          setRejectTarget(req);
                                        }}
                                        className="h-7 px-2.5 text-xs border-red-200 text-red-700 hover:bg-red-50"
                                      >
                                        <XCircle className="h-3.5 w-3.5" />
                                        Reject
                                      </Button>
                                    </div>
                                  ) : (
                                    <span className="text-slate-400">—</span>
                                  )}
                                </td>
                              )}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </CardContent>
                </Card>
              )}

              {/* Site Issue & Return Entries Table */}
              <Card>
                <CardHeader className="border-b border-[#E7E2DA]">
                  <CardTitle className="text-base">
                    Site Material Entries ({siteEntries.length})
                  </CardTitle>
                </CardHeader>
                <CardContent className="p-0">
                  {siteEntries.length === 0 ? (
                    <p className="p-8 text-xs text-slate-500 text-center">
                      No entries for this site yet. Click &ldquo;Direct Issue to Site&rdquo; above to add the first material issue.
                    </p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm text-left">
                        <thead className="bg-[#FAF8F5] text-xs uppercase text-slate-500 border-b border-[#E7E2DA]">
                          <tr>
                            <th className="px-4 py-3 font-semibold">Date/Time</th>
                            <th className="px-4 py-3 font-semibold">Employee</th>
                            <th className="px-4 py-3 font-semibold">Material</th>
                            <th className="px-4 py-3 font-semibold text-right">Issue</th>
                            <th className="px-4 py-3 font-semibold text-right">Return</th>
                            <th className="px-4 py-3 font-semibold">Status</th>
                            {(allowEditIssue || allowDeleteIssue) && (
                              <th className="px-4 py-3 font-semibold text-right">
                                {allowEditIssue ? 'Action' : 'Delete'}
                              </th>
                            )}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E7E2DA]">
                          {siteEntries.map((row) => (
                            <tr key={row.id} className="hover:bg-[#FAF8F5]/60">
                              <td className="px-4 py-3 text-xs text-slate-500 whitespace-nowrap">
                                <p>{formatDateTimeInTz(row.createdAt, timezone)}</p>
                                {row.createdByName && (
                                  <p className="text-[10px] text-slate-400 mt-0.5">
                                    by {row.createdByName}
                                  </p>
                                )}
                              </td>
                              <td className="px-4 py-3 text-xs font-medium">
                                <Link
                                  href={`/employees/${row.employeeId}`}
                                  className="hover:text-[#B85D32] hover:underline"
                                >
                                  {row.employeeName}
                                </Link>
                              </td>
                              <td className="px-4 py-3 text-xs text-slate-700">
                                {row.pipeLabel}
                              </td>
                              <td className="px-4 py-3 text-right whitespace-nowrap">
                                <p className="font-mono font-semibold text-xs text-slate-900">
                                  {formatLengthFt(row.issuedLengthFt, precision)}
                                </p>
                                <p className="font-mono font-semibold text-xs text-slate-600">
                                  {formatWeightG(row.issuedWeightG)}
                                </p>
                              </td>
                              <td className="px-4 py-3 text-right whitespace-nowrap">
                                {row.returnCount > 0 ? (
                                  <div>
                                    <p className="font-mono font-semibold text-xs text-emerald-700">
                                      {formatLengthFt(row.returnedLengthFt, precision)}
                                    </p>
                                    <p className="font-mono font-semibold text-xs text-emerald-700/80">
                                      {formatWeightG(row.returnedWeightG)}
                                    </p>
                                  </div>
                                ) : (
                                  <span className="text-xs text-slate-400">—</span>
                                )}
                              </td>
                              <td className="px-4 py-3">
                                {row.entryStatus === 'reversed' ? (
                                  <Badge variant="danger">Reversed</Badge>
                                ) : allowToggleCompletion ? (
                                  <button
                                    type="button"
                                    title={
                                      row.entryStatus === 'pending'
                                        ? 'Click to mark Complete'
                                        : 'Click to mark Pending'
                                    }
                                    onClick={() => {
                                      setCompletionError(null);
                                      setCompletionTarget({
                                        id: row.id,
                                        txNumber: row.txNumber,
                                        nextCompleted: row.entryStatus === 'pending',
                                      });
                                    }}
                                    className="inline-flex items-center gap-1.5 cursor-pointer group"
                                  >
                                    <Badge
                                      variant={
                                        row.entryStatus === 'pending'
                                          ? 'warning'
                                          : 'success'
                                      }
                                      className="group-hover:ring-2 group-hover:ring-[#B85D32]/40 transition-all"
                                    >
                                      {row.entryStatus === 'pending'
                                        ? 'Pending'
                                        : 'Complete'}
                                    </Badge>
                                  </button>
                                ) : row.entryStatus === 'pending' ? (
                                  <Badge variant="warning">Pending</Badge>
                                ) : (
                                  <Badge variant="success">Complete</Badge>
                                )}
                              </td>
                              {(allowEditIssue || allowDeleteIssue) && (
                                <td className="px-4 py-3 text-right whitespace-nowrap">
                                  <div className="inline-flex items-center gap-1">
                                    {allowEditIssue && row.status !== 'reversed' && (
                                      <button
                                        type="button"
                                        title={`Edit entry ${row.txNumber}`}
                                        aria-label={`Edit entry ${row.txNumber}`}
                                        onClick={() => {
                                          const rawIssue = issues.find(
                                            (i) => i.id === row.id
                                          );
                                          if (rawIssue) setEditingIssue(rawIssue);
                                        }}
                                        className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 hover:text-[#B85D32] hover:bg-[#FDF3ED] transition-colors cursor-pointer"
                                      >
                                        <Edit3 className="h-3.5 w-3.5" />
                                      </button>
                                    )}
                                    {allowDeleteIssue && (
                                      <button
                                        type="button"
                                        title={`Delete entry ${row.txNumber}`}
                                        aria-label={`Delete entry ${row.txNumber}`}
                                        onClick={() => {
                                          setDeleteError(null);
                                          setDeleteTarget({
                                            kind: 'entry',
                                            issueId: row.id,
                                            txNumber: row.txNumber,
                                          });
                                        }}
                                        className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                                      >
                                        <X className="h-4 w-4" />
                                      </button>
                                    )}
                                  </div>
                                </td>
                              )}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </CardContent>
              </Card>

              {/* Material Returned in Site */}
              <Card>
                <CardHeader className="border-b border-[#E7E2DA]">
                  <CardTitle className="text-base">
                    Material Returned in Site ({siteReturnEntries.length})
                  </CardTitle>
                </CardHeader>
                <CardContent className="p-0">
                  {siteReturnEntries.length === 0 ? (
                    <p className="p-6 text-xs text-slate-500 text-center">
                      No material return entries recorded for this site yet.
                    </p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm text-left">
                        <thead className="bg-[#FAF8F5] text-xs uppercase text-slate-500 border-b border-[#E7E2DA]">
                          <tr>
                            <th className="px-4 py-3 font-semibold">Date/Time</th>
                            <th className="px-4 py-3 font-semibold">Employee</th>
                            <th className="px-4 py-3 font-semibold">Material</th>
                            <th className="px-4 py-3 font-semibold text-right">Returned</th>
                            <th className="px-4 py-3 font-semibold">Notes</th>
                            {allowEditReturn && (
                              <th className="px-4 py-3 font-semibold text-right">Action</th>
                            )}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E7E2DA]">
                          {siteReturnEntries.map(({ raw: ret, parentTxNumber, employeeName, pipeLabel }) => (
                            <tr key={ret.id} className="hover:bg-[#FAF8F5]/60">
                              <td className="px-4 py-3 text-xs text-slate-500 whitespace-nowrap">
                                <p>{formatDateTimeInTz(ret.created_at, timezone)}</p>
                                {ret.created_by_name_snapshot && (
                                  <p className="text-[10px] text-slate-400 mt-0.5">
                                    by {ret.created_by_name_snapshot}
                                  </p>
                                )}
                              </td>
                              <td className="px-4 py-3 text-xs font-medium text-slate-900">
                                {employeeName}
                                <p className="text-[10px] font-mono text-slate-400">
                                  Ref: {parentTxNumber}
                                </p>
                              </td>
                              <td className="px-4 py-3 text-xs text-slate-700">{pipeLabel}</td>
                              <td className="px-4 py-3 text-right whitespace-nowrap">
                                <p className="font-mono font-semibold text-xs text-emerald-700">
                                  {formatLengthFt(ret.returned_length_ft, precision)}
                                </p>
                                <p className="font-mono font-semibold text-xs text-emerald-700/80">
                                  {formatWeightG(ret.returned_weight_g)}
                                </p>
                              </td>
                              <td className="px-4 py-3 text-xs text-slate-500">
                                {ret.notes || '—'}
                              </td>
                              {allowEditReturn && (
                                <td className="px-4 py-3 text-right whitespace-nowrap">
                                  {ret.status !== 'reversed' ? (
                                    <button
                                      type="button"
                                      title={`Edit return ${ret.transaction_number}`}
                                      aria-label={`Edit return ${ret.transaction_number}`}
                                      onClick={() => setEditingReturn(ret)}
                                      className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 hover:text-[#B85D32] hover:bg-[#FDF3ED] transition-colors cursor-pointer"
                                    >
                                      <Edit3 className="h-3.5 w-3.5" />
                                    </button>
                                  ) : (
                                    <Badge variant="danger">Reversed</Badge>
                                  )}
                                </td>
                              )}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </CardContent>
              </Card>
            </>
          )}
        </div>
      </div>

      {editingReturn && (
        <EditReturnEntryModal
          ret={editingReturn}
          precision={precision}
          titleContext={`Site: ${selectedSite}`}
          onClose={() => setEditingReturn(null)}
          onSaved={(updated) => {
            setEditedReturnMap((prev) => ({ ...prev, [updated.id]: updated }));
            setEditingReturn(null);
            router.refresh();
          }}
        />
      )}

      {/* Closed Sites List Modal */}
      <AnimatePresence>
        {closedModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setClosedModalOpen(false)}
              className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              className="relative z-10 w-full max-w-lg rounded-2xl border border-[#E7E2DA] bg-white p-6 shadow-2xl space-y-4 max-h-[85vh] flex flex-col"
            >
              <div className="flex items-center justify-between pb-3 border-b border-[#E7E2DA]">
                <div>
                  <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                    <Lock className="h-4 w-4 text-slate-500" />
                    Closed Sites ({closedSiteNames.length})
                  </h2>
                  <p className="text-xs text-slate-500">
                    {allowToggleSiteStatus
                      ? 'Re-open any closed site to restore it to the active Sites list'
                      : 'List of closed sites'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setClosedModalOpen(false)}
                  className="p-1.5 rounded-lg hover:bg-[#F3EFE9] cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="relative">
                <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-3" />
                <Input
                  placeholder="Search closed sites..."
                  value={closedSearch}
                  onChange={(e) => setClosedSearch(e.target.value)}
                  className="h-9 pl-8 text-xs"
                />
              </div>

              <div className="overflow-y-auto flex-1 space-y-2 pr-1">
                {closedSiteNames.filter((s) => {
                  const q = closedSearch.trim().toLowerCase();
                  if (!q) return true;
                  return (
                    s.name.toLowerCase().includes(q) ||
                    (s.location || '').toLowerCase().includes(q)
                  );
                }).length === 0 ? (
                  <p className="py-10 text-center text-xs text-slate-500">
                    {closedSiteNames.length === 0
                      ? 'No closed sites yet.'
                      : 'No closed sites match your search.'}
                  </p>
                ) : (
                  closedSiteNames
                    .filter((s) => {
                      const q = closedSearch.trim().toLowerCase();
                      if (!q) return true;
                      return (
                        s.name.toLowerCase().includes(q) ||
                        (s.location || '').toLowerCase().includes(q)
                      );
                    })
                    .map((s) => (
                    <div
                      key={s.name}
                      className="flex items-center justify-between gap-3 rounded-xl border border-[#E7E2DA] bg-[#FAF8F5] px-4 py-3"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedSite(s.name);
                          setClosedModalOpen(false);
                        }}
                        className="min-w-0 flex-1 text-left cursor-pointer"
                      >
                        <p className="text-sm font-semibold text-slate-900 truncate hover:text-[#B85D32]">
                          {s.name}
                        </p>
                        {s.location && (
                          <p className="text-xs text-slate-500 truncate">
                            {s.location}
                          </p>
                        )}
                      </button>
                      {allowToggleSiteStatus && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={togglingSiteName === s.name}
                          onClick={() =>
                            handleToggleSiteStatus(s.name, 'active')
                          }
                          className="shrink-0 border-emerald-300 text-emerald-700 hover:bg-emerald-50"
                        >
                          <Unlock className="h-3.5 w-3.5" />
                          {togglingSiteName === s.name
                            ? 'Opening...'
                            : 'Re-open Site'}
                        </Button>
                      )}
                    </div>
                  ))
                )}
              </div>

              <div className="flex justify-end pt-2 border-t border-[#E7E2DA]">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setClosedModalOpen(false)}
                >
                  Close
                </Button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Add Site Modal */}
      <AnimatePresence>
        {addSiteOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setAddSiteOpen(false)}
              className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              className="relative z-10 w-full max-w-md rounded-2xl border border-[#E7E2DA] bg-white p-6 shadow-2xl"
            >
              <div className="flex items-center justify-between pb-3 border-b border-[#E7E2DA]">
                <h2 className="text-lg font-bold">Add New Site</h2>
                <button
                  type="button"
                  onClick={() => setAddSiteOpen(false)}
                  className="p-1.5 rounded-lg hover:bg-[#F3EFE9] cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <form onSubmit={handleCreateSite} className="mt-4 space-y-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold">Site Name *</label>
                  <Input
                    required
                    minLength={2}
                    placeholder="e.g. Adajan Residency"
                    value={newSiteName}
                    onChange={(e) => setNewSiteName(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold">Location</label>
                  <Input
                    placeholder="Optional address or area"
                    value={newLocation}
                    onChange={(e) => setNewLocation(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold">Notes</label>
                  <Textarea
                    placeholder="Optional site notes..."
                    value={newNotes}
                    onChange={(e) => setNewNotes(e.target.value)}
                  />
                </div>
                {siteError && (
                  <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700 flex items-center gap-2">
                    <AlertCircle className="h-4 w-4 shrink-0" />
                    <span>{siteError}</span>
                  </div>
                )}
                <div className="flex justify-end gap-2 pt-2">
                  <Button type="button" variant="outline" onClick={() => setAddSiteOpen(false)}>
                    Cancel
                  </Button>
                  <Button type="submit" disabled={siteSaving}>
                    {siteSaving ? 'Saving...' : 'Save Site'}
                  </Button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Direct Site-wise Issue / Return Modal */}
      <AnimatePresence>
        {directModal && selectedSite && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 overflow-y-auto">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setDirectModal(null)}
              className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.97 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.97 }}
              className="relative z-10 w-full max-w-4xl rounded-2xl border border-[#E7E2DA] bg-[#FAF8F5] p-6 shadow-2xl max-h-[90vh] overflow-y-auto"
            >
              <div className="flex items-center justify-between pb-4 mb-4 border-b border-[#E7E2DA]">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">
                    {directModal === 'issue'
                      ? `Direct Issue — ${selectedSite}`
                      : `Direct Return — ${selectedSite}`}
                  </h2>
                  <p className="text-xs text-slate-500">
                    Transaction will be recorded directly for {selectedSite}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setDirectModal(null)}
                  className="p-1.5 rounded-lg hover:bg-white cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {directModal === 'issue' ? (
                <IssueClient
                  employees={employees}
                  pipes={pipes}
                  sites={sites}
                  timezone={timezone}
                  precision={precision}
                  requireRollSelection={requireRollSelection}
                  initialSiteName={selectedSite}
                  lockSiteName
                  onSuccess={() => router.refresh()}
                />
              ) : (
                <ReturnClient
                  employees={employees}
                  openIssues={openIssues}
                  returnToleranceG={returnToleranceG}
                  timezone={timezone}
                  precision={precision}
                  initialSiteName={selectedSite}
                  lockSiteName
                  onSuccess={() => router.refresh()}
                  onMakeIssue={() => setDirectModal('issue')}
                />
              )}
            </motion.div>
          </div>
        )}
      </AnimatePresence>
      {editingIssue && (
        <EditIssueEntryModal
          issue={editingIssue}
          employees={employees}
          pipes={pipes}
          sites={sites}
          precision={precision}
          onClose={() => setEditingIssue(null)}
          onSaved={(updated) => {
            setEditedIssueMap((prev) => ({ ...prev, [updated.id]: updated }));
            setEditingIssue(null);
            router.refresh();
          }}
        />
      )}

      {/* Reject Return Request Modal */}
      <AnimatePresence>
        {rejectTarget && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setRejectTarget(null)}
              className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs"
            />
            <motion.form
              onSubmit={handleConfirmReject}
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              className="relative z-10 w-full max-w-md rounded-2xl border border-[#E7E2DA] bg-white p-6 shadow-2xl space-y-4"
            >
              <div className="flex items-center justify-between pb-3 border-b border-[#E7E2DA]">
                <h2 className="text-lg font-bold text-slate-900">
                  Reject Return Request
                </h2>
                <button
                  type="button"
                  onClick={() => setRejectTarget(null)}
                  className="p-1.5 rounded-lg hover:bg-[#F3EFE9] cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <p className="text-xs text-slate-600">
                Rejecting return of{' '}
                <strong>
                  {formatLengthFt(rejectTarget.requested_length_ft, precision)} /{' '}
                  {formatWeightG(rejectTarget.requested_weight_g)}
                </strong>{' '}
                for <strong>{rejectTarget.pipe_name_snapshot}</strong>.
              </p>
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700">
                  Reason (Optional)
                </label>
                <Input
                  placeholder="e.g. Incorrect weight on scale"
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setRejectTarget(null)}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  variant="danger"
                  disabled={reviewingId === rejectTarget.id}
                >
                  {reviewingId === rejectTarget.id ? 'Rejecting...' : 'Confirm Reject'}
                </Button>
              </div>
            </motion.form>
          </div>
        )}
      </AnimatePresence>

      {/* Delete Confirmation Modal */}
      <AnimatePresence>
        {deleteTarget && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => !deleting && setDeleteTarget(null)}
              className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              className="relative z-10 w-full max-w-md rounded-2xl border border-[#E7E2DA] bg-white p-6 shadow-2xl space-y-4"
            >
              <div className="flex items-center justify-between pb-3 border-b border-[#E7E2DA]">
                <h2 className="text-lg font-bold text-slate-900">
                  {deleteTarget.kind === 'site'
                    ? `Delete Site "${deleteTarget.siteName}"?`
                    : `Delete Entry "${deleteTarget.txNumber}"?`}
                </h2>
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => setDeleteTarget(null)}
                  className="p-1.5 rounded-lg hover:bg-[#F3EFE9] cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                {deleteTarget.kind === 'site'
                  ? 'Are you sure you want to delete this site? All material issue and return entries inside this site will also be permanently deleted.'
                  : 'Are you sure you want to delete this material entry (and any linked return records)? This action cannot be undone.'}
              </p>
              {deleteError && (
                <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700 flex items-center gap-2">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{deleteError}</span>
                </div>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  disabled={deleting}
                  onClick={() => setDeleteTarget(null)}
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  variant="danger"
                  disabled={deleting}
                  onClick={handleConfirmDelete}
                >
                  {deleting ? 'Deleting...' : 'Confirm Delete'}
                </Button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
      {/* Completion Status Confirmation Modal */}
      <AnimatePresence>
        {completionTarget && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => !completionSaving && setCompletionTarget(null)}
              className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              className="relative z-10 w-full max-w-md rounded-2xl border border-[#E7E2DA] bg-white p-6 shadow-2xl space-y-4"
            >
              <div className="flex items-center justify-between pb-3 border-b border-[#E7E2DA]">
                <h2 className="text-lg font-bold text-slate-900">
                  {completionTarget.nextCompleted
                    ? 'Mark Entry as Complete?'
                    : 'Mark Entry as Pending?'}
                </h2>
                <button
                  type="button"
                  disabled={completionSaving}
                  onClick={() => setCompletionTarget(null)}
                  className="p-1.5 rounded-lg hover:bg-[#F3EFE9] cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                {completionTarget.nextCompleted
                  ? `Confirm marking entry "${completionTarget.txNumber}" as Complete? Completed entries will be hidden from the Return selection dropdown.`
                  : `Confirm marking entry "${completionTarget.txNumber}" as Pending? If balance remains, it will be available for further returns.`}
              </p>
              {completionError && (
                <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700 flex items-center gap-2">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{completionError}</span>
                </div>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  disabled={completionSaving}
                  onClick={() => setCompletionTarget(null)}
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  disabled={completionSaving}
                  onClick={handleConfirmCompletionToggle}
                >
                  {completionSaving
                    ? 'Updating...'
                    : completionTarget.nextCompleted
                      ? 'Confirm Complete'
                      : 'Confirm Pending'}
                </Button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <BreakdownModal
        open={Boolean(breakdown)}
        title={breakdown?.title || ''}
        subtitle={breakdown?.subtitle}
        items={breakdown?.items || []}
        timezone={timezone}
        precision={precision}
        onClose={() => setBreakdown(null)}
      />
    </div>
  );
}
