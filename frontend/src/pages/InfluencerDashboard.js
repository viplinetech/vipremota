import React, { useState, useEffect, useCallback } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import BrandLogo from '../components/BrandLogo';
import { sanitizeWhatsapp } from '../utils/phone';
import NotificationCenter from '../components/NotificationCenter';
import { useTheme } from '../context/ThemeContext';
import { getCachedSettings, setCachedSettings } from '../utils/siteSettingsCache';
import { performLogout } from '../utils/logout';
import {
  LineChart, Line, BarChart, Bar,
  XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid,
} from 'recharts';

const API = (process.env.REACT_APP_API_URL || 'http://localhost:5000') + '/api';

// Module-level cache, same pattern used for LinkedIn/Upwork Optimizer, Post
// Calendar and Interview Prep - persists for the page's lifetime so
// switching into Influencer Mode shows the dashboard instantly instead of
// blocking on a fresh round trip every single time.
let influencerCache = null;

// Settings (including the uploaded logo) get 2 retries on a flaky mobile
// connection - a single dropped request used to leave the fallback text
// logo showing for a first-time visitor's whole session, since there was
// no cached copy yet to fall back on and no second attempt.
const fetchSettingsWithRetry = async (url) => {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(url);
      if (res.ok) return res;
    } catch { /* fall through to retry below */ }
    if (attempt < 2) await new Promise(r => setTimeout(r, 800 * (attempt + 1)));
  }
  return fetch(url); // final attempt - let its real result/rejection propagate
};

const fetchInfluencerDashboardData = async (token) => {
  const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
  // Every call fires in parallel - this used to be 8 network calls, 5 of
  // them awaited one after another, which is what made switching into
  // Influencer Mode feel slow. All independent, so all run at once.
  const [profileRes, referralsRes, notifRes, infRes, settingsRes, inactiveRes, pmRes, wdRes, subsRes] = await Promise.allSettled([
    fetch(`${API}/profile`, { headers }),
    fetch(`${API}/referrals`, { headers }),
    fetch(`${API}/notifications`, { headers }),
    fetch(`${API}/influencer/profile`, { headers }),
    fetchSettingsWithRetry(`${(process.env.REACT_APP_API_URL || 'http://localhost:5000')}/api/settings`),
    fetch(`${API}/influencer/inactive-subscribers`, { headers }),
    fetch(`${API}/profile/payment-methods`, { headers }),
    fetch(`${API}/referrals/withdrawals`, { headers }),
    fetch(`${API}/influencer/subscribers`, { headers }),
  ]);

  const ok = (r) => r.status === 'fulfilled' && r.value.ok;
  const json = (r) => r.value.json();

  const result = {
    profile: null, influencerProfile: null, settingsForm: null, couponCode: null,
    siteSettings: null, couponDiscountPct: null,
    referrals: [], monthlyEarnings: [], creditHistory: [], subscribers: [],
    inactiveSubscribers: [], notifications: [], unreadCount: 0,
    paymentMethods: [], withdrawals: [],
  };

  if (ok(profileRes)) {
    const d = await json(profileRes);
    const p = d.profile || d.user || d;
    result.profile = p;
    // Social handle/platform/bio are NOT part of this form - they're
    // locked post-approval and displayed read-only from influencerProfile
    // (the real, admin-approved influencer_profiles row) instead.
    result.settingsForm = {
      full_name: p.name || p.full_name || '',
      email:     p.email     || '',
      whatsapp:  p.whatsapp  || '',
    };
  }
  let ownDiscountPct = null;
  if (ok(infRes)) {
    const d = await json(infRes);
    // The FULL influencer_profiles row - commission_rate, total_referrals,
    // active_referrals, total_earnings, withdrawn_amount, available_balance,
    // pending_withdrawal - is the real source of truth for every financial
    // card on this dashboard (it's what the Admin's own Add Bonus/commission
    // tools write to). It used to only be picked over for coupon_code and
    // discount_pct, while every number shown to the influencer was actually
    // recomputed client-side from an unrelated flat-credit referral system -
    // confirmed live: an admin-added bonus never appeared because nothing
    // here ever read this row's available_balance at all.
    result.influencerProfile = d.profile || null;
    if (d.profile?.coupon_code) result.couponCode = d.profile.coupon_code;
    if (d.profile?.discount_pct !== null && d.profile?.discount_pct !== undefined) ownDiscountPct = Number(d.profile.discount_pct);
  }
  if (ok(settingsRes)) {
    const d = await json(settingsRes);
    result.siteSettings = d.settings || {};
    if (result.siteSettings.coupon_discount_pct) result.couponDiscountPct = Number(result.siteSettings.coupon_discount_pct);
  }
  // Her own discount_pct (set by the admin at approval or edited later)
  // overrides the platform-wide default, matching checkout's own priority.
  if (ownDiscountPct !== null) result.couponDiscountPct = ownDiscountPct;
  if (ok(referralsRes)) {
    // This is VipRemota's separate flat-credit "refer a friend" program
    // (users.credits / the referrals table), NOT influencer commission -
    // kept only for whatever legitimate use it has elsewhere, never used
    // below to compute influencer earnings/balance anymore.
    const d = await json(referralsRes);
    result.referrals = d.referrals || [];
    result.creditHistory = d.credit_history || [];
  }
  if (ok(subsRes)) {
    // Real influencer commission data - subscriptions actually tied to this
    // influencer via subscriptions.influencer_id, with a genuine monthly
    // rollup computed server-side (see GET /api/influencer/subscribers) -
    // replaces the old always-empty monthlyEarnings.
    const d = await json(subsRes);
    result.subscribers = d.subscribers || [];
    result.monthlyEarnings = d.monthlyEarnings || [];
  }
  if (ok(inactiveRes)) result.inactiveSubscribers = (await json(inactiveRes)).inactive || [];
  if (ok(notifRes)) {
    const d = await json(notifRes);
    result.notifications = d.notifications || [];
    // Real backend field is unreadCount (camelCase) - this used to read
    // unread_count (snake_case), which never existed on the response, so
    // the influencer bell badge was silently stuck at 0 forever.
    result.unreadCount = d.unreadCount || 0;
  }
  if (ok(pmRes)) result.paymentMethods = (await json(pmRes)).payment_methods || [];
  if (ok(wdRes)) result.withdrawals = (await json(wdRes)).withdrawals || [];

  return result;
};

// Called by the job-seeker dashboard shell right after login/profile load
// (for dual-role users) and on hover of "Switch to Influencer Mode", well
// before the click, so the module cache above is already warm by the time
// the user actually switches over.
export const prefetchInfluencerDashboard = async (token) => {
  if (influencerCache !== null || !token) return;
  try { influencerCache = await fetchInfluencerDashboardData(token); } catch (e) {}
};

const themes = {
  dark: {
    bg:'#050B18',bgSecondary:'#080F1F',bgCard:'#0D1526',bgCardHover:'#111D30',
    sidebar:'#080F1F',border:'#1A2940',borderHover:'#2A4A7F',
    text:'#F0F6FF',textMuted:'#7B90B2',textFaint:'#3D5270',
    accent:'#3B82F6',accentHover:'#2563EB',
    gold:'#F59E0B',goldLight:'rgba(245,158,11,0.15)',
    success:'#22C55E',danger:'#EF4444',warning:'#F97316',
    navBg:'rgba(8,15,31,0.95)',
    cardShadow:'0 1px 0 rgba(255,255,255,0.04) inset',
    chartGrid:'#1A2940',
  },
  light: {
    bg:'#FAFBFF',bgSecondary:'#F4F7FF',bgCard:'#FFFFFF',bgCardHover:'#F8FAFF',
    sidebar:'#FFFFFF',border:'#E2E8F0',borderHover:'#93C5FD',
    text:'#0F172A',textMuted:'#475569',textFaint:'#94A3B8',
    accent:'#2563EB',accentHover:'#1D4ED8',
    gold:'#D97706',goldLight:'rgba(217,119,6,0.10)',
    success:'#16A34A',danger:'#DC2626',warning:'#EA580C',
    navBg:'rgba(255,255,255,0.95)',
    cardShadow:'0 1px 3px rgba(0,0,0,0.08)',
    chartGrid:'#E2E8F0',
  },
};

const NIGERIAN_BANKS = [
  {name:'Access Bank',           code:'044'},
  {name:'Citibank Nigeria',      code:'023'},
  {name:'Ecobank Nigeria',       code:'050'},
  {name:'Fidelity Bank',         code:'070'},
  {name:'First Bank of Nigeria', code:'011'},
  {name:'FCMB',                  code:'214'},
  {name:'Globus Bank',           code:'00103'},
  {name:'GTBank',                code:'058'},
  {name:'Heritage Bank',         code:'030'},
  {name:'Keystone Bank',         code:'082'},
  {name:'Lotus Bank',            code:'303'},
  {name:'Parallex Bank',         code:'526'},
  {name:'Polaris Bank',          code:'076'},
  {name:'Providus Bank',         code:'101'},
  {name:'Stanbic IBTC Bank',     code:'221'},
  {name:'Standard Chartered',    code:'068'},
  {name:'Sterling Bank',         code:'232'},
  {name:'SunTrust Bank',         code:'100'},
  {name:'Titan Trust Bank',      code:'102'},
  {name:'Union Bank of Nigeria', code:'032'},
  {name:'UBA',                   code:'033'},
  {name:'Unity Bank',            code:'215'},
  {name:'Wema Bank',             code:'035'},
  {name:'Zenith Bank',           code:'057'},
  {name:'Kuda Bank',             code:'90267'},
  {name:'OPay',                  code:'999992'},
  {name:'PalmPay',               code:'999991'},
  {name:'Moniepoint',            code:'50515'},
  {name:'Carbon (Paylater)',     code:'565'},
  {name:'VFD Microfinance Bank', code:'566'},
  {name:'Rubies Bank',           code:'125'},
  {name:'Fairmoney',             code:'51318'},
  {name:'ALAT by Wema',          code:'035'},
  {name:'Sparkle Bank',          code:'51310'},
  {name:'9PSB',                  code:'120001'},
  {name:'MTN MoMo PSB',          code:'120003'},
  {name:'Airtel SmartCash PSB',  code:'120004'},
  {name:'Coronation Merchant Bank', code:'559'},
  {name:'FBNQuest Merchant Bank',   code:'060'},
  {name:'FSDH Merchant Bank',       code:'601'},
  {name:'Rand Merchant Bank',       code:'502'},
  {name:'Nova Merchant Bank',       code:'060002'},
];

// Payout methods are Nigerian bank accounts only - OPay/Kuda/Moniepoint/
// PalmPay are still fully supported, just selected as a bank from
// NIGERIAN_BANKS below (they're real NIBSS-registered institutions), not
// as separate wallet-type methods requiring a phone number instead of
// account verification.
const PAYMENT_METHOD_TYPES = [
  {id:'bank', label:'Nigerian Bank Account', icon:'🏦'},
];

const REPORT_MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

const NAV_ITEMS = [
  {id:'overview',    icon:'📊', label:'Overview'},
  {id:'links',       icon:'🏷️', label:'Coupon Code'},
  {id:'referrals',   icon:'👥', label:'My Referrals'},
  {id:'earnings',    icon:'💰', label:'Earnings'},
  {id:'withdrawals', icon:'💳', label:'Withdrawals'},
  {id:'reports',     icon:'📄', label:'Monthly Reports'},
  {id:'settings',    icon:'⚙️', label:'Settings'},
  {id:'switch',      icon:'💼', label:'Job Seeker Mode'},
];

export default function InfluencerDashboard() {
  const navigate = useNavigate();

  // ── Auth guard ─────────────────────────────────────────────────────────────
  const token = localStorage.getItem('vr-token');

  // ── Theme ──────────────────────────────────────────────────────────────────
  const { resolved, toggle } = useTheme();

  // ── UI State ───────────────────────────────────────────────────────────────
  // URL-backed nav state - refresh/back/forward all reflect the open tab.
  const { section: urlSection } = useParams();
  const activeNav    = urlSection || 'overview';
  const setActiveNav = (id) => navigate(id === 'overview' ? '/influencer-dashboard' : `/influencer-dashboard/${id}`);
  const [sidebarOpen,setSidebarOpen] = useState(false);
  // Mobile "More" sheet - same native-app bottom nav pattern as
  // UserDashboard.js, replacing the old hamburger-triggered full-screen
  // sidebar.
  const [moreOpen,setMoreOpen] = useState(false);
  // Bottom nav shows 4 primary tabs + More on a normal phone, but only 3 +
  // More on a genuinely narrow one - re-checked on resize/orientation change.
  const [bottomNavSlots,setBottomNavSlots] = useState(() => (typeof window!=='undefined' && window.innerWidth<=360) ? 3 : 4);
  useEffect(() => {
    const onResize = () => setBottomNavSlots(window.innerWidth<=360 ? 3 : 4);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  const [filter,setFilter]           = useState('All');
  const [reportMonth,setReportMonth] = useState(()=>new Date().toLocaleString('default',{month:'short'}));

  // ── API Data State ─────────────────────────────────────────────────────────
  // Seeded from the module-level cache when present (prefetched, or from an
  // earlier visit this session), so a cached open renders real data on the
  // very first paint instead of a blank shell that fills in a moment later.
  const [profile,setProfile]             = useState(influencerCache?.profile ?? null);
  // The real influencer_profiles row - commission_rate, total_referrals,
  // active_referrals, total_earnings, withdrawn_amount, available_balance -
  // the source of truth every financial card below now reads from.
  const [influencerProfile,setInfluencerProfile] = useState(influencerCache?.influencerProfile ?? null);
  const [referrals,setReferrals]         = useState(influencerCache?.referrals ?? []);
  const [subscribers,setSubscribers]     = useState(influencerCache?.subscribers ?? []);
  const [monthlyEarnings,setMonthlyEarnings] = useState(influencerCache?.monthlyEarnings ?? []);
  const [creditHistory,setCreditHistory] = useState(influencerCache?.creditHistory ?? []);
  const [paymentMethods,setPaymentMethods] = useState(influencerCache?.paymentMethods ?? []);
  const [withdrawals,setWithdrawals]     = useState(influencerCache?.withdrawals ?? []);
  const [notifications,setNotifications] = useState(influencerCache?.notifications ?? []);
  const [unreadCount,setUnreadCount]     = useState(influencerCache?.unreadCount ?? 0);
  const [loading,setLoading]             = useState(influencerCache === null);
  const [error,setError]                 = useState('');
  // ── Coupon code state (discount-at-checkout system) ──
  const [couponCode,setCouponCode]       = useState(influencerCache?.couponCode ?? '');
  const [couponInput,setCouponInput]     = useState(influencerCache?.couponCode ?? '');
  const [couponSaving,setCouponSaving]   = useState(false);
  const [couponMsg,setCouponMsg]         = useState('');
  const [codeCopied,setCodeCopied]       = useState(false);
  const [couponDiscountPct,setCouponDiscountPct] = useState(influencerCache?.couponDiscountPct ?? 10);
  const [inactiveSubscribers,setInactiveSubscribers] = useState(influencerCache?.inactiveSubscribers ?? []);
  const [broadcastCopied,setBroadcastCopied] = useState(false);
  const [linkCopied,setLinkCopied]           = useState(false);

  // ── Computed values from API data ──────────────────────────────────────────
  const influencerName  = profile?.name || profile?.full_name || localStorage.getItem('vr-fullname') || localStorage.getItem('vr-username') || 'Influencer';
  const isDualRole      = localStorage.getItem('vr-user-type') === 'both';

  // Every financial figure below reads directly from the real
  // influencer_profiles row (influencerProfile) - the same fields the
  // Admin's commission/bonus tools write to - instead of being recomputed
  // from an unrelated flat-credit referral system, which is what silently
  // hid admin-added bonuses before. total_referrals/active_referrals here
  // are real counts the backend already maintains for the Admin's own
  // Influencers table; falls back to 0 only while the profile hasn't
  // loaded yet, never as a substitute calculation.
  const commissionRate   = influencerProfile?.commission_rate ?? 20;
  const totalReferrals    = influencerProfile?.total_referrals ?? 0;
  const activeSubscribers = influencerProfile?.active_referrals ?? 0;
  const totalEarnings     = Number(influencerProfile?.total_earnings || 0);
  const totalWithdrawn    = Number(influencerProfile?.withdrawn_amount || 0);
  const pendingWithdrawal = Number(influencerProfile?.pending_withdrawal || 0);
  const availableBalance  = Number(influencerProfile?.available_balance || 0);
  // What the backend actually validates a withdrawal request against
  // (see POST /api/referrals/withdraw) - available_balance minus whatever
  // is already tied up in pending requests, so the UI doesn't approve an
  // amount the server would then reject.
  const effectiveAvailableBalance = Math.max(0, availableBalance - pendingWithdrawal);
  const thisMonthEarnings = monthlyEarnings.length
    ? (monthlyEarnings[monthlyEarnings.length-1]?.earnings || 0)
    : 0;

  const today = new Date().toLocaleDateString('en-NG',{
    weekday:'long',day:'numeric',month:'long',year:'numeric',
  });

  const t = themes[resolved];
  const [siteSettings, setSiteSettings] = useState(() => getCachedSettings());
  const minWithdrawal = Number(siteSettings?.min_withdrawal) || 5000;

  // ── Withdrawal modal state ─────────────────────────────────────────────────
  const [showAddMethod,setShowAddMethod]         = useState(false);
  const [showWithdrawModal,setShowWithdrawModal] = useState(false);
  const [addMethodForm,setAddMethodForm]         = useState({
    type:'bank',bank:'',accountNumber:'',accountName:'',agreed:false,
    verifying:false,verified:false,unverifiable:false,nameMismatch:false,registeredName:'',verificationToken:'',saving:false,
  });
  const [withdrawForm,setWithdrawForm] = useState({methodId:'',amount:''});
  const [withdrawStep,setWithdrawStep] = useState(1);
  const [withdrawSuccess,setWithdrawSuccess] = useState(false);

  // ── Settings form state ────────────────────────────────────────────────────
  const [settingsForm,setSettingsForm] = useState({
    full_name:'',email:'',whatsapp:'',social_handle:'',social_platform:'',bio:'',
  });
  const [settingsSaving,setSettingsSaving] = useState(false);
  const [settingsMsg,setSettingsMsg]       = useState('');
  const [profileDropdown,setProfileDropdown] = useState(false);

  // ── Auth redirect (must be after all hooks) ───────────────────────────────
  useEffect(()=>{
    if (!token) { navigate('/login'); return; }
    const userType = localStorage.getItem('vr-user-type');
    if (userType !== 'influencer' && userType !== 'both') {
      navigate('/dashboard');
    }
  },[token, navigate]);

  // ── Load all data ──────────────────────────────────────────────────────────
  // Only blocks on the spinner for a true first load (no cache yet, no
  // prefetch already in flight). If cached data is already showing, this
  // refreshes silently in the background instead of flashing a spinner.
  const loadData = useCallback(async (silent) => {
    if (!silent && influencerCache === null) { setLoading(true); setError(''); }
    try {
      const result = await fetchInfluencerDashboardData(token);
      influencerCache = result;

      setProfile(result.profile);
      setInfluencerProfile(result.influencerProfile);
      if (result.settingsForm) setSettingsForm(result.settingsForm);
      if (result.couponCode) { setCouponCode(result.couponCode); setCouponInput(result.couponCode); }
      if (result.siteSettings) {
        setSiteSettings(result.siteSettings);
        setCachedSettings(result.siteSettings);
      }
      if (result.couponDiscountPct) setCouponDiscountPct(result.couponDiscountPct);
      setReferrals(result.referrals);
      setSubscribers(result.subscribers);
      setMonthlyEarnings(result.monthlyEarnings);
      setCreditHistory(result.creditHistory);
      setInactiveSubscribers(result.inactiveSubscribers);
      setNotifications(result.notifications);
      setUnreadCount(result.unreadCount);
      setPaymentMethods(result.paymentMethods);
      setWithdrawals(result.withdrawals);
    } catch (err) {
      if (!silent) setError('Unable to load dashboard data. Please refresh.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(()=>{
    loadData();
    const id=setInterval(()=>loadData(true),45000);
    return ()=>clearInterval(id);
  },[loadData]);

  // ── Handlers ───────────────────────────────────────────────────────────────
  const handleLogout = () => performLogout();

  // Verify bank account name via Flutterwave.
  const handleVerifyAccount = async () => {
    if (!addMethodForm.accountNumber || !addMethodForm.bank) return;
    setAddMethodForm(f=>({...f,verifying:true,unverifiable:false}));
    try {
      const res = await fetch(`${API}/payment/verify-account`, {
        method:'POST',
        headers:{ Authorization:`Bearer ${token}`,'Content-Type':'application/json' },
        body: JSON.stringify({
          account_number: addMethodForm.accountNumber,
          bank_code: NIGERIAN_BANKS.find(b=>b.name===addMethodForm.bank)?.code || '',
          bank_name: addMethodForm.bank,
        }),
      });
      const d = await res.json().catch(()=>({}));
      if (res.ok && d.account_name) {
        // name_match:false means Flutterwave confirmed the account is REAL,
        // but the name on it doesn't resemble the influencer's own
        // registered name at all - most likely a typo'd account number that
        // happens to resolve to a stranger's account. Unlike the
        // "unverifiable bank" case below (where Flutterwave genuinely can't
        // check at all), here it COULD check and the result doesn't match -
        // so this is a hard block, not an override the user can click past.
        if (d.name_match === false) {
          setAddMethodForm(f=>({...f,verifying:false,verified:false,nameMismatch:true,accountName:d.account_name,registeredName:d.registered_name||''}));
        } else {
          // verification_token is required at save time (see
          // handleAddMethod) - the backend re-checks it instead of trusting
          // a client-supplied is_verified flag directly.
          setAddMethodForm(f=>({...f,verifying:false,verified:true,accountName:d.account_name,nameMismatch:false,verificationToken:d.verification_token||''}));
        }
      } else if (d.unverifiable) {
        // This specific bank isn't in the verification provider's
        // registry - not the same as a wrong account number, so it gets
        // its own honest "confirm it yourself and proceed" path instead
        // of being treated as a failed verification.
        setAddMethodForm(f=>({...f,verifying:false,verified:false,unverifiable:true}));
      } else {
        setAddMethodForm(f=>({...f,verifying:false,verified:false,unverifiable:false}));
        alert(d.message || 'Could not verify this account. Please check the details and try again.');
      }
    } catch {
      setAddMethodForm(f=>({...f,verifying:false,verified:false}));
      alert('Network error verifying account. Please try again.');
    }
  };

  const handleAddMethod = async () => {
    if (!addMethodForm.agreed || !addMethodForm.verified) return;
    setAddMethodForm(f=>({...f,saving:true}));
    try {
      const res = await fetch(`${API}/profile/payment-method`, {
        method:'POST',
        headers:{ Authorization:`Bearer ${token}`,'Content-Type':'application/json' },
        body: JSON.stringify({
          bank:          addMethodForm.bank,
          bank_code:     NIGERIAN_BANKS.find(b=>b.name===addMethodForm.bank)?.code || '',
          account_number:addMethodForm.accountNumber,
          // If the user proceeded via the "unverifiable bank" override,
          // accountName is empty - the account_name sent here is just what
          // gets displayed/stored, never trusted as proof of verification
          // by the backend (which requires verification_token instead; see
          // paymentMethodsController.js addPaymentMethod).
          account_name:  addMethodForm.accountName || addMethodForm.bank,
          verification_token: addMethodForm.verificationToken || '',
          is_default:    paymentMethods.length === 0,
        }),
      });
      if (res.ok) {
        await loadData();
        setShowAddMethod(false);
        setAddMethodForm({type:'bank',bank:'',accountNumber:'',accountName:'',agreed:false,verifying:false,verified:false,unverifiable:false,nameMismatch:false,registeredName:'',verificationToken:'',saving:false});
      } else {
        const d = await res.json();
        alert(d.message || 'Failed to save payment method');
        setAddMethodForm(f=>({...f,saving:false}));
      }
    } catch {
      alert('Network error. Please try again.');
      setAddMethodForm(f=>({...f,saving:false}));
    }
  };

  const handleDeleteMethod = async (methodId) => {
    if (!window.confirm('Remove this payment method?')) return;
    try {
      const res = await fetch(`${API}/profile/payment-method/${methodId}`, {
        method:'DELETE',
        headers:{ Authorization:`Bearer ${token}` },
      });
      if (res.ok) await loadData();
    } catch { alert('Failed to remove. Please try again.'); }
  };

  const handleSetDefaultMethod = async (methodId) => {
    try {
      const res = await fetch(`${API}/profile/payment-method/${methodId}/default`, {
        method:'PUT',
        headers:{ Authorization:`Bearer ${token}` },
      });
      if (res.ok) await loadData();
    } catch { alert('Failed to update. Please try again.'); }
  };

  const handleWithdrawSubmit = async () => {
    if (!withdrawForm.amount || Number(withdrawForm.amount) < minWithdrawal) return;
    setWithdrawStep(2);
    try {
      const res = await fetch(`${API}/referrals/withdraw`, {
        method:'POST',
        headers:{ Authorization:`Bearer ${token}`,'Content-Type':'application/json' },
        body: JSON.stringify({
          amount:            Number(withdrawForm.amount),
          payment_method_id: withdrawForm.methodId,
        }),
      });
      if (res.ok) {
        setWithdrawStep(3);
        setWithdrawSuccess(true);
        await loadData();
      } else {
        const d = await res.json();
        setWithdrawStep(1);
        alert(d.message || 'Withdrawal request failed. Please try again.');
      }
    } catch {
      setWithdrawStep(1);
      alert('Network error. Please try again.');
    }
  };

  const handleSaveSettings = async () => {
    setSettingsSaving(true);
    setSettingsMsg('');
    try {
      const res = await fetch(`${API}/profile`, {
        method:'PUT',
        headers:{ Authorization:`Bearer ${token}`,'Content-Type':'application/json' },
        body: JSON.stringify({
          // Social handle/platform/bio are locked post-approval (see the
          // Social Media Profile card above) and never sent from here.
          // Name is NOT sent - it's permanently locked once an influencer
          // application is on file (see profileController.js), the input
          // above is now disabled to match, and this dashboard is only ever
          // reachable by someone who has applied.
          whatsapp: settingsForm.whatsapp,
        }),
      });
      if (res.ok) {
        localStorage.setItem('vr-fullname', settingsForm.full_name);
        setSettingsMsg('✅ Changes saved successfully!');
        await loadData();
      } else {
        const d = await res.json();
        setSettingsMsg('❌ ' + (d.message || 'Failed to save changes.'));
      }
    } catch {
      setSettingsMsg('❌ Network error. Please try again.');
    } finally {
      setSettingsSaving(false);
      setTimeout(()=>setSettingsMsg(''),4000);
    }
  };

  // ── Save coupon code (discount-at-checkout system) ──
  const handleSaveCoupon = async () => {
    const code = couponInput.toUpperCase().trim();
    if (!code) { setCouponMsg('❌ Please enter a code'); return; }
    if (!/^[A-Z0-9]{3,20}$/.test(code)) { setCouponMsg('❌ Use 3-20 letters/numbers only, no spaces'); return; }
    setCouponSaving(true);
    setCouponMsg('');
    try {
      const res = await fetch(`${API}/influencer/coupon`, {
        method:'POST',
        headers:{ Authorization:`Bearer ${token}`,'Content-Type':'application/json' },
        body: JSON.stringify({ coupon_code: code }),
      });
      const d = await res.json();
      if (res.ok) {
        setCouponCode(code);
        setCouponMsg(`✅ Coupon code ${code} is now active!`);
      } else {
        setCouponMsg('❌ ' + (d.message || 'Failed to save coupon code.'));
      }
    } catch {
      setCouponMsg('❌ Network error. Please try again.');
    } finally {
      setCouponSaving(false);
      setTimeout(()=>setCouponMsg(''),4000);
    }
  };

  // Build shareable promo message with coupon code
  const buildPromoMessage = () => {
    const discount = couponDiscountPct;
    return 'Looking for a legitimate remote job that pays in USD? VipRemota verifies every listing so you never get scammed. Use my code ' + couponCode + ' for ' + discount + '% off your first month! Sign up: https://vipremota.com/pricing';
  };

  // ── Derived / filtered data ────────────────────────────────────────────────
  // `subscribers` (real coupon-driven commission data, see
  // GET /api/influencer/subscribers) - not `referrals`, the unrelated
  // flat-credit "refer a friend" list, which was being shown here before.
  const filteredReferrals  = filter==='All' ? subscribers : subscribers.filter(r=>r.status===filter);
  const selectedMethod     = paymentMethods.find(m=>m.id===withdrawForm.methodId) || paymentMethods[0];
  const reportData         = monthlyEarnings.find(m=>m.month===reportMonth) || { referrals:0, revenue:0, earnings:0 };
  const reportActiveReferrals = subscribers.filter(r=>r.status==='Active');

  // ── Style helpers ──────────────────────────────────────────────────────────
  const card = {
    background:t.bgCard,border:`1px solid ${t.border}`,
    borderRadius:'16px',padding:'24px',boxShadow:t.cardShadow,
  };
  const goldCard = {
    background:`linear-gradient(135deg,${t.gold}15,${t.gold}05)`,
    border:`1px solid ${t.gold}30`,borderRadius:'16px',padding:'24px',
  };
  const sLbl = {
    fontSize:'11px',fontWeight:700,letterSpacing:'2px',
    textTransform:'uppercase',color:t.textFaint,
    marginBottom:'16px',display:'block',
  };
  const iStyle = {
    width:'100%',padding:'11px 14px',background:t.bgSecondary,
    border:`1px solid ${t.border}`,borderRadius:'10px',color:t.text,
    // 16px, not 14px - anything smaller makes iOS Safari auto-zoom in on
    // focus regardless of the viewport meta, and with pinch/double-tap
    // zoom now disabled site-wide there's no way for the user to zoom
    // back out. Global CSS forces this for other inputs, but this object
    // is spread into inline styles which win over that rule.
    fontSize:'16px',outline:'none',fontFamily:'inherit',boxSizing:'border-box',
  };

  const QuickWithdrawBtn = ({small}) => (
    <button
      onClick={()=>{
        setShowWithdrawModal(true);
        setWithdrawStep(1);
        setWithdrawSuccess(false);
        const def = paymentMethods.find(m=>m.is_default) || paymentMethods[0];
        if(def) setWithdrawForm(f=>({...f,methodId:def.id}));
      }}
      style={{
        padding:small?'8px 16px':'11px 20px',
        background:`linear-gradient(135deg,${t.gold},#FBBF24)`,
        color:'#fff',border:'none',borderRadius:'10px',
        fontSize:small?'13px':'14px',fontWeight:700,cursor:'pointer',
        fontFamily:'inherit',boxShadow:`0 4px 12px ${t.gold}35`,
        display:'flex',alignItems:'center',gap:'6px',flexShrink:0,
        transition:'all 0.2s',
      }}>
      💳 {small?'Withdraw':'Request Withdrawal'}
    </button>
  );

  // ── Loading / error states ─────────────────────────────────────────────────
  if (!token) return null;

  if (loading) return (
    <div style={{minHeight:'100vh',background:'#050B18',display:'flex',alignItems:'center',justifyContent:'center',flexDirection:'column',gap:'16px'}}>
      <div style={{width:'44px',height:'44px',border:'3px solid rgba(245,158,11,0.2)',borderTopColor:'#F59E0B',borderRadius:'50%',animation:'spin 0.8s linear infinite'}}/>
      <style>{`@keyframes spin{to{transform:rotate(360deg);}}`}</style>
      <p style={{color:'#7B90B2',fontSize:'14px'}}>Loading your dashboard...</p>
    </div>
  );

  if (error) return (
    <div style={{minHeight:'100vh',background:'#050B18',display:'flex',alignItems:'center',justifyContent:'center',flexDirection:'column',gap:'16px',padding:'24px'}}>
      <p style={{fontSize:'36px'}}>⚠️</p>
      <p style={{color:'#F0F6FF',fontSize:'18px',fontWeight:700,textAlign:'center'}}>{error}</p>
      <button onClick={loadData} style={{padding:'12px 28px',background:'#3B82F6',color:'#fff',border:'none',borderRadius:'10px',fontSize:'14px',fontWeight:700,cursor:'pointer'}}>Retry</button>
    </div>
  );

  // ── RENDER ─────────────────────────────────────────────────────────────────
  return (
    <div style={{minHeight:'100vh',background:t.bg,color:t.text,fontFamily:"'Inter',-apple-system,sans-serif",transition:'background 0.3s,color 0.3s',display:'flex',flexDirection:'column'}}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700;800;900&display=swap');
        *,*::before,*::after{box-sizing:border-box;margin:0;padding:0;}
        .inf-sidebar-link{display:flex;align-items:center;gap:12px;padding:11px 16px;border-radius:10px;cursor:pointer;transition:all 0.2s;border:none;background:none;width:100%;text-align:left;font-family:inherit;font-size:14px;font-weight:500;color:${t.textMuted};}
        .inf-sidebar-link:hover{background:${t.bgCardHover};color:${t.text};}
        .inf-sidebar-link.active{background:${t.gold}18;color:${t.gold};font-weight:600;}
        .inf-stat-card{background:${t.bgCard};border:1px solid ${t.border};border-radius:14px;padding:20px;transition:all 0.2s;box-shadow:${t.cardShadow};}
        .inf-stat-card:hover{border-color:${t.gold}40;transform:translateY(-2px);}
        .inf-stat-card:focus-visible{outline:2px solid ${t.gold};outline-offset:2px;}
        .inf-stat-arrow{opacity:0;transition:opacity 0.15s;}
        .inf-stat-card:hover .inf-stat-arrow,.inf-stat-card:focus-visible .inf-stat-arrow{opacity:1;}
        @media (hover:none){.inf-stat-arrow{opacity:0.5;}}
        .inf-btn-gold{background:linear-gradient(135deg,${t.gold},#FBBF24);color:#fff;border:none;border-radius:10px;padding:11px 20px;font-size:14px;font-weight:700;cursor:pointer;transition:all 0.2s;font-family:inherit;box-shadow:0 4px 12px ${t.gold}35;}
        .inf-btn-gold:hover{transform:translateY(-1px);box-shadow:0 6px 20px ${t.gold}45;}
        .inf-btn-outline{background:transparent;color:${t.textMuted};border:1px solid ${t.border};border-radius:10px;padding:11px 20px;font-size:14px;font-weight:600;cursor:pointer;transition:all 0.2s;font-family:inherit;}
        .inf-btn-outline:hover{border-color:${t.gold};color:${t.gold};}
        .inf-btn-accent{background:${t.accent};color:#fff;border:none;border-radius:10px;padding:11px 20px;font-size:14px;font-weight:600;cursor:pointer;transition:all 0.2s;font-family:inherit;}
        .inf-btn-accent:hover{background:${t.accentHover};}
        .inf-btn-danger{background:none;color:${t.danger};border:1px solid ${t.danger};border-radius:10px;padding:11px 16px;min-height:40px;box-sizing:border-box;font-size:13px;font-weight:600;cursor:pointer;font-family:inherit;}
        ::-webkit-scrollbar{width:4px;}
        ::-webkit-scrollbar-track{background:${t.bg};}
        ::-webkit-scrollbar-thumb{background:${t.border};border-radius:4px;}
        @keyframes fadeIn{from{opacity:0;transform:translateY(8px);}to{opacity:1;transform:translateY(0);}}
        .inf-fade{animation:fadeIn 0.3s ease;}
        @keyframes spin{to{transform:rotate(360deg);}}
        @media print{
          .inf-no-print{display:none!important;}
          body{background:#fff!important;color:#000!important;}
        }
        @media(max-width:768px){
          .inf-sidebar{display:none!important;}
          .inf-bottom-nav{display:flex!important;}
          .inf-main-content{padding-bottom:78px!important;}
          /* The global WhatsApp bubble (App.js) is fixed bottom:20/right:20
             sitewide - directly under the new bottom nav's "More" button on
             these dashboards specifically, so it's lifted clear of the bar
             only while one of these pages is mounted. */
          .vr-whatsapp-btn{bottom:88px!important;}
          .inf-stats-grid{grid-template-columns:repeat(2,1fr)!important;}
          .inf-charts-grid{grid-template-columns:1fr!important;}
          .inf-two-col{grid-template-columns:1fr!important;}
          .inf-three-col{grid-template-columns:1fr!important;}
          .inf-table-wrap{overflow-x:auto;}
          .inf-profile-name{display:none!important;}
          .inf-profile-dropdown{right:-8px!important;width:calc(100vw - 32px)!important;max-width:260px!important;}
          /* On a dual-role account, the header packs in the mobile menu
             button, logo, "Switch to Job Seeker" button, theme toggle,
             notification bell and profile avatar all at once - at the
             desktop padding/gap values that's too many controls for a
             narrow phone's width, pushing the bell/profile off past the
             right edge. Tightening the header's own side padding and the
             gap between its controls (not any individual control's own
             size) buys back exactly the room needed without cramming
             anything together. */
          .inf-header{padding:0 12px!important;gap:8px!important;}
          .inf-header-right{gap:6px!important;}
        }
        @media(max-width:400px){
          .inf-header{padding:0 8px!important;gap:6px!important;}
          .inf-header-right{gap:4px!important;}
          .inf-bnav-btn{padding-left:0!important;padding-right:0!important;}
          .inf-bnav-icon{font-size:16px!important;width:30px!important;height:24px!important;}
          .inf-bnav-label{font-size:9.5px!important;}
        }
      `}</style>

      {/* NAVBAR */}
      <header className="inf-no-print inf-header" style={{position:'fixed',top:0,left:0,right:0,zIndex:100,height:'64px',background:t.navBg,backdropFilter:'blur(16px)',borderBottom:`1px solid ${t.border}`,display:'flex',alignItems:'center',padding:'0 24px',gap:'16px'}}>
        <div style={{flexShrink:0}}>
          <BrandLogo siteSettings={siteSettings} mode={resolved} accentColor={t.gold} height={28} mobileHeight={22} />
        </div>
        {isDualRole&&(
          <button onClick={()=>navigate('/dashboard')} title="Switch to Job Seeker Mode"
            style={{display:'flex',alignItems:'center',justifyContent:'center',width:'40px',height:'40px',background:'rgba(59,130,246,0.08)',border:'1px solid rgba(59,130,246,0.3)',borderRadius:'8px',cursor:'pointer',fontSize:'18px',flexShrink:0,transition:'all 0.2s'}}
            onMouseEnter={e=>{e.currentTarget.style.background='rgba(59,130,246,0.18)';e.currentTarget.style.borderColor='rgba(59,130,246,0.6)';}}
            onMouseLeave={e=>{e.currentTarget.style.background='rgba(59,130,246,0.08)';e.currentTarget.style.borderColor='rgba(59,130,246,0.3)';}}>
            💼
          </button>
        )}
        <div className="inf-header-right" style={{marginLeft:'auto',display:'flex',alignItems:'center',gap:'12px'}}>
          <button onClick={toggle} className="inf-theme-toggle" style={{minWidth:'40px',minHeight:'40px',display:'flex',alignItems:'center',justifyContent:'center',borderRadius:10,border:`1px solid ${t.border}`,background:'none',color:t.text,cursor:'pointer',fontSize:16}}>
            {resolved==='dark'?'☀️':'🌙'}
          </button>
          <NotificationCenter
            notifications={notifications}
            unreadCount={unreadCount}
            token={token}
            notificationsBase={`${API}/notifications`}
            t={t}
            accentColor={t.gold}
            onNotificationsChange={(next)=>{ setNotifications(next); setUnreadCount(next.filter(n=>!n.is_read).length); }}
          />

          {/* ── PROFILE DROPDOWN ── */}
          <div style={{position:'relative'}}>
            <button
              onClick={()=>setProfileDropdown(o=>!o)}
              style={{display:'flex',alignItems:'center',gap:'10px',cursor:'pointer',background:'none',border:'none',fontFamily:'inherit',padding:'4px 8px 4px 4px',borderRadius:'12px',transition:'background 0.2s'}}
              onMouseEnter={e=>e.currentTarget.style.background=t.bgCardHover}
              onMouseLeave={e=>e.currentTarget.style.background='none'}
            >
              <div style={{width:'36px',height:'36px',borderRadius:'50%',background:`linear-gradient(135deg,${t.gold},#D97706)`,display:'flex',alignItems:'center',justifyContent:'center',fontWeight:700,fontSize:'14px',color:'#fff',flexShrink:0}}>{influencerName[0]}</div>
              <div className="inf-profile-name" style={{display:'flex',flexDirection:'column',textAlign:'left'}}>
                <span style={{fontSize:'13px',fontWeight:700,color:t.text,lineHeight:1}}>{influencerName}</span>
                <span style={{fontSize:'11px',fontWeight:700,color:t.gold,marginTop:'2px',background:`${t.gold}18`,padding:'2px 7px',borderRadius:'20px',display:'inline-block'}}>INFLUENCER</span>
              </div>
              <span style={{fontSize:'11px',color:t.textFaint,marginLeft:'2px',transform:profileDropdown?'rotate(180deg)':'rotate(0deg)',transition:'transform 0.2s',display:'inline-block'}}>▼</span>
            </button>

            {profileDropdown&&(
              <>
                <div onClick={()=>setProfileDropdown(false)} style={{position:'fixed',inset:0,zIndex:198}}/>
                <div className="inf-profile-dropdown" style={{position:'absolute',top:'calc(100% + 8px)',right:0,width:'220px',background:t.bgCard,border:`1px solid ${t.border}`,borderRadius:'16px',boxShadow:'0 16px 48px rgba(0,0,0,0.2)',zIndex:199,overflow:'hidden',animation:'fadeInDown 0.15s ease'}}>
                  <style>{`@keyframes fadeInDown{from{opacity:0;transform:translateY(-6px);}to{opacity:1;transform:translateY(0);}}`}</style>

                  {/* Header */}
                  <div style={{padding:'16px',borderBottom:`1px solid ${t.border}`,background:t.bgSecondary}}>
                    <div style={{display:'flex',alignItems:'center',gap:'10px'}}>
                      <div style={{width:'40px',height:'40px',borderRadius:'50%',flexShrink:0,background:`linear-gradient(135deg,${t.gold},#D97706)`,display:'flex',alignItems:'center',justifyContent:'center',fontWeight:700,fontSize:'16px',color:'#fff'}}>{influencerName[0]}</div>
                      <div>
                        <p style={{fontSize:'13px',fontWeight:700,color:t.text,marginBottom:'4px'}}>{influencerName}</p>
                        <div style={{display:'flex',alignItems:'center',gap:'6px'}}>
                          <span style={{fontSize:'11px',fontWeight:700,color:t.gold,background:`${t.gold}18`,padding:'2px 8px',borderRadius:'20px'}}>INFLUENCER</span>
                          <span style={{fontSize:'11px',fontWeight:700,color:t.success,background:`${t.success}15`,padding:'2px 8px',borderRadius:'20px'}}>{commissionRate}%</span>
                        </div>
                      </div>
                    </div>
                    {/* Balance mini display */}
                    <div style={{marginTop:'12px',padding:'10px 12px',background:t.bgCard,border:`1px solid ${t.gold}30`,borderRadius:'10px',display:'flex',justifyContent:'space-between',alignItems:'center'}}>
                      <span style={{fontSize:'11px',color:t.textFaint,fontWeight:600}}>Available Balance</span>
                      <span style={{fontSize:'14px',fontWeight:800,color:t.gold}}>₦{availableBalance.toLocaleString()}</span>
                    </div>
                  </div>

                  {/* Menu items */}
                  <div style={{padding:'8px'}}>
                    {[
                      {icon:'📊', label:'Overview',          action:()=>{setActiveNav('overview');    setProfileDropdown(false);}},
                      {icon:'👥', label:'My Referrals',      action:()=>{setActiveNav('referrals');   setProfileDropdown(false);}},
                      {icon:'💰', label:'Earnings',          action:()=>{setActiveNav('earnings');    setProfileDropdown(false);}},
                      {icon:'💳', label:'Withdrawals',       action:()=>{setActiveNav('withdrawals'); setProfileDropdown(false);}},
                      {icon:'⚙️', label:'Settings',          action:()=>{setActiveNav('settings');    setProfileDropdown(false);}},
                    ].map((item,i)=>(
                      <button key={i} onClick={item.action} style={{width:'100%',display:'flex',alignItems:'center',gap:'10px',padding:'10px 12px',borderRadius:'10px',cursor:'pointer',background:'none',border:'none',fontFamily:'inherit',fontSize:'13px',fontWeight:500,color:t.textMuted,transition:'all 0.15s',textAlign:'left'}}
                        onMouseEnter={e=>{e.currentTarget.style.background=t.bgCardHover;e.currentTarget.style.color=t.text;}}
                        onMouseLeave={e=>{e.currentTarget.style.background='none';e.currentTarget.style.color=t.textMuted;}}>
                        <span style={{fontSize:'15px'}}>{item.icon}</span>
                        <span>{item.label}</span>
                      </button>
                    ))}

                    {isDualRole&&(
                      <button onClick={()=>navigate('/dashboard')} style={{width:'100%',display:'flex',alignItems:'center',gap:'10px',padding:'10px 12px',borderRadius:'10px',cursor:'pointer',background:'none',border:'none',fontFamily:'inherit',fontSize:'13px',fontWeight:500,color:t.accent,transition:'all 0.15s',textAlign:'left'}}
                        onMouseEnter={e=>e.currentTarget.style.background=`${t.accent}12`}
                        onMouseLeave={e=>e.currentTarget.style.background='none'}>
                        <span style={{fontSize:'15px'}}>💼</span>
                        <span>Switch to Job Seeker</span>
                      </button>
                    )}

                    <div style={{height:'1px',background:t.border,margin:'6px 0'}}/>

                    {/* Logout */}
                    <button onClick={handleLogout} style={{width:'100%',display:'flex',alignItems:'center',gap:'10px',padding:'10px 12px',borderRadius:'10px',cursor:'pointer',background:'none',border:'none',fontFamily:'inherit',fontSize:'13px',fontWeight:600,color:t.danger,transition:'all 0.15s',textAlign:'left'}}
                      onMouseEnter={e=>e.currentTarget.style.background=`${t.danger}12`}
                      onMouseLeave={e=>e.currentTarget.style.background='none'}>
                      <span style={{fontSize:'15px'}}>🚪</span>
                      <span>Logout</span>
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      </header>

      {/* ── MOBILE BOTTOM NAV ── same native-app pattern as UserDashboard.js:
          4 most-used destinations always visible, everything else behind
          "More". Desktop keeps the existing left sidebar untouched. */}
      {(() => {
        const BOTTOM_NAV_PRIMARY = ['overview','referrals','earnings','withdrawals'];
        // Explicit labels - naively taking the first word of the full label
        // ("My Referrals" -> "My") read as broken/truncated, not intentional.
        // Priority-ordered - on a genuinely narrow screen (bottomNavSlots===3)
        // only the first 3 stay in the bar, the 4th falls back into More.
        const visiblePrimaryIds = BOTTOM_NAV_PRIMARY.slice(0, bottomNavSlots);
        const primaryItems = visiblePrimaryIds.map(id=>NAV_ITEMS.find(n=>n.id===id)).filter(Boolean);
        const moreItems    = NAV_ITEMS.filter(n=>!visiblePrimaryIds.includes(n.id) && (n.id!=='switch'||isDualRole));

        return (
          <>
            <nav className="inf-bottom-nav inf-no-print" style={{
              display:'none', position:'fixed', left:0, right:0, bottom:0, zIndex:170,
              background:t.navBg, backdropFilter:'blur(16px)', borderTop:`1px solid ${t.border}`,
              paddingBottom:'env(safe-area-inset-bottom)',
            }}>
              {primaryItems.map(item=>{
                const active = activeNav===item.id;
                return (
                  <button key={item.id} onClick={()=>{ setActiveNav(item.id); setMoreOpen(false); }}
                    className="inf-bnav-btn"
                    style={{
                      flex:1, display:'flex', flexDirection:'column', alignItems:'center', gap:'3px',
                      padding:'7px 2px 6px', background:'none', border:'none', cursor:'pointer',
                      fontFamily:'inherit', color:active?t.gold:t.textMuted, minWidth:0,
                    }}>
                    <span className="inf-bnav-icon" style={{
                      fontSize:'18px', lineHeight:1, width:'34px', height:'26px',
                      display:'flex', alignItems:'center', justifyContent:'center', borderRadius:'12px',
                      background:active?`${t.gold}18`:'transparent', transition:'background 0.2s',
                    }}>{item.icon}</span>
                    <span className="inf-bnav-label" style={{fontSize:'10.5px',fontWeight:active?700:500,lineHeight:1.2,textAlign:'center'}}>{item.label}</span>
                  </button>
                );
              })}
              <button onClick={()=>setMoreOpen(true)} className="inf-bnav-btn" style={{
                flex:1, display:'flex', flexDirection:'column', alignItems:'center', gap:'3px',
                padding:'7px 2px 6px', background:'none', border:'none', cursor:'pointer',
                fontFamily:'inherit', color:moreOpen?t.gold:t.textMuted, position:'relative', minWidth:0,
              }}>
                <span className="inf-bnav-icon" style={{
                  fontSize:'18px', lineHeight:1, width:'34px', height:'26px',
                  display:'flex', alignItems:'center', justifyContent:'center', borderRadius:'12px',
                  background:moreOpen?`${t.gold}18`:'transparent', transition:'background 0.2s',
                }}>☰</span>
                <span className="inf-bnav-label" style={{fontSize:'10.5px',fontWeight:moreOpen?700:500,lineHeight:1.2,whiteSpace:'nowrap'}}>More</span>
                {unreadCount>0&&(
                  <span style={{position:'absolute',top:1,right:'18%',width:8,height:8,borderRadius:'50%',background:t.danger}}/>
                )}
              </button>
            </nav>

            {/* ── MORE SHEET ── */}
            {moreOpen&&(
              <div onClick={()=>setMoreOpen(false)} style={{
                position:'fixed',inset:0,zIndex:180,background:'rgba(0,0,0,0.5)',backdropFilter:'blur(4px)',
                display:'flex',alignItems:'flex-end',
              }}>
                <div onClick={e=>e.stopPropagation()} style={{
                  width:'100%', maxHeight:'75vh', overflowY:'auto', background:t.sidebar,
                  borderTopLeftRadius:'20px', borderTopRightRadius:'20px', padding:'10px 12px 20px',
                  paddingBottom:'calc(20px + env(safe-area-inset-bottom))',
                }}>
                  <div style={{width:'36px',height:'4px',borderRadius:'3px',background:t.border,margin:'4px auto 14px'}}/>
                  <span style={{...sLbl,paddingLeft:'8px'}}>MORE</span>
                  <div style={{display:'grid',gridTemplateColumns:'repeat(3,1fr)',gap:'10px',marginTop:'12px',marginBottom:'8px'}}>
                    {moreItems.map(item=>{
                      const active = activeNav===item.id;
                      const isSwitch = item.id==='switch';
                      return (
                        <button key={item.id} onClick={()=>{
                          if(isSwitch){ setMoreOpen(false); navigate('/dashboard'); }
                          else{ setActiveNav(item.id); setMoreOpen(false); }
                        }} style={{
                          display:'flex', flexDirection:'column', alignItems:'center', gap:'8px',
                          padding:'14px 6px', borderRadius:'14px', cursor:'pointer', fontFamily:'inherit',
                          border:`1px solid ${isSwitch?'rgba(59,130,246,0.35)':active?t.gold:t.border}`,
                          background:isSwitch?'rgba(59,130,246,0.08)':active?`${t.gold}12`:t.bgCard,
                        }}>
                          <span style={{fontSize:'22px',lineHeight:1}}>{item.icon}</span>
                          <span style={{fontSize:'11px',fontWeight:(active||isSwitch)?700:600,color:isSwitch?t.accent:active?t.gold:t.text,textAlign:'center',lineHeight:1.3}}>{item.label}</span>
                        </button>
                      );
                    })}
                    <button onClick={handleLogout}
                      style={{
                        display:'flex', flexDirection:'column', alignItems:'center', gap:'8px',
                        padding:'14px 6px', borderRadius:'14px', cursor:'pointer', fontFamily:'inherit',
                        border:`1px solid ${t.danger}30`, background:`${t.danger}0D`,
                      }}>
                      <span style={{fontSize:'22px',lineHeight:1}}>🚪</span>
                      <span style={{fontSize:'11px',fontWeight:700,color:t.danger,textAlign:'center',lineHeight:1.3}}>Logout</span>
                    </button>
                  </div>
                </div>
              </div>
            )}
          </>
        );
      })()}

      <div style={{display:'flex',paddingTop:'64px',minHeight:'100vh'}}>
        {sidebarOpen&&<div onClick={()=>setSidebarOpen(false)} style={{position:'fixed',inset:0,zIndex:150,background:'rgba(0,0,0,0.5)',backdropFilter:'blur(4px)'}}/>}

        {/* SIDEBAR */}
        <aside className={`inf-sidebar${sidebarOpen?' open':''} inf-no-print`} style={{width:'240px',flexShrink:0,background:t.sidebar,borderRight:`1px solid ${t.border}`,display:'flex',flexDirection:'column',padding:'20px 12px',position:'sticky',top:'64px',height:'calc(100vh - 64px)',overflowY:'auto',zIndex:160}}>
          <div style={{background:`linear-gradient(135deg,${t.gold},#FBBF24)`,borderRadius:'12px',padding:'14px',marginBottom:'20px',textAlign:'center'}}>
            <p style={{fontSize:'11px',fontWeight:700,color:'rgba(255,255,255,0.8)',letterSpacing:'2px',textTransform:'uppercase',marginBottom:'2px'}}>INFLUENCER PANEL</p>
            <p style={{fontSize:'14px',fontWeight:800,color:'#fff'}}>Commission: {commissionRate}%</p>
          </div>
          <span style={{...sLbl,paddingLeft:'8px'}}>MAIN MENU</span>
          <nav style={{display:'flex',flexDirection:'column',gap:'2px',flex:1}}>
            {NAV_ITEMS.filter(item=>item.id!=='switch'||isDualRole).map(item=>(
              <button key={item.id} onClick={()=>{
                if(item.id==='switch'){navigate('/dashboard');}
                else{setActiveNav(item.id);setSidebarOpen(false);}
              }} className={`inf-sidebar-link${activeNav===item.id?' active':''}`}>
                <span style={{fontSize:'16px',flexShrink:0}}>{item.icon}</span>
                <span style={{flex:1}}>{item.label}</span>
              </button>
            ))}
          </nav>
          <div style={{margin:'16px 0',background:t.bgCard,border:`1px solid ${t.gold}30`,borderRadius:'12px',padding:'14px'}}>
            <p style={{fontSize:'11px',fontWeight:700,color:t.textFaint,letterSpacing:'1px',textTransform:'uppercase',marginBottom:'8px'}}>Available Balance</p>
            <p style={{fontSize:'22px',fontWeight:900,color:t.gold,lineHeight:1}}>₦{availableBalance.toLocaleString()}</p>
            <button onClick={()=>{setActiveNav('withdrawals');setSidebarOpen(false);}} style={{marginTop:'10px',width:'100%',padding:'11px 8px',minHeight:'40px',boxSizing:'border-box',background:`${t.gold}18`,border:`1px solid ${t.gold}30`,borderRadius:'8px',color:t.gold,fontSize:'12px',fontWeight:700,cursor:'pointer',fontFamily:'inherit'}}>
              💳 Withdraw Funds
            </button>
          </div>
          <button className="inf-sidebar-link" style={{color:t.danger,marginTop:'4px'}} onClick={handleLogout}>
            <span style={{fontSize:'16px'}}>🚪</span><span>Logout</span>
          </button>
        </aside>

        {/* MAIN CONTENT */}
        <main className="inf-main-content" style={{flex:1,padding:'32px 28px',overflowX:'hidden',minWidth:0}}>

          {/* Shown on every tab while an admin has temporarily paused this
              account - reversible, so this is a plain informational notice
              rather than an error state. Coupon/commission tracking is
              already switched off server-side (influencer_profiles.status),
              this banner just makes sure the reason is never a mystery. */}
          {influencerProfile?.status==='paused' && (
            <div style={{background:`${t.gold}12`,border:`1px solid ${t.gold}40`,borderRadius:14,padding:'14px 18px',marginBottom:24,display:'flex',alignItems:'flex-start',gap:12}}>
              <span style={{fontSize:20,flexShrink:0}}>⏸</span>
              <div>
                <div style={{fontSize:14,fontWeight:700,color:t.gold,marginBottom:3}}>Your influencer access is temporarily paused</div>
                <div style={{fontSize:13,color:t.textMuted,lineHeight:1.6}}>Your coupon code will not apply a discount and new referral commissions will not be tracked while this is in effect. Your commission rate, coupon code, and earnings history are all safely preserved, and everything will resume automatically once access is reinstated. If you have questions, please contact support.</div>
              </div>
            </div>
          )}

          {/* OVERVIEW */}
          {activeNav==='overview'&&(
            <div className="inf-fade">
              <div style={{marginBottom:'28px'}}>
                <h1 style={{fontSize:'24px',fontWeight:800,color:t.text,marginBottom:'4px'}}>Welcome back, {influencerName.split(' ')[0]} 👋</h1>
                <p style={{color:t.textMuted,fontSize:'14px'}}>{today}</p>
              </div>
              <div className="inf-stats-grid" style={{display:'grid',gridTemplateColumns:'repeat(4,1fr)',gap:'16px',marginBottom:'24px'}}>
                {[
                  {label:'Total Referrals',    value:totalReferrals,                        icon:'👥',color:t.accent, nav:'referrals'},
                  {label:'Active Subscribers', value:activeSubscribers,                     icon:'✅',color:t.success,nav:'referrals'},
                  {label:'Total Earnings',     value:`₦${totalEarnings.toLocaleString()}`,  icon:'💰',color:t.gold,   nav:'earnings'},
                  {label:'Available Balance',  value:`₦${availableBalance.toLocaleString()}`,icon:'💳',color:t.gold,  nav:'withdrawals'},
                  // Each card jumps straight to the tab with the detail
                  // behind that number, instead of being a dead-end tile.
                ].map((stat,i)=>(
                  <div key={i} className="inf-stat-card" role="button" tabIndex={0}
                    onClick={()=>setActiveNav(stat.nav)}
                    onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();setActiveNav(stat.nav);}}}
                    style={{cursor:'pointer'}}
                  >
                    <div style={{display:'flex',justifyContent:'space-between',alignItems:'flex-start',marginBottom:'12px'}}>
                      <span style={{fontSize:'22px'}}>{stat.icon}</span>
                      <span style={{fontSize:'11px',fontWeight:700,textTransform:'uppercase',color:stat.color,background:`${stat.color}15`,padding:'3px 8px',borderRadius:'20px'}}>Live</span>
                    </div>
                    <p style={{fontSize:'24px',fontWeight:900,color:stat.color,lineHeight:1,marginBottom:'4px'}}>{stat.value}</p>
                    <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:8}}>
                      <p style={{fontSize:'13px',color:t.textMuted}}>{stat.label}</p>
                      <span className="inf-stat-arrow" style={{fontSize:'13px',color:t.textFaint,flexShrink:0}}>→</span>
                    </div>
                  </div>
                ))}
              </div>

              <div style={{...goldCard,marginBottom:'24px',display:'flex',justifyContent:'space-between',alignItems:'center',flexWrap:'wrap',gap:'20px'}}>
                <div>
                  <span style={{...sLbl,color:t.gold}}>💰 This Month Earnings</span>
                  <p style={{fontSize:'42px',fontWeight:900,color:t.gold,lineHeight:1,marginBottom:'6px'}}>₦{thisMonthEarnings.toLocaleString()}</p>
                  <p style={{fontSize:'14px',color:t.textMuted}}>From {activeSubscribers} active subscribers at {commissionRate}% commission</p>
                  <p style={{fontSize:'13px',color:t.textFaint,marginTop:'4px'}}>Payments processed on 1st of every month</p>
                </div>
                <div style={{display:'flex',flexDirection:'column',gap:'10px',alignItems:'flex-end'}}>
                  <div style={{textAlign:'center'}}>
                    <div style={{width:'72px',height:'72px',borderRadius:'50%',background:`linear-gradient(135deg,${t.gold},#FBBF24)`,display:'flex',alignItems:'center',justifyContent:'center',margin:'0 auto 6px',boxShadow:`0 8px 24px ${t.gold}40`}}>
                      <span style={{fontSize:'20px',fontWeight:900,color:'#fff'}}>{commissionRate}%</span>
                    </div>
                    <p style={{fontSize:'11px',color:t.textFaint}}>Commission Rate</p>
                  </div>
                  <QuickWithdrawBtn/>
                </div>
              </div>

              {monthlyEarnings.length>0&&(
                <div className="inf-charts-grid" style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:'20px',marginBottom:'24px'}}>
                  <div style={card}>
                    <span style={sLbl}>Monthly Earnings Trend (₦)</span>
                    <ResponsiveContainer width="100%" height={200}>
                      <LineChart data={monthlyEarnings}>
                        <CartesianGrid stroke={t.chartGrid} strokeDasharray="3 3" vertical={false}/>
                        <XAxis dataKey="month" tick={{fill:t.textMuted,fontSize:12}} axisLine={false} tickLine={false}/>
                        <YAxis tick={{fill:t.textMuted,fontSize:12}} axisLine={false} tickLine={false}/>
                        <Tooltip contentStyle={{background:t.bgCard,border:`1px solid ${t.border}`,borderRadius:'10px',color:t.text}} formatter={v=>[`₦${v.toLocaleString()}`,'Earnings']}/>
                        <Line type="monotone" dataKey="earnings" stroke={t.gold} strokeWidth={2.5} dot={{fill:t.gold,r:4}} activeDot={{r:6}} name="Earnings"/>
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                  <div style={card}>
                    <span style={sLbl}>Referrals Per Month</span>
                    <ResponsiveContainer width="100%" height={200}>
                      <BarChart data={monthlyEarnings} barSize={28}>
                        <XAxis dataKey="month" tick={{fill:t.textMuted,fontSize:12}} axisLine={false} tickLine={false}/>
                        <YAxis tick={{fill:t.textMuted,fontSize:12}} axisLine={false} tickLine={false}/>
                        <Tooltip contentStyle={{background:t.bgCard,border:`1px solid ${t.border}`,borderRadius:'10px',color:t.text}}/>
                        <Bar dataKey="referrals" fill={t.accent} radius={[6,6,0,0]} name="Referrals"/>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              )}

              <div style={card}>
                <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:'16px'}}>
                  <span style={sLbl}>Recent Referrals</span>
                  <button onClick={()=>setActiveNav('referrals')} style={{background:'none',border:'none',cursor:'pointer',fontSize:'13px',color:t.gold,fontWeight:600,fontFamily:'inherit'}}>View all →</button>
                </div>
                {referrals.length===0?(
                  <div style={{textAlign:'center',padding:'40px'}}>
                    <p style={{fontSize:'32px',marginBottom:'8px'}}>👥</p>
                    <p style={{fontSize:'15px',color:t.textMuted,marginBottom:'8px'}}>No referrals yet</p>
                    <p style={{fontSize:'13px',color:t.textFaint}}>Share your referral link to start earning</p>
                  </div>
                ):referrals.slice(0,5).map((r,i)=>(
                  <div key={i} style={{display:'flex',alignItems:'center',gap:'14px',padding:'12px 0',borderBottom:i<4?`1px solid ${t.border}`:'none'}}>
                    <div style={{width:'38px',height:'38px',borderRadius:'50%',background:`${t.accent}20`,flexShrink:0,display:'flex',alignItems:'center',justifyContent:'center',fontWeight:700,fontSize:'14px',color:t.accent}}>{(r.name||'?')[0]}</div>
                    <div style={{flex:1}}>
                      <p style={{fontSize:'14px',fontWeight:600,color:t.text,marginBottom:'2px'}}>{r.name||r.email}</p>
                      <p style={{fontSize:'12px',color:t.textFaint}}>Joined {r.joined||r.joined_date} · {r.plan||'Free'}</p>
                    </div>
                    <span style={{fontSize:'11px',fontWeight:700,padding:'3px 10px',borderRadius:'20px',background:r.status==='Active'?`${t.success}15`:r.status==='Trial'?`${t.accent}15`:`${t.textFaint}15`,color:r.status==='Active'?t.success:r.status==='Trial'?t.accent:t.textFaint}}>{r.status||'Pending'}</span>
                    <p style={{fontSize:'14px',fontWeight:700,color:(r.commission||0)>0?t.gold:t.textFaint,minWidth:'80px',textAlign:'right'}}>{(r.commission||0)>0?`₦${(r.commission).toLocaleString()}`:'-'}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* MY REFERRALS */}
          {activeNav==='referrals'&&(
            <div className="inf-fade">
              <div style={{marginBottom:'20px'}}>
                <h1 style={{fontSize:'22px',fontWeight:800,color:t.text,marginBottom:'6px'}}>My Referrals</h1>
                <p style={{color:t.textMuted,fontSize:'14px'}}>{totalReferrals} people subscribed using your coupon · {activeSubscribers} active</p>
              </div>

              {/* Inactive subscriber tools */}
              {inactiveSubscribers.length>0&&(()=>{
                const siteUrl = process.env.REACT_APP_FRONTEND_URL || window.location.origin;
                const broadcastMsg = `Hey! 👋 I wanted to check in: you signed up on VipRemota using my coupon code but haven't subscribed yet.\n\nVipRemota has verified remote jobs paying in dollars posted daily. I personally recommend it!\n\nUpgrade now and start getting job alerts straight to your email 🚀\n\n👉 ${siteUrl}/register`;
                const allNumbers = inactiveSubscribers
                  .filter(u=>u.whatsapp)
                  .map(u=>u.whatsapp.replace(/\D/g,'').replace(/^0/,'234'))
                  .join(', ');

                return (
                  <div style={{...card,marginBottom:20,background:`${t.gold}08`,border:`1px solid ${t.gold}25`}}>
                    <div style={{display:'flex',alignItems:'flex-start',justifyContent:'space-between',flexWrap:'wrap',gap:12,marginBottom:14}}>
                      <div>
                        <p style={{fontSize:14,fontWeight:700,color:t.text,marginBottom:3}}>
                          📢 {inactiveSubscribers.length} inactive subscriber{inactiveSubscribers.length!==1?'s':''}: potential earnings waiting
                        </p>
                        <p style={{fontSize:12,color:t.textMuted}}>These people used your coupon but haven't subscribed. Remind them to earn commission.</p>
                      </div>
                      <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>
                        {allNumbers&&(
                          <button onClick={()=>{
                            navigator.clipboard.writeText(allNumbers);
                            alert(`✓ Copied ${inactiveSubscribers.filter(u=>u.whatsapp).length} WhatsApp numbers!\n\nPaste into your WhatsApp contacts or broadcast list.`);
                          }} style={{padding:'11px 14px',minHeight:'40px',boxSizing:'border-box',background:t.bgCard,border:`1px solid ${t.border}`,borderRadius:9,cursor:'pointer',fontSize:12,fontWeight:600,color:t.text,fontFamily:'inherit'}}>
                            📋 Copy All Numbers
                          </button>
                        )}
                        <button onClick={()=>{
                          navigator.clipboard.writeText(broadcastMsg);
                          setBroadcastCopied(true);
                          setTimeout(()=>setBroadcastCopied(false), 2500);
                        }} style={{padding:'11px 14px',minHeight:'40px',boxSizing:'border-box',background:broadcastCopied?'#25D366':t.gold,color:'#fff',border:'none',borderRadius:9,cursor:'pointer',fontSize:12,fontWeight:700,fontFamily:'inherit',transition:'background 0.2s'}}>
                          {broadcastCopied ? '✓ Copied!' : '📝 Copy Broadcast Message'}
                        </button>
                      </div>
                    </div>
                    <p style={{fontSize:11,color:t.textMuted,lineHeight:1.6}}>
                      💡 <strong style={{color:t.text}}>How to broadcast:</strong> Copy all numbers → add to WhatsApp contacts → create a Broadcast List in WhatsApp → copy the message → send. Each person receives it as a private message.
                    </p>
                  </div>
                );
              })()}

              <div style={{display:'flex',gap:'8px',marginBottom:'20px',flexWrap:'wrap'}}>
                {['All','Active','Trial','Expired'].map(f=>(
                  <button key={f} onClick={()=>setFilter(f)} style={{padding:'11px 18px',minHeight:'40px',boxSizing:'border-box',borderRadius:'20px',cursor:'pointer',fontSize:'13px',fontWeight:600,fontFamily:'inherit',background:filter===f?t.gold:t.bgCard,color:filter===f?'#fff':t.textMuted,border:`1px solid ${filter===f?t.gold:t.border}`,transition:'all 0.2s'}}>
                    {f} ({f==='All'?subscribers.length:subscribers.filter(r=>r.status===f).length})
                  </button>
                ))}
              </div>

              <div style={card}>
                {filteredReferrals.length===0?(
                  <div style={{textAlign:'center',padding:'40px'}}>
                    <p style={{fontSize:'32px',marginBottom:'8px'}}>👥</p>
                    <p style={{fontSize:'15px',color:t.textMuted}}>No {filter.toLowerCase()} referrals yet</p>
                  </div>
                ):(
                  <div className="inf-table-wrap">
                    <table style={{width:'100%',borderCollapse:'collapse',minWidth:'700px'}}>
                      <thead>
                        <tr>{['Name','Joined','Plan','Status','Amount Paid','Your Earnings','Action'].map((h,i)=>(
                          <th key={i} style={{fontSize:'11px',fontWeight:700,color:t.textFaint,textTransform:'uppercase',letterSpacing:'1px',padding:'10px 12px',textAlign:'left',borderBottom:`2px solid ${t.border}`}}>{h}</th>
                        ))}</tr>
                      </thead>
                      <tbody>
                        {filteredReferrals.map((r,i)=>{
                          const isInactive = r.status !== 'Active';
                          const waNum      = r.whatsapp ? r.whatsapp.replace(/\D/g,'').replace(/^0/,'234') : null;
                          const siteUrl    = process.env.REACT_APP_FRONTEND_URL || window.location.origin;
                          const waMsg      = `Hey ${r.name||'there'}! 👋 Just checking in: you used my VipRemota coupon but haven't subscribed yet.\n\nVipRemota has verified remote jobs paying in USD daily. Upgrade now and start getting daily job alerts! 🚀\n\n👉 ${siteUrl}/register`;
                          return (
                            <tr key={i} style={{borderBottom:`1px solid ${t.border}`}}>
                              <td style={{padding:'14px 12px'}}>
                                <div style={{display:'flex',alignItems:'center',gap:'10px'}}>
                                  <div style={{width:'34px',height:'34px',borderRadius:'50%',background:`${t.accent}20`,flexShrink:0,display:'flex',alignItems:'center',justifyContent:'center',fontWeight:700,fontSize:'13px',color:t.accent}}>{(r.name||'?')[0]}</div>
                                  <div>
                                    <p style={{fontSize:'14px',fontWeight:600,color:t.text}}>{r.name||'-'}</p>
                                    <p style={{fontSize:'11px',color:t.textFaint}}>{r.email}</p>
                                  </div>
                                </div>
                              </td>
                              <td style={{padding:'14px 12px',fontSize:'13px',color:t.textMuted}}>{r.joined||r.joined_date||'-'}</td>
                              <td style={{padding:'14px 12px',fontSize:'13px',fontWeight:600,color:t.text}}>{r.plan||'-'}</td>
                              <td style={{padding:'14px 12px'}}>
                                <span style={{fontSize:'11px',fontWeight:700,padding:'3px 10px',borderRadius:'20px',background:r.status==='Active'?`${t.success}15`:r.status==='Trial'?`${t.accent}15`:`${t.textFaint}15`,color:r.status==='Active'?t.success:r.status==='Trial'?t.accent:t.textFaint}}>
                                  {r.status||'Pending'}
                                </span>
                              </td>
                              <td style={{padding:'14px 12px',fontSize:'13px',color:t.textMuted}}>{(r.revenue||0)>0?`₦${(r.revenue).toLocaleString()}`:'-'}</td>
                              <td style={{padding:'14px 12px'}}>
                                <p style={{fontSize:'14px',fontWeight:700,color:(r.commission||0)>0?t.gold:t.textFaint,margin:0}}>{(r.commission||0)>0?`₦${(r.commission).toLocaleString()}`:'-'}</p>
                                {(r.commission||0)>0 && <p style={{fontSize:'10px',color:t.textFaint,margin:0}}>{commissionRate}% of ₦{(r.revenue||0).toLocaleString()}</p>}
                              </td>
                              <td style={{padding:'14px 12px'}}>
                                {isInactive&&waNum ? (
                                  <a href={`https://wa.me/${waNum}?text=${encodeURIComponent(waMsg)}`}
                                    target="_blank" rel="noopener noreferrer"
                                    style={{display:'inline-flex',alignItems:'center',gap:5,padding:'11px 12px',minHeight:'40px',boxSizing:'border-box',background:'#25D366',color:'#fff',borderRadius:8,fontSize:11,fontWeight:700,textDecoration:'none',whiteSpace:'nowrap'}}>
                                    📲 Remind on WhatsApp
                                  </a>
                                ) : isInactive ? (
                                  <span style={{fontSize:11,color:t.textFaint}}>No WhatsApp</span>
                                ) : (
                                  <span style={{fontSize:11,color:t.success}}>✓ Active</span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* EARNINGS */}
          {activeNav==='earnings'&&(
            <div className="inf-fade">
              <div style={{display:'flex',justifyContent:'space-between',alignItems:'flex-start',marginBottom:'24px',flexWrap:'wrap',gap:'12px'}}>
                <div>
                  <h1 style={{fontSize:'22px',fontWeight:800,color:t.text,marginBottom:'6px'}}>Earnings</h1>
                  <p style={{color:t.textMuted,fontSize:'14px'}}>Your complete earnings history and payment records</p>
                </div>
                <QuickWithdrawBtn/>
              </div>
              <div className="inf-three-col" style={{display:'grid',gridTemplateColumns:'repeat(3,1fr)',gap:'16px',marginBottom:'24px'}}>
                {[
                  {label:'Total Earned (All Time)',   value:`₦${totalEarnings.toLocaleString()}`,   color:t.gold,   icon:'💰'},
                  {label:'Available for Withdrawal',  value:`₦${availableBalance.toLocaleString()}`, color:t.success,icon:'💳'},
                  {label:'Commission Rate',            value:`${commissionRate}%`,                    color:t.accent, icon:'📊'},
                ].map((s,i)=>(
                  <div key={i} style={{...goldCard,textAlign:'center'}}>
                    <p style={{fontSize:'28px',marginBottom:'8px'}}>{s.icon}</p>
                    <p style={{fontSize:'28px',fontWeight:900,color:s.color,lineHeight:1,marginBottom:'4px'}}>{s.value}</p>
                    <p style={{fontSize:'13px',color:t.textMuted}}>{s.label}</p>
                  </div>
                ))}
              </div>
              <div style={{...card,marginBottom:'24px',border:`1px solid ${t.accent}25`}}>
                <span style={{...sLbl,color:t.accent}}>📊 How Your Earnings Are Calculated</span>
                <div className="inf-three-col" style={{display:'grid',gridTemplateColumns:'1fr 1fr 1fr',gap:'16px',textAlign:'center',marginBottom:'16px'}}>
                  {[
                    {label:'Active Subscribers', value:activeSubscribers,     color:t.text},
                    {label:'Commission Rate',     value:`${commissionRate}%`,  color:t.gold},
                    {label:'This Month',          value:`₦${thisMonthEarnings.toLocaleString()}`, color:t.success},
                  ].map((item,i)=>(
                    <div key={i} style={{padding:'16px',background:t.bgSecondary,borderRadius:'12px'}}>
                      <p style={{fontSize:'22px',fontWeight:800,color:item.color,marginBottom:'4px'}}>{item.value}</p>
                      <p style={{fontSize:'12px',color:t.textMuted}}>{item.label}</p>
                    </div>
                  ))}
                </div>
                <div style={{padding:'14px 16px',background:`${t.gold}10`,border:`1px solid ${t.gold}25`,borderRadius:'10px',fontSize:'13px',color:t.textMuted,lineHeight:1.7}}>
                  💡 <strong style={{color:t.text}}>Formula:</strong> Active subscribers × subscription value × your commission rate = monthly earnings. Your commission rate is set by VipRemota and may increase as your referrals grow.
                </div>
              </div>
              {monthlyEarnings.length>0&&(
                <div style={{...card,marginBottom:'24px'}}>
                  <span style={sLbl}>Monthly Earnings Breakdown</span>
                  <div className="inf-table-wrap">
                    <table style={{width:'100%',borderCollapse:'collapse',minWidth:'500px'}}>
                      <thead><tr>{['Month','Active Subs','Revenue Generated','Commission Rate','My Earnings'].map((h,i)=>(
                        <th key={i} style={{fontSize:'11px',fontWeight:700,color:t.textFaint,textTransform:'uppercase',letterSpacing:'1px',padding:'10px 12px',textAlign:'left',borderBottom:`2px solid ${t.border}`}}>{h}</th>
                      ))}</tr></thead>
                      <tbody>
                        {[...monthlyEarnings].reverse().map((m,i)=>(
                          <tr key={i} style={{borderBottom:`1px solid ${t.border}`}}>
                            <td style={{padding:'14px 12px',fontSize:'14px',fontWeight:600,color:t.text}}>{m.month}</td>
                            <td style={{padding:'14px 12px',fontSize:'14px',color:t.textMuted}}>{m.referrals||0}</td>
                            <td style={{padding:'14px 12px',fontSize:'14px',color:t.textMuted}}>₦{(m.revenue||0).toLocaleString()}</td>
                            <td style={{padding:'14px 12px',fontSize:'14px',color:t.textMuted}}>{commissionRate}%</td>
                            <td style={{padding:'14px 12px',fontSize:'14px',fontWeight:700,color:(m.earnings||0)>0?t.gold:t.textFaint}}>{(m.earnings||0)>0?`₦${(m.earnings).toLocaleString()}`:'-'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* WITHDRAWALS */}
          {activeNav==='withdrawals'&&(
            <div className="inf-fade">
              <div style={{display:'flex',justifyContent:'space-between',alignItems:'flex-start',marginBottom:'24px',flexWrap:'wrap',gap:'12px'}}>
                <div>
                  <h1 style={{fontSize:'22px',fontWeight:800,color:t.text,marginBottom:'6px'}}>Withdrawals</h1>
                  <p style={{color:t.textMuted,fontSize:'14px'}}>Manage your payment methods and request withdrawals</p>
                </div>
                <QuickWithdrawBtn/>
              </div>

              <div style={{background:`${t.warning}12`,border:`1px solid ${t.warning}40`,borderRadius:'12px',padding:'16px 18px',marginBottom:'24px',display:'flex',gap:'12px',alignItems:'flex-start'}}>
                <span style={{fontSize:'20px',flexShrink:0}}>⚠️</span>
                <div>
                  <p style={{fontSize:'14px',fontWeight:700,color:t.text,marginBottom:'4px'}}>Manual Payout Policy</p>
                  <p style={{fontSize:'13px',color:t.textMuted,lineHeight:1.7}}>Withdrawals are processed manually by VipRemota on the 1st of every month. Once submitted, your request will be reviewed and payment sent to your registered account. You'll receive a WhatsApp notification with your payment reference once done. Minimum withdrawal is ₦{minWithdrawal.toLocaleString('en-NG')}.</p>
                </div>
              </div>

              {/* Payment Methods */}
              <div style={{...card,marginBottom:'20px'}}>
                <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:'16px'}}>
                  <span style={sLbl}>Payment Methods</span>
                  <button onClick={()=>setShowAddMethod(true)} className="inf-btn-accent" style={{fontSize:'13px',padding:'9px 16px',display:'flex',alignItems:'center',gap:'6px'}}>
                    + Add Method
                  </button>
                </div>
                {paymentMethods.length===0?(
                  <div style={{textAlign:'center',padding:'32px',background:t.bgSecondary,borderRadius:'12px'}}>
                    <p style={{fontSize:'28px',marginBottom:'8px'}}>🏦</p>
                    <p style={{fontSize:'14px',color:t.textMuted,marginBottom:'12px'}}>No payment methods added yet</p>
                    <button onClick={()=>setShowAddMethod(true)} className="inf-btn-accent">Add Payment Method</button>
                  </div>
                ):(
                  <div style={{display:'flex',flexDirection:'column',gap:'12px'}}>
                    {paymentMethods.map((method)=>(
                      <div key={method.id} style={{padding:'16px',background:t.bgSecondary,border:`1.5px solid ${method.is_default?t.gold:t.border}`,borderRadius:'14px',display:'flex',alignItems:'center',gap:'12px',flexWrap:'wrap'}}>
                        <span style={{fontSize:'24px'}}>{PAYMENT_METHOD_TYPES.find(p=>p.id===method.type)?.icon||'🏦'}</span>
                        <div style={{flex:1,minWidth:'140px'}}>
                          <p style={{fontSize:'14px',fontWeight:700,color:t.text,marginBottom:'2px'}}>{method.bank_name}</p>
                          <p style={{fontSize:'12px',color:t.textFaint}}>{method.account_number} · {method.account_name}</p>
                        </div>
                        {method.is_default&&<span style={{fontSize:'11px',fontWeight:700,padding:'3px 10px',borderRadius:'20px',background:`${t.gold}20`,color:t.gold}}>Default</span>}
                        <div style={{display:'flex',gap:'8px'}}>
                          {!method.is_default&&(
                            <button onClick={()=>handleSetDefaultMethod(method.id)} style={{padding:'11px 14px',minHeight:'40px',boxSizing:'border-box',display:'inline-flex',alignItems:'center',background:'none',border:`1px solid ${t.border}`,borderRadius:'8px',cursor:'pointer',fontSize:'12px',fontWeight:600,color:t.textMuted,fontFamily:'inherit'}}>Set Default</button>
                          )}
                          <button onClick={()=>handleDeleteMethod(method.id)} className="inf-btn-danger" style={{padding:'11px 14px',minHeight:'40px',boxSizing:'border-box',display:'inline-flex',alignItems:'center',fontSize:'12px'}}>Remove</button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Withdrawal history */}
              <div style={card}>
                <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',flexWrap:'wrap',gap:8}}>
                  <span style={sLbl}>Withdrawal History</span>
                  {totalWithdrawn>0&&<span style={{fontSize:13,color:t.textMuted}}>Total withdrawn to date: <strong style={{color:t.text}}>₦{totalWithdrawn.toLocaleString()}</strong></span>}
                </div>
                {withdrawals.length===0?(
                  <div style={{textAlign:'center',padding:'32px'}}>
                    <p style={{fontSize:'28px',marginBottom:'8px'}}>💳</p>
                    <p style={{fontSize:'14px',color:t.textMuted}}>No withdrawals yet</p>
                  </div>
                ):(
                  <div className="inf-table-wrap">
                    <table style={{width:'100%',borderCollapse:'collapse',minWidth:'500px'}}>
                      <thead><tr>{['Date','Amount','Payment To','Status','Reference'].map((h,i)=>(
                        <th key={i} style={{fontSize:'11px',fontWeight:700,color:t.textFaint,textTransform:'uppercase',letterSpacing:'1px',padding:'10px 12px',textAlign:'left',borderBottom:`2px solid ${t.border}`}}>{h}</th>
                      ))}</tr></thead>
                      <tbody>
                        {withdrawals.map((w,i)=>{
                          // Real values from the backend are lowercase
                          // ('pending'/'paid'), and the withdrawals table
                          // only stores payment_method_id - the actual
                          // bank/account details come from the joined
                          // payment_methods row (see referralRoutes.js).
                          const statusLabel = (w.status||'pending').charAt(0).toUpperCase() + (w.status||'pending').slice(1);
                          const pm = w.payment_methods;
                          const methodLabel = pm ? `${pm.bank_name||'Bank'}, ${pm.account_number||''}` : '-';
                          return (
                          <tr key={i} style={{borderBottom:i<withdrawals.length-1?`1px solid ${t.border}`:'none'}}>
                            <td style={{padding:'14px 12px',fontSize:'13px',color:t.textMuted}}>{w.requested_at?.split('T')[0]||'-'}</td>
                            <td style={{padding:'14px 12px',fontSize:'14px',fontWeight:700,color:t.gold}}>₦{(w.amount||0).toLocaleString()}</td>
                            <td style={{padding:'14px 12px',fontSize:'13px',color:t.textMuted}}>{methodLabel}</td>
                            <td style={{padding:'14px 12px'}}>
                              <span style={{fontSize:'11px',fontWeight:700,padding:'3px 10px',borderRadius:'20px',background:w.status==='paid'?`${t.success}15`:w.status==='pending'?`${t.warning}15`:`${t.textFaint}15`,color:w.status==='paid'?t.success:w.status==='pending'?t.warning:t.textFaint}}>{statusLabel}</span>
                            </td>
                            <td style={{padding:'14px 12px',fontSize:'12px',color:t.textFaint,fontFamily:'monospace'}}>{w.flw_reference||'-'}</td>
                          </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* MONTHLY REPORTS */}
          {activeNav==='reports'&&(
            <div className="inf-fade">
              <div style={{marginBottom:'24px'}}>
                <h1 style={{fontSize:'22px',fontWeight:800,color:t.text,marginBottom:'6px'}}>Monthly Reports</h1>
                <p style={{color:t.textMuted,fontSize:'14px'}}>Download or print your monthly earnings report</p>
              </div>
              <div style={{...card,marginBottom:'20px'}}>
                <div style={{display:'flex',alignItems:'center',gap:'16px',flexWrap:'wrap',marginBottom:'24px'}} className="inf-no-print">
                  <div>
                    <label style={{fontSize:'13px',fontWeight:600,color:t.textMuted,display:'block',marginBottom:'6px'}}>Select Month</label>
                    <select value={reportMonth} onChange={e=>setReportMonth(e.target.value)}
                      style={{padding:'10px 14px',background:t.bgSecondary,border:`1px solid ${t.border}`,borderRadius:'10px',color:t.text,fontSize:'14px',outline:'none',fontFamily:'inherit',cursor:'pointer'}}>
                      {REPORT_MONTHS.map(m=><option key={m} value={m}>{m} {new Date().getFullYear()}</option>)}
                    </select>
                  </div>
                  <div style={{display:'flex',gap:'10px',marginLeft:'auto',flexWrap:'wrap'}}>
                    <button onClick={()=>window.print()} className="inf-btn-outline" style={{display:'flex',alignItems:'center',gap:'6px'}}>🖨️ Print Report</button>
                  </div>
                </div>
                <div style={{border:`2px solid ${t.border}`,borderRadius:'14px',overflow:'hidden'}}>
                  <div style={{background:`linear-gradient(135deg,${t.gold},#FBBF24)`,padding:'28px 32px'}}>
                    <div style={{display:'flex',justifyContent:'space-between',alignItems:'flex-start',flexWrap:'wrap',gap:'16px'}}>
                      <div>
                        <p style={{fontSize:'11px',fontWeight:700,color:'rgba(255,255,255,0.7)',letterSpacing:'2px',textTransform:'uppercase',marginBottom:'6px'}}>VipRemota Partner Report</p>
                        <h2 style={{fontSize:'26px',fontWeight:900,color:'#fff',marginBottom:'4px'}}>Earnings Statement</h2>
                        <p style={{fontSize:'15px',color:'rgba(255,255,255,0.85)'}}>Period: {reportMonth} {new Date().getFullYear()}</p>
                      </div>
                      <div style={{textAlign:'right'}}>
                        <p style={{fontSize:'11px',color:'rgba(255,255,255,0.7)',marginBottom:'4px'}}>Prepared for</p>
                        <p style={{fontSize:'18px',fontWeight:800,color:'#fff'}}>{influencerName}</p>
                        <p style={{fontSize:'12px',color:'rgba(255,255,255,0.7)',marginTop:'2px'}}>Coupon Code: {couponCode||'Not set'}</p>
                      </div>
                    </div>
                  </div>
                  <div style={{padding:'28px 32px',background:t.bgCard}}>
                    <div className="inf-three-col" style={{display:'grid',gridTemplateColumns:'repeat(3,1fr)',gap:'16px',marginBottom:'24px'}}>
                      {[
                        {label:'Active Referrals',   value:reportData.referrals||0,                       color:t.accent},
                        {label:'Amount Customers Paid',value:`₦${(reportData.revenue||0).toLocaleString()}`, color:t.text},
                        {label:'Your Earnings',      value:`₦${(reportData.earnings||0).toLocaleString()}`,color:t.gold},
                      ].map((s,i)=>(
                        <div key={i} style={{padding:'16px',background:t.bgSecondary,borderRadius:'12px',textAlign:'center'}}>
                          <p style={{fontSize:'22px',fontWeight:800,color:s.color,marginBottom:'4px'}}>{s.value}</p>
                          <p style={{fontSize:'12px',color:t.textMuted}}>{s.label}</p>
                        </div>
                      ))}
                    </div>
                    <div style={{marginBottom:'24px',padding:'16px',background:t.bgSecondary,borderRadius:'12px'}}>
                      <p style={{fontSize:'12px',fontWeight:700,color:t.textFaint,marginBottom:'12px',textTransform:'uppercase',letterSpacing:'1px'}}>Commission Breakdown</p>
                      {[
                        {label:'Total Amount Customers Paid (after any coupon discount)',value:`₦${(reportData.revenue||0).toLocaleString()}`},
                        {label:'Your Commission Rate',                        value:`${commissionRate}%`},
                        {label:'Your Earnings This Month',                    value:`₦${(reportData.earnings||0).toLocaleString()}`,bold:true,color:t.gold},
                      ].map((row,i,arr)=>(
                        <div key={i} style={{display:'flex',justifyContent:'space-between',padding:'9px 0',borderBottom:i<arr.length-1?`1px solid ${t.border}`:'none'}}>
                          <span style={{fontSize:'13px',color:t.textMuted}}>{row.label}</span>
                          <span style={{fontSize:'13px',fontWeight:row.bold?800:600,color:row.color||t.text}}>{row.value}</span>
                        </div>
                      ))}
                    </div>
                    {reportActiveReferrals.length>0&&(
                      <>
                        <p style={{fontSize:'12px',fontWeight:700,color:t.textFaint,marginBottom:'12px',textTransform:'uppercase',letterSpacing:'1px'}}>Active Referrals This Month</p>
                        <div className="inf-table-wrap">
                          <table style={{width:'100%',borderCollapse:'collapse',minWidth:'400px'}}>
                            <thead><tr>{['Name','Plan','Status','Amount Paid','Your Earnings'].map((h,i)=>(
                              <th key={i} style={{fontSize:'11px',fontWeight:700,color:t.textFaint,textTransform:'uppercase',letterSpacing:'1px',padding:'8px 12px',textAlign:'left',borderBottom:`2px solid ${t.border}`}}>{h}</th>
                            ))}</tr></thead>
                            <tbody>
                              {reportActiveReferrals.map((r,i)=>(
                                <tr key={i} style={{borderBottom:`1px solid ${t.border}`}}>
                                  <td style={{padding:'12px',fontSize:'13px',fontWeight:600,color:t.text}}>{r.name||'-'}</td>
                                  <td style={{padding:'12px',fontSize:'13px',color:t.textMuted}}>{r.plan||'-'}</td>
                                  <td style={{padding:'12px'}}><span style={{fontSize:'11px',fontWeight:700,padding:'3px 8px',borderRadius:'20px',background:`${t.success}15`,color:t.success}}>{r.status}</span></td>
                                  <td style={{padding:'12px',fontSize:'13px',color:t.textMuted}}>₦{(r.revenue||0).toLocaleString()}</td>
                                  <td style={{padding:'12px',fontSize:'13px',fontWeight:700,color:t.gold}}>₦{(r.commission||0).toLocaleString()}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </>
                    )}
                    <div style={{marginTop:'24px',paddingTop:'16px',borderTop:`1px solid ${t.border}`,display:'flex',justifyContent:'space-between',flexWrap:'wrap',gap:'8px'}}>
                      <p style={{fontSize:'12px',color:t.textFaint}}>Generated by VipRemota · Vipline Technologies Limited</p>
                      <p style={{fontSize:'12px',color:t.textFaint}}>vipremota.com · {new Date().toLocaleDateString()}</p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* COUPON CODE */}
          {activeNav==='links'&&(
            <div className="inf-fade">
              <div style={{marginBottom:'24px'}}>
                <h1 style={{fontSize:'22px',fontWeight:800,color:t.text,marginBottom:'6px'}}>Your Coupon Code</h1>
                <p style={{color:t.textMuted,fontSize:'14px'}}>Share your discount code and start earning commission</p>
              </div>
              {/* ── COUPON CODE SETUP (discount-at-checkout) ── */}
              <div style={{...card,marginBottom:'20px',border:`1px solid ${t.accent}40`}}>
                <span style={{...sLbl,color:t.accent}}>🏷️ Your Discount Coupon Code</span>
                <p style={{fontSize:'13px',color:t.textMuted,marginBottom:'16px',lineHeight:1.6}}>
                  Unlike your referral code, this gives your audience an instant <strong style={{color:t.text}}>{couponDiscountPct}% discount</strong> on their first payment at checkout. You earn <strong style={{color:t.gold}}>{commissionRate}% commission</strong> on that sale.
                </p>
                {couponCode ? (
                  <div style={{display:'flex',alignItems:'center',gap:'16px',flexWrap:'wrap',marginBottom:'16px'}}>
                    <div style={{padding:'18px 26px',background:`linear-gradient(135deg,${t.accent},#60A5FA)`,borderRadius:'14px',boxShadow:`0 8px 24px ${t.accent}40`}}>
                      <p style={{fontSize:'24px',fontWeight:900,color:'#fff',letterSpacing:'3px',fontFamily:'monospace'}}>{couponCode}</p>
                    </div>
                    <button onClick={()=>{navigator.clipboard?.writeText(couponCode);setCodeCopied(true);setTimeout(()=>setCodeCopied(false),2000);}} className="inf-btn-outline" style={{fontSize:'13px'}}>{codeCopied?'✅ Copied!':'📋 Copy Code'}</button>
                  </div>
                ) : (
                  <div style={{display:'flex',gap:'10px',flexWrap:'wrap',marginBottom:'10px'}}>
                    <input
                      value={couponInput}
                      onChange={e=>setCouponInput(e.target.value.toUpperCase())}
                      placeholder="e.g. LINDA20"
                      maxLength={20}
                      style={{...iStyle,flex:1,minWidth:'180px',fontFamily:'monospace',letterSpacing:'1px',fontWeight:700}}
                    />
                    <button onClick={handleSaveCoupon} disabled={couponSaving} className="inf-btn-accent" style={{flexShrink:0}}>
                      {couponSaving?'Saving...':'✅ Activate Code'}
                    </button>
                  </div>
                )}
                {couponMsg && <p style={{fontSize:'13px',color:couponMsg.startsWith('✅')?t.success:t.danger,fontWeight:600,marginTop:'8px'}}>{couponMsg}</p>}
                {!couponCode && <p style={{fontSize:'12px',color:t.textFaint,marginTop:'4px'}}>Choose something memorable: your name or handle works great. Cannot be changed once set without contacting support.</p>}
              </div>

              {/* ── INFLUENCER LINK (built from the coupon code) ── */}
              {couponCode && (
                <div style={{...card,marginBottom:'20px',background:`linear-gradient(135deg,${t.gold}12,${t.accent}0c)`,border:`1px solid ${t.gold}40`}}>
                  <span style={{...sLbl,color:t.gold}}>🔗 Your Influencer Link</span>
                  <p style={{fontSize:'13px',color:t.textMuted,marginBottom:'16px',lineHeight:1.6}}>
                    Short, easy to say out loud, easy to remember. Anyone who signs up through it gets your coupon <strong style={{color:t.text}}>{couponCode}</strong> attached to their account automatically, no code to type, no code to remember. It prefills itself at checkout on their first payment, giving them <strong style={{color:t.text}}>{couponDiscountPct}% off their first subscription</strong>, and you earn <strong style={{color:t.gold}}>{commissionRate}% commission</strong>{siteSettings?.commission_method==='monthly'?<> every month, for as long as they stay subscribed</>:<> on that first payment</>}.
                  </p>
                  <div style={{display:'flex',alignItems:'center',gap:'12px',flexWrap:'wrap'}}>
                    <div style={{
                      flex:'1 1 260px', padding:'16px 20px',
                      background:t.bgCard, border:`1.5px solid ${t.gold}`, borderRadius:'12px',
                      display:'flex',alignItems:'center',gap:'10px',
                    }}>
                      <span style={{fontSize:'18px'}}>🌍</span>
                      <p style={{fontSize:'16px',fontWeight:800,color:t.text,letterSpacing:'0.3px',wordBreak:'break-all'}}>
                        {window.location.host}<span style={{color:t.gold}}>/r/{couponCode}</span>
                      </p>
                    </div>
                    <button
                      onClick={()=>{navigator.clipboard?.writeText(`${window.location.origin}/r/${couponCode}`);setLinkCopied(true);setTimeout(()=>setLinkCopied(false),2000);}}
                      className="inf-btn-accent" style={{flexShrink:0}}
                    >
                      {linkCopied?'✅ Copied!':'📋 Copy Link'}
                    </button>
                  </div>
                </div>
              )}

              {/* ── SHARE & PROMOTE TEMPLATES ── */}
              {couponCode && (
                <div style={{...card,marginBottom:'20px'}}>
                  <span style={sLbl}>📣 Share & Promote</span>
                  <p style={{fontSize:'13px',color:t.textMuted,marginBottom:'16px'}}>Ready-made messages with your coupon code built in, just copy and post.</p>
                  <div style={{display:'flex',flexDirection:'column',gap:'12px'}}>
                    {[
                      {
                        platform:'WhatsApp', icon:'📲',
                        text:`🚀 Looking for a remote job that pays in USD? VipRemota verifies every job listing so you never get scammed.\n\nUse my code *${couponCode}* for ${couponDiscountPct}% off your first month!\n\n👉 vipremota.com/pricing`,
                      },
                      {
                        platform:'Twitter / X', icon:'🐦',
                        text:`Tired of fake remote job ads? VipRemota verifies every listing 🇳🇬✅\n\nUse code ${couponCode} for ${couponDiscountPct}% off your first month 👇\nvipremota.com/pricing`,
                      },
                      {
                        platform:'LinkedIn', icon:'💼',
                        text:`If you're job-hunting for remote roles that pay in foreign currency, I recommend VipRemota: every listing is verified, no scams.\n\nUse my code ${couponCode} for ${couponDiscountPct}% off: vipremota.com/pricing`,
                      },
                    ].map((tpl,i)=>(
                      <div key={i} style={{padding:'14px 16px',background:t.bgSecondary,border:`1px solid ${t.border}`,borderRadius:'12px'}}>
                        <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:'8px'}}>
                          <span style={{fontSize:'13px',fontWeight:700,color:t.text}}>{tpl.icon} {tpl.platform}</span>
                          <button onClick={()=>{navigator.clipboard?.writeText(tpl.text.replace(/\\n/g,'\n'));}} style={{background:'none',border:`1px solid ${t.border}`,borderRadius:'8px',padding:'4px 10px',fontSize:'11px',color:t.textMuted,cursor:'pointer',fontFamily:'inherit'}}>📋 Copy</button>
                        </div>
                        <p style={{fontSize:'13px',color:t.textMuted,lineHeight:1.6,whiteSpace:'pre-line'}}>{tpl.text.replace(/\\n/g,'\n')}</p>
                      </div>
                    ))}
                  </div>
                  {Array.isArray(siteSettings?.message_templates_json) && siteSettings.message_templates_json.filter(tp=>tp.active!==false).length>0 && (
                    <>
                      <p style={{fontSize:'12px',fontWeight:700,color:t.textFaint,textTransform:'uppercase',letterSpacing:'1px',margin:'20px 0 12px'}}>More from VipRemota</p>
                      <div style={{display:'flex',flexDirection:'column',gap:'12px'}}>
                        {siteSettings.message_templates_json.filter(tp=>tp.active!==false).map((tpl,i)=>{
                          const now = new Date();
                          const filled = (tpl.message||'')
                            .replace(/{{influencer_name}}/g, influencerName)
                            .replace(/{{coupon_code}}/g, couponCode)
                            .replace(/{{discount_pct}}/g, couponDiscountPct)
                            .replace(/{{platform_name}}/g, 'VipRemota')
                            .replace(/{{month}}/g, now.toLocaleString('default',{month:'long'}))
                            .replace(/{{register_url}}/g, 'vipremota.com/register');
                          return (
                            <div key={tpl.id||i} style={{padding:'14px 16px',background:t.bgSecondary,border:`1px solid ${t.border}`,borderRadius:'12px'}}>
                              <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:'8px'}}>
                                <span style={{fontSize:'13px',fontWeight:700,color:t.text}}>{tpl.platform==='whatsapp'?'📲':tpl.platform==='instagram'?'📸':'📢'} {tpl.title||tpl.platform}</span>
                                <button onClick={()=>navigator.clipboard?.writeText(filled)} style={{background:'none',border:`1px solid ${t.border}`,borderRadius:'8px',padding:'4px 10px',fontSize:'11px',color:t.textMuted,cursor:'pointer',fontFamily:'inherit'}}>📋 Copy</button>
                              </div>
                              <p style={{fontSize:'13px',color:t.textMuted,lineHeight:1.6,whiteSpace:'pre-line'}}>{filled}</p>
                            </div>
                          );
                        })}
                      </div>
                    </>
                  )}
                </div>
              )}

              <div style={card}>
                <span style={sLbl}>Coupon Performance</span>
                <div className="inf-three-col" style={{display:'grid',gridTemplateColumns:'repeat(3,1fr)',gap:'16px',marginBottom:'20px'}}>
                  {[
                    {label:'Total Uses',      value:totalReferrals,                       color:t.accent},
                    {label:'Active Subscribers',value:activeSubscribers,                  color:t.success},
                    {label:'Total Earned',    value:`₦${totalEarnings.toLocaleString()}`, color:t.gold},
                  ].map((s,i)=>(
                    <div key={i} className="inf-stat-card" style={{textAlign:'center'}}>
                      <p style={{fontSize:'28px',fontWeight:900,color:s.color,marginBottom:'4px'}}>{s.value}</p>
                      <p style={{fontSize:'13px',color:t.textMuted}}>{s.label}</p>
                    </div>
                  ))}
                </div>
                <div style={{padding:'14px 16px',background:`${t.accent}08`,border:`1px solid ${t.accent}20`,borderRadius:'10px',fontSize:'13px',color:t.textMuted,lineHeight:1.7}}>
                  💡 <strong style={{color:t.text}}>Pro tip:</strong> Share your coupon code in WhatsApp groups, Telegram channels, LinkedIn posts and YouTube descriptions to maximise conversions. The discount makes people more likely to act now.
                </div>
              </div>
            </div>
          )}

          {/* SETTINGS */}
          {activeNav==='settings'&&(
            <div className="inf-fade">
              <h1 style={{fontSize:'22px',fontWeight:800,color:t.text,marginBottom:'6px'}}>Settings</h1>
              <p style={{color:t.textMuted,fontSize:'14px',marginBottom:'24px'}}>Manage your influencer account</p>
              <div style={{display:'flex',flexDirection:'column',gap:'20px'}}>
                <div style={card}>
                  <span style={sLbl}>Personal Information</span>
                  <div style={{display:'flex',flexDirection:'column',gap:'14px',marginBottom:'20px'}}>
                    <div>
                      <label style={{fontSize:'13px',fontWeight:600,color:t.textMuted,display:'block',marginBottom:'6px'}}>Full Name</label>
                      {/* Locked from the moment an influencer application is on
                          file (pending or approved) - see profileController.js's
                          updateProfile. This is deliberate: VipRemota's bank-
                          payout identity check compares a verified account name
                          against this exact field, so letting it change after
                          applying would let someone route around that fraud
                          check. Anyone reaching this dashboard has necessarily
                          applied, so it's always locked here - shown disabled
                          rather than editable-but-silently-ignored. */}
                      <input type="text" value={settingsForm.full_name} disabled style={{...iStyle,opacity:0.6,cursor:'not-allowed'}}/>
                      <p style={{fontSize:'11px',color:t.textFaint,marginTop:'4px'}}>Your name is locked once you apply to become an influencer, to protect your payout identity verification. Contact support if you need it corrected.</p>
                    </div>
                    <div>
                      <label style={{fontSize:'13px',fontWeight:600,color:t.textMuted,display:'block',marginBottom:'6px'}}>Email Address</label>
                      <input type="email" value={settingsForm.email} disabled style={{...iStyle,opacity:0.6,cursor:'not-allowed'}}/>
                      <p style={{fontSize:'11px',color:t.textFaint,marginTop:'4px'}}>Email cannot be changed here. Contact support.</p>
                    </div>
                    <div>
                      <label style={{fontSize:'13px',fontWeight:600,color:t.textMuted,display:'block',marginBottom:'6px'}}>WhatsApp Number</label>
                      <input type="tel" value={settingsForm.whatsapp} onChange={e=>setSettingsForm(f=>({...f,whatsapp:sanitizeWhatsapp(e.target.value)}))} style={iStyle} onFocus={e=>e.target.style.borderColor=t.accent} onBlur={e=>e.target.style.borderColor=t.border}/>
                    </div>
                  </div>
                  <button onClick={handleSaveSettings} disabled={settingsSaving} className="inf-btn-accent">
                    {settingsSaving?'Saving...':'Save Changes'}
                  </button>
                  {settingsMsg&&<p style={{fontSize:'13px',marginTop:'12px',color:settingsMsg.startsWith('✅')?t.success:t.danger}}>{settingsMsg}</p>}
                </div>

                <div style={card}>
                  <span style={sLbl}>Social Media Profile</span>
                  <p style={{fontSize:'12px',color:t.textFaint,marginTop:'-8px',marginBottom:'16px',lineHeight:1.6}}>
                    This is what you submitted and VipRemota approved you on. It's locked once approved, so your account, commission rate and coupon code always match what was actually reviewed - contact support if anything here needs to change.
                  </p>
                  <div style={{display:'flex',flexDirection:'column',gap:'14px'}}>
                    <div>
                      <label style={{fontSize:'13px',fontWeight:600,color:t.textMuted,display:'block',marginBottom:'6px'}}>Social Media Handle or URL</label>
                      <input disabled value={influencerProfile?.handle||'-'} style={{...iStyle,opacity:0.6,cursor:'not-allowed'}}/>
                    </div>
                    <div>
                      <label style={{fontSize:'13px',fontWeight:600,color:t.textMuted,display:'block',marginBottom:'6px'}}>Primary Platform</label>
                      <input disabled value={influencerProfile?.platform||'-'} style={{...iStyle,opacity:0.6,cursor:'not-allowed'}}/>
                    </div>
                    <div>
                      <label style={{fontSize:'13px',fontWeight:600,color:t.textMuted,display:'block',marginBottom:'6px'}}>Bio / About Your Community</label>
                      <textarea disabled style={{...iStyle,minHeight:'90px',resize:'vertical',lineHeight:1.6,opacity:0.6,cursor:'not-allowed'}} value={influencerProfile?.community_desc||'-'}/>
                    </div>
                  </div>
                </div>

                <div style={{...card,border:`1px solid ${t.danger}30`}}>
                  <span style={{...sLbl,color:t.danger}}>Danger Zone</span>
                  <p style={{fontSize:'14px',color:t.textMuted,marginBottom:'16px',lineHeight:1.6}}>These actions are irreversible. Please be sure before proceeding.</p>
                  <button onClick={handleLogout} className="inf-btn-danger">
                    🚪 Logout of This Device
                  </button>
                </div>
              </div>
            </div>
          )}

        </main>
      </div>

      {/* ADD PAYMENT METHOD MODAL */}
      {showAddMethod&&(
        <div style={{position:'fixed',inset:0,zIndex:300,background:'rgba(0,0,0,0.65)',backdropFilter:'blur(8px)',display:'flex',alignItems:'center',justifyContent:'center',padding:'16px'}}>
          <div style={{background:t.bgCard,border:`1px solid ${t.border}`,borderRadius:'20px',padding:'32px',width:'100%',maxWidth:'480px',maxHeight:'90vh',overflowY:'auto',position:'relative'}}>
            <button onClick={()=>{setShowAddMethod(false);setAddMethodForm({type:'bank',bank:'',accountNumber:'',accountName:'',agreed:false,verifying:false,verified:false,unverifiable:false,nameMismatch:false,registeredName:'',verificationToken:'',saving:false});}} style={{position:'absolute',top:'12px',right:'12px',width:'40px',height:'40px',display:'flex',alignItems:'center',justifyContent:'center',background:'none',border:'none',cursor:'pointer',fontSize:'20px',color:t.textFaint}}>✕</button>
            <div style={{textAlign:'center',marginBottom:'24px'}}>
              <div style={{fontSize:'36px',marginBottom:'10px'}}>🏦</div>
              <h2 style={{fontSize:'20px',fontWeight:800,color:t.text,marginBottom:'6px'}}>Add Payment Method</h2>
              <p style={{fontSize:'13px',color:t.textMuted}}>Where should we send your earnings?</p>
            </div>

            <div style={{marginBottom:'14px'}}>
              <label style={{fontSize:'13px',fontWeight:600,color:t.textMuted,display:'block',marginBottom:'6px'}}>Bank Name</label>
              <select style={{...iStyle,cursor:'pointer'}} value={addMethodForm.bank} onChange={e=>setAddMethodForm(f=>({...f,bank:e.target.value,verified:false,accountName:'',unverifiable:false,nameMismatch:false,verificationToken:''}))}>
                <option value="">Select your bank</option>
                {NIGERIAN_BANKS.map(b=><option key={b.code} value={b.name}>{b.name}</option>)}
              </select>
              <p style={{fontSize:'11px',color:t.textFaint,marginTop:'5px'}}>Includes traditional banks and digital banks (OPay, Moniepoint, Kuda, PalmPay, etc.)</p>
            </div>
            <div style={{marginBottom:'14px'}}>
              <label style={{fontSize:'13px',fontWeight:600,color:t.textMuted,display:'block',marginBottom:'6px'}}>Account Number</label>
              <div style={{display:'flex',gap:'8px'}}>
                <input style={{...iStyle,flex:1}} placeholder="10-digit account number" maxLength={10}
                  value={addMethodForm.accountNumber}
                  onChange={e=>setAddMethodForm(f=>({...f,accountNumber:e.target.value,verified:false,accountName:'',unverifiable:false,nameMismatch:false,verificationToken:''}))}
                  onFocus={e=>e.target.style.borderColor=t.accent}
                  onBlur={e=>e.target.style.borderColor=t.border}
                />
                <button onClick={handleVerifyAccount}
                  disabled={addMethodForm.verifying||addMethodForm.accountNumber.length<10||!addMethodForm.bank}
                  style={{padding:'11px 16px',background:t.accent,color:'#fff',border:'none',borderRadius:'10px',cursor:'pointer',fontWeight:600,fontFamily:'inherit',fontSize:'13px',flexShrink:0,opacity:addMethodForm.accountNumber.length<10||!addMethodForm.bank?0.5:1}}>
                  {addMethodForm.verifying?<div style={{width:'16px',height:'16px',border:'2px solid rgba(255,255,255,0.3)',borderTopColor:'#fff',borderRadius:'50%',animation:'spin 0.7s linear infinite'}}/>:'Verify'}
                </button>
              </div>
              {addMethodForm.verifying&&<p style={{fontSize:'12px',color:t.accent,marginTop:'5px'}}>Verifying account...</p>}
              {addMethodForm.verified&&(
                <div style={{marginTop:'8px',padding:'10px 14px',background:`${t.success}10`,border:`1px solid ${t.success}30`,borderRadius:'8px',display:'flex',alignItems:'center',gap:'8px'}}>
                  <span style={{color:t.success}}>✓</span>
                  <p style={{fontSize:'13px',fontWeight:700,color:t.success}}>{addMethodForm.accountName || 'Confirmed manually - not auto-verified'}</p>
                </div>
              )}
              {/* The account is REAL (Flutterwave confirmed it) but its name
                  doesn't resemble the influencer's own registered name at
                  all - most likely a typo'd account number resolving to a
                  stranger's account. A hard block, not a dismissible
                  warning: unlike the "unverifiable bank" case below (where
                  Flutterwave genuinely can't check), here it COULD check
                  and the result didn't match, so there's no legitimate
                  "continue anyway" - only fix the account number or use a
                  payout account that's actually registered in your name. */}
              {addMethodForm.nameMismatch&&(
                <div style={{marginTop:'8px',padding:'14px 16px',background:`${t.danger}10`,border:`1px solid ${t.danger}30`,borderRadius:'12px'}}>
                  <div style={{display:'flex',alignItems:'center',gap:'8px',marginBottom:'8px'}}>
                    <span style={{fontSize:'16px'}}>🛡️</span>
                    <p style={{fontSize:'12.5px',fontWeight:800,color:t.danger,letterSpacing:'0.2px'}}>VipRemota AI Verification System</p>
                  </div>
                  <p style={{fontSize:'13px',fontWeight:700,color:t.text,marginBottom:'6px'}}>This account number doesn't match your registered name</p>
                  <p style={{fontSize:'12px',color:t.textMuted,lineHeight:1.7,marginBottom:'8px'}}>
                    The account you entered is real and verified, but it belongs to <strong style={{color:t.text}}>{addMethodForm.accountName}</strong>, while your VipRemota profile is registered under <strong style={{color:t.text}}>{addMethodForm.registeredName || 'a different name'}</strong>.
                  </p>
                  <p style={{fontSize:'12px',color:t.textMuted,lineHeight:1.7,marginBottom:'8px'}}>
                    This check exists to protect you and every influencer on VipRemota from fraud, account takeovers, and payout scams, so we can't add a bank account that doesn't belong to the name on file.
                  </p>
                  <p style={{fontSize:'12px',color:t.textMuted,lineHeight:1.7}}>
                    Please double-check the account number for a typo, or add a bank account that's registered in your own name, <strong style={{color:t.text}}>{addMethodForm.registeredName || 'as it appears on your profile'}</strong>.
                  </p>
                </div>
              )}
              {/* Some digital banks (OPay, Moniepoint, Kuda, PalmPay and
                  others) aren't in our verification provider's bank
                  registry yet, even though they're fully real, working
                  Nigerian bank accounts - this isn't a mistake on the
                  user's part, so the messaging says that plainly instead
                  of just blocking them. */}
              {addMethodForm.unverifiable&&(
                <div style={{marginTop:'8px',padding:'12px 14px',background:`${t.warning}10`,border:`1px solid ${t.warning}30`,borderRadius:'10px'}}>
                  <p style={{fontSize:'13px',fontWeight:700,color:t.warning,marginBottom:'4px'}}>⚠️ We can't auto-verify this bank yet</p>
                  <p style={{fontSize:'12px',color:t.textMuted,lineHeight:1.6,marginBottom:'10px'}}>
                    {addMethodForm.bank} isn't yet supported by our automatic account-name lookup, even though it's a real, working Nigerian bank account. Please double-check that the account number above is correct, then you can continue without automatic verification. Payouts to an incorrect account number are the account holder's responsibility, so take a moment to confirm it's right, or switch to a different, widely-supported bank if you'd rather verify automatically.
                  </p>
                  <button onClick={()=>setAddMethodForm(f=>({...f,verified:true,accountName:'',unverifiable:false}))}
                    style={{padding:'8px 14px',background:t.warning,color:'#fff',border:'none',borderRadius:'8px',cursor:'pointer',fontWeight:700,fontFamily:'inherit',fontSize:'12px'}}>
                    I've confirmed it's correct, continue anyway
                  </button>
                </div>
              )}
            </div>

            <div style={{margin:'16px 0',padding:'14px',background:`${t.warning}10`,border:`1px solid ${t.warning}30`,borderRadius:'10px',display:'flex',gap:'10px',alignItems:'flex-start'}}>
              <input type="checkbox" id="agree-check" checked={addMethodForm.agreed} onChange={e=>setAddMethodForm(f=>({...f,agreed:e.target.checked}))} style={{marginTop:'2px',cursor:'pointer',accentColor:t.accent,flexShrink:0}}/>
              <label htmlFor="agree-check" style={{fontSize:'13px',color:t.textMuted,cursor:'pointer',lineHeight:1.6}}>
                I confirm that this account belongs to <strong style={{color:t.text}}>me personally</strong> and is registered in my own name. I understand that using a third party account will result in rejection and possible suspension.
              </label>
            </div>

            <div style={{display:'flex',gap:'12px'}}>
              <button onClick={()=>{setShowAddMethod(false);setAddMethodForm({type:'bank',bank:'',accountNumber:'',accountName:'',agreed:false,verifying:false,verified:false,unverifiable:false,nameMismatch:false,registeredName:'',verificationToken:'',saving:false});}}
                style={{flex:1,padding:'13px',background:'none',border:`1px solid ${t.border}`,borderRadius:'10px',cursor:'pointer',fontSize:'14px',fontWeight:600,color:t.textMuted,fontFamily:'inherit'}}>
                Cancel
              </button>
              <button onClick={handleAddMethod} disabled={!addMethodForm.agreed||!addMethodForm.verified||addMethodForm.saving}
                style={{flex:2,padding:'13px',background:t.accent,color:'#fff',border:'none',borderRadius:'10px',cursor:'pointer',fontSize:'14px',fontWeight:700,fontFamily:'inherit',opacity:!addMethodForm.agreed||!addMethodForm.verified?0.5:1}}>
                {addMethodForm.saving?'Saving...':'Save Payment Method'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* WITHDRAWAL REQUEST MODAL */}
      {showWithdrawModal&&(
        <div style={{position:'fixed',inset:0,zIndex:300,background:'rgba(0,0,0,0.65)',backdropFilter:'blur(8px)',display:'flex',alignItems:'center',justifyContent:'center',padding:'16px'}}>
          <div style={{background:t.bgCard,border:`1px solid ${t.border}`,borderRadius:'20px',padding:'32px',width:'100%',maxWidth:'460px',maxHeight:'90vh',overflowY:'auto',position:'relative'}}>
            {withdrawStep===1&&(
              <button onClick={()=>setShowWithdrawModal(false)} style={{position:'absolute',top:'12px',right:'12px',width:'40px',height:'40px',display:'flex',alignItems:'center',justifyContent:'center',background:'none',border:'none',cursor:'pointer',fontSize:'20px',color:t.textFaint}}>✕</button>
            )}

            {withdrawStep===1&&(
              <>
                <div style={{textAlign:'center',marginBottom:'24px'}}>
                  <div style={{fontSize:'36px',marginBottom:'10px'}}>💳</div>
                  <h2 style={{fontSize:'20px',fontWeight:800,color:t.text,marginBottom:'6px'}}>Request Withdrawal</h2>
                  <p style={{fontSize:'13px',color:t.textMuted}}>Available balance: <strong style={{color:t.gold}}>₦{effectiveAvailableBalance.toLocaleString()}</strong>{pendingWithdrawal>0?` (₦${pendingWithdrawal.toLocaleString()} already tied up in a pending request)`:''}</p>
                </div>
                {paymentMethods.length===0?(
                  <div style={{textAlign:'center',padding:'24px',background:t.bgSecondary,borderRadius:'12px',marginBottom:'20px'}}>
                    <p style={{fontSize:'14px',color:t.textMuted,marginBottom:'12px'}}>You have no payment methods yet.</p>
                    <button onClick={()=>{setShowWithdrawModal(false);setShowAddMethod(true);}} className="inf-btn-accent">Add Payment Method First</button>
                  </div>
                ):(
                  <>
                    <div style={{marginBottom:'16px'}}>
                      <label style={{fontSize:'13px',fontWeight:600,color:t.textMuted,display:'block',marginBottom:'8px'}}>Select Payment Method</label>
                      {paymentMethods.map(method=>(
                        <button key={method.id} onClick={()=>setWithdrawForm(f=>({...f,methodId:method.id}))}
                          style={{width:'100%',padding:'14px',marginBottom:'8px',borderRadius:'12px',cursor:'pointer',border:`1.5px solid ${withdrawForm.methodId===method.id?t.gold:t.border}`,background:withdrawForm.methodId===method.id?`${t.gold}10`:t.bgSecondary,fontFamily:'inherit',textAlign:'left',transition:'all 0.2s',display:'flex',alignItems:'center',gap:'12px'}}>
                          <span style={{fontSize:'20px'}}>{PAYMENT_METHOD_TYPES.find(p=>p.id===method.type)?.icon||'🏦'}</span>
                          <div style={{flex:1}}>
                            <p style={{fontSize:'14px',fontWeight:600,color:withdrawForm.methodId===method.id?t.gold:t.text,marginBottom:'2px'}}>{method.bank_name}</p>
                            <p style={{fontSize:'12px',color:t.textFaint}}>{method.account_number} · {method.account_name}</p>
                          </div>
                          {withdrawForm.methodId===method.id&&<span style={{color:t.gold,fontSize:'16px'}}>✓</span>}
                        </button>
                      ))}
                    </div>
                    <div style={{marginBottom:'16px'}}>
                      <label style={{fontSize:'13px',fontWeight:600,color:t.textMuted,display:'block',marginBottom:'6px'}}>
                        Amount (₦) <span style={{color:t.textFaint,fontWeight:400}}>(Minimum ₦{minWithdrawal.toLocaleString('en-NG')})</span>
                      </label>
                      <input style={iStyle} type="number" placeholder={`e.g. ${minWithdrawal}`}
                        value={withdrawForm.amount}
                        onChange={e=>setWithdrawForm(f=>({...f,amount:e.target.value}))}
                        onFocus={e=>e.target.style.borderColor=t.accent}
                        onBlur={e=>e.target.style.borderColor=t.border}
                      />
                      {withdrawForm.amount&&Number(withdrawForm.amount)<minWithdrawal&&(
                        <p style={{fontSize:'12px',color:t.danger,marginTop:'4px'}}>⚠️ Minimum withdrawal amount is ₦{minWithdrawal.toLocaleString('en-NG')}</p>
                      )}
                      {withdrawForm.amount&&Number(withdrawForm.amount)>effectiveAvailableBalance&&(
                        <p style={{fontSize:'12px',color:t.danger,marginTop:'4px'}}>⚠️ Amount exceeds your available balance of ₦{effectiveAvailableBalance.toLocaleString()}</p>
                      )}
                    </div>
                    {selectedMethod&&(
                      <div style={{padding:'14px',background:`${t.warning}10`,border:`1px solid ${t.warning}30`,borderRadius:'10px',marginBottom:'20px',fontSize:'13px',color:t.textMuted,lineHeight:1.6}}>
                        ⚠️ Payment will be sent to:<br/>
                        <strong style={{color:t.text}}>{selectedMethod.bank_name}, {selectedMethod.account_number}</strong><br/>
                        <strong style={{color:t.gold}}>{selectedMethod.account_name}</strong><br/>
                        Make sure this is <strong style={{color:t.text}}>YOUR account</strong> before proceeding.
                      </div>
                    )}
                    <div style={{display:'flex',gap:'12px'}}>
                      <button onClick={()=>setShowWithdrawModal(false)} style={{flex:1,padding:'13px',background:'none',border:`1px solid ${t.border}`,borderRadius:'10px',cursor:'pointer',fontSize:'14px',fontWeight:600,color:t.textMuted,fontFamily:'inherit'}}>Cancel</button>
                      <button onClick={handleWithdrawSubmit}
                        disabled={!withdrawForm.amount||Number(withdrawForm.amount)<minWithdrawal||Number(withdrawForm.amount)>effectiveAvailableBalance||!withdrawForm.methodId}
                        style={{flex:2,padding:'13px',background:`linear-gradient(135deg,${t.gold},#FBBF24)`,color:'#fff',border:'none',borderRadius:'10px',cursor:'pointer',fontSize:'14px',fontWeight:700,fontFamily:'inherit',boxShadow:`0 4px 12px ${t.gold}35`,opacity:!withdrawForm.amount||Number(withdrawForm.amount)<minWithdrawal||Number(withdrawForm.amount)>effectiveAvailableBalance?0.5:1}}>
                        Submit Withdrawal Request
                      </button>
                    </div>
                  </>
                )}
              </>
            )}

            {withdrawStep===2&&(
              <div style={{textAlign:'center',padding:'20px 0'}}>
                <div style={{fontSize:'48px',marginBottom:'20px'}}>⏳</div>
                <h2 style={{fontSize:'20px',fontWeight:800,color:t.text,marginBottom:'10px'}}>Submitting Request...</h2>
                <p style={{fontSize:'14px',color:t.textMuted,lineHeight:1.6}}>Please wait while we process your withdrawal request.</p>
                <div style={{marginTop:'24px',height:'4px',background:t.border,borderRadius:'4px',overflow:'hidden'}}>
                  <div style={{height:'100%',width:'70%',background:`linear-gradient(90deg,${t.gold},#FBBF24)`,borderRadius:'4px'}}/>
                </div>
              </div>
            )}

            {withdrawStep===3&&withdrawSuccess&&(
              <div style={{textAlign:'center',padding:'10px 0'}}>
                <div style={{fontSize:'56px',marginBottom:'16px'}}>🎉</div>
                <h2 style={{fontSize:'22px',fontWeight:800,color:t.text,marginBottom:'8px'}}>Request Submitted!</h2>
                <p style={{fontSize:'14px',color:t.textMuted,marginBottom:'20px',lineHeight:1.6}}>
                  Your withdrawal request of <strong style={{color:t.gold}}>₦{Number(withdrawForm.amount).toLocaleString()}</strong> has been submitted successfully.
                </p>
                <div style={{background:t.bgSecondary,border:`1px solid ${t.border}`,borderRadius:'12px',padding:'16px',marginBottom:'20px',textAlign:'left'}}>
                  {[
                    {label:'Amount',       value:`₦${Number(withdrawForm.amount).toLocaleString()}`},
                    {label:'Payment To',   value:`${selectedMethod?.bank_name}, ${selectedMethod?.account_number}`},
                    {label:'Account Name', value:selectedMethod?.account_name||''},
                    {label:'Status',       value:'Pending Review'},
                    {label:'Next Step',    value:'VipRemota will process and pay manually'},
                  ].map((row,i,arr)=>(
                    <div key={i} style={{display:'flex',justifyContent:'space-between',padding:'8px 0',borderBottom:i<arr.length-1?`1px solid ${t.border}`:'none',gap:'12px'}}>
                      <span style={{fontSize:'13px',color:t.textMuted,flexShrink:0}}>{row.label}</span>
                      <span style={{fontSize:'13px',fontWeight:600,color:row.label==='Status'?t.warning:t.text,textAlign:'right'}}>{row.value}</span>
                    </div>
                  ))}
                </div>
                <div style={{background:`${t.success}10`,border:`1px solid ${t.success}25`,borderRadius:'10px',padding:'12px 14px',marginBottom:'20px',fontSize:'13px',color:t.textMuted,lineHeight:1.6,textAlign:'left'}}>
                  📲 You will receive a WhatsApp notification once your payment has been sent. Processing typically takes 1–3 business days.
                </div>
                <button onClick={()=>{setShowWithdrawModal(false);setWithdrawStep(1);setWithdrawSuccess(false);setWithdrawForm({methodId:'',amount:''});}}
                  style={{width:'100%',padding:'14px',background:`linear-gradient(135deg,${t.gold},#FBBF24)`,color:'#fff',border:'none',borderRadius:'10px',fontSize:'15px',fontWeight:700,cursor:'pointer',fontFamily:'inherit'}}>
                  Done
                </button>
              </div>
            )}
          </div>
        </div>
      )}

    </div>
  );
}