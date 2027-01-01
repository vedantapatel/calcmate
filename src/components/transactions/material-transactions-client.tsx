'use client';

import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { ArrowLeftRight, ArrowUpRight, History, RotateCcw } from 'lucide-react';
import type {
  Employee,
  IssueTransaction,
  IssueWithBalance,
  PipeWithActiveCalibration,
  ReturnTransaction,
  Site,
} from '@/lib/supabase/types';
import { Card, CardContent } from '@/components/ui/card';
import { Select } from '@/components/ui/input';
import { IssueClient } from '@/components/transactions/issue-client';
import { ReturnClient } from '@/components/transactions/return-client';
import { HistoryClient } from '@/components/transactions/history-client';

export type TransactionOperationType = '' | 'issue' | 'return' | 'history';

interface MaterialTransactionsClientProps {
  employees: Employee[];
  pipes: PipeWithActiveCalibration[];
  sites: Site[];
  openIssues: IssueWithBalance[];
  issues: IssueTransaction[];
  returns: ReturnTransaction[];
  materialTypes: Record<string, string | null>;
  returnToleranceG: string;
  timezone: string;
  precision: number;
  requireRollSelection?: boolean;
  canTransact: boolean;
  canIssueMaterial?: boolean;
  canReturnMaterial?: boolean;
  canEditIssueEntry?: boolean;
  canEditReturnEntry?: boolean;
  canDeleteIssueEntry?: boolean;
  canToggleIssueCompletion?: boolean;
  isAdmin: boolean;
  initialType?: TransactionOperationType;
  initialIssueParams?: {
    pipeId?: string;
    method?: string;
    unit?: string;
    gross?: string;
    tare?: string;
    before?: string;
    after?: string;
  };
}

export function MaterialTransactionsClient({
  employees,
  pipes,
  sites,
  openIssues,
  issues,
  returns,
  materialTypes,
  returnToleranceG,
  timezone,
  precision,
  requireRollSelection = false,
  canTransact,
  canIssueMaterial,
  canReturnMaterial,
  canEditIssueEntry,
  canEditReturnEntry,
  canDeleteIssueEntry,
  canToggleIssueCompletion,
  isAdmin,
  initialType = '',
  initialIssueParams,
}: MaterialTransactionsClientProps) {
  const allowIssue = canIssueMaterial ?? canTransact;
  const allowReturn = canReturnMaterial ?? canTransact;
  const [operationType, setOperationType] = useState<TransactionOperationType>(
    !allowIssue && !allowReturn ? 'history' : initialType
  );

  return (
    <div className="space-y-6">
      <Card>
        <CardContent className="p-6">
          <div className="grid sm:grid-cols-12 gap-4 items-end">
            <div className="sm:col-span-6 lg:col-span-5 space-y-1.5">
              <label
                htmlFor="transaction-type-select"
                className="text-xs font-semibold uppercase tracking-wider text-slate-600 flex items-center gap-1.5"
              >
                <ArrowLeftRight className="h-3.5 w-3.5 text-[#B85D32]" />
                Select Material Operation
              </label>
              <Select
                id="transaction-type-select"
                value={operationType}
                onChange={(e) =>
                  setOperationType(e.target.value as TransactionOperationType)
                }
                className="font-semibold"
              >
                {(allowIssue || allowReturn) && (
                  <>
                    <option value="">-- Select Issued, Return, or History --</option>
                    {allowIssue && <option value="issue">Material Issued</option>}
                    {allowReturn && <option value="return">Material Return</option>}
                  </>
                )}
                <option value="history">History</option>
              </Select>
            </div>

            <div className="sm:col-span-6 lg:col-span-7 text-xs text-slate-500 pb-2">
              {operationType === 'issue' && (
                <span className="inline-flex items-center gap-1.5 text-slate-700 font-medium">
                  <ArrowUpRight className="h-4 w-4 text-[#B85D32]" />
                  Showing <strong className="text-slate-900">Material Issued</strong> details form
                </span>
              )}
              {operationType === 'return' && (
                <span className="inline-flex items-center gap-1.5 text-slate-700 font-medium">
                  <RotateCcw className="h-4 w-4 text-[#B85D32]" />
                  Showing <strong className="text-slate-900">Material Return</strong> details form
                </span>
              )}
              {operationType === 'history' && (
                <span className="inline-flex items-center gap-1.5 text-slate-700 font-medium">
                  <History className="h-4 w-4 text-[#B85D32]" />
                  Showing <strong className="text-slate-900">Material Issue &amp; Return History</strong>
                </span>
              )}
              {operationType === '' && (
                <span>
                  Choose an option from the dropdown to open its detail box.
                </span>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      <AnimatePresence mode="wait">
        {operationType === '' && (
          <motion.div
            key="empty"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.18 }}
          >
            <Card className="border-dashed border-[#D9C7B8] bg-white/70">
              <CardContent className="py-12 px-6 text-center space-y-2">
                <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-[#FDF3ED] text-[#B85D32] border border-[#F2D5C4]">
                  <ArrowLeftRight className="h-5 w-5" />
                </div>
                <p className="text-sm font-semibold text-slate-800">
                  No operation selected
                </p>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  Select <strong>Material Issued</strong>, <strong>Material Return</strong>, or <strong>History</strong> from the dropdown box above.
                </p>
              </CardContent>
            </Card>
          </motion.div>
        )}

        {operationType === 'issue' && allowIssue && (
          <motion.div
            key="issue"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.18 }}
          >
            <IssueClient
              employees={employees}
              pipes={pipes}
              sites={sites}
              timezone={timezone}
              precision={precision}
              requireRollSelection={requireRollSelection}
              initialParams={initialIssueParams}
            />
          </motion.div>
        )}

        {operationType === 'return' && allowReturn && (
          <motion.div
            key="return"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.18 }}
          >
            <ReturnClient
              employees={employees}
              openIssues={openIssues}
              returnToleranceG={returnToleranceG}
              timezone={timezone}
              precision={precision}
              onMakeIssue={() => setOperationType('issue')}
            />
          </motion.div>
        )}

        {operationType === 'history' && (
          <motion.div
            key="history"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.18 }}
          >
            <HistoryClient
              issues={issues}
              returns={returns}
              employees={employees}
              pipes={pipes}
              sites={sites}
              materialTypes={materialTypes}
              timezone={timezone}
              precision={precision}
              isAdmin={isAdmin}
              canTransact={canTransact}
              canIssueMaterial={allowIssue}
              canEditIssueEntry={canEditIssueEntry}
              canEditReturnEntry={canEditReturnEntry}
              canDeleteIssueEntry={canDeleteIssueEntry}
              canToggleIssueCompletion={canToggleIssueCompletion}
              onMakeIssue={allowIssue ? () => setOperationType('issue') : undefined}
            />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
