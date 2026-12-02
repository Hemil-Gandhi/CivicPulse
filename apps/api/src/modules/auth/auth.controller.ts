import type { Request, Response } from 'express';
import { sendSuccess, sendCreated, sendNoContent } from '../../common/utils/response';
import {
  CSRF_COOKIE,
  REFRESH_COOKIE,
  csrfCookieOptions,
  refreshCookieOptions,
} from './token.service';
import {
  changePassword,
  deleteAccount,
  getProfile,
  listSessions,
  loginUser,
  logoutEverywhere,
  logoutSession,
  recordConsent,
  refreshSession,
  registerUser,
  requestOtp,
  requestPasswordReset,
  resetPassword,
  revokeSession,
  updateProfile,
} from './auth.service';
import { hashIp } from '../../common/utils/crypto';

function context(req: Request) {
  return { ip: req.ip, userAgent: req.header('user-agent') ?? undefined };
}

function setAuthCookies(res: Response, refreshToken: string, csrfToken: string): void {
  res.cookie(REFRESH_COOKIE, refreshToken, refreshCookieOptions());
  res.cookie(CSRF_COOKIE, csrfToken, csrfCookieOptions());
}

function clearAuthCookies(res: Response): void {
  res.clearCookie(REFRESH_COOKIE, { ...refreshCookieOptions(), maxAge: undefined });
  res.clearCookie(CSRF_COOKIE, { ...csrfCookieOptions(), maxAge: undefined });
}

export async function register(req: Request, res: Response): Promise<void> {
  const result = await registerUser(req.body, context(req));
  setAuthCookies(res, result.refresh.token, result.auth.csrfToken);
  sendCreated(req, res, result.auth);
}

export async function login(req: Request, res: Response): Promise<void> {
  const result = await loginUser(req.body, context(req));
  setAuthCookies(res, result.refresh.token, result.auth.csrfToken);
  sendSuccess(req, res, result.auth);
}

export async function refresh(req: Request, res: Response): Promise<void> {
  const token = req.cookies?.[REFRESH_COOKIE] as string | undefined;
  if (!token) {
    clearAuthCookies(res);
    res.status(401).json({
      success: false,
      error: { code: 'NO_SESSION', message: 'No active session. Please sign in.' },
      meta: { requestId: req.id ?? 'unknown' },
    });
    return;
  }
  try {
    const result = await refreshSession(token, context(req));
    setAuthCookies(res, result.refresh.token, result.auth.csrfToken);
    sendSuccess(req, res, result.auth);
  } catch (error) {
    clearAuthCookies(res);
    throw error;
  }
}

export async function logout(req: Request, res: Response): Promise<void> {
  const token = req.cookies?.[REFRESH_COOKIE] as string | undefined;
  await logoutSession(token);
  clearAuthCookies(res);
  sendSuccess(req, res, { message: 'Signed out.' });
}

export async function logoutAll(req: Request, res: Response): Promise<void> {
  if (req.user) await logoutEverywhere(req.user.id);
  clearAuthCookies(res);
  sendSuccess(req, res, { message: 'Signed out from all sessions.' });
}

export async function me(req: Request, res: Response): Promise<void> {
  const user = await getProfile(req.user!.id);
  sendSuccess(req, res, user);
}

export async function updateMe(req: Request, res: Response): Promise<void> {
  const user = await updateProfile(req.user!.id, req.body);
  sendSuccess(req, res, user);
}

export async function changeMyPassword(req: Request, res: Response): Promise<void> {
  await changePassword(req.user!.id, req.body);
  clearAuthCookies(res);
  sendSuccess(req, res, { message: 'Password changed. Please sign in again on all devices.' });
}

export async function forgotPassword(req: Request, res: Response): Promise<void> {
  const result = await requestPasswordReset(req.body.email, context(req));
  sendSuccess(req, res, {
    message: 'If an account exists for that email, a password reset link has been sent.',
    ...result,
  });
}

export async function resetMyPassword(req: Request, res: Response): Promise<void> {
  await resetPassword(req.body.token, req.body.password);
  sendSuccess(req, res, { message: 'Password updated. You can now sign in.' });
}

export async function sessions(req: Request, res: Response): Promise<void> {
  const items = await listSessions(req.user!.id, req.user!.sessionFamilyId);
  sendSuccess(req, res, items);
}

export async function revokeOneSession(req: Request, res: Response): Promise<void> {
  await revokeSession(req.user!.id, String(req.params['familyId']));
  sendNoContent(res);
}

export async function deleteMyAccount(req: Request, res: Response): Promise<void> {
  await deleteAccount(req.user!.id, context(req));
  clearAuthCookies(res);
  sendSuccess(req, res, { message: 'Your account has been deactivated and personal details anonymised.' });
}

export async function otpRequest(req: Request, res: Response): Promise<void> {
  await requestOtp();
  sendSuccess(req, res, { message: 'OTP requested.' });
}

export async function otpVerify(req: Request, res: Response): Promise<void> {
  await requestOtp();
  sendSuccess(req, res, { message: 'OTP verified.' });
}

export async function acceptConsent(req: Request, res: Response): Promise<void> {
  await recordConsent(req.user!.id, req.body.version, req.body.type, context(req));
  sendSuccess(req, res, { message: 'Consent recorded.' });
}

export function requestContextForLogs(req: Request): { ipHash: string | null } {
  return { ipHash: hashIp(req.ip) };
}
