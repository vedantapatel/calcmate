'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Save, CheckCircle2, AlertCircle, Trash2, AlertTriangle } from 'lucide-react';
import { resetAllEntryDataAction, updateAppSettingsAction } from '@/lib/actions/admin';
import type {
  AdminAccentTheme,
  AppSettings,
  EmployeeHistoryViewMode,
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
    showCalculator: true,
    showMyHistory: true,
    allowReturnRequest: true,
    showSites: false,
  },
  operatorAccess: {
    showDashboard: true,
    showSites: true,
    showTransactions: true,
    showEmployees: true,
    showReports: true,
    canManagePipes: false,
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
            <div className="rounded-xl border border-[#E7E2DA] bg-[#FAF8F5] p-4 space-y-2.5">
              <p className="text-xs font-bold uppercase tracking-wider text-slate-600">
                3. Employee User Visibility &amp; Access
              </p>
              <div className="grid sm:grid-cols-2 gap-2.5 text-xs font-medium text-slate-700">
                {(
                  [
                    ['showCalculator', 'Allow Calculator Page (/calculator)'],
                    ['showMyHistory', 'Allow My History Page (/my-history)'],
                    ['allowReturnRequest', 'Allow Return Material Requests in My History'],
                    ['showSites', 'Allow Site Data View (/sites)'],
                  ] as const
                ).map(([key, label]) => (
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

            {/* Operator Access */}
            <div className="rounded-xl border border-[#E7E2DA] bg-[#FAF8F5] p-4 space-y-2.5">
              <p className="text-xs font-bold uppercase tracking-wider text-slate-600">
                4. Operator Visibility &amp; Access
              </p>
              <div className="grid sm:grid-cols-2 gap-2.5 text-xs font-medium text-slate-700">
                {(
                  [
                    ['showDashboard', 'Show Dashboard (/)'],
                    ['showSites', 'Show Site Data (/sites)'],
                    ['showTransactions', 'Show Material Issue & Return (/transactions)'],
                    ['showEmployees', 'Show Employees (/employees)'],
                    ['showReports', 'Show Reports (/reports)'],
                    ['canManagePipes', 'Allow Materials & Rolls Management (/pipes)'],
                  ] as const
                ).map(([key, label]) => (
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
