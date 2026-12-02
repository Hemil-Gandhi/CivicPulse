import { Router } from 'express';
import { asyncHandler } from '../../common/utils/asyncHandler';
import { validate } from '../../common/middleware/validate';
import { authenticate } from '../../common/middleware/auth';
import { authLimiter, passwordResetLimiter, registerLimiter } from '../../common/middleware/rateLimit';
import { verifyCsrf, verifyOrigin } from '../../common/middleware/csrf';
import {
  acceptConsent,
  changeMyPassword,
  deleteMyAccount,
  forgotPassword,
  login,
  logout,
  logoutAll,
  me,
  otpRequest,
  otpVerify,
  refresh,
  register,
  resetMyPassword,
  revokeOneSession,
  sessions,
  updateMe,
} from './auth.controller';
import {
  changePasswordSchema,
  consentSchema,
  forgotPasswordSchema,
  loginSchema,
  otpRequestSchema,
  otpVerifySchema,
  registerSchema,
  resetPasswordSchema,
  sessionParamsSchema,
  updateProfileSchema,
} from './auth.schemas';

export const authRouter = Router();

authRouter.post('/register', registerLimiter, validate({ body: registerSchema }), asyncHandler(register));
authRouter.post('/login', authLimiter, validate({ body: loginSchema }), asyncHandler(login));
authRouter.post('/refresh', verifyOrigin, verifyCsrf, asyncHandler(refresh));
authRouter.post('/logout', verifyOrigin, verifyCsrf, asyncHandler(logout));
authRouter.post('/logout-all', authenticate, asyncHandler(logoutAll));
authRouter.get('/me', authenticate, asyncHandler(me));
authRouter.patch('/me', authenticate, validate({ body: updateProfileSchema }), asyncHandler(updateMe));
authRouter.post('/consent', authenticate, validate({ body: consentSchema }), asyncHandler(acceptConsent));
authRouter.post('/change-password', authenticate, validate({ body: changePasswordSchema }), asyncHandler(changeMyPassword));
authRouter.get('/sessions', authenticate, asyncHandler(sessions));
authRouter.delete(
  '/sessions/:familyId',
  authenticate,
  validate({ params: sessionParamsSchema }),
  asyncHandler(revokeOneSession),
);
authRouter.delete('/account', authenticate, asyncHandler(deleteMyAccount));
authRouter.post(
  '/forgot-password',
  passwordResetLimiter,
  validate({ body: forgotPasswordSchema }),
  asyncHandler(forgotPassword),
);
authRouter.post(
  '/reset-password',
  passwordResetLimiter,
  validate({ body: resetPasswordSchema }),
  asyncHandler(resetMyPassword),
);
authRouter.post('/otp/request', authLimiter, validate({ body: otpRequestSchema }), asyncHandler(otpRequest));
authRouter.post('/otp/verify', authLimiter, validate({ body: otpVerifySchema }), asyncHandler(otpVerify));
