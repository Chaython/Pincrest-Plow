import type {
  GradeMetric,
  MapArchetype,
  ShiftGrade,
  ShiftSummary,
} from './types';

export interface GradeInput {
  shift: number;
  archetype: MapArchetype;
  archetypeName: string;
  densityLabel: string;
  clearedPct: number;
  lanesCleared: number;
  lanesTotal: number;
  elapsedSec: number;
  shiftScore: number;
  shiftBonusCoins: number;
  bestCombo: number;
  snowmenBonked: number;
  finesTotal: number;
  itemsDamaged: number;
  carsPushed: number;
  snowPatternName: string;
  skipped: boolean;
  worldSize: number;
}

export function scoreToGrade(score: number): ShiftGrade {
  if (score >= 92) return 'S';
  if (score >= 82) return 'A';
  if (score >= 70) return 'B';
  if (score >= 56) return 'C';
  if (score >= 40) return 'D';
  return 'F';
}

export function computeShiftGrade(input: GradeInput): ShiftSummary {
  const laneRatio = input.lanesTotal > 0 ? input.lanesCleared / input.lanesTotal : 0;
  const streetNumeric = input.skipped
    ? Math.min(45, Math.round(laneRatio * 45 + (input.clearedPct / 100) * 15))
    : Math.min(100, Math.round(laneRatio * 70 + (input.clearedPct / 100) * 30));

  const penalty = input.itemsDamaged * 11 + input.carsPushed * 6 + Math.round(input.finesTotal * 0.25);
  const damageNumeric = Math.max(0, 100 - penalty);

  // Par time scales dynamically with procedural map size
  const parSec = Math.round(95 + (input.worldSize - 56) * 4.5 + input.lanesTotal * 4);
  const speedNumeric = input.skipped
    ? 0
    : input.elapsedSec <= parSec
      ? 100
      : Math.max(30, Math.round(100 - ((input.elapsedSec - parSec) / parSec) * 65));

  const styleNumeric = Math.min(
    100,
    Math.round(35 + Math.max(0, input.bestCombo - 1) * 18 + input.snowmenBonked * 9),
  );

  const overallScore = input.skipped
    ? Math.min(35, Math.round(streetNumeric * 0.7 + damageNumeric * 0.3))
    : Math.round(
        streetNumeric * 0.4 +
          damageNumeric * 0.3 +
          speedNumeric * 0.15 +
          styleNumeric * 0.15,
      );

  const overallGrade: ShiftGrade = input.skipped ? 'F' : scoreToGrade(overallScore);

  const metrics: GradeMetric[] = [
    {
      label: 'Streets Cleared',
      value: `${input.lanesCleared}/${input.lanesTotal} lanes (${input.clearedPct}%)`,
      grade: scoreToGrade(streetNumeric),
      note: input.skipped
        ? 'Shift skipped early'
        : input.clearedPct >= 88
          ? 'Pavement gleaming!'
          : laneRatio >= 1
            ? 'All lanes open'
            : 'Missed spots left',
    },
    {
      label: 'Damage Done',
      value:
        input.itemsDamaged === 0 && input.finesTotal === 0
          ? 'None (0c)'
          : `${input.itemsDamaged} hits · -${input.finesTotal}c`,
      grade: scoreToGrade(damageNumeric),
      note:
        input.itemsDamaged === 0
          ? 'Spotless driving!'
          : input.itemsDamaged <= 2
            ? 'Minor scrapes'
            : input.itemsDamaged <= 5
              ? 'Rough on town property'
              : 'Town council is furious',
    },
    {
      label: 'Traffic Shoved',
      value: `${input.carsPushed} car${input.carsPushed === 1 ? '' : 's'}`,
      grade: scoreToGrade(Math.max(0, 100 - input.carsPushed * 18)),
      note:
        input.carsPushed === 0
          ? 'Courteous sharing'
          : input.carsPushed <= 2
            ? 'Light bumper nudges'
            : 'Bulldozed the lane',
    },
    {
      label: 'Shift Time',
      value: `${Math.floor(input.elapsedSec / 60)}:${String(input.elapsedSec % 60).padStart(2, '0')}`,
      grade: input.skipped ? 'F' : scoreToGrade(speedNumeric),
      note: input.skipped
        ? 'Clocked out early'
        : input.elapsedSec <= parSec
          ? 'Beat morning rush!'
          : 'Took the scenic route',
    },
    {
      label: 'Drift & Style',
      value: `×${input.bestCombo} · ${input.snowmenBonked} snowmen`,
      grade: scoreToGrade(styleNumeric),
      note:
        input.bestCombo >= 4
          ? 'Alpine drift legend!'
          : input.bestCombo >= 2
            ? 'Tidy corner slides'
            : 'Played it safe',
    },
  ];

  let supervisorNote = 'Solid morning shift. Coffee is waiting at Timberline.';
  if (input.skipped) {
    supervisorNote = 'DISPATCH NOTE: Shift skipped early. No bonus payout issued.';
  } else if (overallGrade === 'S') {
    supervisorNote = 'OUTSTANDING! Give this driver the keys to the whole mountain!';
  } else if (overallGrade === 'A') {
    supervisorNote = 'Great work! Roads are crisp and the mayor barely noticed any bumps.';
  } else if (overallGrade === 'B') {
    supervisorNote = 'Good dependable plowing. Keep an eye on tight corners next storm.';
  } else if (overallGrade === 'C') {
    supervisorNote = 'Passable, though the body shop and insurance adjuster are calling.';
  } else {
    supervisorNote = 'Yikes! We are sending the town repair bill to Timberline Garage.';
  }

  return {
    shift: input.shift,
    archetypeName: input.archetypeName,
    densityLabel: input.densityLabel,
    clearedPct: input.clearedPct,
    lanesCleared: input.lanesCleared,
    lanesTotal: input.lanesTotal,
    elapsedSec: input.elapsedSec,
    shiftScore: input.shiftScore,
    shiftBonusCoins: input.skipped ? 0 : input.shiftBonusCoins,
    bestCombo: input.bestCombo,
    snowmenBonked: input.snowmenBonked,
    finesTotal: input.finesTotal,
    itemsDamaged: input.itemsDamaged,
    carsPushed: input.carsPushed,
    snowPatternName: input.snowPatternName,
    skipped: input.skipped,
    overallGrade,
    overallScore,
    supervisorNote,
    metrics,
  };
}
