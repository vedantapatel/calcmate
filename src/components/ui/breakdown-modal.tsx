'use client';

import { X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  formatDateTimeInTz,
  formatLengthFt,
  formatWeightG,
} from '@/lib/utils/format';

export interface BreakdownItem {
  id: string;
  createdAt: string;
  txNumber: string;
  kind: 'issue' | 'return';
  employeeName: string;
  siteName: string;
  materialLabel: string;
  weightG: number;
  lengthFt: number;
  notes?: string;
}

interface BreakdownModalProps {
  open: boolean;
  title: string;
  subtitle?: string;
  items: BreakdownItem[];
  timezone?: string;
  precision: number;
  onClose: () => void;
}

export function BreakdownModal({
  open,
  title,
  subtitle,
  items,
  timezone = 'Asia/Kolkata',
  precision,
  onClose,
}: BreakdownModalProps) {
  if (!open) return null;

  const totalIssuedFt = items
    .filter((i) => i.kind === 'issue')
    .reduce((s, i) => s + i.lengthFt, 0);
  const totalIssuedG = items
    .filter((i) => i.kind === 'issue')
    .reduce((s, i) => s + i.weightG, 0);
  const totalReturnedFt = items
    .filter((i) => i.kind === 'return')
    .reduce((s, i) => s + i.lengthFt, 0);
  const totalReturnedG = items
    .filter((i) => i.kind === 'return')
    .reduce((s, i) => s + i.weightG, 0);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs"
        onClick={onClose}
      />
      <div className="relative z-10 flex max-h-[85vh] w-full max-w-4xl flex-col rounded-2xl border border-[#E7E2DA] bg-white shadow-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-[#E7E2DA] p-5">
          <div>
            <h2 className="text-lg font-bold text-slate-900">{title}</h2>
            {subtitle && (
              <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>
            )}
            <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs font-mono">
              <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-slate-700">
                Entries: <strong>{items.length}</strong>
              </span>
              {totalIssuedG > 0 && (
                <span className="rounded-lg bg-[#FDF3ED] border border-[#F2D5C4] px-2.5 py-1 text-[#9F4D27]">
                  Issued: <strong>{formatLengthFt(totalIssuedFt, precision)}</strong> /{' '}
                  <strong>{formatWeightG(totalIssuedG)}</strong>
                </span>
              )}
              {totalReturnedG > 0 && (
                <span className="rounded-lg bg-emerald-50 border border-emerald-200 px-2.5 py-1 text-emerald-800">
                  Returned: <strong>{formatLengthFt(totalReturnedFt, precision)}</strong> /{' '}
                  <strong>{formatWeightG(totalReturnedG)}</strong>
                </span>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-[#F3EFE9] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          {items.length === 0 ? (
            <p className="py-10 text-center text-sm text-slate-500">
              No underlying entries for this total.
            </p>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-[#E7E2DA]">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#E7E2DA] bg-[#FAF8F5] text-slate-500 uppercase">
                  <tr>
                    <th className="px-3.5 py-2.5 font-semibold">Date/Time</th>
                    <th className="px-3.5 py-2.5 font-semibold">Type</th>
                    <th className="px-3.5 py-2.5 font-semibold">Employee</th>
                    <th className="px-3.5 py-2.5 font-semibold">Site</th>
                    <th className="px-3.5 py-2.5 font-semibold">Material</th>
                    <th className="px-3.5 py-2.5 font-semibold text-right">Length</th>
                    <th className="px-3.5 py-2.5 font-semibold text-right">Weight</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E7E2DA]">
                  {items.map((item) => (
                    <tr key={`${item.kind}-${item.id}`} className="hover:bg-[#FAF8F5]/60">
                      <td className="px-3.5 py-2.5 whitespace-nowrap text-slate-500">
                        {formatDateTimeInTz(item.createdAt, timezone)}
                      </td>
                      <td className="px-3.5 py-2.5 whitespace-nowrap">
                        <Badge variant={item.kind === 'issue' ? 'copper' : 'success'}>
                          {item.kind === 'issue' ? 'ISSUE' : 'RETURN'}
                        </Badge>
                      </td>
                      <td className="px-3.5 py-2.5 font-medium text-slate-900">
                        {item.employeeName}
                      </td>
                      <td className="px-3.5 py-2.5 text-slate-700">
                        {item.siteName || '—'}
                      </td>
                      <td className="px-3.5 py-2.5 text-slate-700">
                        {item.materialLabel}
                      </td>
                      <td className="px-3.5 py-2.5 text-right font-mono font-semibold text-slate-900 whitespace-nowrap">
                        {item.kind === 'return' ? '+' : ''}
                        {formatLengthFt(item.lengthFt, precision)}
                      </td>
                      <td className="px-3.5 py-2.5 text-right font-mono text-slate-600 whitespace-nowrap">
                        {formatWeightG(item.weightG)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="flex justify-end border-t border-[#E7E2DA] px-5 py-3">
          <Button type="button" variant="secondary" size="sm" onClick={onClose}>
            Close
          </Button>
        </div>
      </div>
    </div>
  );
}
