import { z } from 'zod';

export const employeeSchema = z.object({
  employee_code: z
    .string()
    .trim()
    .min(2, 'Employee code must be at least 2 characters')
    .max(32, 'Employee code is too long'),
  full_name: z
    .string()
    .trim()
    .min(2, 'Full name is required')
    .max(120, 'Full name is too long'),
  phone: z.string().trim().max(30).optional().or(z.literal('')),
  joining_date: z.string().trim().optional().or(z.literal('')),
  status: z.enum(['active', 'inactive']).default('active'),
  notes: z.string().trim().max(500).optional().or(z.literal('')),
  assigned_at: z.string().trim().optional().or(z.literal('')),
});

export const pipeSpecificationSchema = z.object({
  pipe_code: z
    .string()
    .trim()
    .min(2, 'Pipe code is required')
    .max(32, 'Pipe code is too long'),
  pipe_name: z
    .string()
    .trim()
    .min(2, 'Pipe name is required')
    .max(120, 'Pipe name is too long'),
  package_name: z.string().trim().max(120).optional().or(z.literal('')),
  initial_weight_g: z
    .string()
    .trim()
    .optional()
    .refine((v) => !v || (!Number.isNaN(Number(v)) && Number(v) >= 0), {
      message: 'Initial weight must be zero or positive',
    }),
  initial_length_ft: z
    .string()
    .trim()
    .optional()
    .refine((v) => !v || (!Number.isNaN(Number(v)) && Number(v) >= 0), {
      message: 'Initial length must be zero or positive',
    }),
  outside_diameter_mm: z
    .string()
    .trim()
    .optional()
    .refine((v) => !v || (!Number.isNaN(Number(v)) && Number(v) > 0), {
      message: 'Outside diameter must be a positive number',
    }),
  wall_thickness_mm: z
    .string()
    .trim()
    .optional()
    .refine((v) => !v || (!Number.isNaN(Number(v)) && Number(v) > 0), {
      message: 'Wall thickness must be a positive number',
    }),
  material_type: z.string().trim().max(80).optional().or(z.literal('')),
  material_grade: z.string().trim().max(60).optional().or(z.literal('')),
  status: z.enum(['active', 'inactive']).default('active'),
  notes: z.string().trim().max(500).optional().or(z.literal('')),
  assigned_at: z.string().trim().optional().or(z.literal('')),
});

export const calibrationSchema = z
  .object({
    pipe_specification_id: z.string().uuid('Invalid pipe specification'),
    calibration_method: z.enum(['manual', 'sample']),
    grams_per_foot: z.string().trim().optional(),
    sample_weight_g: z.string().trim().optional(),
    sample_length_ft: z.string().trim().optional(),
    notes: z.string().trim().max(500).optional().or(z.literal('')),
    activate: z.boolean().default(true),
  })
  .superRefine((data, ctx) => {
    if (data.calibration_method === 'manual') {
      const val = Number(data.grams_per_foot);
      if (!data.grams_per_foot || Number.isNaN(val) || val <= 0) {
        ctx.addIssue({
          code: 'custom',
          path: ['grams_per_foot'],
          message: 'Grams per foot must be positive',
        });
      }
    } else {
      const sw = Number(data.sample_weight_g);
      const sl = Number(data.sample_length_ft);
      if (!data.sample_weight_g || Number.isNaN(sw) || sw <= 0) {
        ctx.addIssue({
          code: 'custom',
          path: ['sample_weight_g'],
          message: 'Sample weight (g) must be positive',
        });
      }
      if (!data.sample_length_ft || Number.isNaN(sl) || sl <= 0) {
        ctx.addIssue({
          code: 'custom',
          path: ['sample_length_ft'],
          message: 'Known sample length (ft) must be positive',
        });
      }
    }
  });

export const materialRollSchema = z
  .object({
    pipe_specification_id: z.string().uuid('Invalid material specification'),
    roll_name: z
      .string()
      .trim()
      .min(1, 'Roll name is required')
      .max(120, 'Roll name is too long'),
    initial_weight_g: z
      .string()
      .trim()
      .optional()
      .refine((v) => !v || (!Number.isNaN(Number(v)) && Number(v) > 0), {
        message: 'Initial weight must be positive',
      }),
    initial_length_ft: z
      .string()
      .trim()
      .optional()
      .refine((v) => !v || (!Number.isNaN(Number(v)) && Number(v) > 0), {
        message: 'Initial length must be positive',
      }),
    assigned_at: z.string().trim().optional().or(z.literal('')),
  })
  .refine((d) => Boolean(d.initial_weight_g || d.initial_length_ft), {
    message: 'Enter either initial weight or initial length (ft)',
  });

export const siteSchema = z.object({
  site_name: z
    .string()
    .trim()
    .min(2, 'Site name is required')
    .max(120, 'Site name is too long'),
  location: z.string().trim().max(200).optional().or(z.literal('')),
  notes: z.string().trim().max(500).optional().or(z.literal('')),
});

export const issueTransactionSchema = z.object({
  employee_id: z.string().uuid('Please select an employee'),
  pipe_specification_id: z.string().uuid('Please select a pipe specification'),
  roll_id: z.string().uuid('Invalid roll').optional().or(z.literal('')),
  site_name: z
    .string()
    .trim()
    .min(2, 'Site name is required')
    .max(120, 'Site name is too long'),
  measurement_method: z.enum(['direct', 'before_after']),
  original_input_unit: z.enum(['g', 'kg']),
  input_mode: z.enum(['weight', 'length']).default('weight'),
  length_ft: z.string().trim().optional().or(z.literal('')),
  gross_weight: z.string().trim().optional(),
  tare_weight: z.string().trim().optional(),
  before_weight: z.string().trim().optional(),
  after_weight: z.string().trim().optional(),
  job_reference: z.string().trim().max(120).optional().or(z.literal('')),
  notes: z.string().trim().max(500).optional().or(z.literal('')),
  idempotency_key: z.string().uuid('Invalid idempotency key'),
});

export const returnTransactionSchema = z.object({
  issue_transaction_id: z.string().uuid('Please select an issue transaction'),
  original_input_unit: z.enum(['g', 'kg']),
  input_mode: z.enum(['weight', 'length']).default('weight'),
  length_ft: z.string().trim().optional().or(z.literal('')),
  returned_weight: z.string().trim().min(1, 'Returned weight is required'),
  mark_completed: z.boolean().default(true),
  notes: z.string().trim().max(500).optional().or(z.literal('')),
  idempotency_key: z.string().uuid('Invalid idempotency key'),
});

export const employeeReturnRequestSchema = z.object({
  issue_transaction_id: z.string().uuid('Please select an issued material entry'),
  original_input_unit: z.enum(['g', 'kg']),
  input_mode: z.enum(['weight', 'length']).default('weight'),
  length_ft: z.string().trim().optional().or(z.literal('')),
  returned_weight: z.string().trim().min(1, 'Return weight or length is required'),
  notes: z.string().trim().max(500).optional().or(z.literal('')),
});

export const updateIssueEntrySchema = z.object({
  issue_id: z.string().uuid('Invalid entry ID'),
  employee_id: z.string().uuid('Please select an employee'),
  pipe_specification_id: z.string().uuid('Please select a material'),
  roll_id: z.string().uuid('Invalid roll').optional().or(z.literal('')),
  site_name: z
    .string()
    .trim()
    .min(2, 'Site name is required')
    .max(120, 'Site name is too long'),
  original_input_unit: z.enum(['g', 'kg']),
  input_mode: z.enum(['weight', 'length']).default('weight'),
  length_ft: z.string().trim().optional().or(z.literal('')),
  gross_weight: z.string().trim().min(1, 'Weight is required'),
  tare_weight: z.string().trim().optional().or(z.literal('')),
  job_reference: z.string().trim().max(120).optional().or(z.literal('')),
  notes: z.string().trim().max(500).optional().or(z.literal('')),
  created_at: z.string().trim().optional().or(z.literal('')),
});

export const updateReturnEntrySchema = z.object({
  return_id: z.string().uuid('Invalid return entry ID'),
  original_input_unit: z.enum(['g', 'kg']),
  input_mode: z.enum(['weight', 'length']).default('weight'),
  length_ft: z.string().trim().optional().or(z.literal('')),
  returned_weight: z.string().trim().min(1, 'Return weight or length is required'),
  notes: z.string().trim().max(500).optional().or(z.literal('')),
  created_at: z.string().trim().optional().or(z.literal('')),
});

export const appSettingsSchema = z.object({
  business_name: z.string().trim().min(2, 'Business name is required').max(120),
  timezone: z.string().trim().min(2, 'Timezone is required').max(64),
  scale_resolution_g: z
    .union([z.string(), z.number()])
    .transform((v) => String(v).trim())
    .refine((v) => v.length > 0 && !Number.isNaN(Number(v)) && Number(v) > 0, {
      message: 'Scale resolution must be positive',
    }),
  return_tolerance_g: z
    .union([z.string(), z.number()])
    .transform((v) => String(v).trim())
    .refine((v) => v.length > 0 && !Number.isNaN(Number(v)) && Number(v) >= 0, {
      message: 'Return tolerance cannot be negative',
    }),
  display_precision_ft: z.coerce.number().int().min(1).max(4),
  restock_returns_to_roll: z.boolean().default(true),
  require_roll_selection: z.boolean().default(false),
  employee_history_max_days: z.coerce.number().int().min(0).max(3650).default(0),
  employee_history_view_mode: z.enum(['both', 'site_wise', 'material_wise']).default('both'),
  ui_access_config: z
    .object({
      adminUi: z.object({
        accentColor: z.enum(['copper', 'blue', 'emerald', 'slate', 'violet']).default('copper'),
        compactSidebar: z.boolean().default(false),
        customTagline: z.string().trim().max(160).default('Calculator-first material issue & return operations'),
      }),
      adminAccess: z
        .object({
          showDashboard: z.boolean().default(true),
          showSites: z.boolean().default(true),
          showTransactions: z.boolean().default(true),
          showEmployees: z.boolean().default(true),
          showUsersTab: z.boolean().default(true),
          showPipes: z.boolean().default(true),
          showReports: z.boolean().default(true),
          showAuditLogs: z.boolean().default(true),
          allowResetAllData: z.boolean().default(true),
          canIssueMaterial: z.boolean().default(true),
          canReturnMaterial: z.boolean().default(true),
          canEditIssueEntry: z.boolean().default(true),
          canEditReturnEntry: z.boolean().default(true),
          canDeleteIssueEntry: z.boolean().default(true),
          canReverseTransaction: z.boolean().default(true),
          canToggleIssueCompletion: z.boolean().default(true),
          canReviewReturnRequests: z.boolean().default(true),
          canAddSite: z.boolean().default(true),
          canToggleSiteStatus: z.boolean().default(true),
          canDeleteSite: z.boolean().default(true),
          canAddEmployee: z.boolean().default(true),
          canEditEmployee: z.boolean().default(true),
          canToggleEmployeeStatus: z.boolean().default(true),
          canDeleteEmployee: z.boolean().default(true),
          canAddPipe: z.boolean().default(true),
          canEditPipe: z.boolean().default(true),
          canTogglePipeStatus: z.boolean().default(true),
          canDeletePipe: z.boolean().default(true),
          canManageCalibrations: z.boolean().default(true),
          canAddRoll: z.boolean().default(true),
          canEditRoll: z.boolean().default(true),
          canToggleRollStatus: z.boolean().default(true),
          canDeleteRoll: z.boolean().default(true),
          canExportReports: z.boolean().default(true),
        })
        .optional(),
      calculationRules: z
        .object({
          calibrationChangeImpact: z.enum(['future_only', 'recalculate_open_issues']).default('future_only'),
          allowNegativeRollStock: z.boolean().default(false),
          clampStockAtZero: z.boolean().default(true),
          returnExceedsBehavior: z.enum(['block_over_tolerance', 'allow_excess']).default('block_over_tolerance'),
          deleteIssueWithReturnsPolicy: z.enum(['cascade_delete', 'block_if_returns']).default('cascade_delete'),
          reverseIssueWithReturnsPolicy: z.enum(['block_if_returns', 'cascade_reverse_returns']).default('block_if_returns'),
          deleteSitePolicy: z.enum(['cascade_delete_entries', 'unlink_site_name', 'block_if_entries']).default('cascade_delete_entries'),
          deleteEmployeePolicy: z
            .enum(['choose_each_time', 'always_anonymize', 'always_delete_entries', 'block_if_entries'])
            .default('choose_each_time'),
          deleteRollPolicy: z.enum(['unlink_keep_entries', 'block_if_used']).default('unlink_keep_entries'),
          deletePipePolicy: z.enum(['block_if_used', 'deactivate_instead']).default('block_if_used'),
        })
        .optional(),
      dashboard: z.object({
        showQuickActions: z.boolean().default(true),
        showCalculator: z.boolean().default(true),
        showKpis: z.boolean().default(true),
        showRecentTransactions: z.boolean().default(true),
      }),
      employeeAccess: z.object({
        showDashboard: z.boolean().default(false),
        showCalculator: z.boolean().default(true),
        showMyHistory: z.boolean().default(true),
        showSites: z.boolean().default(false),
        showReports: z.boolean().default(false),
        allowReturnRequest: z.boolean().default(true),
        showHistorySummaryCards: z.boolean().default(true),
        showHistoryFilters: z.boolean().default(true),
        canExportHistory: z.boolean().default(true),
        canAddSite: z.boolean().default(false),
        showSiteReturnRequests: z.boolean().default(true),
      }),
      operatorAccess: z.object({
        showDashboard: z.boolean().default(true),
        showSites: z.boolean().default(true),
        showTransactions: z.boolean().default(true),
        showEmployees: z.boolean().default(true),
        showReports: z.boolean().default(true),
        canManagePipes: z.boolean().default(false),
        showAuditLogs: z.boolean().default(false),
        canIssueMaterial: z.boolean().default(true),
        canReturnMaterial: z.boolean().default(true),
        canEditIssueEntry: z.boolean().default(false),
        canEditReturnEntry: z.boolean().default(false),
        canDeleteIssueEntry: z.boolean().default(false),
        canReverseTransaction: z.boolean().default(false),
        canToggleIssueCompletion: z.boolean().default(true),
        canReviewReturnRequests: z.boolean().default(true),
        canAddSite: z.boolean().default(true),
        canToggleSiteStatus: z.boolean().default(false),
        canDeleteSite: z.boolean().default(false),
        canAddEmployee: z.boolean().default(true),
        canEditEmployee: z.boolean().default(true),
        canToggleEmployeeStatus: z.boolean().default(true),
        canDeleteEmployee: z.boolean().default(false),
        canAddPipe: z.boolean().default(false),
        canEditPipe: z.boolean().default(false),
        canTogglePipeStatus: z.boolean().default(false),
        canDeletePipe: z.boolean().default(false),
        canManageCalibrations: z.boolean().default(false),
        canAddRoll: z.boolean().default(false),
        canEditRoll: z.boolean().default(false),
        canToggleRollStatus: z.boolean().default(false),
        canDeleteRoll: z.boolean().default(false),
        canExportReports: z.boolean().default(true),
      }),
    })
    .optional(),
});
