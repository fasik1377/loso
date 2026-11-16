"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight, CheckCircle2, Clock, Copy, Loader2, MapPin, MessageSquareText, Phone, PhoneCall, ShieldCheck, Sparkles, X } from "lucide-react";
import { getPosition } from "@/components/location/geolocation";
import { requestCallAction, type CallRequestResult } from "@/lib/actions/leads";
import { cx } from "@/components/ui/primitives";
import { inputClass } from "@/components/ui/form";

const WHEN = ["Today", "Tomorrow", "This week", "Flexible"] as const;
const QUICK = ["Repair", "Installation", "Inspection & price quote", "Urgent — please come soon", "Regular / ongoing work"];

/**
 * "Call for a job": a three-step dialog (job → contact → call). Works without an account.
 * Shows the worker's number when their privacy setting allows it, otherwise a call-back is requested.
 */
export function CallWorker({
  workerId,
  workerName,
  services,
  available,
  signedIn,
  autoOpen = false,
  className,
  label = "Call for a job",
}: {
  workerId: string;
  workerName: string;
  services: { value: string; label: string }[];
  available: boolean;
  signedIn: boolean;
  autoOpen?: boolean;
  className?: string;
  label?: string;
}) {
  const first = workerName.split(" ")[0] ?? workerName;
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [service, setService] = useState(services[0]?.value ?? "");
  const [description, setDescription] = useState("");
  const [when, setWhen] = useState<(typeof WHEN)[number]>("Today");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<CallRequestResult | null>(null);
  const [copied, setCopied] = useState(false);
  const [location, setLocation] = useState<{ lat: number; lng: number } | null>(null);
  const [locBusy, setLocBusy] = useState(false);
  const [locError, setLocError] = useState<string | null>(null);

  const toggleLocation = async () => {
    if (location) return setLocation(null);
    setLocBusy(true);
    setLocError(null);
    try {
      const p = await getPosition();
      setLocation({ lat: p.lat, lng: p.lng });
    } catch (e) {
      setLocError((e as Error).message);
    } finally {
      setLocBusy(false);
    }
  };
  const [pending, start] = useTransition();

  const open = () => {
    setError(null);
    dialogRef.current?.showModal();
  };
  const close = () => dialogRef.current?.close();

  useEffect(() => {
    if (autoOpen) dialogRef.current?.showModal();
  }, [autoOpen]);

  const submit = () => {
    setError(null);
    const fd = new FormData();
    fd.set("workerId", workerId);
    if (service) fd.set("categoryId", service);
    fd.set("description", description);
    fd.set("preferredTime", when);
    fd.set("name", name);
    fd.set("phone", phone);
    if (consent) fd.set("consent", "1");
    if (location) {
      fd.set("lat", String(location.lat));
      fd.set("lng", String(location.lng));
    }
    start(async () => {
      const r = await requestCallAction(fd);
      if (!r.ok) {
        setError(r.error ?? "Something went wrong. Please try again.");
        return;
      }
      setResult(r);
      setStep(3);
    });
  };

  const stepOneOk = description.trim().length >= 10;
  const stepTwoOk = signedIn || (name.trim().length >= 2 && phone.trim().length >= 9 && consent);
  const smsBody = encodeURIComponent(`Hello ${first}, I found you on Looso. ${description.trim()} (${when})`);

  return (
    <>
      <button
        type="button"
        onClick={open}
        className={cx(
          "group inline-flex items-center justify-center gap-2 rounded-xl bg-gold px-5 py-3 text-sm font-bold text-on-gold shadow-lg shadow-gold/20 transition-all hover:-translate-y-0.5 hover:bg-gold-400",
          className,
        )}
      >
        <span className="relative flex h-5 w-5 items-center justify-center">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-on-gold/20" aria-hidden="true" />
          <PhoneCall className="relative h-4 w-4" aria-hidden="true" />
        </span>
        {label}
      </button>

      <dialog
        ref={dialogRef}
        aria-labelledby={`call-title-${workerId}`}
        className="m-auto w-[min(32rem,calc(100vw-2rem))] rounded-3xl bg-card p-0 text-ink shadow-2xl backdrop:bg-brand-deep/60 backdrop:backdrop-blur-sm open:animate-pop-in"
        onClick={(e) => e.target === dialogRef.current && close()}
      >
        <div className="relative overflow-hidden">
          {/* Header with progress */}
          <div className="bg-brand-deep px-6 pb-5 pt-6 text-white">
            <button type="button" onClick={close} className="absolute right-4 top-4 rounded-full p-1.5 text-white/70 hover:bg-white/10 hover:text-white" aria-label="Close">
              <X className="h-5 w-5" />
            </button>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-gold">Call for a job</p>
            <h2 id={`call-title-${workerId}`} className="mt-1 font-display text-2xl font-bold">
              {step === 3 ? (result?.phone ? `Call ${first} now` : "Request sent!") : `Hire ${first}`}
            </h2>
            <p className="mt-1 flex items-center gap-1.5 text-sm text-white/75">
              <span className={cx("h-2 w-2 rounded-full", available ? "bg-teal" : "bg-gold")} aria-hidden="true" />
              {available ? `${first} is available` : `${first} may be busy — they'll reply when they can`}
            </p>
            <ol className="mt-4 flex gap-1.5" aria-label="Progress">
              {[1, 2, 3].map((n) => (
                <li key={n} className={cx("h-1.5 flex-1 rounded-full transition-colors", n <= step ? "bg-gold" : "bg-white/20")} aria-current={n === step ? "step" : undefined} />
              ))}
            </ol>
          </div>

          <div className="max-h-[70vh] overflow-y-auto px-6 py-5">
            {step === 1 && (
              <div className="animate-fade-up space-y-4">
                {services.length > 1 && (
                  <fieldset>
                    <legend className="mb-1.5 text-sm font-medium">Which service?</legend>
                    <div className="flex flex-wrap gap-2">
                      {services.map((s) => (
                        <button key={s.value} type="button" aria-pressed={service === s.value} onClick={() => setService(s.value)} className={cx("rounded-full border px-3 py-1.5 text-sm transition-colors", service === s.value ? "border-brand bg-brand text-on-brand" : "border-line hover:bg-canvas")}>
                          {s.label}
                        </button>
                      ))}
                    </div>
                  </fieldset>
                )}
                <label className="block">
                  <span className="mb-1 block text-sm font-medium">What is the job?</span>
                  <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={3} maxLength={500} placeholder={`e.g. The kitchen tap is leaking and needs fixing`} className={inputClass} />
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {QUICK.map((q) => (
                    <button key={q} type="button" onClick={() => setDescription((d) => (d ? `${d.trim()}. ${q}` : q))} className="rounded-full border border-dashed border-line px-2.5 py-1 text-xs text-muted hover:border-gold hover:text-ink">
                      + {q}
                    </button>
                  ))}
                </div>
                <fieldset>
                  <legend className="mb-1.5 flex items-center gap-1.5 text-sm font-medium"><Clock className="h-4 w-4 text-muted" aria-hidden="true" /> When?</legend>
                  <div className="grid grid-cols-4 gap-1.5">
                    {WHEN.map((w) => (
                      <button key={w} type="button" aria-pressed={when === w} onClick={() => setWhen(w)} className={cx("rounded-xl border px-2 py-2 text-xs font-semibold transition-colors", when === w ? "border-teal bg-teal text-white" : "border-line hover:bg-canvas")}>
                        {w}
                      </button>
                    ))}
                  </div>
                </fieldset>
                <div className="rounded-xl border border-line p-3">
                  <button type="button" role="switch" aria-checked={!!location} onClick={() => void toggleLocation()} className="flex w-full items-center gap-3 text-left text-sm">
                    <span className={cx("relative inline-flex h-6 w-11 shrink-0 rounded-full transition-colors", location ? "bg-teal" : "bg-line")}>
                      <span className={cx("absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform", location ? "translate-x-5" : "translate-x-0.5")} />
                    </span>
                    <span className="flex-1">
                      <span className="flex items-center gap-1.5 font-medium">
                        {locBusy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <MapPin className="h-4 w-4 text-teal" aria-hidden="true" />}
                        {location ? "Your location is added" : `Share my location with ${first}`}
                      </span>
                      <span className="block text-xs text-muted">{location ? `${first} can get Google Maps directions to you.` : "Optional. Helps them find you — no address to type."}</span>
                    </span>
                  </button>
                  {locError && <p role="alert" className="mt-2 text-xs text-danger">{locError}</p>}
                </div>
                <button
                  type="button"
                  disabled={!stepOneOk || pending}
                  onClick={() => (signedIn ? submit() : setStep(2))}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-brand py-3 text-sm font-semibold text-on-brand disabled:opacity-40"
                >
                  {pending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />} {signedIn ? `Send to ${first}` : "Next"} <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
                {!stepOneOk && description.length > 0 && <p className="text-center text-xs text-muted">A few more words, please (10+ characters).</p>}
              </div>
            )}

            {step === 2 && (
              <div className="animate-fade-up space-y-4">
                <p className="text-sm text-muted">No account needed. {first} uses these to know who is calling and to call you back.</p>
                <label className="block">
                  <span className="mb-1 block text-sm font-medium">Your name</span>
                  <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" maxLength={80} className={inputClass} />
                </label>
                <label className="block">
                  <span className="mb-1 block text-sm font-medium">Your phone number</span>
                  <input value={phone} onChange={(e) => setPhone(e.target.value)} type="tel" inputMode="tel" autoComplete="tel" placeholder="09XX XXX XXX" className={cx(inputClass, "text-base tracking-wide")} />
                </label>
                <label className="flex items-start gap-2 text-sm">
                  <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5 h-4 w-4 accent-brand" />
                  <span>I agree to share my name and phone number with {first} for this job.</span>
                </label>
                <div className="flex gap-2">
                  <button type="button" onClick={() => setStep(1)} className="inline-flex items-center gap-1 rounded-xl border border-line px-4 py-3 text-sm font-medium hover:bg-canvas">
                    <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back
                  </button>
                  <button type="button" disabled={!stepTwoOk || pending} onClick={submit} className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-brand py-3 text-sm font-semibold text-on-brand disabled:opacity-40">
                    {pending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Phone className="h-4 w-4" aria-hidden="true" />} Get {first}&apos;s number
                  </button>
                </div>
                <p className="text-center text-xs text-muted">
                  Have an account? <Link href={`/login?next=/workers/${workerId}`} className="font-semibold text-brand hover:underline">Sign in</Link> to skip this.
                </p>
              </div>
            )}

            {step === 3 && result && (
              <div className="animate-pop-in space-y-4 text-center">
                {result.phone ? (
                  <>
                    <a href={`tel:${result.phone}`} className="mx-auto flex w-full items-center justify-center gap-3 rounded-2xl bg-teal py-4 text-lg font-bold text-white shadow-lg shadow-teal/30 transition-transform hover:scale-[1.02]">
                      <span className="relative flex h-6 w-6 items-center justify-center">
                        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-white/40" aria-hidden="true" />
                        <PhoneCall className="relative h-5 w-5" aria-hidden="true" />
                      </span>
                      Call {result.phoneDisplay}
                    </a>
                    <div className="flex justify-center gap-2">
                      <button type="button" onClick={() => void navigator.clipboard.writeText(result.phone!).then(() => setCopied(true))} className="inline-flex items-center gap-1.5 rounded-xl border border-line px-3 py-2 text-sm hover:bg-canvas">
                        <Copy className="h-4 w-4" aria-hidden="true" /> {copied ? "Copied" : "Copy number"}
                      </button>
                      <a href={`sms:${result.phone}?body=${smsBody}`} className="inline-flex items-center gap-1.5 rounded-xl border border-line px-3 py-2 text-sm hover:bg-canvas">
                        <MessageSquareText className="h-4 w-4" aria-hidden="true" /> Send SMS
                      </a>
                    </div>
                    <p className="text-sm text-muted">{first} also got your request in the Looso app{result.busy ? " and may be busy right now" : ""}.</p>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="mx-auto h-14 w-14 text-teal" aria-hidden="true" />
                    <p className="text-ink">
                      {first} keeps their number private, so they will <strong>call you back</strong>
                      {result.callerPhone ? (
                        <>
                          {" "}on <strong>{result.callerPhone}</strong>
                        </>
                      ) : null}
                      .
                    </p>
                  </>
                )}

                {signedIn ? (
                  result.serviceRequestId && (
                    <Link href={`/dashboard/service-requests/${result.serviceRequestId}`} className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand hover:underline">
                      Track this job, chat and rate {first} later <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </Link>
                  )
                ) : (
                  <div className="rounded-2xl bg-gold-50 p-4 text-left">
                    <p className="flex items-center gap-1.5 font-semibold text-ink">
                      <Sparkles className="h-4 w-4 text-gold-600" aria-hidden="true" /> Want to chat with {first} and rate the work?
                    </p>
                    <p className="mt-1 text-sm text-muted">Create a free account in a minute with this phone number — this request is added to it automatically.</p>
                    <Link
                      href={`/register?type=customer&phone=${encodeURIComponent(phone)}&next=${encodeURIComponent(`/workers/${workerId}`)}`}
                      className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-on-brand"
                    >
                      Create free account <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </Link>
                  </div>
                )}
                <p className="flex items-center justify-center gap-1.5 text-xs text-muted">
                  <ShieldCheck className="h-3.5 w-3.5 text-teal" aria-hidden="true" /> Agree on the price before work starts. Never pay in advance.
                </p>
              </div>
            )}

            {error && <p role="alert" className="mt-3 rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger">{error}</p>}
          </div>
        </div>
      </dialog>
    </>
  );
}
