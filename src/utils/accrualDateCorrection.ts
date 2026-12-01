const UUID_PATTERN = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const treatmentSourcePattern = new RegExp(`^${UUID_PATTERN}$`, "i");
const referralSourcePattern = new RegExp(
  `^referral:visit:${UUID_PATTERN}(?::treatment:${UUID_PATTERN})?$`,
  "i"
);

export function canCorrectAccrualDate(
  sourceId: string | undefined,
  ruleIdSnapshot: string | undefined
): boolean {
  if (!sourceId) return false;
  return treatmentSourcePattern.test(sourceId) ||
    (ruleIdSnapshot === "STAFF_VISIT_REFERRAL_RP3000_V1" && referralSourcePattern.test(sourceId));
}
