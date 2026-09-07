// Mirrors backend/utils/planUtils.js's getEffectivePlan - an expired or
// missing plan is treated as 'free' client-side too, purely for display
// (e.g. showing the FreePlanNotice banner). Real enforcement always happens
// server-side; this is not a security boundary.
export const getEffectivePlan = (subscription_plan, subscription_expires) => {
  if (!subscription_plan) return 'free';
  const expires = subscription_expires ? new Date(subscription_expires) : null;
  if (!expires || expires < new Date()) return 'free';
  return subscription_plan;
};
