import React, { useState, useEffect, useId, useRef } from 'react';
import { useLang } from '../i18n/LanguageContext';
import {
  billingApi,
  type PricingPlan,
  type CouponValidationResponse,
  type OrderResponse,
} from '../services/api/billing.api';
import { mediaApi } from '../services/api/media.api';
import { useDialog } from '../hooks/useDialog';
import '../styles/journeys.css';

interface CliqCheckoutModalProps {
  isOpen: boolean;
  onClose: () => void;
  eventId: string;
  eventTitle: string;
  eventStatus: string;
  onOrderCompleted?: () => void;
}

export function CliqCheckoutModal({
  isOpen,
  onClose,
  eventId,
  eventTitle,
  eventStatus,
  onOrderCompleted,
}: CliqCheckoutModalProps) {
  const { lang, t } = useLang();
  const isAr = lang === 'ar';
  const bT = t.billing;
  const uid = useId();
  const panelRef = useDialog({ open: isOpen, onClose });
  const headingRef = useRef<HTMLHeadingElement>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Multi-step Wizard
  const [step, setStep] = useState<1 | 2 | 3>(1);

  useEffect(() => {
    if (!isOpen) return;
    const frame = requestAnimationFrame(() => headingRef.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [isOpen, step]);

  // Step 1: Plan & Coupon
  const [plans, setPlans] = useState<PricingPlan[]>([]);
  const [selectedPlan, setSelectedPlan] = useState<PricingPlan | null>(null);
  const [couponCode, setCouponCode] = useState('');
  const [couponValidation, setCouponValidation] =
    useState<CouponValidationResponse | null>(null);
  const [isValidatingCoupon, setIsValidatingCoupon] = useState(false);
  const [couponMessage, setCouponMessage] = useState<{
    text: string;
    isError: boolean;
  } | null>(null);
  const [isCreatingOrder, setIsCreatingOrder] = useState(false);

  // Step 2: CliQ Transfer & Receipt Upload
  const [createdOrder, setCreatedOrder] = useState<OrderResponse | null>(null);
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [receiptPreview, setReceiptPreview] = useState<string | null>(null);
  const [senderName, setSenderName] = useState('');
  const [cliqReference, setCliqReference] = useState('');
  const [isSubmittingReceipt, setIsSubmittingReceipt] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  // Copy helper feedback
  const [copiedField, setCopiedField] = useState<string | null>(null);

  useEffect(
    () => () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    },
    [],
  );

  useEffect(
    () => () => {
      if (receiptPreview) URL.revokeObjectURL(receiptPreview);
    },
    [receiptPreview],
  );

  const [loading, setLoading] = useState(true);
  const [rights, setRights] = useState<Awaited<ReturnType<typeof billingApi.entitlements>>>();
  const [offer, setOffer] = useState<Awaited<ReturnType<typeof billingApi.upgradeQuote>>>();

  // Fetch Pricing Plans on Open
  useEffect(() => {
    if (!isOpen) return;

    let isMounted = true;
    Promise.all([billingApi.getPlans(), billingApi.entitlements(eventId), billingApi.getMyOrders()])
      .then(async ([available, rights, orders]) => {
        if (!isMounted) return;
        setPlans(available);
        setSelectedPlan(available[0] ?? null);
        setRights(rights);
        const pending = orders.find(o => (o.event_id ?? o.eventId ?? o.event?.id) === eventId && o.status === 'PENDING');
        if (pending) {
          setCreatedOrder(pending);
          setStep(pending.manualVerification ? 3 : 2);
        } else if (eventStatus === 'PUBLISHED' && rights.state === 'PAID' && available.find(p => p.id === rights.planId)?.slug === 'basic-tier') {
          const offer = await billingApi.upgradeQuote(eventId);
          if (isMounted) setOffer(offer);
        }
      })
      .catch(err => { if (isMounted) setSubmitError(err.message); })
      .finally(() => { if (isMounted) setLoading(false); });

    return () => {
      isMounted = false;
    };
  }, [isOpen, eventId, eventStatus]);

  if (!isOpen) return null;

  // Coupon Validation Handler
  const handleValidateCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPlan || !couponCode.trim()) return;

    setIsValidatingCoupon(true);
    setCouponMessage(null);

    try {
      const res = await billingApi.validateCoupon({
        code: couponCode.trim(),
        planId: selectedPlan.id,
      });

      setCouponValidation(res);
      setCouponMessage({
        text: bT.couponApplied
          .replace('{discount}', String(res.discountAmount))
          .replace('{currency}', res.currency),
        isError: false,
      });
    } catch (err: any) {
      setCouponValidation(null);
      setCouponMessage({
        text: err?.message || bT.couponInvalid,
        isError: true,
      });
    } finally {
      setIsValidatingCoupon(false);
    }
  };

  // Create Order and advance to CliQ transfer
  const handleProceedToPayment = async () => {
    if (!selectedPlan) return;
    setIsCreatingOrder(true);
    setSubmitError(null);

    try {
      const order = await billingApi.createOrder({
        eventId,
        planId: selectedPlan.id,
        couponCode: couponValidation?.valid ? couponCode.trim() : undefined,
      });

      setCreatedOrder(order);
      setStep(2);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsCreatingOrder(false);
    }
  };

  // File Picker Change
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setReceiptFile(file);
      const url = URL.createObjectURL(file);
      setReceiptPreview(url);
    }
  };

  // Submit Receipt Handler
  const handleSubmitReceipt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!receiptFile || !createdOrder) return;
    if (!senderName.trim()) {
      setSubmitError(
        isAr ? 'يرجى إدخال اسم المحول' : 'Sender name is required',
      );
      return;
    }

    setIsSubmittingReceipt(true);
    setSubmitError(null);

    try {
      // 1. Upload receipt to storage via presigned URL
      const receiptImageUrl = await mediaApi.uploadMedia(receiptFile, 'PAYMENT_RECEIPT');

      // 2. Submit receipt to billing API
      await billingApi.submitCliqReceipt(createdOrder.id, {
        receiptImageUrl,
        senderName: senderName.trim(),
        cliqReference: cliqReference.trim() || undefined,
      });

      setStep(3);
    } catch (err: any) {
      setSubmitError(err?.message || 'Failed to submit receipt');
    } finally {
      setIsSubmittingReceipt(false);
    }
  };

  // Copy helper
  const copyToClipboard = async (text: string, fieldName: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(fieldName);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopiedField(null), 2000);
    } catch {
      setSubmitError(
        isAr
          ? 'تعذر النسخ. يرجى نسخ التفاصيل يدوياً.'
          : 'Could not copy. Please copy the details manually.',
      );
    }
  };

  const finalAmount =
    couponValidation?.finalTotal ?? Number(selectedPlan?.price ?? 0);

  return (
    <div
      className="journey-checkout-backdrop fixed inset-0 z-50 flex items-center justify-center p-4 bg-teal/60 backdrop-blur-sm animate-fade-in"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${uid}-title`}
        tabIndex={-1}
        className="journey-checkout relative w-full max-w-2xl bg-sand-card rounded-3xl shadow-2xl border border-sand-border overflow-hidden max-h-[92vh] flex flex-col"
      >
        {/* Modal Header */}
        <div className="p-6 border-b border-sand-border bg-ivory/60 flex items-center justify-between">
          <div>
            <span className="text-xs uppercase tracking-widest text-brass font-semibold">
              {eventTitle}
            </span>
            <h2
              ref={headingRef}
              tabIndex={-1}
              id={`${uid}-title`}
              className="font-heading text-2xl text-teal"
            >
              {bT.modalTitle}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={bT.close}
            className="w-9 h-9 rounded-full bg-sand-card border border-sand-border flex items-center justify-center text-ink/70 hover:text-teal hover:border-brass transition-colors"
          >
            ✕
          </button>
        </div>

        {/* Stepper Bar */}
        <div className="grid grid-cols-3 border-b border-sand-border bg-sand-card text-center text-xs font-medium">
          <div
            aria-current={step === 1 ? 'step' : undefined}
            className={`py-3 border-b-2 transition-colors ${
              step === 1
                ? 'border-brass text-teal font-semibold'
                : 'border-transparent text-ink/50'
            }`}
          >
            {bT.stepPlan}
          </div>
          <div
            aria-current={step === 2 ? 'step' : undefined}
            className={`py-3 border-b-2 transition-colors ${
              step === 2
                ? 'border-brass text-teal font-semibold'
                : 'border-transparent text-ink/50'
            }`}
          >
            {bT.stepPayment}
          </div>
          <div
            aria-current={step === 3 ? 'step' : undefined}
            className={`py-3 border-b-2 transition-colors ${
              step === 3
                ? 'border-brass text-teal font-semibold'
                : 'border-transparent text-ink/50'
            }`}
          >
            {bT.stepReview}
          </div>
        </div>

        {/* Modal Body */}
        <div className="p-6 overflow-y-auto flex-1 space-y-6">
          <p className="sr-only" role="status">
            {step === 1
              ? bT.stepPlan
              : step === 2
                ? bT.stepPayment
                : bT.stepReview}
          </p>
          {submitError && (
            <p role="alert" className="journey-error">
              {submitError}
            </p>
          )}
          {/* ========================================================================= */}
          {/* STEP 1: Select Plan & Apply Coupon                                        */}
          {/* ========================================================================= */}
          {loading && <p role="status">{isAr ? 'جارٍ تحميل الباقات…' : 'Loading plans…'}</p>}
          {!loading && rights && <p className="mb-4">{eventStatus === 'PUBLISHED' ? (isAr ? 'الدعوة منشورة' : 'Invitation published') : eventStatus}
            {' · '}{plans.find(p => p.id === rights.planId)?.name}
            {' '}{isAr ? 'الضيوف' : 'Guests'}: {rights.guestCount}{rights.maxGuests !== null && ' / ' + rights.maxGuests}
          </p>}
          {!loading && step === 1 && offer && <button className="workspace-button" disabled={isCreatingOrder} onClick={async () => {
            setIsCreatingOrder(true); setSubmitError(null);
            try {
              const result = await billingApi.upgrade(eventId, offer.amountDue);
              if (result.status === 'COMPLETED') { onOrderCompleted?.(); onClose(); }
              else if (result.orderId) { setCreatedOrder(await billingApi.getOrderById(result.orderId)); setStep(2); }
            } catch (err) { setSubmitError(err instanceof Error ? err.message : String(err)); }
            finally { setIsCreatingOrder(false); }
          }}>{isAr ? 'ترقية إلى VIP' : 'Upgrade to VIP'} · {offer.amountDue} {offer.currency}</button>}
          {!loading && !submitError && step === 1 && eventStatus === 'DRAFT' && !selectedPlan && <p>{isAr ? 'لا توجد باقات متاحة.' : 'No plans available.'}</p>}
          {step === 1 && rights && selectedPlan && eventStatus === 'DRAFT' && (
            <div className="space-y-6">
              {/* Plan Cards */}
              <div
                className="grid grid-cols-1 sm:grid-cols-2 gap-4"
                role="group"
                aria-label={bT.stepPlan}
              >
                {plans.map((p) => {
                  const isSelected = selectedPlan.id === p.id;
                  const planFeatures =
                    typeof p.features === 'object' && p.features !== null
                      ? (isAr
                          ? (p.features as any).ar
                          : (p.features as any).en) || []
                      : [];

                  return (
                    <div
                      key={p.id}
                      onClick={() => {
                        setSelectedPlan(p);
                        setCouponValidation(null);
                        setCouponMessage(null);
                      }}
                      className={`journey-plan-card p-5 rounded-2xl border-2 cursor-pointer transition-all flex flex-col justify-between ${
                        isSelected
                          ? 'border-teal bg-teal/5 shadow-md'
                          : 'border-sand-border hover:border-brass/50 bg-sand-card'
                      }`}
                    >
                      <input
                        type="radio"
                        name={`${uid}-plan`}
                        checked={isSelected}
                        aria-label={`${p.name}, ${p.price} ${p.currency}`}
                        className="sr-only"
                        onChange={() => {
                          setSelectedPlan(p);
                          setCouponValidation(null);
                          setCouponMessage(null);
                        }}
                      />
                      <div>
                        <div className="flex items-center justify-between mb-2">
                          <span className="font-heading text-lg font-semibold text-teal">
                            {p.name}
                          </span>
                          {isSelected && (
                            <span className="w-2.5 h-2.5 rounded-full bg-brass" />
                          )}
                        </div>

                        <div className="flex items-baseline gap-1 my-3">
                          <span className="font-heading text-3xl font-bold text-teal">
                            {p.price}
                          </span>
                          <span className="text-xs text-brass font-semibold">
                            {p.currency}
                          </span>
                          <span className="text-xs text-ink/60">
                            {bT.perEvent}
                          </span>
                        </div>

                        {(p.max_guests ?? p.maxGuests) != null && <p>{isAr ? 'حد الضيوف' : 'Guest limit'}: {p.max_guests ?? p.maxGuests}</p>}
                        {/* Features bullet points */}
                        {Array.isArray(planFeatures) &&
                          planFeatures.length > 0 && (
                            <ul className="text-xs text-ink/70 space-y-1.5 my-3">
                              {planFeatures.map((feat: string, i: number) => (
                                <li
                                  key={i}
                                  className="flex items-start gap-1.5"
                                >
                                  <span className="text-brass">✓</span>
                                  <span>{feat}</span>
                                </li>
                              ))}
                            </ul>
                          )}
                      </div>

                      <div className="pt-3 border-t border-sand-border/60 text-center">
                        <span
                          className={`inline-block text-xs font-semibold px-4 py-1.5 rounded-full ${
                            isSelected
                              ? 'bg-teal text-ivory'
                              : 'bg-ivory text-ink/70 hover:bg-sand-border/40'
                          }`}
                        >
                          {isSelected ? bT.selectedPlan : bT.choosePlan}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Promo Coupon Form */}
              <div className="p-4 rounded-2xl bg-ivory/70 border border-sand-border space-y-3">
                <label
                  htmlFor={`${uid}-coupon`}
                  className="block text-xs font-semibold text-teal uppercase tracking-wide"
                >
                  {bT.couponLabel}
                </label>
                <form onSubmit={handleValidateCoupon} className="flex gap-2">
                  <input
                    id={`${uid}-coupon`}
                    type="text"
                    value={couponCode}
                    onChange={(e) =>
                      setCouponCode(e.target.value.toUpperCase())
                    }
                    placeholder={bT.couponPlaceholder}
                    className="flex-1 px-4 py-2.5 rounded-xl bg-sand-card border border-sand-border text-sm text-ink focus:outline-none focus:border-brass uppercase tracking-wider"
                  />
                  <button
                    type="submit"
                    disabled={!couponCode.trim() || isValidatingCoupon}
                    className="px-5 py-2.5 rounded-xl bg-brass text-ivory text-xs font-semibold hover:bg-brass/90 disabled:opacity-50 transition-colors"
                  >
                    {isValidatingCoupon ? bT.applyingCoupon : bT.applyCoupon}
                  </button>
                </form>

                {couponMessage && (
                  <p
                    role={couponMessage.isError ? 'alert' : 'status'}
                    className={`text-xs font-medium ${
                      couponMessage.isError ? 'text-clay' : 'text-teal'
                    }`}
                  >
                    {couponMessage.text}
                  </p>
                )}
              </div>

              {/* Order Summary Box */}
              <div className="p-4 rounded-2xl bg-sand-card border border-sand-border space-y-2 text-sm">
                <div className="flex justify-between text-ink/70">
                  <span>{bT.originalPrice}:</span>
                  <span>
                    {selectedPlan.price} {selectedPlan.currency}
                  </span>
                </div>
                {couponValidation && couponValidation.discountAmount > 0 && (
                  <div className="flex justify-between text-clay font-medium">
                    <span>{bT.discount}:</span>
                    <span>
                      -{couponValidation.discountAmount} {selectedPlan.currency}
                    </span>
                  </div>
                )}
                <div className="flex justify-between text-teal font-heading text-lg pt-2 border-t border-sand-border">
                  <span>{bT.finalTotal}:</span>
                  <span className="font-bold">
                    {finalAmount} {selectedPlan.currency}
                  </span>
                </div>
              </div>

              {/* Proceed Button */}
              <button
                type="button"
                onClick={handleProceedToPayment}
                disabled={isCreatingOrder}
                className="w-full py-3.5 px-6 rounded-full bg-teal text-ivory font-semibold text-sm hover:bg-teal/90 disabled:opacity-50 transition-all flex items-center justify-center gap-2 shadow-md"
              >
                {isCreatingOrder ? (
                  <span>{bT.creatingOrder}</span>
                ) : (
                  <span>{bT.proceedToPayment}</span>
                )}
              </button>
            </div>
          )}

          {/* ========================================================================= */}
          {/* STEP 2: CliQ Instructions & Receipt Upload                                */}
          {/* ========================================================================= */}
          {step === 2 && createdOrder && (
            <div className="space-y-6">
              {/* CliQ Bank Instructions Box */}
              <div className="p-5 rounded-2xl bg-ivory border border-brass/40 shadow-sm space-y-3">
                <div className="flex items-center gap-2">
                  <span className="w-3 h-3 rounded-full bg-brass" />
                  <h3 className="font-heading text-lg text-teal font-semibold">
                    {bT.cliqInstructionsTitle}
                  </h3>
                </div>
                <p className="text-xs text-ink/70">
                  {bT.cliqInstructionsSubtitle}
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                  {/* CliQ Alias */}
                  <div className="p-3 rounded-xl bg-sand-card border border-sand-border flex items-center justify-between">
                    <div>
                      <span className="block text-[11px] text-ink/60 uppercase">
                        {bT.cliqAliasLabel}
                      </span>
                      <span className="font-mono font-bold text-teal text-sm">
                        {bT.cliqAliasValue}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        copyToClipboard(bT.cliqAliasValue, 'alias')
                      }
                      className="text-xs text-brass hover:text-teal font-medium"
                    >
                      {copiedField === 'alias' ? '✓' : isAr ? 'نسخ' : 'Copy'}
                    </button>
                  </div>

                  {/* CliQ Mobile */}
                  <div className="p-3 rounded-xl bg-sand-card border border-sand-border flex items-center justify-between">
                    <div>
                      <span className="block text-[11px] text-ink/60 uppercase">
                        {bT.cliqMobileLabel}
                      </span>
                      <span className="font-mono font-bold text-teal text-sm">
                        {bT.cliqMobileValue}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        copyToClipboard(bT.cliqMobileValue, 'mobile')
                      }
                      className="text-xs text-brass hover:text-teal font-medium"
                    >
                      {copiedField === 'mobile' ? '✓' : isAr ? 'نسخ' : 'Copy'}
                    </button>
                  </div>

                  {/* Beneficiary */}
                  <div className="p-3 rounded-xl bg-sand-card border border-sand-border col-span-1 sm:col-span-2 flex items-center justify-between">
                    <div>
                      <span className="block text-[11px] text-ink/60 uppercase">
                        {bT.cliqBeneficiaryLabel}
                      </span>
                      <span className="font-medium text-teal text-sm">
                        {bT.cliqBeneficiaryValue} ({bT.cliqBankValue})
                      </span>
                    </div>
                  </div>

                  {/* Amount Due */}
                  <div className="p-3 rounded-xl bg-teal text-ivory col-span-1 sm:col-span-2 flex items-center justify-between">
                    <span className="text-xs uppercase font-medium">
                      {bT.amountDue}:
                    </span>
                    <span className="font-heading text-xl font-bold text-brass">
                      {createdOrder.amount} {createdOrder.currency}
                    </span>
                  </div>
                </div>
              </div>

              {/* Receipt Upload Form */}
              <form onSubmit={handleSubmitReceipt} className="space-y-4">
                <div className="space-y-1">
                  <h4 className="font-heading text-base text-teal">
                    {bT.uploadReceiptTitle}
                  </h4>
                  <p className="text-xs text-ink/70">
                    {bT.uploadReceiptSubtitle}
                  </p>
                </div>

                {/* File Drop Area */}
                <div className="border-2 border-dashed border-sand-border hover:border-brass rounded-2xl p-4 text-center cursor-pointer transition-colors relative bg-ivory/50">
                  <input
                    aria-label={bT.uploadReceiptTitle}
                    type="file"
                    accept="image/*"
                    required
                    onChange={handleFileChange}
                    className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                  />
                  {receiptPreview ? (
                    <div className="space-y-2">
                      <img
                        src={receiptPreview}
                        alt={
                          isAr
                            ? 'معاينة إيصال التحويل'
                            : 'Transfer receipt preview'
                        }
                        className="max-h-40 mx-auto rounded-lg shadow-sm border border-sand-border object-contain"
                      />
                      <span className="inline-block text-xs text-brass font-medium underline">
                        {bT.changeReceipt}
                      </span>
                    </div>
                  ) : (
                    <div className="py-6 space-y-2">
                      <div className="w-10 h-10 rounded-full bg-sand-card border border-sand-border mx-auto flex items-center justify-center text-brass text-lg">
                        📎
                      </div>
                      <p className="text-xs text-ink/70">{bT.dropReceipt}</p>
                    </div>
                  )}
                </div>

                {/* Sender Name Input */}
                <div>
                  <label
                    htmlFor={`${uid}-sender`}
                    className="block text-xs font-semibold text-teal mb-1"
                  >
                    {bT.senderNameLabel} *
                  </label>
                  <input
                    id={`${uid}-sender`}
                    autoComplete="name"
                    type="text"
                    required
                    value={senderName}
                    onChange={(e) => setSenderName(e.target.value)}
                    placeholder={bT.senderNamePlaceholder}
                    className="w-full px-4 py-2.5 rounded-xl bg-sand-card border border-sand-border text-sm text-ink focus:outline-none focus:border-brass"
                  />
                </div>

                {/* CliQ Reference Input */}
                <div>
                  <label
                    htmlFor={`${uid}-reference`}
                    className="block text-xs font-semibold text-teal mb-1"
                  >
                    {bT.referenceLabel}
                  </label>
                  <input
                    id={`${uid}-reference`}
                    type="text"
                    value={cliqReference}
                    onChange={(e) => setCliqReference(e.target.value)}
                    placeholder={bT.referencePlaceholder}
                    className="w-full px-4 py-2.5 rounded-xl bg-sand-card border border-sand-border text-sm text-ink focus:outline-none focus:border-brass"
                  />
                </div>

                <div className="flex gap-3 pt-2">
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-5 py-3 rounded-full border border-sand-border text-xs font-medium text-ink/70 hover:bg-ivory"
                  >
                    {isAr ? 'رجوع' : 'Back'}
                  </button>
                  <button
                    type="submit"
                    disabled={
                      isSubmittingReceipt || !receiptFile || !senderName.trim()
                    }
                    className="flex-1 py-3 px-6 rounded-full bg-teal text-ivory font-semibold text-sm hover:bg-teal/90 disabled:opacity-50 transition-all flex items-center justify-center gap-2 shadow-md"
                  >
                    {isSubmittingReceipt ? (
                      <>
                        <span className="w-4 h-4 border-2 border-ivory border-t-transparent rounded-full animate-spin" />
                        <span>{bT.submittingReceipt}</span>
                      </>
                    ) : (
                      <span>{bT.submitReceipt}</span>
                    )}
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* ========================================================================= */}
          {/* STEP 3: Review Confirmation / Success                                     */}
          {/* ========================================================================= */}
          {step === 3 && (
            <div className="text-center py-6 space-y-4 animate-scale-up">
              <div className="w-16 h-16 rounded-full bg-teal text-brass mx-auto flex items-center justify-center text-3xl shadow-lg">
                ✓
              </div>

              <h3 className="font-heading text-2xl text-teal font-semibold">
                {bT.receiptSubmittedTitle}
              </h3>

              <div className="inline-block bg-brass/10 border border-brass/30 text-teal px-4 py-1.5 rounded-full text-xs font-medium">
                ⏳ {bT.orderStatusPending}
              </div>

              <p className="text-sm text-ink/70 max-w-md mx-auto leading-relaxed">
                {bT.receiptSubmittedDesc}
              </p>

              <div className="pt-4">
                <button
                  type="button"
                  onClick={() => {
                    onOrderCompleted?.();
                    onClose();
                  }}
                  className="px-8 py-3 rounded-full bg-teal text-ivory text-sm font-semibold hover:bg-teal/90 shadow-md transition-colors"
                >
                  {bT.close}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
