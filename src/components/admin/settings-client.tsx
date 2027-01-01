'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Save, CheckCircle2, AlertCircle, Trash2, AlertTriangle } from 'lucide-react';
import { resetAllEntryDataAction, updateAppSettingsAction } from '@/lib/actions/admin';
import type {
  AdminAccentTheme,
  AppSettings,
  CalibrationChangeImpact,
  DeleteEmployeePolicy,
  DeleteIssueReturnsPolicy,
  DeletePipePolicy,
  DeleteRollPolicy,
  DeleteSitePolicy,
  EmployeeHistoryViewMode,
  ReturnExceedsBehavior,
  ReverseIssueReturnsPolicy,
  UiAccessConfig,
} from '@/lib/supabase/types';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/input';

const DEFAULT_UI_CONFIG: UiAccessConfig = {
  adminUi: {
    accentColor: 'copper',
    compactSidebar: false,
    customTagline: 'Calculator-first material issue & return operations',
  },
  dashboard: {
    showQuickActions: true,
    showCalculator: true,
    showKpis: true,
    showRecentTransactions: true,
  },
  employeeAccess: {
    showDashboard: false,
    showCalculator: true,
    showMyHistory: true,
    showSites: false,
    showReports: false,
    allowReturnRequest: true,
    showHistorySummaryCards: true,
    showHistoryFilters: true,
    canExportHistory: true,
    canAddSite: false,
    showSiteReturnRequests: true,
  },
  operatorAccess: {
    showDashboard: true,
    showSites: true,
    showTransactions: true,
    showEmployees: true,
    showReports: true,
    canManagePipes: false,
    showAuditLogs: false,
    canIssueMaterial: true,
    canReturnMaterial: true,
    canEditIssueEntry: false,
    canEditReturnEntry: false,
    canDeleteIssueEntry: false,
    canReverseTransaction: false,
    canToggleIssueCompletion: true,
    canReviewReturnRequests: true,
    canAddSite: true,
    canToggleSiteStatus: false,
    canDeleteSite: false,
    canAddEmployee: true,
    canEditEmployee: true,
    canToggleEmployeeStatus: true,
    canDeleteEmployee: false,
    canAddPipe: false,
    canEditPipe: false,
    canTogglePipeStatus: false,
    canDeletePipe: false,
    canManageCalibrations: false,
    canAddRoll: false,
    canEditRoll: false,
    canToggleRollStatus: false,
    canDeleteRoll: false,
    canExportReports: true,
  },
  adminAccess: {
    showDashboard: true,
    showSites: true,
    showTransactions: true,
    showEmployees: true,
    showUsersTab: true,
    showPipes: true,
    showReports: true,
    showAuditLogs: true,
    allowResetAllData: true,
    canIssueMaterial: true,
    canReturnMaterial: true,
    canEditIssueEntry: true,
    canEditReturnEntry: true,
    canDeleteIssueEntry: true,
    canReverseTransaction: true,
    canToggleIssueCompletion: true,
    canReviewReturnRequests: true,
    canAddSite: true,
    canToggleSiteStatus: true,
    canDeleteSite: true,
    canAddEmployee: true,
    canEditEmployee: true,
    canToggleEmployeeStatus: true,
    canDeleteEmployee: true,
    canAddPipe: true,
    canEditPipe: true,
    canTogglePipeStatus: true,
    canDeletePipe: true,
    canManageCalibrations: true,
    canAddRoll: true,
    canEditRoll: true,
    canToggleRollStatus: true,
    canDeleteRoll: true,
    canExportReports: true,
  },
  calculationRules: {
    calibrationChangeImpact: 'future_only',
    allowNegativeRollStock: false,
    clampStockAtZero: true,
    returnExceedsBehavior: 'block_over_tolerance',
    deleteIssueWithReturnsPolicy: 'cascade_delete',
    reverseIssueWithReturnsPolicy: 'block_if_returns',
    deleteSitePolicy: 'cascade_delete_entries',
    deleteEmployeePolicy: 'choose_each_time',
    deleteRollPolicy: 'unlink_keep_entries',
    deletePipePolicy: 'block_if_used',
  },
};

export function SettingsClient({ initialSettings }: { initialSettings: AppSettings }) {
  const router = useRouter();
  const [businessName, setBusinessName] = useState(initialSettings.business_name);
  const [timezone, setTimezone] = useState(initialSettings.timezone);
  const [scaleResolution, setScaleResolution] = useState(
    String(initialSettings.scale_resolution_g ?? '')
  );
  const [returnTolerance, setReturnTolerance] = useState(
    String(initialSettings.return_tolerance_g ?? '')
  );
  const [displayPrecision, setDisplayPrecision] = useState(
    String(initialSettings.display_precision_ft)
  );
  const [restockReturnsToRoll, setRestockReturnsToRoll] = useState(
    initialSettings.restock_returns_to_roll ?? true
  );
  const [requireRollSelection, setRequireRollSelection] = useState(
    initialSettings.require_roll_selection ?? false
  );
  const [employeeHistoryMaxDays, setEmployeeHistoryMaxDays] = useState(
    String(initialSettings.employee_history_max_days ?? 0)
  );
  const [employeeHistoryViewMode, setEmployeeHistoryViewMode] =
    useState<EmployeeHistoryViewMode>(
      initialSettings.employee_history_view_mode ?? 'both'
    );
  const [uiConfig, setUiConfig] = useState<UiAccessConfig>(() => ({
    adminUi: {
      ...DEFAULT_UI_CONFIG.adminUi,
      ...(initialSettings.ui_access_config?.adminUi || {}),
    },
    dashboard: {
      ...DEFAULT_UI_CONFIG.dashboard,
      ...(initialSettings.ui_access_config?.dashboard || {}),
    },
    employeeAccess: {
      ...DEFAULT_UI_CONFIG.employeeAccess,
      ...(initialSettings.ui_access_config?.employeeAccess || {}),
    },
    operatorAccess: {
      ...DEFAULT_UI_CONFIG.operatorAccess,
      ...(initialSettings.ui_access_config?.operatorAccess || {}),
    },
    adminAccess: {
      ...DEFAULT_UI_CONFIG.adminAccess,
      ...(initialSettings.ui_access_config?.adminAccess || {}),
    },
    calculationRules: {
      ...DEFAULT_UI_CONFIG.calculationRules,
      ...(initialSettings.ui_access_config?.calculationRules || {}),
    },
  }));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [resetOpen, setResetOpen] = useState(false);
  const [orgPassword, setOrgPassword] = useState('');
  const [resetting, setResetting] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);
  const [resetToast, setResetToast] = useState<string | null>(null);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setToast(null);

    const res = await updateAppSettingsAction({
      business_name: businessName,
      timezone,
      scale_resolution_g: scaleResolution,
      return_tolerance_g: returnTolerance,
      display_precision_ft: Number(displayPrecision),
      restock_returns_to_roll: restockReturnsToRoll,
      require_roll_selection: requireRollSelection,
      employee_history_max_days: Number(employeeHistoryMaxDays),
      employee_history_view_mode: employeeHistoryViewMode,
      ui_access_config: uiConfig,
    });

    setSaving(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setToast('Application settings updated successfully.');
    router.refresh();
  }

  async function handleConfirmReset(e: React.FormEvent) {
    e.preventDefault();
    setResetting(true);
    setResetError(null);
    setResetToast(null);

    const res = await resetAllEntryDataAction(orgPassword);

    setResetting(false);
    if (!res.ok) {
      setResetError(res.error);
      return;
    }

    setResetOpen(false);
    setOrgPassword('');
    setResetToast(
      `All entry data reset (${res.data.deleted_issues} issue entries and ${res.data.deleted_returns} return entries deleted).`
    );
    router.refresh();
  }

  return (
    <div className="space-y-6 max-w-2xl">
    <Card>
      <CardHeader className="border-b border-[#E7E2DA]">
        <CardTitle>Business &amp; Scale Configuration</CardTitle>
        <CardDescription>
          Configure display branding, timezone, weighing scale resolution, and return tolerance
        </CardDescription>
      </CardHeader>
      <CardContent className="p-6">
        <form onSubmit={handleSave} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-700">Business Name</label>
            <Input
              required
              value={businessName}
              onChange={(e) => setBusinessName(e.target.value)}
            />
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700">Business Timezone</label>
              <Select value={timezone} onChange={(e) => setTimezone(e.target.value)}>
                <option value="Asia/Kolkata">Asia/Kolkata (IST)</option>
                <option value="UTC">UTC</option>
                <option value="Asia/Dubai">Asia/Dubai (GST)</option>
              </Select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700">
                Display Precision (ft decimals)
              </label>
              <Select
                value={displayPrecision}
                onChange={(e) => setDisplayPrecision(e.target.value)}
              >
                <option value="1">1 decimal (e.g. 25.5 ft)</option>
                <option value="2">2 decimals (e.g. 25.50 ft)</option>
                <option value="3">3 decimals (e.g. 25.500 ft)</option>
                <option value="4">4 decimals (e.g. 25.5000 ft)</option>
              </Select>
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700">
                Scale Resolution (g)
              </label>
              <Input
                type="number"
                step="any"
                min="0.01"
                required
                value={scaleResolution}
                onChange={(e) => setScaleResolution(e.target.value)}
                className="font-mono"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700">
                Return Tolerance (g)
              </label>
              <Input
                type="number"
                step="any"
                min="0"
                required
                value={returnTolerance}
                onChange={(e) => setReturnTolerance(e.target.value)}
                className="font-mono"
              />
            </div>
          </div>

          <label className="flex items-start gap-3 rounded-xl border border-[#E7E2DA] bg-[#FAF8F5] p-3.5 cursor-pointer">
            <input
              type="checkbox"
              checked={restockReturnsToRoll}
              onChange={(e) => setRestockReturnsToRoll(e.target.checked)}
              className="mt-0.5 h-4 w-4 accent-[#B85D32]"
            />
            <div className="space-y-0.5">
              <span className="block text-xs font-semibold text-slate-800">
                Add Return Entries Back to Roll Stock
              </span>
              <span className="block text-[11px] text-slate-500">
                When enabled, returned material is added back to the roll&apos;s remaining balance. When disabled, roll remaining stock only decreases on issue and returns do not restock the roll.
              </span>
            </div>
          </label>

          <label className="flex items-start gap-3 rounded-xl border border-[#E7E2DA] bg-[#FAF8F5] p-3.5 cursor-pointer">
            <input
              type="checkbox"
              checked={requireRollSelection}
              onChange={(e) => setRequireRollSelection(e.target.checked)}
              className="mt-0.5 h-4 w-4 accent-[#B85D32]"
            />
            <div className="space-y-0.5">
              <span className="block text-xs font-semibold text-slate-800">
                Make Roll Selection Compulsory on Issue
              </span>
              <span className="block text-[11px] text-slate-500">
                When enabled, selecting a roll is compulsory when issuing any material that has available rolls. When disabled, roll selection stays optional.
              </span>
            </div>
          </label>

          <div className="rounded-xl border border-[#E7E2DA] bg-[#FAF8F5] p-4 space-y-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-slate-700">
                Employee History Access Control
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Control how far back employees can view their history and whether they can see site-wise, material-wise, or both views
              </p>
            </div>
            <div className="grid sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700">
                  Allowed History Duration
                </label>
                <Select
                  value={employeeHistoryMaxDays}
                  onChange={(e) => setEmployeeHistoryMaxDays(e.target.value)}
                >
                  <option value="0">All Time (No Limit)</option>
                  <option value="1">Today Only (1 Day)</option>
                  <option value="7">Last 7 Days</option>
                  <option value="15">Last 15 Days</option>
                  <option value="30">Last 30 Days</option>
                  <option value="90">Last 90 Days</option>
                </Select>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700">
                  Allowed History View Type
                </label>
                <Select
                  value={employeeHistoryViewMode}
                  onChange={(e) =>
                    setEmployeeHistoryViewMode(
                      e.target.value as EmployeeHistoryViewMode
                    )
                  }
                >
                  <option value="both">Both (Site-wise &amp; Material-wise)</option>
                  <option value="site_wise">Site-wise Only</option>
                  <option value="material_wise">Material-wise Only</option>
                </Select>
              </div>
            </div>
          </div>

          <div className="pt-4 border-t border-[#E7E2DA] space-y-5">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Admin UI, Dashboard Visibility &amp; Role Access Control
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Customize the Admin UI appearance, choose which sections appear on the Dashboard, and control exactly what Employee and Operator accounts can see and do.
              </p>
            </div>

            {/* Admin UI Customization */}
            <div className="rounded-xl border border-[#E7E2DA] bg-[#FAF8F5] p-4 space-y-3">
              <p className="text-xs font-bold uppercase tracking-wider text-slate-600">
                1. Admin UI &amp; Branding
              </p>
              <div className="grid sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700">Accent Theme Color</label>
                  <Select
                    value={uiConfig.adminUi.accentColor}
                    onChange={(e) =>
                      setUiConfig((prev) => ({
                        ...prev,
                        adminUi: {
                          ...prev.adminUi,
                          accentColor: e.target.value as AdminAccentTheme,
                        },
                      }))
                    }
                  >
                    <option value="copper">Copper (Default)</option>
                    <option value="blue">Royal Blue</option>
                    <option value="emerald">Emerald Green</option>
                    <option value="slate">Classic Slate</option>
                    <option value="violet">Royal Violet</option>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700">Dashboard Tagline</label>
                  <Input
                    value={uiConfig.adminUi.customTagline}
                    onChange={(e) =>
                      setUiConfig((prev) => ({
                        ...prev,
                        adminUi: {
                          ...prev.adminUi,
                          customTagline: e.target.value,
                        },
                      }))
                    }
                    placeholder="Calculator-first material issue & return operations"
                  />
                </div>
              </div>
              <label className="flex items-center gap-2.5 text-xs font-medium text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={uiConfig.adminUi.compactSidebar}
                  onChange={(e) =>
                    setUiConfig((prev) => ({
                      ...prev,
                      adminUi: { ...prev.adminUi, compactSidebar: e.target.checked },
                    }))
                  }
                  className="h-4 w-4 rounded accent-[#B85D32]"
                />
                Use compact sidebar width by default
              </label>
            </div>

            {/* Dashboard Visibility */}
            <div className="rounded-xl border border-[#E7E2DA] bg-[#FAF8F5] p-4 space-y-2.5">
              <p className="text-xs font-bold uppercase tracking-wider text-slate-600">
                2. Dashboard Sections Visibility
              </p>
              <div className="grid sm:grid-cols-2 gap-2.5 text-xs font-medium text-slate-700">
                {(
                  [
                    ['showQuickActions', 'Show Quick Action Buttons (Issue / Return / Reports)'],
                    ['showCalculator', 'Show Copper Calculator on Dashboard'],
                    ['showKpis', 'Show KPI Summary Cards'],
                    ['showRecentTransactions', 'Show Recent Issue Transactions Table'],
                  ] as const
                ).map(([key, label]) => (
                  <label key={key} className="flex items-center gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={uiConfig.dashboard[key]}
                      onChange={(e) =>
                        setUiConfig((prev) => ({
                          ...prev,
                          dashboard: { ...prev.dashboard, [key]: e.target.checked },
                        }))
                      }
                      className="h-4 w-4 rounded accent-[#B85D32]"
                    />
                    {label}
                  </label>
                ))}
              </div>
            </div>

            {/* Employee User Access */}
            <div className="rounded-xl border border-[#E7E2DA] bg-[#FAF8F5] p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-slate-600">
                    3. Employee User Visibility &amp; Granular Access
                  </p>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Control which pages, history sections, export options, and site actions an Employee account can see and use.
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      setUiConfig((prev) => ({
                        ...prev,
                        employeeAccess: Object.fromEntries(
                          Object.keys(prev.employeeAccess).map((k) => [k, true])
                        ) as UiAccessConfig['employeeAccess'],
                      }))
                    }
                    className="rounded-lg border border-[#E7E2DA] bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    Allow All
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setUiConfig((prev) => ({
                        ...prev,
                        employeeAccess: { ...DEFAULT_UI_CONFIG.employeeAccess },
                      }))
                    }
                    className="rounded-lg border border-[#E7E2DA] bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
                  >
                    Reset Defaults
                  </button>
                </div>
              </div>

              {(
                [
                  {
                    group: 'Page & Menu Visibility',
                    items: [
                      ['showDashboard', 'Allow Dashboard Page (/)'],
                      ['showCalculator', 'Allow Calculator Page (/calculator)'],
                      ['showMyHistory', 'Allow My History Page (/my-history)'],
                      ['showSites', 'Allow Site Data View (/sites)'],
                      ['showReports', 'Allow Reports Page (/reports)'],
                    ],
                  },
                  {
                    group: 'My History & Return Requests',
                    items: [
                      ['allowReturnRequest', 'Allow Return Material Requests in My History'],
                      ['showHistorySummaryCards', 'Show Summary Cards (Issued / Returned / Net)'],
                      ['showHistoryFilters', 'Show Duration & View Filters in My History'],
                      ['canExportHistory', 'Allow Export CSV & Print in My History'],
                    ],
                  },
                  {
                    group: 'Site Data Actions (/sites)',
                    items: [
                      ['canAddSite', 'Allow Employee to Add New Site'],
                      ['showSiteReturnRequests', 'Show Return Requests Section on Site Data'],
                    ],
                  },
                ] as ReadonlyArray<{
                  group: string;
                  items: ReadonlyArray<
                    readonly [keyof UiAccessConfig['employeeAccess'], string]
                  >;
                }>
              ).map(({ group, items }) => (
                <div
                  key={group}
                  className="rounded-lg border border-[#E7E2DA] bg-white p-3 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      {group}
                    </p>
                    <div className="flex items-center gap-2 text-[10px] font-semibold">
                      <button
                        type="button"
                        onClick={() =>
                          setUiConfig((prev) => {
                            const updated = { ...prev.employeeAccess };
                            for (const [k] of items) updated[k] = true;
                            return { ...prev, employeeAccess: updated };
                          })
                        }
                        className="text-[#9F4D27] hover:underline cursor-pointer"
                      >
                        All
                      </button>
                      <span className="text-slate-300">|</span>
                      <button
                        type="button"
                        onClick={() =>
                          setUiConfig((prev) => {
                            const updated = { ...prev.employeeAccess };
                            for (const [k] of items) updated[k] = false;
                            return { ...prev, employeeAccess: updated };
                          })
                        }
                        className="text-slate-500 hover:underline cursor-pointer"
                      >
                        None
                      </button>
                    </div>
                  </div>
                  <div className="grid sm:grid-cols-2 gap-2 text-xs font-medium text-slate-700">
                    {items.map(([key, label]) => (
                      <label key={key} className="flex items-center gap-2.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={uiConfig.employeeAccess[key]}
                          onChange={(e) =>
                            setUiConfig((prev) => ({
                              ...prev,
                              employeeAccess: {
                                ...prev.employeeAccess,
                                [key]: e.target.checked,
                              },
                            }))
                          }
                          className="h-4 w-4 rounded accent-[#B85D32]"
                        />
                        {label}
                      </label>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            {/* Operator Access */}
            <div className="rounded-xl border border-[#E7E2DA] bg-[#FAF8F5] p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-slate-600">
                    4. Operator Visibility &amp; Granular Permissions
                  </p>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Control every page, add, edit, delete, status toggle, and entry action an Operator is eligible to perform.
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      setUiConfig((prev) => ({
                        ...prev,
                        operatorAccess: Object.fromEntries(
                          Object.keys(prev.operatorAccess).map((k) => [k, true])
                        ) as UiAccessConfig['operatorAccess'],
                      }))
                    }
                    className="rounded-lg border border-[#E7E2DA] bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    Allow All
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setUiConfig((prev) => ({
                        ...prev,
                        operatorAccess: { ...DEFAULT_UI_CONFIG.operatorAccess },
                      }))
                    }
                    className="rounded-lg border border-[#E7E2DA] bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
                  >
                    Reset Defaults
                  </button>
                </div>
              </div>

              {(
                [
                  {
                    group: 'Page & Menu Visibility',
                    items: [
                      ['showDashboard', 'Show Dashboard (/)'],
                      ['showSites', 'Show Site Data (/sites)'],
                      ['showTransactions', 'Show Material Issue & Return (/transactions)'],
                      ['showEmployees', 'Show Employees (/employees)'],
                      ['showReports', 'Show Reports (/reports)'],
                      ['canManagePipes', 'Show Materials & Rolls Page (/pipes)'],
                      ['showAuditLogs', 'Show Audit Logs (/audit-logs)'],
                    ],
                  },
                  {
                    group: 'Material Issue & Return Entries',
                    items: [
                      ['canIssueMaterial', 'Add / Create Material Issue Entry'],
                      ['canReturnMaterial', 'Add / Record Material Return Entry'],
                      ['canEditIssueEntry', 'Edit Existing Issue Entries'],
                      ['canEditReturnEntry', 'Edit Existing Return Entries'],
                      ['canDeleteIssueEntry', 'Delete Issue Entries'],
                      ['canReverseTransaction', 'Reverse Issue / Return Transactions'],
                      ['canToggleIssueCompletion', 'Mark Entries Pending / Complete'],
                      ['canReviewReturnRequests', 'Verify / Reject Employee Return Requests'],
                    ],
                  },
                  {
                    group: 'Sites Management',
                    items: [
                      ['canAddSite', 'Add New Site'],
                      ['canToggleSiteStatus', 'Close / Re-open Sites'],
                      ['canDeleteSite', 'Delete Site & All Its Entries'],
                    ],
                  },
                  {
                    group: 'Employees Management',
                    items: [
                      ['canAddEmployee', 'Add New Employee'],
                      ['canEditEmployee', 'Edit Employee Details'],
                      ['canToggleEmployeeStatus', 'Activate / Deactivate Employee'],
                      ['canDeleteEmployee', 'Permanently Delete Employee'],
                    ],
                  },
                  {
                    group: 'Materials, Calibrations & Rolls (/pipes)',
                    items: [
                      ['canAddPipe', 'Add New Material / Pipe Specification'],
                      ['canEditPipe', 'Edit Material / Pipe Specification'],
                      ['canTogglePipeStatus', 'Activate / Deactivate Material'],
                      ['canDeletePipe', 'Permanently Delete Material'],
                      ['canManageCalibrations', 'Add & Activate Calibration Revisions'],
                      ['canAddRoll', 'Add New Material Roll'],
                      ['canEditRoll', 'Edit Material Roll Details'],
                      ['canToggleRollStatus', 'Activate / Deactivate Material Roll'],
                      ['canDeleteRoll', 'Delete Material Roll'],
                    ],
                  },
                  {
                    group: 'Reports',
                    items: [['canExportReports', 'Export CSV & Print Reports']],
                  },
                ] as ReadonlyArray<{
                  group: string;
                  items: ReadonlyArray<
                    readonly [keyof UiAccessConfig['operatorAccess'], string]
                  >;
                }>
              ).map(({ group, items }) => (
                <div
                  key={group}
                  className="rounded-lg border border-[#E7E2DA] bg-white p-3 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      {group}
                    </p>
                    <div className="flex items-center gap-2 text-[10px] font-semibold">
                      <button
                        type="button"
                        onClick={() =>
                          setUiConfig((prev) => {
                            const updated = { ...prev.operatorAccess };
                            for (const [k] of items) updated[k] = true;
                            return { ...prev, operatorAccess: updated };
                          })
                        }
                        className="text-[#9F4D27] hover:underline cursor-pointer"
                      >
                        All
                      </button>
                      <span className="text-slate-300">|</span>
                      <button
                        type="button"
                        onClick={() =>
                          setUiConfig((prev) => {
                            const updated = { ...prev.operatorAccess };
                            for (const [k] of items) updated[k] = false;
                            return { ...prev, operatorAccess: updated };
                          })
                        }
                        className="text-slate-500 hover:underline cursor-pointer"
                      >
                        None
                      </button>
                    </div>
                  </div>
                  <div className="grid sm:grid-cols-2 gap-2 text-xs font-medium text-slate-700">
                    {items.map(([key, label]) => (
                      <label key={key} className="flex items-center gap-2.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={uiConfig.operatorAccess[key]}
                          onChange={(e) =>
                            setUiConfig((prev) => ({
                              ...prev,
                              operatorAccess: {
                                ...prev.operatorAccess,
                                [key]: e.target.checked,
                              },
                            }))
                          }
                          className="h-4 w-4 rounded accent-[#B85D32]"
                        />
                        {label}
                      </label>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            {/* 5. Admin Self-Access & Portal Visibility */}
            <div className="rounded-xl border border-[#E7E2DA] bg-[#FAF8F5] p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-slate-600">
                    5. Admin Portal Visibility &amp; Self-Action Locks
                  </p>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Control what is visible in the Admin portal and lock sensitive edit/delete actions to prevent accidental changes (Settings always remains accessible).
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      setUiConfig((prev) => ({
                        ...prev,
                        adminAccess: { ...DEFAULT_UI_CONFIG.adminAccess },
                      }))
                    }
                    className="rounded-lg border border-[#E7E2DA] bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    Allow All (Default)
                  </button>
                </div>
              </div>

              {(
                [
                  {
                    group: 'Admin Portal Page Visibility',
                    items: [
                      ['showDashboard', 'Show Dashboard (/)'],
                      ['showSites', 'Show Site Data (/sites)'],
                      ['showTransactions', 'Show Material Issue & Return (/transactions)'],
                      ['showEmployees', 'Show Employees (/employees)'],
                      ['showUsersTab', 'Show User Accounts & Role Management Tab'],
                      ['showPipes', 'Show Materials & Rolls (/pipes)'],
                      ['showReports', 'Show Reports (/reports)'],
                      ['showAuditLogs', 'Show Audit Logs (/audit-logs)'],
                      ['allowResetAllData', 'Show & Allow Reset All Entry Data'],
                    ],
                  },
                  {
                    group: 'Admin Issue & Return Locks',
                    items: [
                      ['canIssueMaterial', 'Allow Creating Issue Entries'],
                      ['canReturnMaterial', 'Allow Recording Return Entries'],
                      ['canEditIssueEntry', 'Allow Editing Issue Entries'],
                      ['canEditReturnEntry', 'Allow Editing Return Entries'],
                      ['canDeleteIssueEntry', 'Allow Deleting Issue Entries'],
                      ['canReverseTransaction', 'Allow Reversing Transactions'],
                      ['canToggleIssueCompletion', 'Allow Marking Pending / Complete'],
                      ['canReviewReturnRequests', 'Allow Verifying / Rejecting Return Requests'],
                    ],
                  },
                  {
                    group: 'Admin Sites & Employees Locks',
                    items: [
                      ['canAddSite', 'Allow Adding Sites'],
                      ['canToggleSiteStatus', 'Allow Closing / Re-opening Sites'],
                      ['canDeleteSite', 'Allow Deleting Sites'],
                      ['canAddEmployee', 'Allow Adding Employees'],
                      ['canEditEmployee', 'Allow Editing Employees'],
                      ['canToggleEmployeeStatus', 'Allow Activating / Deactivating Employees'],
                      ['canDeleteEmployee', 'Allow Permanently Deleting Employees'],
                    ],
                  },
                  {
                    group: 'Admin Materials, Calibrations & Rolls Locks',
                    items: [
                      ['canAddPipe', 'Allow Adding Materials'],
                      ['canEditPipe', 'Allow Editing Materials'],
                      ['canTogglePipeStatus', 'Allow Activating / Deactivating Materials'],
                      ['canDeletePipe', 'Allow Deleting Materials'],
                      ['canManageCalibrations', 'Allow Adding / Activating Calibrations'],
                      ['canAddRoll', 'Allow Adding Rolls'],
                      ['canEditRoll', 'Allow Editing Rolls'],
                      ['canToggleRollStatus', 'Allow Activating / Deactivating Rolls'],
                      ['canDeleteRoll', 'Allow Deleting Rolls'],
                      ['canExportReports', 'Allow Exporting CSV & Printing Reports'],
                    ],
                  },
                ] as ReadonlyArray<{
                  group: string;
                  items: ReadonlyArray<
                    readonly [keyof UiAccessConfig['adminAccess'], string]
                  >;
                }>
              ).map(({ group, items }) => (
                <div
                  key={group}
                  className="rounded-lg border border-[#E7E2DA] bg-white p-3 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      {group}
                    </p>
                    <div className="flex items-center gap-2 text-[10px] font-semibold">
                      <button
                        type="button"
                        onClick={() =>
                          setUiConfig((prev) => {
                            const updated = { ...prev.adminAccess };
                            for (const [k] of items) updated[k] = true;
                            return { ...prev, adminAccess: updated };
                          })
                        }
                        className="text-[#9F4D27] hover:underline cursor-pointer"
                      >
                        All
                      </button>
                      <span className="text-slate-300">|</span>
                      <button
                        type="button"
                        onClick={() =>
                          setUiConfig((prev) => {
                            const updated = { ...prev.adminAccess };
                            for (const [k] of items) updated[k] = false;
                            return { ...prev, adminAccess: updated };
                          })
                        }
                        className="text-slate-500 hover:underline cursor-pointer"
                      >
                        None
                      </button>
                    </div>
                  </div>
                  <div className="grid sm:grid-cols-2 gap-2 text-xs font-medium text-slate-700">
                    {items.map(([key, label]) => (
                      <label key={key} className="flex items-center gap-2.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={uiConfig.adminAccess[key]}
                          onChange={(e) =>
                            setUiConfig((prev) => ({
                              ...prev,
                              adminAccess: {
                                ...prev.adminAccess,
                                [key]: e.target.checked,
                              },
                            }))
                          }
                          className="h-4 w-4 rounded accent-[#B85D32]"
                        />
                        {label}
                      </label>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            {/* 6. Calculation & Dependency Impact Rules */}
            <div className="rounded-xl border border-[#E7E2DA] bg-[#FAF8F5] p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-slate-600">
                    6. Calculation &amp; Dependency Impact Rules
                  </p>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Configure how calculations behave and what happens to dependent records (returns, roll stock, site entries, employee ledgers, calibrations) when data is edited or deleted.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setUiConfig((prev) => ({
                      ...prev,
                      calculationRules: { ...DEFAULT_UI_CONFIG.calculationRules },
                    }))
                  }
                  className="rounded-lg border border-[#E7E2DA] bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  Reset Defaults
                </button>
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700">
                    When Calibration (g/ft) Changes
                  </label>
                  <Select
                    value={uiConfig.calculationRules.calibrationChangeImpact}
                    onChange={(e) =>
                      setUiConfig((prev) => ({
                        ...prev,
                        calculationRules: {
                          ...prev.calculationRules,
                          calibrationChangeImpact: e.target.value as CalibrationChangeImpact,
                        },
                      }))
                    }
                  >
                    <option value="future_only">Future Entries Only (Preserve past snapshots)</option>
                    <option value="recalculate_open_issues">Recalculate Open/Pending Issue Lengths</option>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700">
                    When Deleting Issue Entry (with Returns)
                  </label>
                  <Select
                    value={uiConfig.calculationRules.deleteIssueWithReturnsPolicy}
                    onChange={(e) =>
                      setUiConfig((prev) => ({
                        ...prev,
                        calculationRules: {
                          ...prev.calculationRules,
                          deleteIssueWithReturnsPolicy: e.target.value as DeleteIssueReturnsPolicy,
                        },
                      }))
                    }
                  >
                    <option value="cascade_delete">Cascade Delete Linked Returns</option>
                    <option value="block_if_returns">Block Delete if Posted Returns Exist</option>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700">
                    When Reversing Issue (with Returns)
                  </label>
                  <Select
                    value={uiConfig.calculationRules.reverseIssueWithReturnsPolicy}
                    onChange={(e) =>
                      setUiConfig((prev) => ({
                        ...prev,
                        calculationRules: {
                          ...prev.calculationRules,
                          reverseIssueWithReturnsPolicy: e.target.value as ReverseIssueReturnsPolicy,
                        },
                      }))
                    }
                  >
                    <option value="block_if_returns">Block Reversal if Posted Returns Exist</option>
                    <option value="cascade_reverse_returns">Cascade Reverse Linked Returns</option>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700">
                    When Deleting a Site (with Entries)
                  </label>
                  <Select
                    value={uiConfig.calculationRules.deleteSitePolicy}
                    onChange={(e) =>
                      setUiConfig((prev) => ({
                        ...prev,
                        calculationRules: {
                          ...prev.calculationRules,
                          deleteSitePolicy: e.target.value as DeleteSitePolicy,
                        },
                      }))
                    }
                  >
                    <option value="cascade_delete_entries">Delete Site &amp; All Its Entries</option>
                    <option value="unlink_site_name">Delete Site Only (Keep Entries)</option>
                    <option value="block_if_entries">Block Delete if Entries Exist</option>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700">
                    When Deleting an Employee (with Entries)
                  </label>
                  <Select
                    value={uiConfig.calculationRules.deleteEmployeePolicy}
                    onChange={(e) =>
                      setUiConfig((prev) => ({
                        ...prev,
                        calculationRules: {
                          ...prev.calculationRules,
                          deleteEmployeePolicy: e.target.value as DeleteEmployeePolicy,
                        },
                      }))
                    }
                  >
                    <option value="choose_each_time">Ask Each Time (Keep or Delete Entries)</option>
                    <option value="always_anonymize">Always Keep Entries (Anonymize Name)</option>
                    <option value="always_delete_entries">Always Delete Employee Entries</option>
                    <option value="block_if_entries">Block Delete if Entries Exist</option>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700">
                    When Deleting a Material Roll
                  </label>
                  <Select
                    value={uiConfig.calculationRules.deleteRollPolicy}
                    onChange={(e) =>
                      setUiConfig((prev) => ({
                        ...prev,
                        calculationRules: {
                          ...prev.calculationRules,
                          deleteRollPolicy: e.target.value as DeleteRollPolicy,
                        },
                      }))
                    }
                  >
                    <option value="unlink_keep_entries">Unlink Roll &amp; Keep Issue Entries</option>
                    <option value="block_if_used">Block Delete if Roll Has Issue Entries</option>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700">
                    When Deleting a Material (with Transactions)
                  </label>
                  <Select
                    value={uiConfig.calculationRules.deletePipePolicy}
                    onChange={(e) =>
                      setUiConfig((prev) => ({
                        ...prev,
                        calculationRules: {
                          ...prev.calculationRules,
                          deletePipePolicy: e.target.value as DeletePipePolicy,
                        },
                      }))
                    }
                  >
                    <option value="block_if_used">Block Delete if Transactions Exist</option>
                    <option value="deactivate_instead">Mark Inactive Instead of Deleting</option>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700">
                    Return Exceeds Issue Tolerance
                  </label>
                  <Select
                    value={uiConfig.calculationRules.returnExceedsBehavior}
                    onChange={(e) =>
                      setUiConfig((prev) => ({
                        ...prev,
                        calculationRules: {
                          ...prev.calculationRules,
                          returnExceedsBehavior: e.target.value as ReturnExceedsBehavior,
                        },
                      }))
                    }
                  >
                    <option value="block_over_tolerance">Block Return Over Remaining + Tolerance</option>
                    <option value="allow_excess">Allow Excess Return</option>
                  </Select>
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-3 pt-1">
                <label className="flex items-start gap-2.5 rounded-lg border border-[#E7E2DA] bg-white p-3 text-xs font-medium text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={uiConfig.calculationRules.allowNegativeRollStock}
                    onChange={(e) =>
                      setUiConfig((prev) => ({
                        ...prev,
                        calculationRules: {
                          ...prev.calculationRules,
                          allowNegativeRollStock: e.target.checked,
                        },
                      }))
                    }
                    className="mt-0.5 h-4 w-4 rounded accent-[#B85D32]"
                  />
                  <span>
                    <strong className="block text-slate-800">Allow Over-Issuing Roll Stock</strong>
                    <span className="text-[11px] text-slate-500">
                      Permit issuing even if requested weight/length exceeds roll remaining balance.
                    </span>
                  </span>
                </label>

                <label className="flex items-start gap-2.5 rounded-lg border border-[#E7E2DA] bg-white p-3 text-xs font-medium text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={uiConfig.calculationRules.clampStockAtZero}
                    onChange={(e) =>
                      setUiConfig((prev) => ({
                        ...prev,
                        calculationRules: {
                          ...prev.calculationRules,
                          clampStockAtZero: e.target.checked,
                        },
                      }))
                    }
                    className="mt-0.5 h-4 w-4 rounded accent-[#B85D32]"
                  />
                  <span>
                    <strong className="block text-slate-800">Clamp Remaining Stock at Zero</strong>
                    <span className="text-[11px] text-slate-500">
                      When disabled, negative remaining stock is shown if issued exceeds initial stock.
                    </span>
                  </span>
                </label>
              </div>
            </div>
          </div>

          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700 flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {toast && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-700 flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{toast}</span>
            </div>
          )}

          <div className="pt-2">
            <Button type="submit" disabled={saving}>
              <Save className="h-4 w-4" />
              {saving ? 'Saving...' : 'Save Settings'}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>

    {uiConfig.adminAccess.allowResetAllData && (
    <Card className="border-red-200">
      <CardHeader className="border-b border-red-100 bg-red-50/40">
        <CardTitle className="text-red-800 flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 text-red-600" />
          Reset All Entry Data
        </CardTitle>
        <CardDescription className="text-red-700/80">
          Permanently delete all material issue and return entries. Employees, pipe specifications, calibrations, sites, and organisation settings will be preserved.
        </CardDescription>
      </CardHeader>
      <CardContent className="p-6 space-y-4">
        {resetToast && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-700 flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{resetToast}</span>
          </div>
        )}
        <Button
          type="button"
          variant="danger"
          onClick={() => {
            setOrgPassword('');
            setResetError(null);
            setResetOpen(true);
          }}
        >
          <Trash2 className="h-4 w-4" />
          Reset All Entry Data
        </Button>
      </CardContent>
    </Card>
    )}

    {resetOpen && (
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
        <div
          className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs"
          onClick={() => !resetting && setResetOpen(false)}
        />
        <form
          onSubmit={handleConfirmReset}
          className="relative z-10 w-full max-w-md rounded-2xl border border-[#E7E2DA] bg-white p-6 shadow-2xl space-y-4"
        >
          <div className="flex items-center gap-2 text-red-700">
            <AlertTriangle className="h-5 w-5 shrink-0" />
            <h3 className="text-lg font-bold text-slate-900">
              Confirm Reset All Entry Data
            </h3>
          </div>
          <p className="text-xs text-slate-600">
            This will permanently delete every material issue and return entry across the organisation. This action cannot be undone.
          </p>
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-700">
              Organisation Password *
            </label>
            <Input
              type="password"
              required
              autoFocus
              placeholder="Enter organisation password to confirm"
              value={orgPassword}
              onChange={(e) => setOrgPassword(e.target.value)}
            />
          </div>
          {resetError && (
            <div className="rounded-xl border border-red-200 bg-red-50 p-2.5 text-xs text-red-700 flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{resetError}</span>
            </div>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              disabled={resetting}
              onClick={() => setResetOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" variant="danger" disabled={resetting}>
              {resetting ? 'Resetting...' : 'Confirm Reset'}
            </Button>
          </div>
        </form>
      </div>
    )}
    </div>
  );
}
