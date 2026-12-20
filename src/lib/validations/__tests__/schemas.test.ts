import { describe, expect, it } from 'vitest';
import {
  appSettingsSchema,
  calibrationSchema,
  employeeSchema,
  issueTransactionSchema,
  returnTransactionSchema,
} from '../schemas';
import { buildCsv } from '../../utils/format';

describe('Validation Schemas & CSV Utilities', () => {
  it('validates employee creation payload', () => {
    const ok = employeeSchema.safeParse({
      employee_code: 'EMP-01',
      full_name: '[TEST] Rajesh Kumar',
      phone: '9876543210',
      status: 'active',
    });
    expect(ok.success).toBe(true);

    const bad = employeeSchema.safeParse({
      employee_code: 'E',
      full_name: '',
    });
    expect(bad.success).toBe(false);
  });

  it('validates manual and sample calibration payloads', () => {
    const manualOk = calibrationSchema.safeParse({
      pipe_specification_id: '550e8400-e29b-41d4-a716-446655440000',
      calibration_method: 'manual',
      grams_per_foot: '125.5',
      activate: true,
    });
    expect(manualOk.success).toBe(true);

    const sampleBad = calibrationSchema.safeParse({
      pipe_specification_id: '550e8400-e29b-41d4-a716-446655440000',
      calibration_method: 'sample',
      sample_weight_g: '0',
      sample_length_ft: '10',
    });
    expect(sampleBad.success).toBe(false);
  });

  it('requires valid UUIDs for issue and return idempotency keys', () => {
    const issueOk = issueTransactionSchema.safeParse({
      employee_id: '550e8400-e29b-41d4-a716-446655440000',
      pipe_specification_id: '550e8400-e29b-41d4-a716-446655440001',
      site_name: 'Adajan Project',
      measurement_method: 'direct',
      original_input_unit: 'g',
      gross_weight: '2500',
      idempotency_key: '550e8400-e29b-41d4-a716-446655440002',
    });
    expect(issueOk.success).toBe(true);

    const issueMissingSite = issueTransactionSchema.safeParse({
      employee_id: '550e8400-e29b-41d4-a716-446655440000',
      pipe_specification_id: '550e8400-e29b-41d4-a716-446655440001',
      site_name: '',
      measurement_method: 'direct',
      original_input_unit: 'g',
      gross_weight: '2500',
      idempotency_key: '550e8400-e29b-41d4-a716-446655440002',
    });
    expect(issueMissingSite.success).toBe(false);

    const retBad = returnTransactionSchema.safeParse({
      issue_transaction_id: 'not-a-uuid',
      original_input_unit: 'g',
      returned_weight: '500',
      idempotency_key: '550e8400-e29b-41d4-a716-446655440002',
    });
    expect(retBad.success).toBe(false);
  });

  it('escapes CSV cells properly', () => {
    const csv = buildCsv(
      ['Name', 'Notes'],
      [['[TEST] Patel, R.', 'Line "1"']]
    );
    expect(csv).toBe('Name,Notes\r\n"[TEST] Patel, R.","Line ""1"""');
  });

  it('validates appSettingsSchema with both string and numeric scale fields', () => {
    const withNumbers = appSettingsSchema.safeParse({
      business_name: 'Umiya Air Conditioner',
      timezone: 'Asia/Kolkata',
      scale_resolution_g: 1,
      return_tolerance_g: 5,
      display_precision_ft: 2,
    });
    expect(withNumbers.success).toBe(true);

    const withStrings = appSettingsSchema.safeParse({
      business_name: 'Umiya Air Conditioner',
      timezone: 'Asia/Kolkata',
      scale_resolution_g: '0.5',
      return_tolerance_g: '0',
      display_precision_ft: '3',
    });
    expect(withStrings.success).toBe(true);
  });
});
