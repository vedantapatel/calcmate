import Decimal from 'decimal.js';
import { resolveUiAccessConfig } from './auth';
import { createClient, isServerSupabaseConfigured } from './server';
import type {
  AuditLog,
  Employee,
  IssueTransaction,
  IssueWithBalance,
  MaterialRoll,
  MaterialRollWithBalance,
  PipeCalibrationRevision,
  PipeSpecification,
  PipeWithActiveCalibration,
  ReturnTransaction,
  Site,
  UserProfile,
} from './types';

export async function getPipesWithActiveCalibration(): Promise<
  PipeWithActiveCalibration[]
> {
  if (!isServerSupabaseConfigured()) return [];
  const supabase = await createClient();

  const [
    { data: pipes },
    { data: revisions },
    { data: rolls },
    { data: issues },
    { data: returns },
    { data: settingsRow },
  ] = await Promise.all([
    supabase
      .from('pipe_specifications')
      .select('*')
      .order('pipe_code', { ascending: true })
      .returns<PipeSpecification[]>(),
    supabase
      .from('pipe_calibration_revisions')
      .select('*')
      .eq('is_active', true)
      .returns<PipeCalibrationRevision[]>(),
    supabase
      .from('material_rolls')
      .select('*')
      .order('created_at', { ascending: true })
      .returns<MaterialRoll[]>(),
    supabase
      .from('issue_transactions')
      .select('id, pipe_specification_id, roll_id, net_weight_g, calculated_length_ft')
      .eq('status', 'posted'),
    supabase
      .from('return_transactions')
      .select('issue_transaction_id, returned_weight_g, returned_length_ft')
      .eq('status', 'posted'),
    supabase
      .from('app_settings')
      .select('restock_returns_to_roll, ui_access_config')
      .limit(1)
      .maybeSingle<{
        restock_returns_to_roll?: boolean;
        ui_access_config?: Record<string, unknown> | null;
      }>(),
  ]);

  const restockReturnsToRoll = settingsRow?.restock_returns_to_roll ?? true;
  const clampStockAtZero =
    resolveUiAccessConfig(settingsRow?.ui_access_config).calculationRules
      .clampStockAtZero;

  const revMap = new Map<string, PipeCalibrationRevision>();
  (revisions || []).forEach((rev) => {
    revMap.set(rev.pipe_specification_id, rev);
  });

  const issueInfo = new Map<string, { pipeId: string; rollId: string | null }>();
  const usedByPipe = new Map<string, { w: Decimal; l: Decimal }>();
  const usedByRoll = new Map<string, { w: Decimal; l: Decimal }>();

  for (const iss of issues || []) {
    const rollId = (iss as { roll_id?: string | null }).roll_id || null;
    issueInfo.set(iss.id, { pipeId: iss.pipe_specification_id, rollId });

    const cur = usedByPipe.get(iss.pipe_specification_id) || {
      w: new Decimal(0),
      l: new Decimal(0),
    };
    usedByPipe.set(iss.pipe_specification_id, {
      w: cur.w.plus(iss.net_weight_g),
      l: cur.l.plus(iss.calculated_length_ft),
    });

    if (rollId) {
      const rCur = usedByRoll.get(rollId) || {
        w: new Decimal(0),
        l: new Decimal(0),
      };
      usedByRoll.set(rollId, {
        w: rCur.w.plus(iss.net_weight_g),
        l: rCur.l.plus(iss.calculated_length_ft),
      });
    }
  }

  if (restockReturnsToRoll) {
    for (const ret of returns || []) {
      const info = issueInfo.get(ret.issue_transaction_id);
      if (!info) continue;

      const cur = usedByPipe.get(info.pipeId);
      if (cur) {
        usedByPipe.set(info.pipeId, {
          w: Decimal.max(0, cur.w.minus(ret.returned_weight_g)),
          l: Decimal.max(0, cur.l.minus(ret.returned_length_ft)),
        });
      }

      if (info.rollId) {
        const rCur = usedByRoll.get(info.rollId);
        if (rCur) {
          usedByRoll.set(info.rollId, {
            w: Decimal.max(0, rCur.w.minus(ret.returned_weight_g)),
            l: Decimal.max(0, rCur.l.minus(ret.returned_length_ft)),
          });
        }
      }
    }
  }

  const rollsByPipe = new Map<string, MaterialRollWithBalance[]>();
  for (const roll of rolls || []) {
    const used = usedByRoll.get(roll.id) || {
      w: new Decimal(0),
      l: new Decimal(0),
    };
    const rawRemW =
      roll.initial_weight_g !== null && roll.initial_weight_g !== undefined
        ? new Decimal(roll.initial_weight_g).minus(used.w)
        : null;
    const rawRemL =
      roll.initial_length_ft !== null && roll.initial_length_ft !== undefined
        ? new Decimal(roll.initial_length_ft).minus(used.l)
        : null;

    const remW =
      rawRemW !== null
        ? (clampStockAtZero ? Decimal.max(0, rawRemW) : rawRemW).toFixed(4)
        : null;
    const remL =
      rawRemL !== null
        ? (clampStockAtZero ? Decimal.max(0, rawRemL) : rawRemL).toFixed(4)
        : null;

    const list = rollsByPipe.get(roll.pipe_specification_id) || [];
    list.push({
      ...roll,
      used_weight_g: used.w.toFixed(4),
      used_length_ft: used.l.toFixed(4),
      remaining_weight_g: remW,
      remaining_length_ft: remL,
    });
    rollsByPipe.set(roll.pipe_specification_id, list);
  }

  return (pipes || []).map((pipe) => {
    const pipeRolls = rollsByPipe.get(pipe.id) || [];
    const activeRolls = pipeRolls.filter((r) => r.status !== 'inactive');
    const used = usedByPipe.get(pipe.id) || {
      w: new Decimal(0),
      l: new Decimal(0),
    };

    let remW: string | null = null;
    let remL: string | null = null;

    if (activeRolls.length > 0) {
      let rollRemW = new Decimal(0);
      let rollRemL = new Decimal(0);
      let hasRollW = false;
      let hasRollL = false;
      for (const r of activeRolls) {
        if (r.remaining_weight_g !== null && r.remaining_weight_g !== undefined) {
          rollRemW = rollRemW.plus(r.remaining_weight_g);
          hasRollW = true;
        }
        if (r.remaining_length_ft !== null && r.remaining_length_ft !== undefined) {
          rollRemL = rollRemL.plus(r.remaining_length_ft);
          hasRollL = true;
        }
      }
      remW = hasRollW ? rollRemW.toFixed(4) : null;
      remL = hasRollL ? rollRemL.toFixed(4) : null;
    } else {
      const rawPipeRemW =
        pipe.initial_weight_g !== null && pipe.initial_weight_g !== undefined
          ? new Decimal(pipe.initial_weight_g).minus(used.w)
          : null;
      const rawPipeRemL =
        pipe.initial_length_ft !== null && pipe.initial_length_ft !== undefined
          ? new Decimal(pipe.initial_length_ft).minus(used.l)
          : null;
      remW =
        rawPipeRemW !== null
          ? (clampStockAtZero ? Decimal.max(0, rawPipeRemW) : rawPipeRemW).toFixed(4)
          : null;
      remL =
        rawPipeRemL !== null
          ? (clampStockAtZero ? Decimal.max(0, rawPipeRemL) : rawPipeRemL).toFixed(4)
          : null;
    }

    return {
      ...pipe,
      active_calibration: revMap.get(pipe.id) || null,
      rolls: pipeRolls,
      used_weight_g: used.w.toFixed(4),
      used_length_ft: used.l.toFixed(4),
      remaining_weight_g: remW,
      remaining_length_ft: remL,
    };
  });
}

export async function getAllSites(): Promise<Site[]> {
  if (!isServerSupabaseConfigured()) return [];
  const supabase = await createClient();
  const { data } = await supabase
    .from('sites')
    .select('*')
    .order('site_name', { ascending: true })
    .returns<Site[]>();
  return data || [];
}

export async function getAllEmployees(): Promise<Employee[]> {
  if (!isServerSupabaseConfigured()) return [];
  const supabase = await createClient();
  const { data } = await supabase
    .from('employees')
    .select('*')
    .order('full_name', { ascending: true })
    .returns<Employee[]>();
  return data || [];
}

export function computeIssuesWithBalances(
  issues: IssueTransaction[],
  returns: ReturnTransaction[]
): IssueWithBalance[] {
  const postedIssues = issues.filter((i) => i.status === 'posted');
  if (postedIssues.length === 0) return [];

  const returnSums = new Map<string, { weightG: Decimal; lengthFt: Decimal }>();
  for (const r of returns) {
    if (r.status !== 'posted') continue;
    const prev = returnSums.get(r.issue_transaction_id) || {
      weightG: new Decimal(0),
      lengthFt: new Decimal(0),
    };
    returnSums.set(r.issue_transaction_id, {
      weightG: prev.weightG.plus(r.returned_weight_g),
      lengthFt: prev.lengthFt.plus(r.returned_length_ft),
    });
  }

  return postedIssues.map((issue) => {
    const sums = returnSums.get(issue.id) || {
      weightG: new Decimal(0),
      lengthFt: new Decimal(0),
    };
    const remWeight = Decimal.max(
      new Decimal(0),
      new Decimal(issue.net_weight_g).minus(sums.weightG)
    );
    const remLen = Decimal.max(
      new Decimal(0),
      new Decimal(issue.calculated_length_ft).minus(sums.lengthFt)
    );
    return {
      ...issue,
      returned_weight_g: sums.weightG.toFixed(4),
      returned_length_ft: sums.lengthFt.toFixed(4),
      remaining_weight_g: remWeight.toFixed(4),
      remaining_length_ft: remLen.toFixed(4),
    };
  });
}

export async function getIssuesWithBalances(
  employeeId?: string
): Promise<IssueWithBalance[]> {
  if (!isServerSupabaseConfigured()) return [];
  const supabase = await createClient();

  let issueQuery = supabase
    .from('issue_transactions')
    .select('*')
    .eq('status', 'posted')
    .order('created_at', { ascending: false });

  if (employeeId) {
    issueQuery = issueQuery.eq('employee_id', employeeId);
  }

  const { data: issues } = await issueQuery.returns<IssueTransaction[]>();
  if (!issues || issues.length === 0) return [];

  const issueIds = issues.map((i) => i.id);
  const { data: returns } = await supabase
    .from('return_transactions')
    .select('*')
    .in('issue_transaction_id', issueIds)
    .eq('status', 'posted')
    .returns<ReturnTransaction[]>();

  return computeIssuesWithBalances(issues, returns || []);
}

export async function getDashboardStats() {
  if (!isServerSupabaseConfigured()) {
    return {
      activeEmployees: 0,
      issueCount: 0,
      totalIssuedWeightG: '0',
      totalIssuedLengthFt: '0',
      totalReturnedWeightG: '0',
      totalReturnedLengthFt: '0',
      netWeightG: '0',
      netLengthFt: '0',
      postedIssues: [] as Array<{
        id: string;
        pipe_specification_id: string;
        net_weight_g: string;
        calculated_length_ft: string;
      }>,
      postedReturns: [] as Array<{
        issue_transaction_id: string;
        returned_weight_g: string;
        returned_length_ft: string;
      }>,
      recentIssues: [] as IssueTransaction[],
      pendingIssues: [] as IssueTransaction[],
    };
  }

  const supabase = await createClient();
  const [
    { count: activeEmployees },
    { data: issues },
    { data: returns },
    { data: recentIssues },
    { data: candidatePendingIssues },
  ] = await Promise.all([
    supabase
      .from('employees')
      .select('*', { count: 'exact', head: true })
      .eq('status', 'active'),
    supabase
      .from('issue_transactions')
      .select('id, pipe_specification_id, net_weight_g, calculated_length_ft')
      .eq('status', 'posted'),
    supabase
      .from('return_transactions')
      .select('issue_transaction_id, returned_weight_g, returned_length_ft')
      .eq('status', 'posted'),
    supabase
      .from('issue_transactions')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(6)
      .returns<IssueTransaction[]>(),
    supabase
      .from('issue_transactions')
      .select('*')
      .eq('status', 'posted')
      .or('is_completed.is.null,is_completed.eq.false')
      .order('created_at', { ascending: false })
      .limit(100)
      .returns<IssueTransaction[]>(),
  ]);

  const returnedIssueIdSet = new Set(
    (returns || []).map((r) => r.issue_transaction_id)
  );
  const pendingIssues = (candidatePendingIssues || []).filter(
    (iss) =>
      iss.is_completed === false ||
      (iss.is_completed == null && !returnedIssueIdSet.has(iss.id))
  );

  let issW = new Decimal(0);
  let issL = new Decimal(0);
  for (const i of issues || []) {
    issW = issW.plus(i.net_weight_g);
    issL = issL.plus(i.calculated_length_ft);
  }

  let retW = new Decimal(0);
  let retL = new Decimal(0);
  for (const r of returns || []) {
    retW = retW.plus(r.returned_weight_g);
    retL = retL.plus(r.returned_length_ft);
  }

  return {
    activeEmployees: activeEmployees || 0,
    issueCount: (issues || []).length,
    totalIssuedWeightG: issW.toFixed(4),
    totalIssuedLengthFt: issL.toFixed(4),
    totalReturnedWeightG: retW.toFixed(4),
    totalReturnedLengthFt: retL.toFixed(4),
    netWeightG: Decimal.max(0, issW.minus(retW)).toFixed(4),
    netLengthFt: Decimal.max(0, issL.minus(retL)).toFixed(4),
    postedIssues: (issues || []) as Array<{
      id: string;
      pipe_specification_id: string;
      net_weight_g: string;
      calculated_length_ft: string;
    }>,
    postedReturns: (returns || []) as Array<{
      issue_transaction_id: string;
      returned_weight_g: string;
      returned_length_ft: string;
    }>,
    recentIssues: recentIssues || [],
    pendingIssues,
  };
}

export async function getAllUserProfiles(
  organizationId?: string | null
): Promise<UserProfile[]> {
  if (!isServerSupabaseConfigured() || !organizationId) return [];
  const supabase = await createClient();
  const { data } = await supabase
    .from('user_profiles')
    .select('*')
    .eq('organization_id', organizationId)
    .order('created_at', { ascending: true })
    .returns<UserProfile[]>();
  return data || [];
}

export async function getRecentAuditLogs(limit = 50): Promise<AuditLog[]> {
  if (!isServerSupabaseConfigured()) return [];
  const supabase = await createClient();
  const { data } = await supabase
    .from('audit_logs')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(limit)
    .returns<AuditLog[]>();
  return data || [];
}
