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
  off: { label: 'Voice off', dot: 'bg-charcoal-400', text: 'text-ivory-300/75' },
  connecting: { label: 'Connecting', dot: 'bg-gold-400 animate-pulse', text: 'text-gold-200' },
  connected: { label: 'Connected', dot: 'bg-forest-300', text: 'text-forest-200' },
  disconnected: { label: 'Disconnected', dot: 'bg-burgundy-400', text: 'text-burgundy-200' },
  error: { label: 'Trouble', dot: 'bg-burgundy-400', text: 'text-burgundy-200' },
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
      className={`relative w-12 h-12 xs:w-11 xs:h-11 sm:w-10 sm:h-10 shrink-0 rounded-lg border grid place-items-center transition cursor-pointer disabled:opacity-45 ${
        danger
          ? 'bg-burgundy-600/22 border-burgundy-500/55 text-burgundy-200 hover:bg-burgundy-600/34'
          : active
          ? 'bg-gold-500/22 border-gold-500/60 text-gold-200 hover:bg-gold-500/32'
          : 'bg-forest-950/45 border-gold-600/25 text-ivory-200 hover:border-gold-600/55'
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
      <div className="panel-felt p-3.5 flex items-start gap-2.5">
        <AlertTriangle className="w-4 h-4 text-gold-300 shrink-0 mt-0.5" />
        <p className="text-xs text-ivory-200 leading-relaxed">
          {voice.supported?.secureContext
            ? 'Voice chat needs a WebRTC-capable browser. The game plays fine without it.'
            : 'Voice chat needs HTTPS. Play over a secure address to talk with the court.'}
        </p>
      </div>
    );
  }

  return (
    <div className="panel-felt p-3.5 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="kicker-felt flex items-center gap-2">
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
          className="btn-action btn-gold"
        >
          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Mic className="w-4 h-4" />}
          {busy ? 'Starting microphone...' : 'Turn on voice chat'}
        </button>
      ) : (
        <>
          <div className="flex items-center gap-2 xs:gap-2.5 flex-wrap">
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

            <label className="flex items-center gap-2 flex-1 min-w-[128px] xs:min-w-[150px]">
              <Volume2 className="w-4 h-4 text-ivory-300 shrink-0" />
              <input
                type="range"
                min="0"
                max="1"
                step="0.05"
                value={voice.volume}
                onChange={(e) => onVolume(Number(e.target.value))}
                aria-label="Incoming voice volume"
                className="w-full cursor-pointer"
              />
              <span className="text-[11px] text-ivory-300 tnum w-8 text-right shrink-0">
                {Math.round((voice.volume || 0) * 100)}%
              </span>
            </label>

            <button
              type="button"
              onClick={onDisable}
              className="btn-inline btn-ghost-felt px-3.5 rounded-lg text-xs"
            >
              Leave voice
            </button>
          </div>

          <p className="text-[11px] text-ivory-300/80">
            {listeners > 0
              ? `${listeners} ${listeners === 1 ? 'voice' : 'voices'} on the line — everyone can talk at any time.`
              : 'Nobody else has turned their mic on yet. Tap a player card to see their mic status.'}
          </p>

          {voice.awaitingGesture && (
            <p className="flex items-center gap-1.5 text-[11px] text-gold-200">
              <Hand className="w-3.5 h-3.5" />
              Tap anywhere once to let the court hear you.
            </p>
          )}
        </>
      )}

      {voice.error && (
        <div className="flex items-start gap-2 p-2.5 rounded-lg bg-burgundy-900/80 border border-burgundy-500/55 text-burgundy-100 text-[11px] leading-relaxed">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
          <span>{voice.error}</span>
        </div>
      )}
    </div>
  );
}
