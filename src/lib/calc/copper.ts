import Decimal from 'decimal.js';

// Configure high precision for intermediate calculations (no premature rounding)
Decimal.set({ precision: 28, rounding: Decimal.ROUND_HALF_UP });

export type MeasurementMethod = 'direct' | 'before_after';
export type WeightUnit = 'g' | 'kg';
export type CalculationDirection = 'weight_to_length' | 'length_to_weight';

export interface CopperCalculationInput {
  method: MeasurementMethod;
  unit: WeightUnit;
  gramsPerFoot: string | number;
  grossWeight?: string | number;
  tareWeight?: string | number;
  beforeWeight?: string | number;
  afterWeight?: string | number;
  displayPrecision?: number;
}

export interface FeetInchesBreakdown {
  feet: number;
  inches: number;
  formatted: string;
}

export interface CopperCalculationResult {
  method: MeasurementMethod;
  unit: WeightUnit;
  gramsPerFoot: string;
  grossWeightG: string | null;
  tareWeightG: string | null;
  beforeWeightG: string | null;
  afterWeightG: string | null;
  netWeightG: string;
  netWeightKg: string;
  calculatedLengthFt: string;
  formattedLengthFt: string;
  feetInches: FeetInchesBreakdown;
}

export type CalculationOutcome =
  | { ok: true; data: CopperCalculationResult }
  | { ok: false; error: string };

function parseDecimal(val: string | number | undefined | null): Decimal | null {
  if (val === undefined || val === null) return null;
  const str = String(val).trim();
  if (!str) return null;
  try {
    const d = new Decimal(str);
    if (!d.isFinite()) return null;
    return d;
  } catch {
    return null;
  }
}

export function toGrams(value: Decimal, unit: WeightUnit): Decimal {
  return unit === 'kg' ? value.times(1000) : value;
}

export function formatFeetAndInches(lengthFt: Decimal): FeetInchesBreakdown {
  const wholeFeet = lengthFt.floor();
  const remainderFt = lengthFt.minus(wholeFeet);
  const rawInches = remainderFt.times(12);
  const roundedInches = Number(rawInches.toDecimalPlaces(1, Decimal.ROUND_HALF_UP).toString());

  if (roundedInches >= 12) {
    const adjustedFeet = wholeFeet.plus(1).toNumber();
    return {
      feet: adjustedFeet,
      inches: 0,
      formatted: `${adjustedFeet} ft 0.0 in`,
    };
  }

  const feetNum = wholeFeet.toNumber();
  return {
    feet: feetNum,
    inches: roundedInches,
    formatted: `${feetNum} ft ${roundedInches.toFixed(1)} in`,
  };
}

export function calculateSampleGramsPerFoot(
  sampleWeightG: string | number,
  sampleLengthFt: string | number
): { ok: true; gramsPerFoot: string } | { ok: false; error: string } {
  const weight = parseDecimal(sampleWeightG);
  const length = parseDecimal(sampleLengthFt);

  if (!weight || weight.lte(0)) {
    return { ok: false, error: 'Sample weight must be greater than zero.' };
  }
  if (!length || length.lte(0)) {
    return { ok: false, error: 'Known sample length must be greater than zero.' };
  }

  const gPerFt = weight.div(length);
  return {
    ok: true,
    gramsPerFoot: gPerFt.toDecimalPlaces(4, Decimal.ROUND_HALF_UP).toFixed(4),
  };
}

export function calculateCopperLength(
  input: CopperCalculationInput
): CalculationOutcome {
  const cal = parseDecimal(input.gramsPerFoot);
  if (!cal || cal.lte(0)) {
    return {
      ok: false,
      error: 'A verified positive calibration (g/ft) is required.',
    };
  }

  const precision =
    typeof input.displayPrecision === 'number' &&
    input.displayPrecision >= 1 &&
    input.displayPrecision <= 4
      ? input.displayPrecision
      : 2;

  let grossWeightG: Decimal | null = null;
  let tareWeightG: Decimal | null = null;
  let beforeWeightG: Decimal | null = null;
  let afterWeightG: Decimal | null = null;
  let netWeightG: Decimal;

  if (input.method === 'direct') {
    const grossRaw = parseDecimal(input.grossWeight);
    if (!grossRaw || grossRaw.lte(0)) {
      return {
        ok: false,
        error: 'Measured weight must be greater than zero.',
      };
    }

    const tareRaw =
      input.tareWeight === undefined ||
      input.tareWeight === null ||
      String(input.tareWeight).trim() === ''
        ? new Decimal(0)
        : parseDecimal(input.tareWeight);

    if (!tareRaw || tareRaw.lt(0)) {
      return {
        ok: false,
        error: 'Tare weight cannot be negative.',
      };
    }

    grossWeightG = toGrams(grossRaw, input.unit);
    tareWeightG = toGrams(tareRaw, input.unit);

    if (tareWeightG.gte(grossWeightG)) {
      return {
        ok: false,
        error: 'Tare weight must be less than gross measured weight.',
      };
    }

    netWeightG = grossWeightG.minus(tareWeightG);
  } else {
    const beforeRaw = parseDecimal(input.beforeWeight);
    const afterRaw = parseDecimal(input.afterWeight);

    if (!beforeRaw || beforeRaw.lte(0)) {
      return {
        ok: false,
        error: 'Before-roll weight must be greater than zero.',
      };
    }
    if (!afterRaw || afterRaw.lt(0)) {
      return {
        ok: false,
        error: 'After-roll weight must be zero or greater.',
      };
    }

    beforeWeightG = toGrams(beforeRaw, input.unit);
    afterWeightG = toGrams(afterRaw, input.unit);

    if (afterWeightG.gte(beforeWeightG)) {
      return {
        ok: false,
        error: 'After-roll weight must be strictly less than before-roll weight.',
      };
    }

    netWeightG = beforeWeightG.minus(afterWeightG);
  }

  if (netWeightG.lte(0)) {
    return {
      ok: false,
      error: 'Net copper weight must be greater than zero.',
    };
  }

  // Exact intermediate division — no rounding until final formatting
  const lengthFt = netWeightG.div(cal);
  const netWeightKg = netWeightG.div(1000);

  return {
    ok: true,
    data: {
      method: input.method,
      unit: input.unit,
      gramsPerFoot: cal.toDecimalPlaces(4, Decimal.ROUND_HALF_UP).toFixed(4),
      grossWeightG: grossWeightG
        ? grossWeightG.toDecimalPlaces(4, Decimal.ROUND_HALF_UP).toFixed(4)
        : null,
      tareWeightG: tareWeightG
        ? tareWeightG.toDecimalPlaces(4, Decimal.ROUND_HALF_UP).toFixed(4)
        : null,
      beforeWeightG: beforeWeightG
        ? beforeWeightG.toDecimalPlaces(4, Decimal.ROUND_HALF_UP).toFixed(4)
        : null,
      afterWeightG: afterWeightG
        ? afterWeightG.toDecimalPlaces(4, Decimal.ROUND_HALF_UP).toFixed(4)
        : null,
      netWeightG: netWeightG.toDecimalPlaces(4, Decimal.ROUND_HALF_UP).toFixed(4),
      netWeightKg: netWeightKg.toDecimalPlaces(4, Decimal.ROUND_HALF_UP).toFixed(4),
      calculatedLengthFt: lengthFt
        .toDecimalPlaces(4, Decimal.ROUND_HALF_UP)
        .toFixed(4),
      formattedLengthFt: lengthFt
        .toDecimalPlaces(precision, Decimal.ROUND_HALF_UP)
        .toFixed(precision),
      feetInches: formatFeetAndInches(lengthFt),
    },
  };
}

export interface ReturnCalculationInput {
  returnedWeight: string | number;
  unit: WeightUnit;
  originalGramsPerFootSnapshot: string | number;
  issuedNetWeightG: string | number;
  alreadyReturnedWeightG: string | number;
  returnToleranceG?: string | number;
  displayPrecision?: number;
}

export interface ReturnCalculationResult {
  returnedWeightG: string;
  returnedLengthFt: string;
  formattedLengthFt: string;
  feetInches: FeetInchesBreakdown;
  remainingBeforeReturnG: string;
  remainingAfterReturnG: string;
}

export function calculateReturnFromIssue(
  input: ReturnCalculationInput
):
  | { ok: true; data: ReturnCalculationResult }
  | { ok: false; error: string } {
  const retRaw = parseDecimal(input.returnedWeight);
  const cal = parseDecimal(input.originalGramsPerFootSnapshot);
  const issuedG = parseDecimal(input.issuedNetWeightG);
  const prevRetG = parseDecimal(input.alreadyReturnedWeightG) ?? new Decimal(0);
  const toleranceG = parseDecimal(input.returnToleranceG) ?? new Decimal(0);

  if (!retRaw || retRaw.lte(0)) {
    return { ok: false, error: 'Returned weight must be greater than zero.' };
  }
  if (!cal || cal.lte(0)) {
    return {
      ok: false,
      error: 'Original issue calibration snapshot is invalid.',
    };
  }
  if (!issuedG || issuedG.lte(0)) {
    return { ok: false, error: 'Original issued weight is invalid.' };
  }

  const returnedWeightG = toGrams(retRaw, input.unit);
  const remainingBeforeG = issuedG.minus(prevRetG);

  if (remainingBeforeG.lte(0)) {
    return {
      ok: false,
      error: 'This issue transaction has already been fully returned.',
    };
  }

  const maxAllowedG = remainingBeforeG.plus(toleranceG);
  if (returnedWeightG.gt(maxAllowedG)) {
    return {
      ok: false,
      error: `Returned weight (${returnedWeightG.toFixed(2)} g) exceeds remaining balance (${remainingBeforeG.toFixed(2)} g) + scale tolerance (${toleranceG.toFixed(2)} g).`,
    };
  }

  const precision =
    typeof input.displayPrecision === 'number' &&
    input.displayPrecision >= 1 &&
    input.displayPrecision <= 4
      ? input.displayPrecision
      : 2;

  const returnedLengthFt = returnedWeightG.div(cal);
  const remainingAfterG = Decimal.max(
    new Decimal(0),
    remainingBeforeG.minus(returnedWeightG)
  );

  return {
    ok: true,
    data: {
      returnedWeightG: returnedWeightG
        .toDecimalPlaces(4, Decimal.ROUND_HALF_UP)
        .toFixed(4),
      returnedLengthFt: returnedLengthFt
        .toDecimalPlaces(4, Decimal.ROUND_HALF_UP)
        .toFixed(4),
      formattedLengthFt: returnedLengthFt
        .toDecimalPlaces(precision, Decimal.ROUND_HALF_UP)
        .toFixed(precision),
      feetInches: formatFeetAndInches(returnedLengthFt),
      remainingBeforeReturnG: remainingBeforeG
        .toDecimalPlaces(4, Decimal.ROUND_HALF_UP)
        .toFixed(4),
      remainingAfterReturnG: remainingAfterG
        .toDecimalPlaces(4, Decimal.ROUND_HALF_UP)
        .toFixed(4),
    },
  };
}

export interface WeightFromLengthInput {
  gramsPerFoot: string | number;
  lengthFt: string | number;
  displayPrecision?: number;
}

export interface WeightFromLengthResult {
  gramsPerFoot: string;
  inputLengthFt: string;
  formattedLengthFt: string;
  feetInches: FeetInchesBreakdown;
  netWeightG: string;
  netWeightKg: string;
  formattedWeightG: string;
  formattedWeightKg: string;
}

export type WeightCalculationOutcome =
  | { ok: true; data: WeightFromLengthResult }
  | { ok: false; error: string };

export function calculateCopperWeight(
  input: WeightFromLengthInput
): WeightCalculationOutcome {
  const cal = parseDecimal(input.gramsPerFoot);
  if (!cal || cal.lte(0)) {
    return {
      ok: false,
      error: 'A verified positive calibration (g/ft) is required.',
    };
  }

  const lengthFt = parseDecimal(input.lengthFt);
  if (!lengthFt || lengthFt.lte(0)) {
    return {
      ok: false,
      error: 'Length must be greater than zero.',
    };
  }

  const precision =
    typeof input.displayPrecision === 'number' &&
    input.displayPrecision >= 1 &&
    input.displayPrecision <= 4
      ? input.displayPrecision
      : 2;

  const netWeightG = lengthFt.times(cal);
  const netWeightKg = netWeightG.div(1000);

  return {
    ok: true,
    data: {
      gramsPerFoot: cal.toDecimalPlaces(4, Decimal.ROUND_HALF_UP).toFixed(4),
      inputLengthFt: lengthFt.toDecimalPlaces(4, Decimal.ROUND_HALF_UP).toFixed(4),
      formattedLengthFt: lengthFt
        .toDecimalPlaces(precision, Decimal.ROUND_HALF_UP)
        .toFixed(precision),
      feetInches: formatFeetAndInches(lengthFt),
      netWeightG: netWeightG.toDecimalPlaces(4, Decimal.ROUND_HALF_UP).toFixed(4),
      netWeightKg: netWeightKg.toDecimalPlaces(4, Decimal.ROUND_HALF_UP).toFixed(4),
      formattedWeightG: netWeightG
        .toDecimalPlaces(precision, Decimal.ROUND_HALF_UP)
        .toFixed(precision),
      formattedWeightKg: netWeightKg
        .toDecimalPlaces(Math.max(precision, 3), Decimal.ROUND_HALF_UP)
        .toFixed(Math.max(precision, 3)),
    },
  };
}
