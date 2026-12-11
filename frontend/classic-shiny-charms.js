export const classicShinyDenominator = 2048;
export const shinyCharmMilestones = [
  { threshold: 1, boost: 25 },
  { threshold: 5, boost: 25 },
  { threshold: 15, boost: 50 },
];

export function classicShinyRoll(shinyCatches) {
  const boost = shinyCharmMilestones.reduce((total, charm) =>
    total + (shinyCatches >= charm.threshold ? charm.boost : 0), 0);
  return { shinyNumerator: 4 + boost / 25, shinyDenominator: classicShinyDenominator * 4 };
}
