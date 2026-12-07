import React from 'react';
import {
  AlertTriangle,
  Hand,
  Headphones,
  Loader2,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
} from 'lucide-react';

const STATUS_UI = {
  off: { label: 'Voice off', dot: 'bg-slate-500', text: 'text-slate-400' },
  connecting: { label: 'Connecting', dot: 'bg-amber-400 animate-pulse', text: 'text-amber-200' },
  connected: { label: 'Connected', dot: 'bg-emerald-400', text: 'text-emerald-200' },
  disconnected: { label: 'Disconnected', dot: 'bg-rose-500', text: 'text-rose-200' },
  error: { label: 'Trouble', dot: 'bg-rose-500', text: 'text-rose-200' },
};

function ControlButton({ active, danger, busy, label, onClick, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={busy}
      aria-label={label}
      title={label}
      aria-pressed={active}
      className={`relative w-11 h-11 sm:w-10 sm:h-10 rounded-xl border grid place-items-center transition cursor-pointer disabled:opacity-45 disabled:cursor-default ${
        danger
          ? 'bg-rose-500/15 border-rose-400/50 text-rose-200 hover:bg-rose-500/25'
          : active
          ? 'bg-amber-400/20 border-amber-400/60 text-amber-200 hover:bg-amber-400/30'
          : 'bg-white/5 border-white/10 text-slate-300 hover:bg-white/10'
      }`}
    >
      {children}
    </button>
  );
}

export default function VoicePanel({ voice, onEnable, onDisable, onToggleMic, onToggleSpeaker, onVolume }) {
  const status = STATUS_UI[voice.status] || STATUS_UI.off;
  const busy = voice.status === 'connecting' || voice.starting;
  const live = voice.joined;
  const listeners = Object.values(voice.speaking || {}).filter(Boolean).length;

  if (!voice.supported?.supported || !voice.supported?.secureContext) {
    return (
      <div className="rounded-2xl bg-[#0b1224]/95 kasavu-border p-3.5 flex items-start gap-2.5">
        <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
        <p className="text-xs text-slate-300 leading-relaxed">
          {voice.supported?.secureContext
            ? 'Voice chat needs a WebRTC-capable browser. The game plays fine without it.'
            : 'Voice chat needs HTTPS. Play over a secure address to talk with the court.'}
        </p>
      </div>
    );
  }

  return (
    <div className="rounded-2xl bg-[#0b1224]/95 kasavu-border p-3.5 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-display text-xs font-bold uppercase tracking-wider text-amber-300 flex items-center gap-2">
          <Mic className="w-4 h-4" />
          Voice Chat
        </h3>
        <span
          className={`flex items-center gap-1.5 text-[11px] font-semibold ${status.text}`}
          role="status"
        >
          <span className={`w-2 h-2 rounded-full ${status.dot}`} />
          {live ? status.label : 'Voice off'}
          {live && voice.peerCount > 0 ? ` • ${voice.peerCount} linked` : ''}
        </span>
      </div>

      {!live ? (
        <button
          type="button"
          onClick={onEnable}
          disabled={busy}
          className="w-full py-3 rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 text-slate-950 font-extrabold text-sm flex items-center justify-center gap-2 hover:brightness-110 transition cursor-pointer disabled:opacity-50"
        >
          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Mic className="w-4 h-4" />}
          {busy ? 'Starting microphone...' : 'Turn on voice chat'}
        </button>
      ) : (
        <>
          <div className="flex items-center gap-2.5 flex-wrap">
            <ControlButton
              active={!voice.micMuted}
              danger={voice.micMuted}
              label={voice.micMuted ? 'Unmute microphone' : 'Mute microphone'}
              onClick={onToggleMic}
            >
              {voice.micMuted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
            </ControlButton>

            <ControlButton
              active={!voice.speakerMuted}
              danger={voice.speakerMuted}
              label={voice.speakerMuted ? 'Unmute speakers' : 'Mute speakers'}
              onClick={onToggleSpeaker}
            >
              {voice.speakerMuted ? (
                <VolumeX className="w-5 h-5" />
              ) : (
                <Headphones className="w-5 h-5" />
              )}
            </ControlButton>

            <label className="flex items-center gap-2 flex-1 min-w-[140px]">
              <Volume2 className="w-4 h-4 text-slate-400 shrink-0" />
              <input
                type="range"
                min="0"
                max="1"
                step="0.05"
                value={voice.volume}
                onChange={(e) => onVolume(Number(e.target.value))}
                aria-label="Incoming voice volume"
                className="w-full accent-amber-400 h-1.5 cursor-pointer"
              />
              <span className="text-[11px] text-slate-400 tabular-nums w-8 text-right">
                {Math.round((voice.volume || 0) * 100)}%
              </span>
            </label>

            <button
              type="button"
              onClick={onDisable}
              className="px-3 py-2 rounded-xl bg-white/5 border border-white/10 text-slate-300 hover:text-rose-200 hover:border-rose-500/35 text-xs font-semibold transition cursor-pointer"
            >
              Leave voice
            </button>
          </div>

          <p className="text-[11px] text-slate-400">
            {listeners > 0
              ? `${listeners} ${listeners === 1 ? 'voice' : 'voices'} on the line — everyone can talk at any time.`
              : 'Nobody else has turned their mic on yet. Tap a player card to see their mic status.'}
          </p>

          {voice.awaitingGesture && (
            <p className="flex items-center gap-1.5 text-[11px] text-amber-200">
              <Hand className="w-3.5 h-3.5" />
              Tap anywhere once to let the court hear you.
            </p>
          )}
        </>
      )}

      {voice.error && (
        <div className="flex items-start gap-2 p-2.5 rounded-xl bg-rose-500/10 border border-rose-400/40 text-rose-100 text-[11px] leading-relaxed">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
          <span>{voice.error}</span>
        </div>
      )}
    </div>
  );
}
