
const PLANS = {
  Bronze: { amount: 1500, maxUsers: 1 },
  Silver: { amount: 2500, maxUsers: 2 },
  Gold: { amount: 3500, maxUsers: 3 },
  Platinum: { amount: 5500, maxUsers: 5 },
};


const PLAN_DURATION_DAYS = 365;

// Extra user seat price (INR per user per year), added on top of any plan.
const EXTRA_USER_PRICE = 1000;

module.exports = { PLANS, PLAN_DURATION_DAYS, EXTRA_USER_PRICE };
