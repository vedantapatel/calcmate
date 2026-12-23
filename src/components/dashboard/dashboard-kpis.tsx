'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import Decimal from 'decimal.js';
import { Users, ArrowUpRight, RotateCcw, PackageCheck, Filter } from 'lucide-react';
import type { PipeWithActiveCalibration } from '@/lib/supabase/types';
import { Card, CardContent } from '@/components/ui/card';
import { Select } from '@/components/ui/input';
import { StaggerContainer, StaggerItem } from '@/components/ui/motion-primitives';
import { formatLengthFt, formatWeightG } from '@/lib/utils/format';

interface DashboardKpisProps {
  activeEmployees: number;
  pipes: PipeWithActiveCalibration[];
  postedIssues: Array<{
    id: string;
    pipe_specification_id: string;
    net_weight_g: string;
    calculated_length_ft: string;
  }>;
  postedReturns: Array<{
    issue_transaction_id: string;
    returned_weight_g: string;
    returned_length_ft: string;
  }>;
  precision: number;
}

export function DashboardKpis({
  activeEmployees,
  pipes,
  postedIssues,
  postedReturns,
  precision,
}: DashboardKpisProps) {
  const [selectedMaterialType, setSelectedMaterialType] = useState<string>('all');

  const pipeTypeMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of pipes) {
      map.set(p.id, (p.material_type || '').trim());
    }
    return map;
  }, [pipes]);

  const materialTypeOptions = useMemo(() => {
    const set = new Set<string>();
    for (const p of pipes) {
      const t = (p.material_type || '').trim();
      if (t) set.add(t);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [pipes]);

  const stats = useMemo(() => {
    const matchingIssueIds = new Set<string>();
    let issW = new Decimal(0);
    let issL = new Decimal(0);
    let issueCount = 0;

    for (const i of postedIssues) {
      const mType = pipeTypeMap.get(i.pipe_specification_id) || '';
      if (selectedMaterialType !== 'all' && mType !== selectedMaterialType) {
        continue;
      }
      matchingIssueIds.add(i.id);
      issW = issW.plus(i.net_weight_g);
      issL = issL.plus(i.calculated_length_ft);
      issueCount += 1;
    }

    let retW = new Decimal(0);
    let retL = new Decimal(0);
    for (const r of postedReturns) {
      if (selectedMaterialType !== 'all' && !matchingIssueIds.has(r.issue_transaction_id)) {
        continue;
      }
      retW = retW.plus(r.returned_weight_g);
      retL = retL.plus(r.returned_length_ft);
    }

    return {
      issueCount,
      totalIssuedWeightG: issW.toFixed(4),
      totalIssuedLengthFt: issL.toFixed(4),
      totalReturnedWeightG: retW.toFixed(4),
      totalReturnedLengthFt: retL.toFixed(4),
      netWeightG: Decimal.max(0, issW.minus(retW)).toFixed(4),
      netLengthFt: Decimal.max(0, issL.minus(retL)).toFixed(4),
    };
  }, [postedIssues, postedReturns, pipeTypeMap, selectedMaterialType]);

  const kpis = [
    {
      label: 'Active Employees',
      value: String(activeEmployees),
      secondaryValue: null as string | null,
      sub: 'Registered technicians',
      href: '/employees',
      icon: Users,
    },
    {
      label: 'Total Issued',
      value: formatLengthFt(stats.totalIssuedLengthFt, precision),
      secondaryValue: formatWeightG(stats.totalIssuedWeightG),
      sub: `${stats.issueCount} issues · View breakdown →`,
      href: '/reports',
      icon: ArrowUpRight,
    },
    {
      label: 'Total Returned',
      value: formatLengthFt(stats.totalReturnedLengthFt, precision),
      secondaryValue: formatWeightG(stats.totalReturnedWeightG),
      sub: 'Returned to store · View breakdown →',
      href: '/reports',
      icon: RotateCcw,
    },
    {
      label: 'Net Consumption',
      value: formatLengthFt(stats.netLengthFt, precision),
      secondaryValue: formatWeightG(stats.netWeightG),
      sub: 'Issued minus returned · View breakdown →',
      href: '/reports',
      icon: PackageCheck,
    },
  ];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
          <Filter className="h-3.5 w-3.5 text-[#B85D32]" />
          <span>Material Summary</span>
        </div>
        <div className="flex items-center gap-2">
          <label
            htmlFor="dashboard-material-type"
            className="text-xs font-semibold text-slate-600"
          >
            Material Type:
          </label>
          <Select
            id="dashboard-material-type"
            value={selectedMaterialType}
            onChange={(e) => setSelectedMaterialType(e.target.value)}
            className="h-9 w-52 text-xs font-semibold"
          >
            <option value="all">All Material Types</option>
            {materialTypeOptions.map((type) => (
              <option key={type} value={type}>
                {type}
              </option>
            ))}
          </Select>
        </div>
      </div>

      <StaggerContainer className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {kpis.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <StaggerItem key={kpi.label}>
              <Link href={kpi.href} className="block">
                <Card className="hover:border-[#B85D32]/60 transition-colors cursor-pointer">
                  <CardContent className="p-5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                        {kpi.label}
                      </span>
                      <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#FAF8F5] text-[#B85D32] border border-[#E7E2DA]">
                        <Icon className="h-4 w-4" />
                      </div>
                    </div>
                    <p className="mt-2.5 font-mono text-2xl font-bold text-slate-900 tabular-nums underline decoration-[#B85D32]/30 underline-offset-4">
                      {kpi.value}
                    </p>
                    {kpi.secondaryValue && (
                      <p className="mt-0.5 font-mono text-sm font-semibold text-slate-700 tabular-nums">
                        {kpi.secondaryValue}
                      </p>
                    )}
                    <p className="mt-1 text-xs text-slate-500">{kpi.sub}</p>
                  </CardContent>
                </Card>
              </Link>
            </StaggerItem>
          );
        })}
      </StaggerContainer>
    </div>
  );
}
