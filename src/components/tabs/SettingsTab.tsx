import React, { useState } from 'react';
import { CheckCircle2, Download, Loader2, RefreshCw, Smartphone, Trash2 } from 'lucide-react';
import { usePWAInstall } from '../../hooks/usePWAInstall';
import type { AppSettings } from '../../types/radio';

interface SettingsTabProps {
  settings: AppSettings;
  stationCount: number;
  cityCount: number;
  isLoadingMore: boolean;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onLoadMoreStations: () => void;
  onClearCache: () => void;
}

const SwitchRow: React.FC<{
  title: string;
  description: string;
  checked: boolean;
  onToggle: () => void;
}> = ({ title, description, checked, onToggle }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    onClick={onToggle}
    className="w-full min-h-[60px] flex items-center justify-between gap-4 px-4 py-3 text-left hover:bg-white/[0.03] transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-400"
  >
    <div className="min-w-0">
      <div className="text-sm font-medium text-white">{title}</div>
      <div className="text-xs text-slate-400 mt-0.5">{description}</div>
    </div>
    <div
      className={`w-11 h-6 rounded-full shrink-0 p-0.5 transition-colors ${
        checked ? 'bg-[#16a34a]' : 'bg-slate-700'
      }`}
    >
      <div
        className={`w-5 h-5 rounded-full bg-white shadow transition-transform ${
          checked ? 'translate-x-5' : 'translate-x-0'
        }`}
      />
    </div>
  </button>
);

export const SettingsTab: React.FC<SettingsTabProps> = ({
  settings,
  stationCount,
  cityCount,
  isLoadingMore,
  onUpdateSettings,
  onLoadMoreStations,
  onClearCache,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  return (
    <div className="h-full overflow-y-auto rw-scroll bg-[#060b14] pt-safe">
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-5 pb-10 space-y-6">
        <div className="pb-4 border-b border-white/10">
          <h1 className="text-xl sm:text-2xl font-semibold text-white tracking-tight">
            Settings
          </h1>
          <p className="text-xs sm:text-sm text-slate-400 mt-1">
            Audio preferences, mobile performance mode, cache storage &amp; app install
          </p>
        </div>

        {/* Audio & Playback */}
        <section className="rounded-2xl bg-[#0b1322] border border-white/10 divide-y divide-white/10 overflow-hidden">
          <div className="px-4 py-2.5 text-xs font-semibold text-slate-400 bg-white/[0.02]">
            Playback &amp; Tuning
          </div>
          <SwitchRow
            title="Shortwave Tuning Sound"
            description="Play subtle static sweep when switching stations or cities"
            checked={settings.tuningSound}
            onToggle={() => onUpdateSettings({ tuningSound: !settings.tuningSound })}
          />
          <SwitchRow
            title="Auto-Retry & Fallback"
            description="Automatically try the next station in the city if a stream drops"
            checked={settings.autoRetry}
            onToggle={() => onUpdateSettings({ autoRetry: !settings.autoRetry })}
          />
        </section>

        {/* Performance & Data */}
        <section className="rounded-2xl bg-[#0b1322] border border-white/10 divide-y divide-white/10 overflow-hidden">
          <div className="px-4 py-2.5 text-xs font-semibold text-slate-400 bg-white/[0.02]">
            Performance &amp; Offline Cache
          </div>
          <SwitchRow
            title="Low-Data / Lite Globe Mode"
            description="Uses 2048px Earth texture, 1.5x pixel ratio & 1,400 city cap for ultra-cool battery & low-RAM phones"
            checked={settings.liteGlobeMode}
            onToggle={() => onUpdateSettings({ liteGlobeMode: !settings.liteGlobeMode })}
          />

          <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="text-sm font-medium text-white">Cached Global Directory</div>
              <div className="text-xs text-slate-400 mt-0.5 font-mono tabular-nums">
                {stationCount.toLocaleString()} stations · {cityCount.toLocaleString()} cities cached locally
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onLoadMoreStations}
                disabled={isLoadingMore}
                className="min-h-[42px] px-3.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.11] border border-white/10 text-xs font-medium text-emerald-300 inline-flex items-center gap-1.5 transition disabled:opacity-50"
              >
                {isLoadingMore ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <RefreshCw className="w-3.5 h-3.5" />
                )}
                <span>Load +5,000</span>
              </button>

              <button
                type="button"
                onClick={onClearCache}
                className="min-h-[42px] px-3.5 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/25 text-xs font-medium text-rose-300 inline-flex items-center gap-1.5 transition"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Clear Cache</span>
              </button>
            </div>
          </div>
        </section>

        {/* Install PWA */}
        <section className="rounded-2xl bg-[#0b1322] border border-white/10 p-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 flex items-center justify-center shrink-0">
                <Smartphone className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-white">Install Radio World</h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Add Radio World to your home screen for full-screen standalone playback and instant cached startup.
                </p>
              </div>
            </div>

            <div className="shrink-0">
              {isInstalled ? (
                <div className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-400 px-3 py-2">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Installed</span>
                </div>
              ) : isInstallable ? (
                <button
                  type="button"
                  onClick={() => void install()}
                  className="w-full sm:w-auto min-h-[44px] px-4 rounded-xl bg-[#16a34a] hover:bg-[#15803d] text-xs font-semibold text-white inline-flex items-center justify-center gap-2 transition"
                >
                  <Download className="w-4 h-4" />
                  <span>Install PWA</span>
                </button>
              ) : isIOS ? (
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(true)}
                  className="w-full sm:w-auto min-h-[44px] px-4 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] border border-white/15 text-xs font-medium text-white transition"
                >
                  Install on iOS
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(true)}
                  className="w-full sm:w-auto min-h-[44px] px-4 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-xs font-medium text-slate-200 transition"
                >
                  How to Install
                </button>
              )}
            </div>
          </div>

          {showIOSGuide && (
            <div className="mt-4 pt-3.5 border-t border-white/10 text-xs text-slate-300 space-y-1.5">
              <div className="font-semibold text-white">Add Radio World to Home Screen</div>
              <p>1. Open your browser menu (Share button on iOS Safari, or menu icon on Android/Desktop Chrome).</p>
              <p>2. Select <strong className="text-white">Add to Home Screen</strong> or <strong className="text-white">Install App</strong>.</p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-2 text-emerald-400 hover:text-emerald-300 font-medium"
              >
                Dismiss
              </button>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
