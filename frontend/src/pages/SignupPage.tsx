import { useState, useEffect, useId, useRef, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useLang } from '../i18n/LanguageContext';
import { useAuth } from '../context/AuthContext';
import { ApiError } from '../services/api/client';
import type { UserProfile } from '../services/types';
import { Botanical } from '../components/Botanical';
import { BrandLogo } from '../components/BrandLogo';
import { Btn } from '../components/Btn';
import { LangSwitch } from '../components/LangSwitch';
import '../styles/journeys.css';
import { WHATSAPP_URL } from '../config/brand';

const INSTAGRAM = 'https://instagram.com/[INSTAGRAM_HANDLE]';
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

interface SignupFormError {
  message: string;
  showLoginLink?: boolean;
}

const ArrowIcon = () => (
  <svg
    width="20"
    height="20"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M5 12h14M13 6l6 6-6 6" />
  </svg>
);

const PhoneIcon = () => (
  <svg
    width="20"
    height="20"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <rect x="5" y="2" width="14" height="20" rx="3" />
    <path d="M12 18h.01" />
  </svg>
);

const KeyIcon = () => (
  <svg
    width="20"
    height="20"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M21 2l-2 2m-1.5 1.5L12 11l4 4 1.5-1.5M19 5l-7 7m0 0a5 5 0 1 1-7-7 5 5 0 0 1 7 7z" />
  </svg>
);

const UserIcon = () => (
  <svg
    width="20"
    height="20"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <circle cx="12" cy="8" r="4" />
    <path d="M4 20a8 8 0 0 1 16 0" />
  </svg>
);

const MailIcon = () => (
  <svg
    width="20"
    height="20"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <rect x="3" y="5" width="18" height="14" rx="2" />
    <path d="m3 7 9 6 9-6" />
  </svg>
);

const EditIcon = () => (
  <svg
    width="15"
    height="15"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
    <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
  </svg>
);

const WhatsAppIcon = ({ className = '' }: { className?: string }) => (
  <svg
    className={className}
    width="1.05em"
    height="1.05em"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M20 11.5a8 8 0 0 1-11.9 6.96L4 20l1.6-3.9A8 8 0 1 1 20 11.5Z" />
    <path
      d="M9 8.5c-.3 0-.6.1-.8.4-.3.3-.9.9-.9 2.1s.9 2.4 1 2.6c.1.2 1.7 2.7 4.2 3.6 2 .8 2.5.7 2.9.6.5-.1 1.4-.6 1.6-1.2.2-.6.2-1.1.1-1.2-.1-.1-.3-.2-.6-.4-.3-.2-1.4-.7-1.6-.8-.2-.1-.4-.1-.6.1-.2.3-.6.8-.8 1-.1.1-.3.2-.5.1-.3-.1-1.1-.4-2-1.2-.7-.6-1.2-1.4-1.3-1.7-.1-.3 0-.4.1-.5l.4-.5c.1-.2.2-.3.3-.5.1-.2 0-.4 0-.5 0-.1-.6-1.4-.8-1.9-.2-.5-.4-.4-.6-.4h-.3Z"
      fill="currentColor"
      stroke="none"
    />
  </svg>
);

const InstaIcon = ({ className = '' }: { className?: string }) => (
  <svg
    className={className}
    width="1.05em"
    height="1.05em"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <rect x="3.5" y="3.5" width="17" height="17" rx="4.5" />
    <circle cx="12" cy="12" r="3.6" />
    <circle cx="17" cy="7" r="0.9" fill="currentColor" stroke="none" />
  </svg>
);

function AuthPanel() {
  const { t, lang } = useLang();
  const isAr = lang === 'ar';
  return (
    <aside className="auth-panel" aria-label={t.brand.tagline}>
      <div className="auth-panel__bg" aria-hidden="true">
        <span className="auth-panel__glow" />
        <Botanical variant="corner" className="auth-panel__deco" draw />
      </div>
      <div className="auth-panel__content journey-auth-content">
        <p className="eyebrow">
          {isAr ? 'كل تفصيلة، بلمستكم' : 'Every detail, beautifully yours'}
        </p>
        <div className="journey-auth-art" aria-hidden="true">
          <img src="/templates/romance.webp" alt="" width="590" height="1146" />
          <span>✦</span>
        </div>
        <h2>{t.brand.tagline}</h2>
        <p className="journey-auth-description">
          {isAr
            ? 'من أول دعوة إلى آخر تهنئة، اجمعوا تفاصيل فرحتكم في مكان واحد.'
            : 'From the first invitation to the last kind wish, bring your celebration together in one place.'}
        </p>
        <div className="journey-auth-features">
          <span>✓ {isAr ? 'إدارة الضيوف' : 'Guest management'}</span>
          <span>✓ {isAr ? 'تأكيد الحضور' : 'Live RSVPs'}</span>
        </div>
      </div>
    </aside>
  );
}

export function SignupPage() {
  const { t, lang } = useLang();
  const isAr = lang === 'ar';
  const { sendSignupOtp, verifySignupOtp, updateProfile } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const uid = useId();

  const initialPhone =
    (location.state as { phone?: string } | null)?.phone ?? '';

  const phoneId = `${uid}-phone`;
  const codeId = `${uid}-code`;
  const nameId = `${uid}-name`;
  const emailId = `${uid}-email`;
  const inputRef = useRef<HTMLInputElement>(null);
  const codeRef = useRef<HTMLInputElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);

  const [step, setStep] = useState<'phone' | 'otp' | 'profile'>('phone');
  const [phone, setPhone] = useState(initialPhone);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [createdUser, setCreatedUser] = useState<UserProfile | null>(null);
  const [cooldown, setCooldown] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<SignupFormError | null>(null);

  useEffect(() => {
    document.title = t.signup.metaTitle;
  }, [t]);

  useEffect(() => {
    if (step === 'otp') codeRef.current?.focus();
    if (step === 'profile') nameRef.current?.focus();
  }, [step]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setInterval(() => setCooldown((c) => c - 1), 1000);
    return () => clearInterval(timer);
  }, [cooldown]);

  const cleanPhone = phone.trim().replace(/[\s-]/g, '');

  const redirectByRole = (role?: string) => {
    if (role === 'ADMIN' || role === 'SUPER_ADMIN') {
      navigate('/admin/orders', { replace: true });
    } else {
      navigate('/dashboard', { replace: true });
    }
  };

  const mapSignupError = (
    err: unknown,
    currentStep: 'phone' | 'otp' | 'profile',
  ): SignupFormError => {
    if (err instanceof ApiError) {
      if (currentStep === 'profile') {
        if (err.statusCode === 400) {
          return { message: err.message || t.signup.errors.invalidEmail };
        }
        return { message: err.message || t.signup.errors.profileFailed };
      }

      switch (err.statusCode) {
        case 409:
          return {
            message: t.signup.errors.alreadyRegistered,
            showLoginLink: true,
          };
        case 400:
          return {
            message:
              currentStep === 'phone'
                ? err.message || t.signup.errors.phoneInvalid
                : t.signup.errors.invalidOrExpiredCode,
          };
        case 429:
          return { message: t.signup.errors.rateLimited };
        case 503:
          return { message: t.signup.errors.deliveryUnavailable };
        default:
          return { message: err.message || t.signup.errors.unknown };
      }
    }
    return {
      message:
        err instanceof Error && err.message
          ? err.message
          : t.signup.errors.unknown,
    };
  };

  const handleSendCode = async (e?: FormEvent) => {
    if (e) e.preventDefault();
    setError(null);

    if (!cleanPhone) {
      setError({ message: t.signup.errors.phoneRequired });
      return;
    }

    setLoading(true);
    try {
      const res = await sendSignupOtp(cleanPhone);
      setStep('otp');
      setCooldown(Math.min(res?.expiresInSeconds || 60, 60));
      setCode('');
    } catch (err: unknown) {
      setError(mapSignupError(err, 'phone'));
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyCode = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!code || code.length !== 6) {
      setError({ message: t.signup.errors.codeInvalid });
      return;
    }

    setLoading(true);
    try {
      const user = await verifySignupOtp(cleanPhone, code.trim());
      setCreatedUser(user);
      setStep('profile');
    } catch (err: unknown) {
      setError(mapSignupError(err, 'otp'));
    } finally {
      setLoading(false);
    }
  };

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedName = name.trim();
    const trimmedEmail = email.trim();

    if (trimmedEmail && !EMAIL_REGEX.test(trimmedEmail)) {
      setError({ message: t.signup.errors.invalidEmail });
      return;
    }

    if (!trimmedName && !trimmedEmail) {
      redirectByRole(createdUser?.role);
      return;
    }

    setLoading(true);
    try {
      const updated = await updateProfile({
        name: trimmedName || undefined,
        email: trimmedEmail || undefined,
      });
      redirectByRole(updated?.role || createdUser?.role);
    } catch (err: unknown) {
      if (err instanceof ApiError && err.statusCode === 401) {
        navigate('/login', { replace: true });
        return;
      }
      setError(mapSignupError(err, 'profile'));
    } finally {
      setLoading(false);
    }
  };

  const isPhoneDone = step === 'otp' || step === 'profile';
  const isOtpDone = step === 'profile';

  return (
    <div className="login-page">
      <div className="login-page__bg" aria-hidden="true">
        <span className="login-page__glow login-page__glow--1" />
        <span className="login-page__glow login-page__glow--2" />
      </div>

      <div className="login-page__grid">
        <AuthPanel />

        <main className="login-main" id="main">
          <header className="login-main__top">
            <Link to="/" className="login-main__back">
              <ArrowIcon />
              <span>{t.login.back}</span>
            </Link>
            <LangSwitch />
          </header>

          <div className="login-main__body">
            <Link
              to="/"
              className="login-main__logo"
              aria-label={`${t.brand.name} ${t.brand.by}`}
            >
              <BrandLogo />
            </Link>

            <div className="login-main__intro">
              <p className="eyebrow journey-login-eyebrow">
                {t.signup.eyebrow}
              </p>
              <h1 className="login-main__heading">
                {step === 'profile' ? t.signup.profileHeading : t.signup.heading}
              </h1>
              <p className="login-main__supporting">
                {step === 'profile'
                  ? t.signup.profileSupporting
                  : t.signup.supporting}
              </p>
            </div>

            <ol
              className="journey-auth-steps journey-auth-steps--3"
              aria-label={isAr ? 'خطوات إنشاء الحساب' : 'Sign up steps'}
            >
              <li
                className={step === 'phone' ? 'is-current' : 'is-complete'}
                aria-current={step === 'phone' ? 'step' : undefined}
              >
                <span>{isPhoneDone ? '✓' : '1'}</span>
                {t.signup.steps.phone}
              </li>
              <li
                className={
                  step === 'otp' ? 'is-current' : isOtpDone ? 'is-complete' : ''
                }
                aria-current={step === 'otp' ? 'step' : undefined}
              >
                <span>{isOtpDone ? '✓' : '2'}</span>
                {t.signup.steps.otp}
              </li>
              <li
                className={step === 'profile' ? 'is-current' : ''}
                aria-current={step === 'profile' ? 'step' : undefined}
              >
                <span>3</span>
                {t.signup.steps.profile}
              </li>
            </ol>

            {error && (
              <p
                id={`${uid}-error`}
                className="login-form__alert"
                role="alert"
                style={{ marginBottom: '1.25rem' }}
              >
                {error.message}
                {error.showLoginLink && (
                  <Link
                    to="/login"
                    state={{ phone: cleanPhone }}
                    className="login-form__alert-cta"
                  >
                    {t.signup.errors.alreadyRegisteredCta}
                  </Link>
                )}
              </p>
            )}

            {step === 'phone' && (
              <form
                className="login-form"
                onSubmit={handleSendCode}
                noValidate
                aria-busy={loading}
              >
                <div className="field">
                  <label htmlFor={phoneId} className="field__label">
                    {t.signup.phoneLabel}
                  </label>
                  <div className="field__control">
                    <span className="field__icon" aria-hidden="true">
                      <PhoneIcon />
                    </span>
                    <input
                      id={phoneId}
                      ref={inputRef}
                      type="tel"
                      name="phone"
                      className="field__input"
                      placeholder={t.signup.phonePlaceholder}
                      value={phone}
                      autoComplete="tel"
                      inputMode="tel"
                      required
                      aria-invalid={!!error}
                      aria-describedby={`${uid}-phone-hint${error ? ` ${uid}-error` : ''}`}
                      dir="ltr"
                      onChange={(e) => {
                        setPhone(e.target.value);
                        setError(null);
                      }}
                      disabled={loading}
                    />
                  </div>
                  <p
                    id={`${uid}-phone-hint`}
                    style={{ fontSize: '0.8rem', color: 'var(--taupe)' }}
                  >
                    {t.signup.phoneHint}
                  </p>
                </div>

                <Btn
                  type="submit"
                  variant="primary"
                  size="lg"
                  className="login-form__submit"
                  disabled={loading}
                >
                  {loading ? t.signup.sendingCode : t.signup.sendCode}
                </Btn>
              </form>
            )}

            {step === 'otp' && (
              <form
                className="login-form"
                onSubmit={handleVerifyCode}
                noValidate
                aria-busy={loading}
              >
                <p className="journey-code-sent" role="status">
                  ✓ {t.signup.codeSent}
                </p>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    background: 'var(--ivory)',
                    border: '1px solid var(--border-soft)',
                    borderRadius: 'var(--radius-sm)',
                    padding: '0.6rem 0.9rem',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.6rem',
                    }}
                  >
                    <span style={{ color: 'var(--rose-gold)' }}>
                      <PhoneIcon />
                    </span>
                    <span
                      dir="ltr"
                      style={{
                        fontWeight: 600,
                        fontFamily: 'monospace',
                        fontSize: '1.05rem',
                      }}
                    >
                      {phone}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setStep('phone');
                      setError(null);
                      requestAnimationFrame(() => inputRef.current?.focus());
                    }}
                    disabled={loading}
                    style={{
                      background: 'none',
                      border: 'none',
                      color: 'var(--rose-gold-deep)',
                      fontSize: '0.82rem',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.3rem',
                      cursor: 'pointer',
                      fontWeight: 600,
                    }}
                  >
                    <EditIcon /> {t.signup.changePhone}
                  </button>
                </div>

                <div className="field">
                  <label htmlFor={codeId} className="field__label">
                    {t.signup.codeLabel}
                  </label>
                  <div className="field__control">
                    <span className="field__icon" aria-hidden="true">
                      <KeyIcon />
                    </span>
                    <input
                      id={codeId}
                      ref={codeRef}
                      type="text"
                      name="code"
                      className="field__input"
                      placeholder={t.signup.codePlaceholder}
                      value={code}
                      maxLength={6}
                      autoComplete="one-time-code"
                      inputMode="numeric"
                      pattern="[0-9]{6}"
                      required
                      aria-invalid={!!error}
                      aria-describedby={`${uid}-code-hint${error ? ` ${uid}-error` : ''}`}
                      dir="ltr"
                      style={{
                        letterSpacing: '0.3em',
                        fontWeight: 700,
                        fontSize: '1.2rem',
                        textAlign: 'center',
                      }}
                      onChange={(e) => {
                        setCode(e.target.value.replace(/\D/g, ''));
                        setError(null);
                      }}
                      disabled={loading}
                    />
                  </div>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      fontSize: '0.82rem',
                    }}
                  >
                    <span
                      id={`${uid}-code-hint`}
                      style={{ color: 'var(--taupe)' }}
                    >
                      {t.signup.codeHint}
                    </span>
                    {cooldown > 0 ? (
                      <span
                        style={{
                          color: 'var(--taupe)',
                          fontFamily: 'monospace',
                        }}
                      >
                        {t.signup.resendIn.replace('{s}', String(cooldown))}
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={loading}
                        onClick={() => handleSendCode()}
                        style={{
                          background: 'none',
                          border: 'none',
                          color: 'var(--rose-gold-deep)',
                          fontWeight: 600,
                          cursor: 'pointer',
                          padding: 0,
                        }}
                      >
                        {t.signup.resendCode}
                      </button>
                    )}
                  </div>
                </div>

                <Btn
                  type="submit"
                  variant="primary"
                  size="lg"
                  className="login-form__submit"
                  disabled={loading || code.length !== 6}
                >
                  {loading ? t.signup.verifyingCode : t.signup.verifyCode}
                </Btn>
              </form>
            )}

            {step === 'profile' && (
              <form
                className="login-form"
                onSubmit={handleSaveProfile}
                noValidate
                aria-busy={loading}
              >
                <div className="field">
                  <label htmlFor={nameId} className="field__label">
                    {t.signup.nameLabel}
                  </label>
                  <div className="field__control">
                    <span className="field__icon" aria-hidden="true">
                      <UserIcon />
                    </span>
                    <input
                      id={nameId}
                      ref={nameRef}
                      type="text"
                      name="name"
                      className="field__input"
                      placeholder={t.signup.namePlaceholder}
                      value={name}
                      maxLength={100}
                      autoComplete="name"
                      onChange={(e) => {
                        setName(e.target.value);
                        setError(null);
                      }}
                      disabled={loading}
                    />
                  </div>
                </div>

                <div className="field">
                  <label htmlFor={emailId} className="field__label">
                    {t.signup.emailLabel}
                  </label>
                  <div className="field__control">
                    <span className="field__icon" aria-hidden="true">
                      <MailIcon />
                    </span>
                    <input
                      id={emailId}
                      type="email"
                      name="email"
                      className="field__input"
                      placeholder={t.signup.emailPlaceholder}
                      value={email}
                      maxLength={150}
                      autoComplete="email"
                      inputMode="email"
                      dir="ltr"
                      onChange={(e) => {
                        setEmail(e.target.value);
                        setError(null);
                      }}
                      disabled={loading}
                    />
                  </div>
                </div>

                <Btn
                  type="submit"
                  variant="primary"
                  size="lg"
                  className="login-form__submit"
                  disabled={loading}
                >
                  {loading ? t.signup.savingProfile : t.signup.saveProfile}
                </Btn>

                <button
                  type="button"
                  className="login-form__skip"
                  onClick={() => redirectByRole(createdUser?.role)}
                  disabled={loading}
                >
                  {t.signup.skipProfile}
                </button>
              </form>
            )}

            {step !== 'profile' && (
              <p className="login-form__switch">
                {t.signup.haveAccountPrompt}{' '}
                <Link
                  to="/login"
                  state={cleanPhone ? { phone: cleanPhone } : undefined}
                >
                  {t.signup.signInCta}
                </Link>
              </p>
            )}

            <p className="login-form__help" style={{ marginTop: '1.25rem' }}>
              {t.login.help.prompt}{' '}
              <a
                className="login-form__help-link"
                href={WHATSAPP_URL}
                target="_blank"
                rel="noreferrer noopener"
              >
                <WhatsAppIcon className="login-form__help-icon login-form__help-icon--whatsapp" />
                {t.login.help.whatsapp}
              </a>{' '}
              {t.login.help.or}{' '}
              <a
                className="login-form__help-link"
                href={INSTAGRAM}
                target="_blank"
                rel="noreferrer noopener"
              >
                <InstaIcon className="login-form__help-icon" />
                {t.login.help.instagram}
              </a>
              .
            </p>
          </div>
        </main>
      </div>
    </div>
  );
}
