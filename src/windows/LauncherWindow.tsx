import React, { useCallback, useEffect, useState } from 'react';
import {
  Video,
  Film,
  Settings,
  Camera,
  CameraOff,
  Minus,
  X,
  Circle,
  Square,
  Loader2,
  AlertCircle,
} from 'lucide-react';
import { AppSettings, CropRegion, DesktopSourceItem, RecordingRecord } from '../types';
import { useRecorder } from '../hooks/useRecorder';
import { SourcePicker } from '../components/SourcePicker';
import { AudioMeter } from '../components/AudioMeter';
import { LibraryView } from '../components/LibraryView';
import { SettingsView } from '../components/SettingsView';

type Tab = 'record' | 'library' | 'settings';

export const LauncherWindow: React.FC = () => {
  const [tab, setTab] = useState<Tab>('record');
  const [sources, setSources] = useState<DesktopSourceItem[]>([]);
  const [loadingSources, setLoadingSources] = useState(false);
  const [captureMode, setCaptureMode] = useState<'screen' | 'window' | 'region'>('screen');
  const [selectedSourceId, setSelectedSourceId] = useState<string>('');
  const [customRegion, setCustomRegion] = useState<CropRegion | null>(null);

  const [settings, setSettings] = useState<AppSettings>({
    outputDir: '',
    quality: '1080p30',
    countdownSeconds: 3,
    showWebcam: false,
    captureSystemAudio: true,
    captureMic: true,
    selectedMicId: 'default',
    selectedCameraId: '',
  });

  const [recordings, setRecordings] = useState<RecordingRecord[]>([]);
  const [selectedRecordingId, setSelectedRecordingId] = useState<string | null>(null);

  const refreshRecordings = useCallback(async () => {
    const list = await window.videoCap.listRecordings();
    setRecordings(list);
  }, []);

  const handleSavedRecording = useCallback(
    (record: RecordingRecord) => {
      refreshRecordings();
      setSelectedRecordingId(record.id);
      setTab('library');
    },
    [refreshRecordings]
  );

  const recorder = useRecorder(handleSavedRecording);

  const refreshSources = useCallback(async () => {
    setLoadingSources(true);
    try {
      const list = await window.videoCap.getSources();
      setSources(list);
      setSelectedSourceId((prev) => {
        if (prev && list.some((s) => s.id === prev)) return prev;
        const primaryScreen = list.find((s) => s.type === 'screen') || list[0];
        return primaryScreen ? primaryScreen.id : '';
      });
      return list;
    } finally {
      setLoadingSources(false);
    }
  }, []);

  useEffect(() => {
    window.videoCap.getSettings().then(setSettings);
    refreshSources();
    refreshRecordings();
  }, [refreshSources, refreshRecordings]);

  const updateSettings = async (partial: Partial<AppSettings>) => {
    const updated = await window.videoCap.saveSettings(partial);
    setSettings(updated);
  };

  const handleChooseDir = async () => {
    const dir = await window.videoCap.chooseOutputDir();
    if (dir) {
      setSettings((prev) => ({ ...prev, outputDir: dir }));
    }
  };

  const handleSelectMode = async (mode: 'screen' | 'window' | 'region') => {
    setCaptureMode(mode);
    let currentSources = sources;
    if (mode === 'window' || currentSources.length === 0) {
      setLoadingSources(true);
      try {
        currentSources = await window.videoCap.getSources();
        setSources(currentSources);
      } finally {
        setLoadingSources(false);
      }
    }
    if (mode === 'screen') {
      const stillValidScreen = currentSources.some(
        (s) => s.type === 'screen' && s.id === selectedSourceId
      );
      if (!stillValidScreen) {
        const firstScreen = currentSources.find((s) => s.type === 'screen');
        if (firstScreen) setSelectedSourceId(firstScreen.id);
      }
    } else if (mode === 'window') {
      const stillValidWindow = currentSources.some(
        (s) => s.type === 'window' && s.id === selectedSourceId
      );
      if (!stillValidWindow) {
        const firstWin = currentSources.find((s) => s.type === 'window');
        if (firstWin) setSelectedSourceId(firstWin.id);
      }
    }
  };

  const findScreenForRegion = (list: DesktopSourceItem[], region: CropRegion) => {
    return (
      list.find(
        (s) =>
          s.type === 'screen' &&
          region.displayId &&
          String(s.displayId) === String(region.displayId)
      ) || list.find((s) => s.type === 'screen')
    );
  };

  const handlePickRegion = async () => {
    const region = await window.videoCap.openRegionSelector();
    if (region) {
      setCustomRegion(region);
      const list = sources.length > 0 ? sources : (await refreshSources()) || [];
      const matchedScreen = findScreenForRegion(list, region);
      if (matchedScreen) setSelectedSourceId(matchedScreen.id);
    }
  };

  const handleStartRecording = async () => {
    if (captureMode === 'region') {
      let region = customRegion;
      if (!region) {
        region = await window.videoCap.openRegionSelector();
        if (!region) return;
        setCustomRegion(region);
      }
      const list = sources.length > 0 ? sources : (await refreshSources()) || [];
      const matchedScreen = findScreenForRegion(list, region);
      const targetSourceId = matchedScreen ? matchedScreen.id : selectedSourceId;
      if (!targetSourceId) {
        recorder.setError('No se encontró la pantalla para el área seleccionada.');
        return;
      }
      if (matchedScreen) setSelectedSourceId(matchedScreen.id);
      await recorder.start({
        sourceId: targetSourceId,
        sourceName: matchedScreen?.name,
        displayId: region.displayId || matchedScreen?.displayId,
        settings,
        crop: region,
      });
      return;
    }

    const selectedSrc =
      sources.find((s) => s.id === selectedSourceId) ||
      sources.find((s) => s.type === captureMode) ||
      sources[0];

    if (!selectedSrc) {
      recorder.setError('Selecciona una pantalla o ventana antes de grabar.');
      return;
    }

    await recorder.start({
      sourceId: selectedSrc.id,
      sourceName: selectedSrc.name,
      displayId: selectedSrc.displayId,
      settings,
      crop: null,
    });
  };

  return (
    <div className="h-screen w-screen bg-[#0B0E14] text-slate-100 flex flex-col border border-slate-800/90 overflow-hidden select-none">
      {/* Custom Modern Titlebar */}
      <header className="h-12 px-4 flex items-center justify-between border-b border-slate-800/80 bg-[#0F131C]/95 app-drag shrink-0">
        <div className="flex items-center gap-2.5">
          <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-rose-500 to-orange-500 flex items-center justify-center shadow-lg shadow-rose-500/20">
            <Video className="w-4 h-4 text-white" />
          </div>
          <div className="leading-tight">
            <span className="text-sm font-bold tracking-tight text-white">VideoCap</span>
            <span className="ml-2 text-[10px] font-medium px-1.5 py-0.5 rounded-md bg-slate-800 text-slate-400">
              Studio
            </span>
          </div>
        </div>

        {/* Center Navigation Pills */}
        <nav className="flex items-center gap-1 bg-slate-900/90 p-1 rounded-xl border border-slate-800/80 app-no-drag">
          {[
            { id: 'record', label: 'Grabar', icon: Video },
            { id: 'library', label: `Biblioteca (${recordings.length})`, icon: Film },
            { id: 'settings', label: 'Ajustes', icon: Settings },
          ].map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setTab(item.id as Tab)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer ${
                  active
                    ? 'bg-slate-800 text-white shadow-sm'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Window Controls */}
        <div className="flex items-center gap-1 app-no-drag">
          <button
            onClick={() => window.videoCap.minimizeLauncher()}
            className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800/80 transition cursor-pointer app-no-drag"
            title="Minimizar"
          >
            <Minus className="w-4 h-4" />
          </button>
          <button
            onClick={() => window.videoCap.closeLauncher()}
            className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-rose-500/80 transition cursor-pointer app-no-drag"
            title="Cerrar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 p-5 overflow-hidden flex flex-col justify-between">
        {recorder.error && (
          <div className="mb-3 px-3.5 py-2.5 rounded-xl bg-rose-500/15 border border-rose-500/40 flex items-center justify-between text-xs text-rose-200">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
              <span>{recorder.error}</span>
            </div>
            <button
              onClick={() => recorder.setError(null)}
              className="text-rose-300 hover:text-white ml-3 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {tab === 'record' && (
          <div className="flex-1 flex flex-col justify-between gap-4">
            <SourcePicker
              sources={sources}
              selectedSourceId={selectedSourceId}
              captureMode={captureMode}
              customRegion={customRegion}
              loading={loadingSources}
              onSelectMode={handleSelectMode}
              onSelectSource={setSelectedSourceId}
              onPickRegion={handlePickRegion}
              onRefresh={refreshSources}
            />

            <AudioMeter
              captureMic={settings.captureMic}
              captureSystemAudio={settings.captureSystemAudio}
              selectedMicId={settings.selectedMicId}
              onToggleMic={(v) => updateSettings({ captureMic: v })}
              onToggleSystemAudio={(v) => updateSettings({ captureSystemAudio: v })}
              onSelectMic={(id) => updateSettings({ selectedMicId: id })}
            />

            {/* Bottom Action Bar */}
            <div className="pt-3 border-t border-slate-800/80 flex items-center justify-between">
              <div className="flex items-center gap-3">
                {/* Webcam PiP Toggle */}
                <button
                  onClick={() => updateSettings({ showWebcam: !settings.showWebcam })}
                  className={`flex items-center gap-2 px-3.5 py-2.5 rounded-xl text-xs font-medium border transition cursor-pointer ${
                    settings.showWebcam
                      ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                      : 'bg-slate-900/80 border-slate-800 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {settings.showWebcam ? (
                    <Camera className="w-4 h-4" />
                  ) : (
                    <CameraOff className="w-4 h-4" />
                  )}
                  Cámara PiP {settings.showWebcam ? 'Activada' : 'Oculta'}
                </button>

                <div className="text-[11px] text-slate-500 hidden sm:block max-w-[320px] truncate">
                  {(() => {
                    const selectedSrc = sources.find((s) => s.id === selectedSourceId);
                    return selectedSrc ? (
                      <>
                        Grabando:{' '}
                        <span className="text-slate-200 font-medium" title={selectedSrc.name}>
                          {selectedSrc.name}
                        </span>
                        {' · '}
                      </>
                    ) : null;
                  })()}
                  <span className="text-slate-300 font-medium">{settings.quality}</span> ·{' '}
                  <span className="font-mono text-slate-300">Ctrl+Shift+R</span>
                </div>
              </div>

              {/* Primary Record / Stop Button */}
              {recorder.isProcessing ? (
                <button
                  disabled
                  className="flex items-center gap-2.5 px-6 py-3 rounded-xl bg-slate-800 text-slate-200 text-sm font-semibold"
                >
                  <Loader2 className="w-4 h-4 animate-spin text-rose-400" />
                  Exportando MP4...
                </button>
              ) : recorder.isRecording ? (
                <button
                  onClick={recorder.stop}
                  className="flex items-center gap-2.5 px-6 py-3 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-sm font-semibold shadow-lg shadow-rose-600/30 transition cursor-pointer"
                >
                  <Square className="w-4 h-4 fill-white" />
                  Detener Grabación
                </button>
              ) : (
                <button
                  onClick={handleStartRecording}
                  className="flex items-center gap-2.5 px-7 py-3 rounded-xl bg-gradient-to-r from-rose-500 to-red-500 hover:from-rose-400 hover:to-red-400 text-white text-sm font-semibold shadow-lg shadow-rose-500/30 transition-all active:scale-[0.98] cursor-pointer"
                >
                  <Circle className="w-4 h-4 fill-white" />
                  Iniciar Grabación
                </button>
              )}
            </div>
          </div>
        )}

        {tab === 'library' && (
          <LibraryView
            recordings={recordings}
            selectedId={selectedRecordingId}
            onSelect={setSelectedRecordingId}
            onRefresh={refreshRecordings}
          />
        )}

        {tab === 'settings' && (
          <SettingsView
            settings={settings}
            onUpdate={updateSettings}
            onChooseDir={handleChooseDir}
          />
        )}
      </main>
    </div>
  );
};
