import { describe, expect, it } from 'vitest';
import Decimal from 'decimal.js';
import {
  calculateCopperLength,
  calculateCopperWeight,
  calculateReturnFromIssue,
  calculateSampleGramsPerFoot,
  formatFeetAndInches,
} from '../copper';

describe('Copper Pipe Calculation Engine', () => {
  it('calculates direct weight in grams without tare', () => {
    const res = calculateCopperLength({
      method: 'direct',
      unit: 'g',
      gramsPerFoot: '100',
      grossWeight: '2500',
      tareWeight: '0',
      displayPrecision: 2,
    });

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.netWeightG).toBe('2500.0000');
    expect(res.data.calculatedLengthFt).toBe('25.0000');
    expect(res.data.formattedLengthFt).toBe('25.00');
    expect(res.data.feetInches.formatted).toBe('25 ft 0.0 in');
  });

  it('subtracts tare weight accurately in direct mode', () => {
    const res = calculateCopperLength({
      method: 'direct',
      unit: 'g',
      gramsPerFoot: '125.5',
      grossWeight: '3000',
      tareWeight: '490',
      displayPrecision: 2,
    });

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.netWeightG).toBe('2510.0000');
    expect(res.data.calculatedLengthFt).toBe('20.0000');
  });

  it('converts kilograms to grams before calculation', () => {
    const res = calculateCopperLength({
      method: 'direct',
      unit: 'kg',
      gramsPerFoot: '80',
      grossWeight: '2.5',
      tareWeight: '0.1',
      displayPrecision: 2,
    });

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.grossWeightG).toBe('2500.0000');
    expect(res.data.tareWeightG).toBe('100.0000');
    expect(res.data.netWeightG).toBe('2400.0000');
    expect(res.data.calculatedLengthFt).toBe('30.0000');
  });

  it('calculates before/after roll weight accurately', () => {
    const res = calculateCopperLength({
      method: 'before_after',
      unit: 'kg',
      gramsPerFoot: '150',
      beforeWeight: '12.45',
      afterWeight: '10.95',
      displayPrecision: 2,
    });

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.netWeightG).toBe('1500.0000');
    expect(res.data.calculatedLengthFt).toBe('10.0000');
  });

  it('preserves decimal precision without floating-point drift', () => {
    // Classic IEEE-754 trap: 0.1 + 0.2 or 3.3 - 1.1
    const res = calculateCopperLength({
      method: 'before_after',
      unit: 'kg',
      gramsPerFoot: '100',
      beforeWeight: '3.3',
      afterWeight: '1.1',
      displayPrecision: 4,
    });

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.netWeightG).toBe('2200.0000');
    expect(res.data.calculatedLengthFt).toBe('22.0000');
  });

  it('calculates sample grams per foot accurately', () => {
    const res = calculateSampleGramsPerFoot('1250', '10');
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.gramsPerFoot).toBe('125.0000');
  });

  it('handles feet and inches carry-over when inches round to 12.0', () => {
    const fi = formatFeetAndInches(new Decimal('10.999'));
    expect(fi.feet).toBe(11);
    expect(fi.inches).toBe(0);
    expect(fi.formatted).toBe('11 ft 0.0 in');
  });

  it('rejects invalid, zero, negative weights and missing calibration', () => {
    expect(
      calculateCopperLength({
        method: 'direct',
        unit: 'g',
        gramsPerFoot: '0',
        grossWeight: '1000',
      }).ok
    ).toBe(false);

    expect(
      calculateCopperLength({
        method: 'direct',
        unit: 'g',
        gramsPerFoot: '100',
        grossWeight: '-500',
      }).ok
    ).toBe(false);

    expect(
      calculateCopperLength({
        method: 'direct',
        unit: 'g',
        gramsPerFoot: '100',
        grossWeight: '500',
        tareWeight: '500',
      }).ok
    ).toBe(false);

    expect(
      calculateCopperLength({
        method: 'before_after',
        unit: 'g',
        gramsPerFoot: '100',
        beforeWeight: '1000',
        afterWeight: '1200',
      }).ok
    ).toBe(false);
  });

  it('computes return length using original issue calibration snapshot and enforces tolerance', () => {
    const okReturn = calculateReturnFromIssue({
      returnedWeight: '0.5',
      unit: 'kg',
      originalGramsPerFootSnapshot: '100',
      issuedNetWeightG: '2500',
      alreadyReturnedWeightG: '1000',
      returnToleranceG: '5',
    });

    expect(okReturn.ok).toBe(true);
    if (!okReturn.ok) return;
    expect(okReturn.data.returnedWeightG).toBe('500.0000');
    expect(okReturn.data.returnedLengthFt).toBe('5.0000');
    expect(okReturn.data.remainingAfterReturnG).toBe('1000.0000');

    // Excess return beyond tolerance must fail
    const excessReturn = calculateReturnFromIssue({
      returnedWeight: '1506',
      unit: 'g',
      originalGramsPerFootSnapshot: '100',
      issuedNetWeightG: '2500',
      alreadyReturnedWeightG: '1000',
      returnToleranceG: '5',
    });

    expect(excessReturn.ok).toBe(false);
  });

  it('calculates weight from length accurately in both grams and kilograms', () => {
    const res = calculateCopperWeight({
      gramsPerFoot: '125.5',
      lengthFt: '20',
      displayPrecision: 2,
    });

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.netWeightG).toBe('2510.0000');
    expect(res.data.netWeightKg).toBe('2.5100');
    expect(res.data.formattedWeightG).toBe('2510.00');
    expect(res.data.formattedWeightKg).toBe('2.510');
    expect(res.data.feetInches.formatted).toBe('20 ft 0.0 in');
  });

  it('rejects invalid or non-positive length and calibration in weight calculation', () => {
    expect(
      calculateCopperWeight({
        gramsPerFoot: '0',
        lengthFt: '10',
      }).ok
    ).toBe(false);

    expect(
      calculateCopperWeight({
        gramsPerFoot: '100',
        lengthFt: '0',
      }).ok
    ).toBe(false);

    expect(
      calculateCopperWeight({
        gramsPerFoot: '100',
        lengthFt: '-5',
      }).ok
    ).toBe(false);
  });
});
