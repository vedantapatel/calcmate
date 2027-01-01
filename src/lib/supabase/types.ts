export type UserRole = 'admin' | 'operator' | 'viewer' | 'employee';
export type RecordStatus = 'active' | 'inactive';
export type MeasurementMethod = 'direct' | 'before_after';
export type WeightUnit = 'g' | 'kg';
export type CalibrationMethod = 'manual' | 'sample';
export type TransactionStatus = 'posted' | 'reversed';

export type EmployeeHistoryViewMode = 'both' | 'site_wise' | 'material_wise';

export type AdminAccentTheme = 'copper' | 'blue' | 'emerald' | 'slate' | 'violet';

export type CalibrationChangeImpact = 'future_only' | 'recalculate_open_issues';
export type ReturnExceedsBehavior = 'block_over_tolerance' | 'allow_excess';
export type DeleteIssueReturnsPolicy = 'cascade_delete' | 'block_if_returns';
export type ReverseIssueReturnsPolicy = 'block_if_returns' | 'cascade_reverse_returns';
export type DeleteSitePolicy = 'cascade_delete_entries' | 'unlink_site_name' | 'block_if_entries';
export type DeleteEmployeePolicy =
  | 'choose_each_time'
  | 'always_anonymize'
  | 'always_delete_entries'
  | 'block_if_entries';
export type DeleteRollPolicy = 'unlink_keep_entries' | 'block_if_used';
export type DeletePipePolicy = 'block_if_used' | 'deactivate_instead';

export interface UiAccessConfig {
  adminUi: {
    accentColor: AdminAccentTheme;
    compactSidebar: boolean;
    customTagline: string;
  };
  adminAccess: {
    // Admin Portal Visibility
    showDashboard: boolean;
    showSites: boolean;
    showTransactions: boolean;
    showEmployees: boolean;
    showUsersTab: boolean;
    showPipes: boolean;
    showReports: boolean;
    showAuditLogs: boolean;
    allowResetAllData: boolean;
    // Admin Action Locks
    canIssueMaterial: boolean;
    canReturnMaterial: boolean;
    canEditIssueEntry: boolean;
    canEditReturnEntry: boolean;
    canDeleteIssueEntry: boolean;
    canReverseTransaction: boolean;
    canToggleIssueCompletion: boolean;
    canReviewReturnRequests: boolean;
    canAddSite: boolean;
    canToggleSiteStatus: boolean;
    canDeleteSite: boolean;
    canAddEmployee: boolean;
    canEditEmployee: boolean;
    canToggleEmployeeStatus: boolean;
    canDeleteEmployee: boolean;
    canAddPipe: boolean;
    canEditPipe: boolean;
    canTogglePipeStatus: boolean;
    canDeletePipe: boolean;
    canManageCalibrations: boolean;
    canAddRoll: boolean;
    canEditRoll: boolean;
    canToggleRollStatus: boolean;
    canDeleteRoll: boolean;
    canExportReports: boolean;
  };
  calculationRules: {
    calibrationChangeImpact: CalibrationChangeImpact;
    allowNegativeRollStock: boolean;
    clampStockAtZero: boolean;
    returnExceedsBehavior: ReturnExceedsBehavior;
    deleteIssueWithReturnsPolicy: DeleteIssueReturnsPolicy;
    reverseIssueWithReturnsPolicy: ReverseIssueReturnsPolicy;
    deleteSitePolicy: DeleteSitePolicy;
    deleteEmployeePolicy: DeleteEmployeePolicy;
    deleteRollPolicy: DeleteRollPolicy;
    deletePipePolicy: DeletePipePolicy;
  };
  dashboard: {
    showQuickActions: boolean;
    showCalculator: boolean;
    showKpis: boolean;
    showRecentTransactions: boolean;
  };
  employeeAccess: {
    showDashboard: boolean;
    showCalculator: boolean;
    showMyHistory: boolean;
    showSites: boolean;
    showReports: boolean;
    allowReturnRequest: boolean;
    showHistorySummaryCards: boolean;
    showHistoryFilters: boolean;
    canExportHistory: boolean;
    canAddSite: boolean;
    showSiteReturnRequests: boolean;
  };
  operatorAccess: {
    // Page & Navigation Visibility
    showDashboard: boolean;
    showSites: boolean;
    showTransactions: boolean;
    showEmployees: boolean;
    showReports: boolean;
    canManagePipes: boolean;
    showAuditLogs: boolean;
    // Issue & Return Entries
    canIssueMaterial: boolean;
    canReturnMaterial: boolean;
    canEditIssueEntry: boolean;
    canEditReturnEntry: boolean;
    canDeleteIssueEntry: boolean;
    canReverseTransaction: boolean;
    canToggleIssueCompletion: boolean;
    canReviewReturnRequests: boolean;
    // Sites Management
    canAddSite: boolean;
    canToggleSiteStatus: boolean;
    canDeleteSite: boolean;
    // Employees Management
    canAddEmployee: boolean;
    canEditEmployee: boolean;
    canToggleEmployeeStatus: boolean;
    canDeleteEmployee: boolean;
    // Materials, Calibrations & Rolls
    canAddPipe: boolean;
    canEditPipe: boolean;
    canTogglePipeStatus: boolean;
    canDeletePipe: boolean;
    canManageCalibrations: boolean;
    canAddRoll: boolean;
    canEditRoll: boolean;
    canToggleRollStatus: boolean;
    canDeleteRoll: boolean;
    // Reports
    canExportReports: boolean;
  };
}

export type OperatorPermission = keyof UiAccessConfig['operatorAccess'];
export type EmployeePermission = keyof UiAccessConfig['employeeAccess'];

export interface AppSettings {
  id: number;
  business_name: string;
  timezone: string;
  scale_resolution_g: string;
  return_tolerance_g: string;
  display_precision_ft: number;
  restock_returns_to_roll?: boolean;
  require_roll_selection?: boolean;
  employee_history_max_days?: number;
  employee_history_view_mode?: EmployeeHistoryViewMode;
  ui_access_config?: Partial<UiAccessConfig> | null;
  updated_by: string | null;
  updated_at: string;
}

export interface UserProfile {
  id: string;
  email: string;
  display_name: string;
  role: UserRole;
  status: RecordStatus;
  organization_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface Organization {
  id: string;
  org_code: string;
  org_name: string;
  created_by: string | null;
  created_at: string;
}

export interface Employee {
  id: string;
  employee_code: string;
  full_name: string;
  phone: string | null;
  joining_date: string | null;
  status: RecordStatus;
  notes: string | null;
  user_id?: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface PipeSpecification {
  id: string;
  pipe_code: string;
  pipe_name: string;
  package_name: string | null;
  initial_weight_g: string | null;
  initial_length_ft: string | null;
  outside_diameter_mm: string | null;
  wall_thickness_mm: string | null;
  material_type: string | null;
  material_grade: string | null;
  status: RecordStatus;
  notes: string | null;
  assigned_at?: string;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface PipeCalibrationRevision {
  id: string;
  pipe_specification_id: string;
  revision_number: number;
  grams_per_foot: string;
  sample_weight_g: string | null;
  sample_length_ft: string | null;
  calibration_method: CalibrationMethod;
  calibration_date: string;
  is_active: boolean;
  notes: string | null;
  created_by: string | null;
  created_at: string;
}

export interface MaterialRoll {
  id: string;
  pipe_specification_id: string;
  roll_name: string;
  initial_weight_g: string | null;
  initial_length_ft: string | null;
  status?: RecordStatus;
  assigned_at?: string;
  created_by: string | null;
  created_at: string;
}

export interface MaterialRollWithBalance extends MaterialRoll {
  used_weight_g: string;
  used_length_ft: string;
  remaining_weight_g: string | null;
  remaining_length_ft: string | null;
}

export interface PipeWithActiveCalibration extends PipeSpecification {
  active_calibration: PipeCalibrationRevision | null;
  rolls?: MaterialRollWithBalance[];
  used_weight_g?: string;
  used_length_ft?: string;
  remaining_weight_g?: string | null;
  remaining_length_ft?: string | null;
}

export interface Site {
  id: string;
  site_name: string;
  location: string | null;
  notes: string | null;
  status: RecordStatus;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface IssueTransaction {
  id: string;
  transaction_number: string;
  employee_id: string | null;
  employee_name_snapshot: string;
  pipe_specification_id: string;
  pipe_code_snapshot: string;
  pipe_name_snapshot: string;
  calibration_revision_id: string;
  grams_per_foot_snapshot: string;
  measurement_method: MeasurementMethod;
  original_input_unit: WeightUnit;
  gross_weight_g: string | null;
  tare_weight_g: string | null;
  before_weight_g: string | null;
  after_weight_g: string | null;
  net_weight_g: string;
  calculated_length_ft: string;
  roll_id?: string | null;
  roll_name_snapshot?: string | null;
  site_name: string | null;
  job_reference: string | null;
  notes: string | null;
  status: TransactionStatus;
  is_completed?: boolean | null;
  reversal_reason: string | null;
  reversed_by: string | null;
  reversed_at: string | null;
  created_by: string | null;
  created_by_name_snapshot?: string | null;
  created_at: string;
  idempotency_key: string | null;
}

export interface ReturnTransaction {
  id: string;
  transaction_number: string;
  issue_transaction_id: string;
  employee_id: string | null;
  original_input_unit: WeightUnit;
  returned_weight_g: string;
  returned_length_ft: string;
  grams_per_foot_snapshot: string;
  notes: string | null;
  status: TransactionStatus;
  is_completed?: boolean | null;
  reversal_reason: string | null;
  reversed_by: string | null;
  reversed_at: string | null;
  created_by: string | null;
  created_by_name_snapshot?: string | null;
  created_at: string;
  idempotency_key: string | null;
}

export interface AuditLog {
  id: string;
  actor_user_id: string | null;
  actor_name: string | null;
  action: string;
  entity_type: string;
  entity_id: string;
  before_values: Record<string, unknown> | null;
  after_values: Record<string, unknown> | null;
  reason: string | null;
  created_at: string;
}

export interface IssueWithBalance extends IssueTransaction {
  returned_weight_g: string;
  returned_length_ft: string;
  remaining_weight_g: string;
  remaining_length_ft: string;
}

export type EmployeeReturnRequestStatus = 'pending' | 'verified' | 'rejected';

export interface EmployeeReturnRequest {
  id: string;
  organization_id: string | null;
  employee_id: string | null;
  issue_transaction_id: string;
  site_name: string;
  pipe_specification_id: string;
  pipe_code_snapshot: string;
  pipe_name_snapshot: string;
  grams_per_foot_snapshot: string;
  original_input_unit: WeightUnit;
  requested_weight_g: string;
  requested_length_ft: string;
  notes: string | null;
  status: EmployeeReturnRequestStatus;
  rejection_reason: string | null;
  return_transaction_id: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  created_by: string | null;
  created_at: string;
  employee_name?: string;
}
