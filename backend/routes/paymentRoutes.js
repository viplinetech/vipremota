const express = require('express');
const router  = express.Router();
const { protect } = require('../middleware/auth');
const {
  initializePayment,
  verifyPayment,
  verifyInline,
  verifyBeacon,
  validateCoupon,
  walletSubscribe,
  redeemToken,
  scheduleDowngrade,
  cancelScheduledDowngrade,
  initializeBankTransferCharge,
  checkBankTransferStatus,
  verifyAccount,
} = require('../controllers/paymentController');

// POST /api/payment/initialize        — start Flutterwave payment (auth required)
router.post('/initialize',        protect, initializePayment);

// POST /api/payment/verify-inline     — verify after Flutterwave popup, returns signed pt token (auth required)
router.post('/verify-inline',     protect, verifyInline);

// POST /api/payment/wallet-subscribe  — activate plan using wallet credits only (auth required)
router.post('/wallet-subscribe',  protect, walletSubscribe);

// POST /api/payment/redeem-token      — redeem pt token, returns plan name (auth required)
router.post('/redeem-token',      protect, redeemToken);

// POST /api/payment/verify-beacon     — verify via sendBeacon fallback (no auth)
router.post('/verify-beacon',     verifyBeacon);

// POST /api/payment/validate-coupon   — check coupon code & return discount % (auth required)
router.post('/validate-coupon',   protect, validateCoupon);

// GET  /api/payment/verify            — Flutterwave server redirect callback (no auth)
router.get('/verify',             verifyPayment);

// POST /api/payment/bank-transfer/initialize  — direct Flutterwave charge, returns account details immediately (auth required)
router.post('/bank-transfer/initialize', protect, initializeBankTransferCharge);

// GET  /api/payment/bank-transfer/status      — polled while user has account details on screen (auth required)
router.get('/bank-transfer/status',      protect, checkBankTransferStatus);

// POST /api/payment/schedule-downgrade        — no-charge, records intent only (auth required)
router.post('/schedule-downgrade',          protect, scheduleDowngrade);

// POST /api/payment/cancel-scheduled-downgrade (auth required)
router.post('/cancel-scheduled-downgrade',  protect, cancelScheduledDowngrade);

// POST /api/payment/verify-account            — resolve bank/wallet account name before saving a payout method (auth required)
router.post('/verify-account',              protect, verifyAccount);

module.exports = router;
