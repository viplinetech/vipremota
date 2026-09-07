const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const supabase = require('../config/db');
const { sendEmail } = require('../utils/sendEmail');
const { wrapEmail, getEmailLogoUrl } = require('../utils/emailTemplates');
const { getSetting } = require('../utils/getSetting');
const { hasAnyNameMatch } = require('../utils/nameMatch');

// Deliberately generic - never states WHICH signal (WhatsApp number, device
// fingerprint, or IP) triggered the flag. Revealing the exact mechanism
// would just teach someone attempting to bypass it which of the three to
// change next; a real account holder doesn't need to know which one it was
// to just log in instead.
const DUPLICATE_ACCOUNT_MESSAGE = "VipRemota AI Account Detection System has identified that you may already have an existing account with us. Creating more than one account per person is strictly prohibited on VipRemota. Please log in to your existing account, or use \"Forgot Password\" if you no longer have your login details. Repeated attempts to create duplicate accounts will result in a permanent ban.";

// Generate unique referral code
const generateReferralCode = (name) => {
  const prefix = name.replace(/\s+/g, '').substring(0, 4).toUpperCase();
  const suffix = Math.random().toString(36).substring(2, 7).toUpperCase();
  return `${prefix}-${suffix}`;
};

// Register new user
const register = async (req, res) => {
  try {
    const { full_name, email, password, whatsapp, referral_code, coupon_code } = req.body;

    const name = full_name || req.body.name;
    const referral_code_used = referral_code || req.body.referral_code_used;

    console.log('📥 Register attempt:', { name, email, whatsapp });

    if (!name || !email || !password) {
      return res.status(400).json({ message: 'Name, email and password are required' });
    }

    // Check if email already exists
    const { data: existingUser, error: checkError } = await supabase
      .from('users')
      .select('email')
      .eq('email', email)
      .single();

    if (checkError && checkError.code !== 'PGRST116') {
      console.error('❌ Email check error:', checkError);
    }

    if (existingUser) {
      return res.status(400).json({ message: 'Email already registered' });
    }

    // Duplicate-account detection by WhatsApp number. Matched on the last 10
    // digits (not an exact string match) so "+234801234567", "234801234567"
    // and "0801234567" are all recognized as the SAME real phone number
    // regardless of how the country code/leading zero happened to be typed
    // or stored on the earlier account - a strict check has to normalize
    // this or it's trivial to bypass by re-registering with the number
    // formatted slightly differently. A soft-deleted account (deleted_at
    // set) is excluded - someone who deleted their account is allowed to
    // start fresh, this is about blocking simultaneous duplicate accounts.
    const normalizedWhatsapp = (whatsapp || '').replace(/\D/g, '');
    const last10 = normalizedWhatsapp.slice(-10);
    if (last10.length === 10) {
      const { data: dupWhatsapp } = await supabase
        .from('users')
        .select('id')
        .is('deleted_at', null)
        .ilike('whatsapp', `%${last10}`)
        .limit(1)
        .maybeSingle();

      if (dupWhatsapp) {
        return res.status(409).json({ code: 'duplicate_account', message: DUPLICATE_ACCOUNT_MESSAGE });
      }
    }

    // Duplicate-account detection by device fingerprint or IP address,
    // gated by a name match (see hasAnyNameMatch - deliberately loose here,
    // just ONE shared token e.g. a surname is enough, per an explicit
    // decision to prioritize stopping 3-day-trial abuse over the rarer
    // false positive of real family members sharing a device). Neither
    // fingerprint nor IP ALONE is ever enough to block - shared wifi, NAT,
    // or a fingerprint collision are all real possibilities - but
    // fingerprint/IP reuse PLUS a shared name token is treated as a strong
    // enough duplicate-account signal. This mirrors how Upwork and LinkedIn
    // actually detect linked accounts (confirmed against their own
    // documented anti-fraud methods) - never a MAC address, which no
    // browser can ever expose to a website, by design.
    const clientIp = req.ip || req.headers['x-forwarded-for'] || null;
    const { device_fingerprint } = req.body;
    if (device_fingerprint || clientIp) {
      const [fpMatch, ipMatch] = await Promise.all([
        device_fingerprint
          ? supabase.from('users').select('name').is('deleted_at', null).eq('device_fingerprint', device_fingerprint).limit(10)
          : Promise.resolve({ data: [] }),
        clientIp
          ? supabase.from('users').select('name').is('deleted_at', null).eq('last_ip', clientIp).limit(10)
          : Promise.resolve({ data: [] }),
      ]);
      const candidates = [...(fpMatch.data || []), ...(ipMatch.data || [])];
      if (candidates.some(c => hasAnyNameMatch(name, c.name))) {
        return res.status(409).json({ code: 'duplicate_account', message: DUPLICATE_ACCOUNT_MESSAGE });
      }
    }

    // Hash password
    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(password, salt);

    // Generate unique referral code
    let myReferralCode = generateReferralCode(name);
    const { data: codeExists } = await supabase
      .from('users')
      .select('my_referral_code')
      .eq('my_referral_code', myReferralCode)
      .single();

    if (codeExists) {
      myReferralCode = generateReferralCode(name + Date.now());
    }

    // Read trial_days from site_settings (admin-controlled), default 7
    let trialDays = 7;
    try {
      const { data: trialSetting } = await supabase
        .from('site_settings')
        .select('value')
        .eq('key', 'trial_days')
        .single();
      if (trialSetting?.value) trialDays = parseInt(trialSetting.value) || 7;
    } catch (e) {
      console.log('[Register] Could not read trial_days from settings, using default 7');
    }

    // Set trial expiry from admin-controlled trial_days
    const trialExpiry = new Date();
    trialExpiry.setDate(trialExpiry.getDate() + trialDays);

    // A coupon arriving via an influencer's short link (?coupon=CODE) only
    // ever attaches if it's a real, currently active influencer coupon —
    // never trust the raw string blindly onto the account. It rides along
    // silently from here until the user's first purchase, where it prefills
    // and locks the checkout coupon field, then never appears again.
    let appliedCouponCode = null;
    if (coupon_code && coupon_code.trim()) {
      const { data: couponOwner } = await supabase
        .from('influencer_profiles')
        .select('id')
        .eq('coupon_code', coupon_code.toUpperCase().trim())
        .eq('status', 'active')
        .single();
      if (couponOwner) appliedCouponCode = coupon_code.toUpperCase().trim();
    }

    const insertPayload = {
      name,
      email,
      password: hashedPassword,
      whatsapp: whatsapp || null,
      // last_ip alone is never used to block (shared wifi/NAT/family
      // members) - it only contributes to the duplicate check above when
      // COMBINED with a strong name match. device_fingerprint is the
      // client-generated browser fingerprint (see RegisterView.jsx) used
      // the same way.
      last_ip: clientIp,
      device_fingerprint: device_fingerprint || null,
      referral_code_used: referral_code_used || null,
      my_referral_code: myReferralCode,
      applied_coupon_code: appliedCouponCode,
      subscription_plan: 'trial',
      subscription_expires: trialExpiry.toISOString(),
      trial_started_at: new Date().toISOString(),
      credits: 0,
      user_type: 'jobseeker',
      is_verified: false,
      profile_complete: false,
      onboarding_complete: false,
    };

    console.log('📤 Inserting user with payload keys:', Object.keys(insertPayload));

    const { data: newUser, error } = await supabase
      .from('users')
      .insert([insertPayload])
      .select()
      .single();

    if (error) {
      console.error('❌ Supabase insert error:', error);
      return res.status(500).json({
        message: 'Error creating account',
        error: error.message,
        details: error.details,
        hint: error.hint,
      });
    }

    console.log('✅ User created:', newUser.id);

    // Record referral if code was used
    if (referral_code_used) {
      const { data: referrer } = await supabase
        .from('users')
        .select('id, my_referral_code')
        .eq('my_referral_code', referral_code_used)
        .single();

      if (referrer) {
        await supabase.from('referrals').insert([{
          referrer_id: referrer.id,
          referred_user_id: newUser.id,
          referral_code: referral_code_used,
          status: 'trial',
          plan_at_signup: 'trial',
          current_plan: 'trial',
        }]);
      }
    }

    // Create OTP - delivered by email, not WhatsApp. WhatsApp Business API
    // requires Meta business verification, has a per-message cost, and new
    // numbers start on a capped daily send tier (250 conversations/24h) that
    // can leave real signups stuck with no code delivered during a growth
    // spike. Email has no such cap and reuses the Resend/SES setup already
    // used for password reset and magic-link sign-in below.
    const otpCode = Math.floor(100000 + Math.random() * 900000).toString();
    const otpExpiry = new Date(Date.now() + 10 * 60 * 1000).toISOString();

    const { error: otpError } = await supabase.from('otp_verifications').insert([{
      whatsapp: whatsapp || null,
      email,
      code: otpCode,
      expires_at: otpExpiry,
      used: false,
    }]);

    if (otpError) {
      console.error('❌ OTP insert error:', otpError);
    } else {
      const emailResult = await sendEmail({
        to: email,
        subject: `${otpCode} is your VipRemota verification code`,
        html: wrapEmail({
          heading: 'Verify Your Email',
          body: `<p>Hi ${name},</p><p>Enter this code to finish creating your VipRemota account. It expires in 10 minutes.</p><p style="font-size:32px;font-weight:800;letter-spacing:8px;text-align:center;margin:24px 0;">${otpCode}</p><p>If you didn't request this, you can safely ignore this email.</p>`,
          logoUrl: await getEmailLogoUrl(),
        }),
      });
      if (!emailResult.sent) {
        console.error(`❌ OTP email delivery failed for ${email}:`, emailResult.reason);
      } else {
        console.log(`[OTP] ${email} → sent via ${emailResult.provider} (id: ${emailResult.id})`);
      }
    }

    // Generate JWT
    const token = jwt.sign(
      { id: newUser.id, email: newUser.email },
      process.env.JWT_SECRET,
      { expiresIn: '30d' }
    );

    res.status(201).json({
      message: 'Account created successfully',
      token,
      user: {
        id: newUser.id,
        name: newUser.name,
        email: newUser.email,
        whatsapp: newUser.whatsapp,
        subscription_plan: newUser.subscription_plan,
        my_referral_code: newUser.my_referral_code,
        onboarding_complete: newUser.onboarding_complete,
        profile_complete: newUser.profile_complete,
        user_type: newUser.user_type,
      },
    });

  } catch (error) {
    console.error('❌ Register catch error:', error);
    res.status(500).json({
      message: 'Server error during registration',
      error: error.message,
    });
  }
};

// Login user
const login = async (req, res) => {
  try {
    const { email, password, rememberMe } = req.body;

    if (!email || !password) {
      return res.status(400).json({ message: 'Email and password are required' });
    }

    console.log('[Login] Attempt:', email.trim().toLowerCase());

    const { data: user, error: dbErr } = await supabase
      .from('users')
      .select('id, email, password, name, whatsapp, user_type, onboarding_complete, profile_complete, credits, my_referral_code, subscription_plan, subscription_expires, is_suspended, billing_period, deleted_at')
      .eq('email', email.trim().toLowerCase())
      .single();

    console.log('[Login] User found:', !!user, '| DB error:', dbErr?.message || 'none');

    if (!user) {
      return res.status(400).json({ message: 'Invalid email or password' });
    }

    if (!user.password) {
      console.log('[Login] Password field is null/missing');
      return res.status(500).json({ message: 'Account error. Please contact support.' });
    }

    console.log('[Login] Hash preview:', user.password.substring(0, 15));

    const isMatch = await bcrypt.compare(password, user.password);
    console.log('[Login] Password match:', isMatch);

    if (!isMatch) {
      return res.status(400).json({ message: 'Invalid email or password' });
    }

    if (user.deleted_at) {
      return res.status(403).json({ message: 'This account has been deleted.' });
    }

    if (user.is_suspended) {
      return res.status(403).json({ message: 'Your account has been suspended. Please contact support.' });
    }

    await supabase
      .from('users')
      .update({ last_seen_at: new Date().toISOString() })
      .eq('id', user.id);

    // "Keep me signed in" controls session length, not whether the session
    // is valid at all - unchecked (the default) gives a 1-day token, so an
    // abandoned/shared browser doesn't stay silently logged in for weeks.
    // Checked keeps the previous 30-day behavior for a personal device.
    const token = jwt.sign(
      { id: user.id, email: user.email },
      process.env.JWT_SECRET,
      { expiresIn: rememberMe ? '30d' : '1d' }
    );

    res.json({
      message: 'Login successful',
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        whatsapp: user.whatsapp,
        subscription_plan: user.subscription_plan,
        subscription_expires: user.subscription_expires,
        my_referral_code: user.my_referral_code,
        onboarding_complete: user.onboarding_complete,
        profile_complete: user.profile_complete,
        user_type: user.user_type,
        credits: user.credits,
        billing_period: user.billing_period,
      },
    });

  } catch (error) {
    console.error('[Login] Caught error:', error.message);
    res.status(500).json({ message: 'Server error during login' });
  }
};

// Verify email OTP
const verifyOtp = async (req, res) => {
  const { email, code, user_id } = req.body;

  if (!email || !code) {
    return res.status(400).json({ message: 'Email and code are required.' });
  }

  try {
    const { data: otpRecord, error } = await supabase
      .from('otp_verifications')
      .select('*')
      .eq('email', email)
      .eq('code', code)
      .eq('used', false)
      .gte('expires_at', new Date().toISOString())
      .order('created_at', { ascending: false })
      .limit(1)
      .single();

    if (error || !otpRecord) {
      return res.status(400).json({ message: 'Invalid or expired verification code.' });
    }

    await supabase.from('otp_verifications').update({ used: true }).eq('id', otpRecord.id);

    const updateQuery = user_id
      ? supabase.from('users').update({ is_verified: true }).eq('id', user_id)
      : supabase.from('users').update({ is_verified: true }).eq('email', email);

    await updateQuery;

    return res.status(200).json({ success: true, message: 'Email verified successfully.' });
  } catch (err) {
    console.error('verifyOtp error:', err.message);
    return res.status(500).json({ message: 'Verification failed. Please try again.' });
  }
};

// Resend email OTP
const resendOtp = async (req, res) => {
  const { email } = req.body;

  if (!email) {
    return res.status(400).json({ message: 'Email is required.' });
  }

  try {
    const code = Math.floor(100000 + Math.random() * 900000).toString();
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();

    await supabase
      .from('otp_verifications')
      .update({ used: true })
      .eq('email', email)
      .eq('used', false);

    await supabase.from('otp_verifications').insert([{
      email,
      code,
      expires_at: expiresAt,
      used: false,
    }]);

    const { data: userRow } = await supabase.from('users').select('name').eq('email', email).single();
    const emailResult = await sendEmail({
      to: email,
      subject: `${code} is your VipRemota verification code`,
      html: wrapEmail({
        heading: 'Verify Your Email',
        body: `<p>Hi ${userRow?.name || 'there'},</p><p>Enter this code to finish creating your VipRemota account. It expires in 10 minutes.</p><p style="font-size:32px;font-weight:800;letter-spacing:8px;text-align:center;margin:24px 0;">${code}</p><p>If you didn't request this, you can safely ignore this email.</p>`,
        logoUrl: await getEmailLogoUrl(),
      }),
    });
    if (!emailResult.sent) {
      console.error(`❌ OTP resend email failed for ${email}:`, emailResult.reason);
    } else {
      console.log(`[OTP RESEND] ${email} → sent via ${emailResult.provider} (id: ${emailResult.id})`);
    }

    return res.status(200).json({ success: true, message: 'A new code has been sent.' });
  } catch (err) {
    console.error('resendOtp error:', err.message);
    return res.status(500).json({ message: 'Failed to resend code.' });
  }
};

const checkEmail = async (req, res) => {
  const { email } = req.body;
  if (!email) return res.status(400).json({ exists: false });
 
  try {
    const { data } = await supabase
      .from('users')
      .select('id')
      .eq('email', email.trim().toLowerCase())
      .single();
 
    return res.status(200).json({ exists: !!data });
  } catch {
    return res.status(200).json({ exists: false });
  }
};
 

const changePassword = async (req, res) => {
  try {
    const userEmail = req.user.email;
    const { currentPassword, newPassword } = req.body;

    console.log('[ChangePassword] Attempt for:', userEmail);

    if (!currentPassword || !newPassword) {
      return res.status(400).json({ message: 'Both passwords are required' });
    }
    if (newPassword.length < 8) {
      return res.status(400).json({ message: 'New password must be at least 8 characters' });
    }

    // Look up by email (same as login — guaranteed to work)
    const { data: user, error } = await supabase
      .from('users')
      .select('id, password')
      .eq('email', userEmail)
      .single();

    console.log('[ChangePassword] User found:', !!user, '| Error:', error?.message || 'none');

    if (error || !user) {
      return res.status(404).json({ message: 'User not found' });
    }

    const isMatch = await bcrypt.compare(currentPassword, user.password);
    console.log('[ChangePassword] Password match:', isMatch);

    if (!isMatch) {
      return res.status(400).json({ message: 'Current password is incorrect' });
    }

    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(newPassword, salt);

    const { error: updateError } = await supabase
      .from('users')
      .update({ password: hashedPassword, updated_at: new Date().toISOString() })
      .eq('id', user.id);

    if (updateError) {
      console.error('[ChangePassword] Update error:', updateError.message);
      return res.status(500).json({ message: 'Failed to update password' });
    }

    console.log('[ChangePassword] ✅ Password updated for:', userEmail);
    res.json({ message: 'Password updated successfully' });

  } catch (err) {
    console.error('[ChangePassword] Caught error:', err.message);
    res.status(500).json({ message: 'Server error' });
  }
};
// Request a password reset email. Always responds the same way regardless of
// whether the email exists, so this endpoint can't be used to enumerate
// registered accounts.
const forgotPassword = async (req, res) => {
  try {
    const { email } = req.body;
    if (!email) return res.status(400).json({ message: 'Email is required' });

    const genericResponse = { message: "If that email is registered, we've sent a password reset link to it." };

    const { data: user } = await supabase
      .from('users')
      .select('id, name, email')
      .eq('email', email.trim().toLowerCase())
      .single();

    if (!user) return res.status(200).json(genericResponse);

    const token = crypto.randomBytes(32).toString('hex');
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString(); // 1 hour

    // Invalidate any earlier unused tokens for this user before issuing a new one.
    await supabase.from('password_resets').update({ used: true }).eq('user_id', user.id).eq('used', false);

    const { error: insertErr } = await supabase.from('password_resets').insert([{
      user_id: user.id, email: user.email, token, expires_at: expiresAt, used: false,
    }]);
    if (insertErr) {
      console.error('[forgotPassword] insert error:', insertErr.message);
      return res.status(200).json(genericResponse);
    }

    const frontendUrl = await getSetting('frontend_url', process.env.FRONTEND_URL || 'https://vipremota.com');
    const resetUrl = `${frontendUrl.replace(/\/$/, '')}/reset-password?token=${token}`;

    const emailResult = await sendEmail({
      to: user.email,
      subject: 'Reset your VipRemota password',
      html: wrapEmail({
        heading: 'Reset Your Password',
        body: `<p>Hi ${user.name || 'there'},</p><p>We received a request to reset your VipRemota password. This link expires in 1 hour. If you didn't request this, you can safely ignore this email.</p>`,
        ctaText: 'Reset Password',
        ctaUrl: resetUrl,
        logoUrl: await getEmailLogoUrl(),
      }),
    });
    if (!emailResult.sent) {
      console.error(`[forgotPassword] Email delivery failed for ${user.email}:`, emailResult.reason);
    } else {
      console.log(`[forgotPassword] Reset email sent to ${user.email} via ${emailResult.provider} (id: ${emailResult.id})`);
    }

    return res.status(200).json(genericResponse);
  } catch (err) {
    console.error('[forgotPassword] error:', err.message);
    res.status(200).json({ message: "If that email is registered, we've sent a password reset link to it." });
  }
};

// Complete a password reset using the token from the emailed link.
const resetPassword = async (req, res) => {
  try {
    const { token, newPassword } = req.body;
    if (!token || !newPassword) return res.status(400).json({ message: 'Token and new password are required' });
    if (newPassword.length < 8) return res.status(400).json({ message: 'Password must be at least 8 characters' });

    const { data: resetRecord, error } = await supabase
      .from('password_resets')
      .select('*')
      .eq('token', token)
      .eq('used', false)
      .gte('expires_at', new Date().toISOString())
      .single();

    if (error || !resetRecord) {
      return res.status(400).json({ message: 'This reset link is invalid or has expired. Please request a new one.' });
    }

    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(newPassword, salt);

    const { error: updateError } = await supabase
      .from('users')
      .update({ password: hashedPassword, updated_at: new Date().toISOString() })
      .eq('id', resetRecord.user_id);

    if (updateError) {
      console.error('[resetPassword] update error:', updateError.message);
      return res.status(500).json({ message: 'Failed to reset password' });
    }

    await supabase.from('password_resets').update({ used: true }).eq('id', resetRecord.id);

    res.json({ message: 'Password reset successfully. You can now log in with your new password.' });
  } catch (err) {
    console.error('[resetPassword] error:', err.message);
    res.status(500).json({ message: 'Server error resetting password' });
  }
};

// Request a passwordless magic-link sign-in email. Same generic response
// regardless of whether the email exists, for the same anti-enumeration
// reason as forgotPassword.
const requestMagicLink = async (req, res) => {
  try {
    const { email } = req.body;
    if (!email) return res.status(400).json({ message: 'Email is required' });

    const genericResponse = { message: "If that email is registered, we've sent a sign-in link to it." };

    const { data: user } = await supabase
      .from('users')
      .select('id, name, email, is_suspended')
      .eq('email', email.trim().toLowerCase())
      .single();

    if (!user || user.is_suspended) return res.status(200).json(genericResponse);

    const token = crypto.randomBytes(32).toString('hex');
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString(); // 15 minutes — short-lived, single use

    await supabase.from('magic_links').update({ used: true }).eq('user_id', user.id).eq('used', false);

    const { error: insertErr } = await supabase.from('magic_links').insert([{
      user_id: user.id, email: user.email, token, expires_at: expiresAt, used: false,
    }]);
    if (insertErr) {
      console.error('[requestMagicLink] insert error:', insertErr.message);
      return res.status(200).json(genericResponse);
    }

    const frontendUrl = await getSetting('frontend_url', process.env.FRONTEND_URL || 'https://vipremota.com');
    const magicUrl = `${frontendUrl.replace(/\/$/, '')}/login?magic_token=${token}`;

    const emailResult = await sendEmail({
      to: user.email,
      subject: 'Your VipRemota sign-in link',
      html: wrapEmail({
        heading: 'Sign In to VipRemota',
        body: `<p>Hi ${user.name || 'there'},</p><p>Click below to sign in instantly, no password needed. This link expires in 15 minutes and can only be used once.</p><p>If you didn't request this, you can safely ignore this email.</p>`,
        ctaText: 'Sign In Now',
        ctaUrl: magicUrl,
        logoUrl: await getEmailLogoUrl(),
      }),
    });
    if (!emailResult.sent) {
      console.error(`[requestMagicLink] Email delivery failed for ${user.email}:`, emailResult.reason);
    } else {
      console.log(`[requestMagicLink] Magic link sent to ${user.email} via ${emailResult.provider} (id: ${emailResult.id})`);
    }

    res.status(200).json(genericResponse);
  } catch (err) {
    console.error('[requestMagicLink] error:', err.message);
    res.status(200).json({ message: "If that email is registered, we've sent a sign-in link to it." });
  }
};

// Verify a magic-link token and sign the user in — same response shape as
// the regular login() so the frontend handles both identically.
const verifyMagicLink = async (req, res) => {
  try {
    const { token } = req.body;
    if (!token) return res.status(400).json({ message: 'Token is required' });

    const { data: linkRecord, error } = await supabase
      .from('magic_links')
      .select('*')
      .eq('token', token)
      .eq('used', false)
      .gte('expires_at', new Date().toISOString())
      .single();

    if (error || !linkRecord) {
      return res.status(400).json({ message: 'This sign-in link is invalid or has expired. Please request a new one.' });
    }

    const { data: user, error: userErr } = await supabase
      .from('users')
      .select('id, email, name, whatsapp, user_type, onboarding_complete, profile_complete, credits, my_referral_code, subscription_plan, subscription_expires, is_suspended, billing_period')
      .eq('id', linkRecord.user_id)
      .single();

    if (userErr || !user) return res.status(404).json({ message: 'Account not found' });
    if (user.is_suspended) return res.status(403).json({ message: 'Your account has been suspended. Please contact support.' });

    await supabase.from('magic_links').update({ used: true }).eq('id', linkRecord.id);
    await supabase.from('users').update({ last_seen_at: new Date().toISOString() }).eq('id', user.id);

    const jwtToken = jwt.sign(
      { id: user.id, email: user.email },
      process.env.JWT_SECRET,
      { expiresIn: '30d' }
    );

    res.json({
      message: 'Login successful',
      token: jwtToken,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        whatsapp: user.whatsapp,
        subscription_plan: user.subscription_plan,
        subscription_expires: user.subscription_expires,
        my_referral_code: user.my_referral_code,
        onboarding_complete: user.onboarding_complete,
        profile_complete: user.profile_complete,
        user_type: user.user_type,
        credits: user.credits,
        billing_period: user.billing_period,
      },
    });
  } catch (err) {
    console.error('[verifyMagicLink] error:', err.message);
    res.status(500).json({ message: 'Server error signing in' });
  }
};

// Self-service account deletion, requires the account's own current
// password so a stolen/left-open session alone can't delete an account.
// Soft-delete (deleted_at timestamp + is_suspended), not a hard row delete:
// the account still has referrals, payments, and subscription history tied
// to it that other records legitimately reference, and a real support
// request to fully purge data is handled separately, this just blocks the
// account from ever being used again and removes it from user-facing views.
const deleteAccount = async (req, res) => {
  try {
    const { password } = req.body;
    if (!password) return res.status(400).json({ message: 'Please enter your password to confirm account deletion' });

    const { data: user, error } = await supabase
      .from('users')
      .select('id, password')
      .eq('email', req.user.email)
      .single();

    if (error || !user) return res.status(404).json({ message: 'User not found' });

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) return res.status(400).json({ message: 'Incorrect password' });

    const { error: updateError } = await supabase
      .from('users')
      .update({ deleted_at: new Date().toISOString(), is_suspended: true })
      .eq('id', user.id);

    if (updateError) {
      console.error('[deleteAccount] error:', updateError.message);
      return res.status(500).json({ message: 'Failed to delete account. Please try again or contact support.' });
    }

    res.json({ message: 'Your account has been deleted.' });
  } catch (err) {
    console.error('[deleteAccount] error:', err.message);
    res.status(500).json({ message: 'Server error deleting account' });
  }
};

// Logout is mostly a client-side action (the JWT is stateless - there's no
// server-side session to destroy), but giving it a real endpoint matters:
// it's the one place that can log the event and update last_seen_at, and it
// gives the frontend one consistent thing to call instead of every logout
// button silently only ever touching localStorage. Never fails the logout
// itself if this update fails - the client clears its token regardless.
const logout = async (req, res) => {
  try {
    if (req.user?.id) {
      await supabase.from('users').update({ last_seen_at: new Date().toISOString() }).eq('id', req.user.id);
    }
    res.json({ message: 'Logged out' });
  } catch (err) {
    res.json({ message: 'Logged out' }); // client-side clearing is what actually matters
  }
};

module.exports = { register, login, logout, verifyOtp, resendOtp, checkEmail, changePassword, forgotPassword, resetPassword, requestMagicLink, verifyMagicLink, deleteAccount };