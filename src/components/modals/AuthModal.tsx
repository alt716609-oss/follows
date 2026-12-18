import React, { useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Gamepad2,
  Loader2,
  Lock,
  MessageSquare,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { DISCORD_INVITE_URL } from '../../data/mockData';
import type { DiscordSessionPayload } from '../../lib/discordOAuth';
import {
  lookupRobloxAccount,
  setRobloxSessionToken,
  verifyRobloxBioRequest,
  type RobloxSessionPayload,
} from '../../lib/robloxAuth';
import { playClick } from '../../lib/soundFx';
import { AvatarImage } from '../Icons';
import { RobloxBioGuide } from '../RobloxBioGuide';
import { ModalShell } from './ModalShell';

interface LookedUpUser {
  id: number;
  name: string;
  displayName: string;
  hasVerifiedBadge: boolean;
  created: string | null;
  avatarUrl: string | null;
}

interface DiagnosticItem {
  endpoint: string;
  status: number;
  bioReturned: boolean;
  note: string;
}

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
  isSignedIn: boolean;
  discordUsername?: string | null;
  discordAvatarUrl?: string | null;
  discordGuildJoined?: boolean;
  discordGuildJoinStatus?: 'joined' | 'already_member' | 'skipped' | 'error';
  discordGuildJoinError?: string | null;
  robloxId?: number;
  robloxUsername?: string | null;
  isRobloxVerified?: boolean;
  verificationMethod?: string;
  onDiscordSignIn?: () => Promise<void>;
  onDiscordSessionConnected?: (payload: DiscordSessionPayload) => Promise<void> | void;
  onRobloxBioSignIn: (payload: RobloxSessionPayload) => Promise<void>;
  onRetryGuildJoin?: () => Promise<void>;
  onLinkRoblox: (data: {
    robloxId: number;
    robloxUsername: string;
    displayName: string;
    avatarUrl: string;
    isVerified: boolean;
    verificationMethod: string;
  }) => Promise<void>;
}

export function AuthModal({
  open,
  onClose,
  isSignedIn,
  discordUsername,
  robloxId,
  robloxUsername,
  isRobloxVerified,
  verificationMethod,
  onRobloxBioSignIn,
  onLinkRoblox,
}: AuthModalProps) {
  const [showSafestDetails, setShowSafestDetails] = useState(false);

  const [usernameInput, setUsernameInput] = useState('');
  const [loadingLookup, setLoadingLookup] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [savingLink, setSavingLink] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorReason, setErrorReason] = useState<'hidden' | 'tagged' | 'not_found' | null>(null);
  const [lookedUp, setLookedUp] = useState<LookedUpUser | null>(null);
  const [challengeCode, setChallengeCode] = useState<string>('');
  const [challengeToken, setChallengeToken] = useState<string>('');
  const [copied, setCopied] = useState(false);
  const [diagnostics, setDiagnostics] = useState<DiagnosticItem[]>([]);
  const [bioHiddenNotice, setBioHiddenNotice] = useState<string | null>(null);
  const [verifiedNotice, setVerifiedNotice] = useState<{
    username: string;
    robloxId: number;
    avatarUrl?: string;
    isDirectSignIn: boolean;
  } | null>(null);

  const handleReset = () => {
    setLookedUp(null);
    setChallengeCode('');
    setChallengeToken('');
    setError(null);
    setErrorReason(null);
    setDiagnostics([]);
    setBioHiddenNotice(null);
  };

  const handleCloseModal = () => {
    setVerifiedNotice(null);
    handleReset();
    onClose();
  };

  const handleLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    playClick();
    setError(null);
    setErrorReason(null);
    setBioHiddenNotice(null);
    setDiagnostics([]);
    setLoadingLookup(true);
    try {
      const result = await lookupRobloxAccount(usernameInput);
      if (result.ok === false) {
        setError(result.error);
        return;
      }
      setLookedUp(result.data.user);
      setChallengeCode(result.data.challengeCode);
      setChallengeToken(result.data.challengeToken || '');
    } finally {
      setLoadingLookup(false);
    }
  };

  const handleVerifyBio = async () => {
    if (!lookedUp) return;
    playClick();
    setVerifying(true);
    setError(null);
    setErrorReason(null);
    setBioHiddenNotice(null);
    const isDirectSignIn = !isSignedIn;
    try {
      const result = await verifyRobloxBioRequest({
        userId: lookedUp.id,
        challengeCode,
        challengeToken: challengeToken || undefined,
        signIn: isDirectSignIn,
      });
      if (result.ok === false) {
        setError(result.error);
        return;
      }
      const data = result.data;
      if (Array.isArray(data.diagnostics)) {
        setDiagnostics(data.diagnostics);
      }

      if (data.verified) {
        setSavingLink(true);
        if (typeof data.sessionToken === 'string' && data.sessionToken) {
          setRobloxSessionToken(data.sessionToken);
        }
        const verifiedSummary = {
          username: lookedUp.name,
          robloxId: lookedUp.id,
          avatarUrl: lookedUp.avatarUrl || undefined,
          isDirectSignIn,
        };
        if (isDirectSignIn && data.connected) {
          await onRobloxBioSignIn(data as RobloxSessionPayload);
          setSavingLink(false);
          handleReset();
          setVerifiedNotice(verifiedSummary);
          return;
        }

        await onLinkRoblox({
          robloxId: lookedUp.id,
          robloxUsername: lookedUp.name,
          displayName: lookedUp.displayName,
          avatarUrl: lookedUp.avatarUrl || '',
          isVerified: true,
          verificationMethod: `Verified (${data.method})`,
        });
        setSavingLink(false);
        handleReset();
        setVerifiedNotice(verifiedSummary);
        return;
      }

      if (data.reason === 'BIO_HIDDEN_BY_ROBLOX_2026_API') {
        setErrorReason('hidden');
        if (isDirectSignIn) {
          setError(
            'Your Roblox About / Bio is hidden from public checks. Open the picture guide below and set your Roblox Privacy -> Visibility / About to "Everyone", then click Verify again.'
          );
        } else {
          setBioHiddenNotice(
            data.message ||
              'Your Roblox bio is private right now. Follow Picture 1 below to set Visibility / About to Everyone, or complete lookup link.'
          );
        }
      } else if (data.reason === 'BIO_TAGGED_BY_ROBLOX') {
        setErrorReason('tagged');
        setError(
          data.message ||
            'Roblox filtered part of your bio into "###". Clear old bio text first, tap "New Phrase", paste ONLY those plain words, and click Save.'
        );
      } else {
        setErrorReason('not_found');
        setError(
          data.message ||
            data.error ||
            'Phrase not found in your Roblox bio yet. Make sure your bio visibility is set to Everyone and you clicked Save.'
        );
      }
    } catch {
      setError('Error contacting Roblox Bio Verification API.');
    } finally {
      setVerifying(false);
      setSavingLink(false);
    }
  };

  const handleCopy = () => {
    navigator.clipboard?.writeText(challengeCode).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleRefreshPhrase = async () => {
    if (!lookedUp || loadingLookup) return;
    playClick();
    setError(null);
    setErrorReason(null);
    setLoadingLookup(true);
    try {
      const result = await lookupRobloxAccount(lookedUp.name);
      if (result.ok === false) {
        setError(result.error);
        return;
      }
      setChallengeCode(result.data.challengeCode);
      setChallengeToken(result.data.challengeToken || '');
    } finally {
      setLoadingLookup(false);
    }
  };

  const handleLookupLink = async () => {
    if (!lookedUp || savingLink) return;
    playClick();
    setSavingLink(true);
    setError(null);
    try {
      await onLinkRoblox({
        robloxId: lookedUp.id,
        robloxUsername: lookedUp.name,
        displayName: lookedUp.displayName,
        avatarUrl: lookedUp.avatarUrl || '',
        isVerified: true,
        verificationMethod: 'Roblox Account Linked',
      });
      const verifiedSummary = {
        username: lookedUp.name,
        robloxId: lookedUp.id,
        avatarUrl: lookedUp.avatarUrl || undefined,
        isDirectSignIn: false,
      };
      handleReset();
      setVerifiedNotice(verifiedSummary);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save Roblox link.');
    } finally {
      setSavingLink(false);
    }
  };

  const renderRobloxVerificationForm = (isDirectSignIn: boolean) =>
    !lookedUp ? (
      <form
        onSubmit={handleLookup}
        className={`space-y-4 ${isSignedIn ? 'pt-2 border-t border-slate-800/80' : ''}`}
      >
        <div className="rounded-xl bg-[#080c14] border border-slate-800 p-3.5 text-xs text-slate-300 leading-relaxed space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <p className="font-bold text-white flex items-center gap-1.5">
              <Gamepad2 className="w-4 h-4 text-emerald-400" />
              <span>
                {isDirectSignIn
                  ? 'Sign In with Roblox Bio Verification'
                  : 'Switch or Re-Verify Roblox Account'}
              </span>
            </p>
            <span className="text-[11px] font-semibold text-emerald-400 shrink-0">
              No Password Needed
            </span>
          </div>
          <p className="text-[11px] text-slate-400">
            Enter your Roblox username, paste a short 4-word phrase into your public Roblox About / Bio, and verify. Your Gems, PS99 Pets, Level, and stats save permanently.
          </p>
        </div>

        <div>
          <label
            htmlFor="roblox-username-input"
            className="block text-xs font-semibold text-slate-300 mb-1.5"
          >
            Roblox Username
          </label>
          <input
            id="roblox-username-input"
            type="text"
            value={usernameInput}
            onChange={(e) => setUsernameInput(e.target.value)}
            placeholder="e.g. littlechimp_og"
            required
            className="w-full bg-[#080c14] border border-slate-700 focus:border-sky-500 rounded-xl px-4 py-3 text-sm text-white placeholder-slate-500 focus:outline-none"
          />
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <button
          type="submit"
          disabled={loadingLookup || usernameInput.trim().length < 3}
          className="btn-emerald w-full disabled:opacity-50 text-slate-950 text-sm font-extrabold py-3 rounded-xl flex items-center justify-center gap-2 cursor-pointer"
        >
          {loadingLookup ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Gamepad2 className="w-4 h-4" />
          )}
          <span>
            {loadingLookup ? 'Searching Roblox...' : 'Continue with Roblox'}
          </span>
        </button>

        <RobloxBioGuide />

        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => {
              playClick();
              setShowSafestDetails((prev) => !prev);
            }}
            aria-expanded={showSafestDetails}
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-400 hover:text-emerald-300 cursor-pointer"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>{showSafestDetails ? 'Hide security details' : 'Account security details'}</span>
          </button>
        </div>

        {showSafestDetails && (
          <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 p-3.5 text-xs text-emerald-100 space-y-1.5 animate-modal-enter">
            <div className="flex items-start gap-2">
              <Lock className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <ul className="text-[11px] text-emerald-100/85 space-y-1 list-disc pl-4">
                <li>Zero Roblox password or cookie ever asked — one-time bio phrase check only.</li>
                <li>Uses filter-safe plain English words so Roblox will not censor them when pasted into an empty bio.</li>
                <li>Remember to clear the verification words from your Roblox bio once verified.</li>
              </ul>
            </div>
          </div>
        )}
      </form>
    ) : (
      <div className={`space-y-4 ${isSignedIn ? 'pt-2 border-t border-slate-800/80' : ''}`}>
        <div className="rounded-xl bg-[#080c14] border border-slate-800 p-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <AvatarImage
              src={lookedUp.avatarUrl || undefined}
              username={lookedUp.name}
              sizeClass="w-12 h-12"
            />
            <div className="min-w-0">
              <p className="text-sm font-bold text-white truncate">{lookedUp.displayName}</p>
              <p className="text-xs text-slate-400 font-mono-num">
                @{lookedUp.name} · ID {lookedUp.id}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleReset}
            className="text-xs text-sky-400 hover:underline cursor-pointer shrink-0"
          >
            Change
          </button>
        </div>

        <div className="rounded-xl bg-[#080c14] border border-slate-800 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-white">
              Paste ONLY these 4 plain words into your Roblox About / Bio
            </span>
            <a
              href={`https://www.roblox.com/users/${lookedUp.id}/profile`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-xs text-sky-400 hover:text-sky-300 shrink-0"
            >
              <span>Open Profile</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 bg-[#101724] border border-slate-700 rounded-xl px-3.5 py-2.5">
            <code className="font-mono-num text-xs font-bold text-sky-300 select-all break-words">
              {challengeCode}
            </code>
            <div className="flex items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={handleRefreshPhrase}
                disabled={loadingLookup}
                title="Generate a different safe word phrase"
                className="inline-flex items-center gap-1 text-xs font-semibold text-slate-400 hover:text-white disabled:opacity-50 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingLookup ? 'animate-spin' : ''}`} />
                <span>New Phrase</span>
              </button>
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1 text-xs font-semibold text-slate-300 hover:text-white cursor-pointer"
              >
                {copied ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    <span className="text-emerald-400">Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy</span>
                  </>
                )}
              </button>
            </div>
          </div>

          <div className="flex items-start gap-2 rounded-lg bg-amber-500/10 border border-amber-500/35 px-3 py-2 text-[11px] text-amber-200 leading-relaxed">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <span>
              <strong className="text-amber-300">Tip:</strong> Clear any old text from your bio before pasting (so Roblox doesn&apos;t tag it with <strong className="text-white">###</strong>), set Bio Visibility to <strong className="text-emerald-300">Everyone</strong>, and remove this phrase after verification.
            </span>
          </div>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <RobloxBioGuide
          reason={errorReason}
          challengeCode={challengeCode}
          profileUrl={`https://www.roblox.com/users/${lookedUp.id}/profile`}
        />

        {bioHiddenNotice && !isDirectSignIn && (
          <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/35 text-xs text-amber-200 space-y-2.5">
            <div className="flex items-start gap-2">
              <ShieldCheck className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <p className="leading-relaxed">{bioHiddenNotice}</p>
            </div>
            <button
              type="button"
              onClick={handleLookupLink}
              disabled={savingLink}
              className="w-full bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-bold text-xs py-2.5 rounded-lg transition-colors cursor-pointer"
            >
              {savingLink
                ? 'Linking Account...'
                : `Link @${lookedUp.name} via Lookup`}
            </button>
          </div>
        )}

        {diagnostics.length > 0 && (
          <div className="rounded-xl bg-[#080c14] border border-slate-800 p-3 space-y-1.5">
            <p className="text-[11px] font-semibold text-slate-300">
              Roblox API Verification Check
            </p>
            {diagnostics.map((d, i) => (
              <div key={i} className="text-[11px] text-slate-400 flex items-start gap-2">
                <span className="font-mono-num text-slate-500 shrink-0">[{d.status}]</span>
                <span>
                  <strong className="text-slate-300">{d.endpoint}:</strong> {d.note}
                </span>
              </div>
            ))}
          </div>
        )}

        <button
          type="button"
          onClick={handleVerifyBio}
          disabled={verifying || savingLink}
          className="btn-emerald w-full disabled:opacity-50 text-slate-950 text-sm font-extrabold py-3 rounded-xl flex items-center justify-center gap-2 cursor-pointer"
        >
          {verifying || savingLink ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <CheckCircle2 className="w-4 h-4" />
          )}
          <span>
            {verifying
              ? 'Checking Roblox Bio...'
              : isDirectSignIn
                ? 'Verify Bio & Sign In'
                : 'Verify Bio & Link'}
          </span>
        </button>
      </div>
    );

  return (
    <ModalShell
      open={open}
      onClose={handleCloseModal}
      title={
        verifiedNotice
          ? 'Roblox Account Verified'
          : isSignedIn
            ? 'Roblox Account Verification'
            : 'Sign In to 99flip'
      }
      subtitle={
        verifiedNotice
          ? 'Your Roblox account and progress are now saved permanently.'
          : isSignedIn
            ? 'Your Roblox profile is connected — Gems, Pets & Arena progress save automatically.'
            : 'Sign in with Roblox Bio Verification. Zero password required.'
      }
      maxWidthClass="max-w-xl"
    >
      <div className="p-4 sm:p-6 space-y-5">
        {verifiedNotice ? (
          <div className="space-y-4">
            <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/35 p-4 flex items-center gap-3.5">
              <AvatarImage
                src={verifiedNotice.avatarUrl}
                username={verifiedNotice.username}
                sizeClass="w-12 h-12"
              />
              <div className="min-w-0">
                <p className="text-sm font-bold text-emerald-300 flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span className="truncate">@{verifiedNotice.username} Verified &amp; Signed In!</span>
                </p>
                <p className="text-xs text-slate-300 mt-0.5 leading-relaxed">
                  Your Gems, PS99 Pets, and match stats stay saved across logouts. Sign back in anytime with your Roblox account.
                </p>
              </div>
            </div>

            <div className="rounded-xl bg-amber-500/15 border border-amber-400/50 p-4 space-y-2.5">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
                <div className="space-y-1 text-xs">
                  <p className="font-bold text-amber-300">
                    Important: Remove the Verification Code from Your Roblox Bio
                  </p>
                  <p className="text-amber-100/90 leading-relaxed">
                    Verification is complete—you no longer need the phrase in your Roblox About / Bio. Open your Roblox profile and delete those words right now.
                  </p>
                </div>
              </div>
              <a
                href={`https://www.roblox.com/users/${verifiedNotice.robloxId}/profile`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-300 hover:text-amber-200 underline"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Open Roblox Profile to Clean Up Bio</span>
              </a>
            </div>

            <button
              type="button"
              onClick={() => {
                playClick();
                handleCloseModal();
              }}
              className="btn-emerald w-full text-slate-950 text-sm font-extrabold py-3 rounded-xl cursor-pointer"
            >
              Done — Continue to 99flip
            </button>
          </div>
        ) : !isSignedIn ? (
          renderRobloxVerificationForm(true)
        ) : (
          <div className="space-y-4">
            <div className="space-y-2">
              {robloxId && robloxId > 0 && isRobloxVerified && (
                <div className="px-3.5 py-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/35 text-xs text-emerald-200 flex items-center justify-between gap-2">
                  <span className="truncate">
                    Roblox: <strong className="text-white">@{robloxUsername}</strong>{' '}
                    <span className="text-slate-400 font-mono-num">({robloxId})</span>
                  </span>
                  <span className="text-[11px] font-semibold text-emerald-400 shrink-0">
                    {verificationMethod || 'Bio Verified ✓'}
                  </span>
                </div>
              )}

              <div className="rounded-xl bg-[#080c14] border border-slate-800 px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <MessageSquare className="w-4 h-4 text-[#7c88ff] shrink-0" />
                  <span className="text-slate-300 truncate">
                    {discordUsername
                      ? `Discord linked: @${discordUsername}`
                      : 'Need Deposit/Withdraw help or giveaways?'}
                  </span>
                </div>
                <a
                  href={DISCORD_INVITE_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-sky-400 hover:text-sky-300 shrink-0"
                >
                  <span>Join Discord</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            </div>

            {renderRobloxVerificationForm(false)}
          </div>
        )}
      </div>
    </ModalShell>
  );
}
