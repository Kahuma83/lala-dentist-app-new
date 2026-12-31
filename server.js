import express from 'express';
import dotenv from 'dotenv';
import { createClient } from '@supabase/supabase-js';
import {
  downloadAttachment as downloadDoctorChatAttachment,
  getUnreadCount as getDoctorChatUnreadCount,
  handleChatError,
  listMessages as listDoctorChatMessages,
  markDoctorChatRead,
  removeDoctorChatPushSubscription,
  saveDoctorChatPushSubscription,
  setPinnedMessage as setDoctorChatPinnedMessage,
  sendMessage as sendDoctorChatMessage,
  updateGroupSubtitle as updateDoctorChatGroupSubtitle
} from './functions/_shared/doctor-chat.js';
import { handlePatientCardError } from './functions/_shared/patient-card.js';
import { getBookingConflictMessage } from './functions/_shared/booking-conflicts.js';
import { getBookingPlannedDurationMinutes } from './functions/_shared/booking-duration.js';
import { onRequestPost as issuePatientCardToken } from './functions/api/patient-card/token.js';
import { onRequestPost as verifyPatientCardToken } from './functions/api/patient-card/verify.js';

dotenv.config({ path: '.env.local' });
dotenv.config();

const app = express();
const PORT = Number(process.env.BACKEND_PORT || 3001);
const supabaseUrl = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL;
const supabaseAnonKey = process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY;
const supabaseServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !supabaseServiceRoleKey) {
  console.warn('[server] Missing Supabase URL or service role key. Booking API will reject writes.');
}

app.use(express.json({ limit: '2mb' }));

const handleDoctorChatFunction = (handler) => async (req, res) => {
  try {
    const headers = new Headers();
    for (const [name, value] of Object.entries(req.headers)) {
      if (Array.isArray(value)) headers.set(name, value.join(', '));
      else if (value) headers.set(name, value);
    }

    const requestBody = Buffer.isBuffer(req.body)
      ? req.body
      : req.body !== undefined ? JSON.stringify(req.body) : undefined;
    const requestOptions = {
      method: req.method,
      headers,
      ...(req.method !== 'GET' && req.method !== 'HEAD' && requestBody !== undefined
        ? {
            body: requestBody,
            ...(Buffer.isBuffer(requestBody) ? { duplex: 'half' } : {})
          }
        : {})
    };
    const request = new Request(new URL(req.originalUrl, `http://localhost:${PORT}`), requestOptions);
    const response = await handler({ request, env: process.env, params: req.params });
    res.status(response.status);
    response.headers.forEach((value, name) => {
      if (name.toLowerCase() !== 'content-length' || value) res.setHeader(name, value);
    });
    res.send(Buffer.from(await response.arrayBuffer()));
  } catch (error) {
    console.error('[server] doctor chat route failed:', error);
    const response = handleChatError(error);
    res.status(response.status).send(Buffer.from(await response.arrayBuffer()));
  }
};

app.get('/api/chat/messages', handleDoctorChatFunction(listDoctorChatMessages));
app.get('/api/chat/unread', handleDoctorChatFunction(getDoctorChatUnreadCount));
app.post('/api/chat/unread', handleDoctorChatFunction(markDoctorChatRead));
app.post('/api/chat/notifications', handleDoctorChatFunction(saveDoctorChatPushSubscription));
app.delete('/api/chat/notifications', handleDoctorChatFunction(removeDoctorChatPushSubscription));
app.put('/api/chat/group', handleDoctorChatFunction(updateDoctorChatGroupSubtitle));
app.post(
  '/api/chat/messages',
  express.raw({ type: 'multipart/form-data', limit: '11mb' }),
  handleDoctorChatFunction(sendDoctorChatMessage)
);
app.put('/api/chat/messages/:id/pin', handleDoctorChatFunction(setDoctorChatPinnedMessage));
app.delete('/api/chat/messages/:id/pin', handleDoctorChatFunction(setDoctorChatPinnedMessage));
app.get('/api/chat/files/:id', handleDoctorChatFunction(downloadDoctorChatAttachment));

const handlePatientCardFunction = (handler) => async (req, res) => {
  try {
    const headers = new Headers();
    for (const [name, value] of Object.entries(req.headers)) {
      if (Array.isArray(value)) headers.set(name, value.join(', '));
      else if (value) headers.set(name, value);
    }

    const request = new Request(new URL(req.originalUrl, `http://localhost:${PORT}`), {
      method: req.method,
      headers,
      ...(req.body !== undefined ? { body: JSON.stringify(req.body) } : {})
    });
    const response = await handler({ request, env: process.env, params: req.params });
    res.status(response.status);
    response.headers.forEach((value, name) => res.setHeader(name, value));
    res.send(Buffer.from(await response.arrayBuffer()));
  } catch (error) {
    console.error('[server] patient card route failed:', error);
    const response = handlePatientCardError(error);
    res.status(response.status).send(Buffer.from(await response.arrayBuffer()));
  }
};

app.post('/api/patient-card/token', handlePatientCardFunction(issuePatientCardToken));
app.post('/api/patient-card/verify', handlePatientCardFunction(verifyPatientCardToken));

app.get('/api/health', (req, res) => {
  res.json({ ok: true, service: 'lala-dentist-booking-api' });
});

app.post('/api/auth/lookup-user', async (req, res) => {
  try {
    if (!supabaseUrl || !supabaseServiceRoleKey) {
      return res.status(500).json({
        message: 'Supabase service-role key belum dikonfigurasi di server. Tidak bisa mencari data akun pengguna.'
      });
    }

    const identifier = String(req.body?.usernameOrEmail || '').trim();
    if (!identifier) {
      return res.status(400).json({ message: 'Identifier username/email wajib diisi.' });
    }

    const normalized = identifier.toLowerCase();
    const supabaseAdmin = createClient(supabaseUrl, supabaseServiceRoleKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    });

    let query = supabaseAdmin.from('user_accounts').select('email, active');
    const isEmailLike = normalized.includes('@');
    if (isEmailLike) {
      query = query.ilike('email', normalized);
    } else {
      query = query.ilike('username', normalized);
    }

    const { data, error } = await query.maybeSingle();
    if (error && error.code !== 'PGRST116') {
      console.error('[server] auth lookup failed:', error);
      return res.status(400).json({ message: error.message || 'Gagal mencari akun pengguna.' });
    }

    if (!data) {
      return res.status(404).json({ message: 'Akun tidak ditemukan.' });
    }

    return res.json({
      account: {
        email: data.email || null,
        active: data.active
      }
    });
  } catch (error) {
    console.error('[server] auth lookup error:', error);
    return res.status(500).json({ message: error?.message || 'Server error saat mencari akun pengguna.' });
  }
});

app.post('/api/staff', async (req, res) => {
  try {
    if (!supabaseUrl || !supabaseServiceRoleKey) {
      return res.status(500).json({
        message: 'Supabase service-role key belum dikonfigurasi di server. Tidak bisa membuat akun staf.'
      });
    }

    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
    if (!token) {
      return res.status(401).json({ message: 'Unauthorized: token sesi tidak ditemukan.' });
    }

    const supabaseAnon = createClient(supabaseUrl, supabaseAnonKey || 'placeholder-anon-key-string', {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    });

    const { data: userData, error: userError } = await supabaseAnon.auth.getUser(token);
    if (userError || !userData?.user) {
      return res.status(401).json({ message: 'Unauthorized: sesi login tidak valid.' });
    }

    const supabaseAdmin = createClient(supabaseUrl, supabaseServiceRoleKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    });

    const { data: actorAccount, error: actorError } = await supabaseAdmin
      .from('user_accounts')
      .select('role')
      .eq('auth_user_id', userData.user.id)
      .maybeSingle();

    if (actorError || !actorAccount || actorAccount.role !== 'SUPER_ADMIN') {
      console.warn('[server] Staff creation blocked for non-superadmin actor:', {
        userId: userData.user.id,
        email: userData.user.email,
        actorError: actorError?.message,
        actorAccount: actorAccount || null
      });
      return res.status(403).json({ message: 'Forbidden: hanya SUPER_ADMIN yang dapat membuat akun staf.' });
    }

    const body = req.body || {};
    const username = String(body.username || '').trim().toLowerCase();
    const name = String(body.name || '').trim();
    const role = String(body.role || '').trim();
    const password = String(body.password || '');
    const branchId = body.branchId || null;
    const staffId = body.staffId || null;
    const doctorId = body.doctorId || null;

    if (!username || username.length < 3) {
      return res.status(400).json({ message: 'Username minimal 3 karakter.' });
    }

    if (!name) {
      return res.status(400).json({ message: 'Nama lengkap wajib diisi.' });
    }

    if (!password || password.length < 6) {
      return res.status(400).json({ message: 'Password minimal harus 6 karakter.' });
    }

    const allowedRoles = ['BRANCH_ADMIN', 'DOCTOR', 'DOCTOR_ASSISTANT', 'OB', 'OWNER'];
    if (!allowedRoles.includes(role)) {
      return res.status(400).json({ message: `Role ${role} tidak diizinkan untuk pembuatan akun staf.` });
    }

    if ((role === 'BRANCH_ADMIN' || role === 'DOCTOR_ASSISTANT' || role === 'OB') && !branchId) {
      return res.status(400).json({ message: `Cabang penempatan wajib dipilih untuk role ${role}.` });
    }
    if (role === 'OWNER' && (branchId || staffId || doctorId)) {
      return res.status(400).json({ message: 'Akun Owner tidak boleh ditautkan ke cabang, staf, atau dokter.' });
    }

    if (role === 'DOCTOR') {
      if (!doctorId || !staffId) {
        return res.status(400).json({
          message: 'Akun dokter harus ditautkan ke data dokter dan data pegawai sebelum dibuat.'
        });
      }

      const { data: doctor, error: doctorError } = await supabaseAdmin
        .from('dental_doctors')
        .select('id, staff_id')
        .eq('id', doctorId)
        .maybeSingle();
      if (doctorError) {
        console.error('[server] doctor account link validation failed:', doctorError);
        return res.status(400).json({ message: `Gagal memvalidasi data dokter: ${doctorError.message}` });
      }
      if (!doctor || doctor.staff_id !== staffId) {
        return res.status(400).json({
          message: 'Data dokter belum terhubung ke data pegawai yang dipilih. Simpan relasi pegawai dokter terlebih dahulu.'
        });
      }

      const { data: staffRecord, error: staffError } = await supabaseAdmin
        .from('staff')
        .select('id, user_account_id, active')
        .eq('id', staffId)
        .maybeSingle();
      if (staffError) {
        console.error('[server] doctor staff link validation failed:', staffError);
        return res.status(400).json({ message: `Gagal memvalidasi data pegawai dokter: ${staffError.message}` });
      }
      if (!staffRecord || !staffRecord.active) {
        return res.status(400).json({ message: 'Data pegawai dokter tidak ditemukan atau berstatus nonaktif.' });
      }
      if (staffRecord.user_account_id) {
        return res.status(409).json({ message: 'Data pegawai dokter sudah tertaut ke akun login lain.' });
      }
    }

    const syntheticEmail = `${username}@laladentist.id`;

    const { data: existing, error: existingError } = await supabaseAdmin
      .from('user_accounts')
      .select('id, username')
      .or(`username.ilike.${username},email.ilike.${syntheticEmail}`)
      .maybeSingle();

    if (existingError && existingError.code !== 'PGRST116') {
      console.error('[server] user_accounts duplicate check failed:', existingError);
    }

    if (existing) {
      return res.status(409).json({ message: `Username '${username}' atau email sudah terdaftar di sistem.` });
    }

    const { data: authData, error: authError } = await supabaseAdmin.auth.admin.createUser({
      email: syntheticEmail,
      password,
      email_confirm: true,
      user_metadata: { username, name, role }
    });

    if (authError || !authData?.user) {
      return res.status(400).json({
        message: `Gagal membuat akun login: ${authError?.message || 'Unknown error'}`
      });
    }

    const profilePayload = {
      auth_user_id: authData.user.id,
      username,
      email: syntheticEmail,
      name,
      role,
      branch_id: branchId,
      staff_id: staffId,
      doctor_id: doctorId,
      active: true
    };

    const { data: insertedAcc, error: insertError } = await supabaseAdmin
      .from('user_accounts')
      .insert(profilePayload)
      .select()
      .single();

    if (insertError || !insertedAcc) {
      await supabaseAdmin.auth.admin.deleteUser(authData.user.id).catch(() => {});
      return res.status(400).json({
        message: `Gagal menyimpan profil user_accounts: ${insertError?.message || 'Unknown error'}`
      });
    }

    if (role === 'DOCTOR') {
      const { data: linkedStaff, error: linkError } = await supabaseAdmin
        .from('staff')
        .update({ user_account_id: insertedAcc.id })
        .eq('id', staffId)
        .is('user_account_id', null)
        .select('id')
        .maybeSingle();

      if (linkError || !linkedStaff) {
        if (linkError) {
          console.error('[server] doctor staff account link failed:', linkError);
        }
        const { error: profileCleanupError } = await supabaseAdmin
          .from('user_accounts')
          .delete()
          .eq('id', insertedAcc.id);
        if (profileCleanupError) {
          console.error('[server] failed to clean up unlinked doctor account profile:', profileCleanupError);
        }
        const { error: authCleanupError } = await supabaseAdmin.auth.admin.deleteUser(authData.user.id);
        if (authCleanupError) {
          console.error('[server] failed to clean up unlinked doctor auth user:', authCleanupError);
        }
        return res.status(linkError ? 400 : 409).json({
          message: linkError
            ? `Gagal menautkan akun ke data pegawai dokter: ${linkError.message}`
            : 'Data pegawai dokter sudah ditautkan ke akun lain. Muat ulang data lalu coba lagi.'
        });
      }
    }

    return res.status(201).json({
      account: {
        id: insertedAcc.id,
        authUserId: insertedAcc.auth_user_id || authData.user.id,
        username: insertedAcc.username,
        email: insertedAcc.email,
        name: insertedAcc.name,
        role: insertedAcc.role,
        branchId: insertedAcc.branch_id || null,
        staffId: insertedAcc.staff_id || null,
        doctorId: insertedAcc.doctor_id || null,
        active: insertedAcc.active ?? true,
        createdAt: insertedAcc.created_at || new Date().toISOString(),
        updatedAt: insertedAcc.updated_at || new Date().toISOString()
      }
    });
  } catch (error) {
    console.error('[server] staff creation failed:', error);
    return res.status(500).json({
      message: error?.message || 'Server error saat membuat akun staf.'
    });
  }
});

app.put('/api/staff', async (req, res) => {
  try {
    if (!supabaseUrl || !supabaseServiceRoleKey) {
      return res.status(500).json({
        message: 'Supabase service-role key belum dikonfigurasi di server. Tidak bisa mengelola akun staf.'
      });
    }

    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
    if (!token) {
      return res.status(401).json({ message: 'Unauthorized: token sesi tidak ditemukan.' });
    }

    const supabaseAnon = createClient(supabaseUrl, supabaseAnonKey || 'placeholder-anon-key-string', {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
    });
    const { data: userData, error: userError } = await supabaseAnon.auth.getUser(token);
    if (userError || !userData?.user) {
      return res.status(401).json({ message: 'Unauthorized: sesi login tidak valid.' });
    }

    const supabaseAdmin = createClient(supabaseUrl, supabaseServiceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
    });
    const { data: actorAccount, error: actorError } = await supabaseAdmin
      .from('user_accounts')
      .select('role,active')
      .eq('auth_user_id', userData.user.id)
      .maybeSingle();
    if (actorError || !actorAccount) {
      return res.status(403).json({ message: 'Gagal memverifikasi akun administrator.' });
    }
    if (actorAccount.role !== 'SUPER_ADMIN' || actorAccount.active !== true) {
      return res.status(403).json({ message: 'Hanya SUPER_ADMIN aktif yang dapat mengubah akun staf.' });
    }

    const accountId = String(req.body?.accountId || '').trim();
    const username = String(req.body?.username || '').trim().toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!accountId) return res.status(400).json({ message: 'Akun staf yang akan diubah wajib dipilih.' });
    if (username.length < 3 || username.length > 64 || !/^[a-z0-9_.-]+$/.test(username)) {
      return res.status(400).json({ message: 'Username minimal 3 karakter dan hanya boleh berisi huruf, angka, titik, garis bawah, atau tanda hubung.' });
    }
    if (password && password.length < 6) {
      return res.status(400).json({ message: 'Password baru minimal harus 6 karakter.' });
    }

    const { data: target, error: targetError } = await supabaseAdmin
      .from('user_accounts')
      .select('id,auth_user_id,username,email,name,role,branch_id,staff_id,doctor_id,active,created_at')
      .eq('id', accountId)
      .maybeSingle();
    if (targetError || !target) return res.status(404).json({ message: 'Akun staf tidak ditemukan.' });
    if (!['BRANCH_ADMIN', 'DOCTOR', 'DOCTOR_ASSISTANT', 'OB', 'OWNER'].includes(target.role)) {
      return res.status(400).json({ message: 'Akun ini bukan akun staf atau Owner yang dapat dikelola melalui menu HR.' });
    }
    if (target.active !== true) return res.status(400).json({ message: 'Akun staf nonaktif tidak dapat diperbarui.' });
    if (!target.auth_user_id) return res.status(409).json({ message: 'Akun staf belum terhubung ke Supabase Auth.' });

    const nextEmail = `${username}@laladentist.id`;
    const { data: duplicates, error: duplicateError } = await supabaseAdmin
      .from('user_accounts')
      .select('id')
      .neq('id', accountId)
      .or(`username.ilike.${username},email.ilike.${nextEmail}`)
      .limit(2);
    if (duplicateError) {
      console.error('[server] staff account username check failed:', duplicateError);
      return res.status(400).json({ message: 'Gagal memeriksa username yang sudah terdaftar.' });
    }
    if (duplicates?.length) return res.status(409).json({ message: `Username '${username}' sudah digunakan akun lain.` });

    const { data: updatedAccount, error: updateError } = await supabaseAdmin
      .from('user_accounts')
      .update({ username, email: nextEmail, updated_at: new Date().toISOString() })
      .eq('id', accountId)
      .select()
      .single();
    if (updateError || !updatedAccount) {
      console.error('[server] staff account profile update failed:', updateError);
      return res.status(400).json({ message: 'Profil akun staf tidak berhasil diperbarui.' });
    }

    const { error: authUpdateError } = await supabaseAdmin.auth.admin.updateUserById(target.auth_user_id, {
      email: nextEmail,
      email_confirm: true,
      user_metadata: {
        username,
        name: target.name,
        role: target.role
      },
      ...(password ? { password } : {})
    });
    if (authUpdateError) {
      const { error: rollbackError } = await supabaseAdmin
        .from('user_accounts')
        .update({ username: target.username, email: target.email, updated_at: new Date().toISOString() })
        .eq('id', accountId);
      if (rollbackError) console.error('[server] staff account profile rollback failed:', rollbackError);
      return res.status(400).json({ message: `Gagal memperbarui kredensial Supabase Auth: ${authUpdateError.message}` });
    }

    return res.json({
      account: {
        id: updatedAccount.id,
        authUserId: updatedAccount.auth_user_id,
        username: updatedAccount.username,
        email: updatedAccount.email,
        name: updatedAccount.name,
        role: updatedAccount.role,
        branchId: updatedAccount.branch_id || null,
        staffId: updatedAccount.staff_id || null,
        doctorId: updatedAccount.doctor_id || null,
        active: updatedAccount.active ?? true,
        createdAt: updatedAccount.created_at || target.created_at,
        updatedAt: updatedAccount.updated_at || new Date().toISOString()
      }
    });
  } catch (error) {
    console.error('[server] staff account update failed:', error);
    return res.status(500).json({ message: error?.message || 'Server error saat memperbarui akun staf.' });
  }
});

app.post('/api/bookings', async (req, res) => {
  try {
    if (!supabaseUrl || !supabaseServiceRoleKey) {
      return res.status(500).json({
        message: 'Supabase service-role key belum dikonfigurasi di server. Tidak bisa menyimpan booking.'
      });
    }

    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
    if (!token) {
      return res.status(401).json({ message: 'Unauthorized: token sesi tidak ditemukan.' });
    }

    const supabaseAnon = createClient(supabaseUrl, supabaseAnonKey || 'placeholder-anon-key-string', {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    });

    const { data: userData, error: userError } = await supabaseAnon.auth.getUser(token);
    if (userError || !userData?.user) {
      return res.status(401).json({ message: 'Unauthorized: sesi login tidak valid.' });
    }

    const payload = { ...(req.body || {}) };
    const required = ['patient_id', 'branch_id', 'doctor_id', 'booking_date_time'];
    const missing = required.filter((key) => !payload[key]);
    if (missing.length) {
      return res.status(400).json({
        message: `Data booking tidak lengkap. Field yang kurang: ${missing.join(', ')}`
      });
    }

    const supabaseAdmin = createClient(supabaseUrl, supabaseServiceRoleKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    });

    const { data: actorAccount, error: actorAccountError } = await supabaseAdmin
      .from('user_accounts')
      .select('role, patient_id, branch_id, active')
      .eq('auth_user_id', userData.user.id)
      .maybeSingle();

    if (actorAccountError) {
      console.error('[server] booking actor lookup failed:', actorAccountError);
      return res.status(500).json({ message: 'Gagal memverifikasi izin akun untuk membuat booking.' });
    }
    if (!actorAccount || actorAccount.active !== true) {
      return res.status(403).json({ message: 'Akun klinik yang aktif tidak ditemukan untuk sesi ini.' });
    }

    const allowedRoles = ['SUPER_ADMIN', 'BRANCH_ADMIN', 'DOCTOR', 'DOCTOR_ASSISTANT', 'PATIENT'];
    if (!allowedRoles.includes(actorAccount.role)) {
      return res.status(403).json({ message: 'Akun ini tidak memiliki izin untuk membuat booking.' });
    }

    const isPatient = actorAccount.role === 'PATIENT';
    if (isPatient && String(actorAccount.patient_id || '') !== String(payload.patient_id)) {
      return res.status(403).json({ message: 'Pasien hanya dapat membuat booking untuk profilnya sendiri.' });
    }
    if (
      ['BRANCH_ADMIN', 'DOCTOR_ASSISTANT'].includes(actorAccount.role)
      && String(actorAccount.branch_id || '') !== String(payload.branch_id)
    ) {
      return res.status(403).json({ message: 'Akun staf hanya dapat membuat booking pada cabangnya sendiri.' });
    }
    if (payload.gipal_case_id) {
      if (!['SUPER_ADMIN', 'BRANCH_ADMIN'].includes(actorAccount.role)) {
        return res.status(403).json({ message: 'Hanya Admin Cabang atau Super Admin yang dapat menjadwalkan Insersi GIPAL.' });
      }
      const { data: gipalCase, error: gipalCaseError } = await supabaseAdmin
        .from('gipal_cases')
        .select('id, patient_id, branch_id, invoice_id, print_treatment_job_id, insertion_invoice_item_id, insertion_booking_id, insertion_treatment_job_id')
        .eq('id', payload.gipal_case_id)
        .maybeSingle();
      if (gipalCaseError) {
        console.error('[server] GIPAL case lookup failed:', gipalCaseError);
        return res.status(500).json({ message: 'Gagal memeriksa kasus GIPAL yang akan dijadwalkan.' });
      }
      if (
        !gipalCase
        || String(gipalCase.patient_id) !== String(payload.patient_id)
        || String(gipalCase.branch_id) !== String(payload.branch_id)
        || gipalCase.insertion_treatment_job_id
      ) {
        return res.status(400).json({ message: 'Kasus GIPAL tidak cocok dengan pasien/cabang atau Insersi sudah tercatat.' });
      }
      const { data: invoice, error: invoiceError } = await supabaseAdmin
        .from('invoices')
        .select('status')
        .eq('id', gipalCase.invoice_id)
        .maybeSingle();
      if (invoiceError) {
        console.error('[server] GIPAL package invoice lookup failed:', invoiceError);
        return res.status(500).json({ message: 'Gagal memeriksa invoice paket GIPAL.' });
      }
      if (!invoice || invoice.status === 'CANCELLED') {
        return res.status(400).json({ message: 'Invoice paket GIPAL tidak aktif.' });
      }
      const { data: insertionItem, error: insertionItemError } = await supabaseAdmin
        .from('invoice_items')
        .select('service_id')
        .eq('id', gipalCase.insertion_invoice_item_id)
        .eq('invoice_id', gipalCase.invoice_id)
        .maybeSingle();
      if (insertionItemError) {
        console.error('[server] GIPAL insertion item lookup failed:', insertionItemError);
        return res.status(500).json({ message: 'Gagal memeriksa layanan Insersi pada invoice paket.' });
      }
      const plannedTreatments = Array.isArray(payload.planned_treatments) ? payload.planned_treatments : [];
      if (
        !insertionItem?.service_id
        || !plannedTreatments.some((treatment) =>
          String(treatment?.serviceId || treatment?.service_id || '') === String(insertionItem.service_id)
        )
      ) {
        return res.status(400).json({ message: 'Booking harus memuat layanan Insersi GIPAL pada kasus yang dipilih.' });
      }
      const { data: labOrder, error: labOrderError } = await supabaseAdmin
        .from('lab_orders')
        .select('status, invoice_received_at')
        .eq('treatment_job_id', gipalCase.print_treatment_job_id)
        .neq('status', 'CANCELLED')
        .maybeSingle();
      if (labOrderError) {
        console.error('[server] GIPAL lab readiness lookup failed:', labOrderError);
        return res.status(500).json({ message: 'Gagal memeriksa kesiapan hasil laboratorium GIPAL.' });
      }
      if (!labOrder || labOrder.status !== 'RECEIVED' || !labOrder.invoice_received_at) {
        return res.status(400).json({ message: 'Insersi GIPAL baru dapat dijadwalkan setelah hasil dan nota lab dicatat diterima.' });
      }
      payload.service_id = insertionItem.service_id;
    }

    const requestedDateTime = new Date(payload.booking_date_time);
    if (Number.isNaN(requestedDateTime.getTime())) {
      return res.status(400).json({ message: 'Tanggal dan jam booking tidak valid.' });
    }
    const operationalDateParts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Jakarta',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).formatToParts(requestedDateTime);
    const operationalDate = `${operationalDateParts.find((part) => part.type === 'year')?.value}-${operationalDateParts.find((part) => part.type === 'month')?.value}-${operationalDateParts.find((part) => part.type === 'day')?.value}`;
    const timeSlot = String(payload.time_slot || new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Jakarta',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23'
    }).format(requestedDateTime));
    if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(timeSlot)) {
      return res.status(400).json({ message: 'Jam booking tidak valid.' });
    }
    const canonicalBookingDateTime = new Date(`${operationalDate}T${timeSlot}:00+07:00`);
    if (Number.isNaN(canonicalBookingDateTime.getTime())) {
      return res.status(400).json({ message: 'Tanggal dan jam booking tidak valid.' });
    }
    payload.booking_date_time = canonicalBookingDateTime.toISOString();
    payload.time_slot = timeSlot;

    const [{ data: branch, error: branchError }, { data: doctor, error: doctorError }] = await Promise.all([
      supabaseAdmin
        .from('dental_branches')
        .select('id, name, is_active')
        .eq('id', payload.branch_id)
        .maybeSingle(),
      supabaseAdmin
        .from('dental_doctors')
        .select('id, name, active')
        .eq('id', payload.doctor_id)
        .maybeSingle()
    ]);

    if (branchError) {
      console.error('[server] booking branch lookup failed:', branchError);
      return res.status(500).json({ message: 'Gagal memeriksa cabang booking.' });
    }
    if (!branch || branch.is_active !== true) {
      return res.status(400).json({ message: 'Cabang tidak ditemukan atau sedang tidak aktif.' });
    }
    if (doctorError) {
      console.error('[server] booking doctor lookup failed:', doctorError);
      return res.status(500).json({ message: 'Gagal memeriksa dokter booking.' });
    }
    if (!doctor || doctor.active !== true) {
      return res.status(400).json({ message: 'Dokter tidak ditemukan atau sedang tidak aktif.' });
    }

    if (payload.referring_staff_id) {
      if (isPatient) {
        return res.status(403).json({ message: 'Pasien tidak dapat menetapkan staf referral pada booking.' });
      }
      const { data: referringStaff, error: referringStaffError } = await supabaseAdmin
        .from('staff')
        .select('id, branch_id, position, employment_status, active')
        .eq('id', payload.referring_staff_id)
        .maybeSingle();
      if (referringStaffError) {
        console.error('[server] booking referring staff lookup failed:', referringStaffError);
        return res.status(500).json({ message: 'Gagal memeriksa staf referral booking.' });
      }
      if (
        !referringStaff ||
        !['BRANCH_ADMIN', 'ASSISTANT'].includes(referringStaff.position) ||
        referringStaff.employment_status !== 'ACTIVE' ||
        referringStaff.active !== true
      ) {
        return res.status(400).json({ message: 'Staf referral harus admin atau asisten aktif.' });
      }
    }

    if (isPatient) {
      if (canonicalBookingDateTime.getTime() <= Date.now()) {
        return res.status(400).json({ message: 'Pilih tanggal dan waktu booking yang masih akan datang.' });
      }

      const { data: patient, error: patientError } = await supabaseAdmin
        .from('patient_profiles')
        .select('id, name, full_name')
        .eq('id', payload.patient_id)
        .maybeSingle();

      if (patientError) {
        console.error('[server] booking patient lookup failed:', patientError);
        return res.status(500).json({ message: 'Gagal memeriksa profil pasien booking.' });
      }
      if (!patient) {
        return res.status(403).json({ message: 'Profil pasien tidak ditemukan atau belum tertaut ke akun ini.' });
      }

      const { data: schedules, error: scheduleError } = await supabaseAdmin
        .from('doctor_schedules')
        .select('start_time, end_time')
        .eq('branch_id', payload.branch_id)
        .eq('doctor_id', payload.doctor_id)
        .eq('date', operationalDate)
        .eq('status', 'ACTIVE');

      const matchingSchedule = schedules?.find((schedule) => {
        const startTime = String(schedule.start_time || '').slice(0, 5);
        const endTime = String(schedule.end_time || '').slice(0, 5);
        return startTime <= timeSlot && timeSlot < endTime;
      });

      if (scheduleError) {
        console.error('[server] booking schedule lookup failed:', scheduleError);
        return res.status(500).json({ message: 'Gagal memeriksa jadwal dokter booking.' });
      }
      if (!matchingSchedule) {
        return res.status(400).json({ message: 'Dokter tidak memiliki jadwal aktif pada cabang, tanggal, dan waktu yang dipilih.' });
      }

      payload.status = 'PENDING';
      payload.source = 'PATIENT_PORTAL';
      payload.channel = 'PATIENT_PORTAL';
      payload.schedule_verified = true;
      payload.patient_name_snapshot = patient.full_name || patient.name || 'Pasien';
      payload.doctor_name_snapshot = doctor.name;
      payload.branch_name_snapshot = branch.name;
      payload.planned_treatments = [];
      delete payload.service_id;
      const complaint = String(payload.complaint || payload.notes || '').trim().slice(0, 1000);
      payload.complaint = complaint || null;
      payload.notes = complaint || null;
    }

    const dayStart = new Date(`${operationalDate}T00:00:00.000+07:00`);
    const requestedSlotStart = new Date(canonicalBookingDateTime);
    requestedSlotStart.setUTCSeconds(0, 0);
    const nextDayStart = new Date(dayStart);
    nextDayStart.setTime(nextDayStart.getTime() + 24 * 60 * 60 * 1000);

    const requestedDuration = getBookingPlannedDurationMinutes(payload.planned_treatments);
    const requestedEnd = requestedSlotStart.getTime() + requestedDuration * 60_000;
    const { data: activePatientBookings, error: activePatientBookingError } = await supabaseAdmin
      .from('bookings')
      .select('booking_date_time, planned_treatments')
      .eq('patient_id', payload.patient_id)
      .in('status', ['PENDING', 'CONFIRMED'])
      .gte('booking_date_time', dayStart.toISOString())
      .lt('booking_date_time', nextDayStart.toISOString());

    if (activePatientBookingError) {
      console.error('[server] patient active booking lookup failed:', activePatientBookingError);
      return res.status(500).json({ message: 'Gagal memeriksa janji temu aktif pasien.' });
    }
    const hasPatientConflict = (activePatientBookings || []).some((booking) => {
      const bookedStart = new Date(booking.booking_date_time).getTime();
      const bookedEnd = bookedStart + getBookingPlannedDurationMinutes(booking.planned_treatments) * 60_000;
      return requestedSlotStart.getTime() < bookedEnd && bookedStart < requestedEnd;
    });
    if (hasPatientConflict) {
      return res.status(409).json({
        message: 'Pasien sudah memiliki booking aktif yang bertabrakan dengan waktu ini.'
      });
    }

    const { data: doctorSlotBookings, error: doctorSlotError } = await supabaseAdmin
      .from('bookings')
      .select('booking_date_time, planned_treatments')
      .eq('doctor_id', payload.doctor_id)
      .eq('branch_id', payload.branch_id)
      .gte('booking_date_time', dayStart.toISOString())
      .lt('booking_date_time', nextDayStart.toISOString())
      .in('status', ['PENDING', 'CONFIRMED']);

    if (doctorSlotError) {
      return res.status(500).json({
        message: `Gagal memeriksa slot dokter: ${doctorSlotError.message}`
      });
    }
    const hasDoctorConflict = (doctorSlotBookings || []).some((booking) => {
      const bookedStart = new Date(booking.booking_date_time).getTime();
      const bookedEnd = bookedStart + getBookingPlannedDurationMinutes(booking.planned_treatments) * 60_000;
      return requestedSlotStart.getTime() < bookedEnd && bookedStart < requestedEnd;
    });
    if (hasDoctorConflict) {
      return res.status(409).json({
        message: 'Dokter sudah memiliki booking aktif yang bertabrakan dengan durasi tindakan ini di cabang tersebut.'
      });
    }

    let { data, error } = await supabaseAdmin
      .from('bookings')
      .insert(payload)
      .select()
      .single();

    if (error && /Could not find the '(source|channel)' column|column .*\b(source|channel)\b.* does not exist/i.test(error.message || '')) {
      const { source, channel, ...schemaCompatiblePayload } = payload;
      ({ data, error } = await supabaseAdmin
        .from('bookings')
        .insert(schemaCompatiblePayload)
        .select()
        .single());
    }

    if (error) {
      console.error('[server] booking insert failed:', error);
      return res.status(error.code === '23505' ? 409 : 400).json({
        message: error.code === '23505'
          ? getBookingConflictMessage(error, payload.time_slot)
          : `Gagal menyimpan booking: ${error.message || 'Unknown error'}`
      });
    }

    return res.status(201).json({ booking: data });
  } catch (error) {
    console.error('[server] unexpected booking error:', error);
    return res.status(500).json({
      message: error?.message || 'Server error saat menyimpan booking.'
    });
  }
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Booking API running at http://localhost:${PORT}`);
});
