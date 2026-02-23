
import React, { useState, useRef, useEffect, useCallback } from 'react';
import { GoogleGenAI, Modality, LiveServerMessage } from '@google/genai';
import { Mic, MicOff, Volume2, History, Languages as LangIcon, Settings2, Loader2, X } from 'lucide-react';
import Header from './components/Header';
import LanguageCard from './components/LanguageCard';
import Visualizer from './components/Visualizer';
import { LANGUAGES, DEFAULT_LANGUAGE } from './constants';
import { Language, Message, AppStatus } from './types';
import { encode, decode, decodeAudioData } from './services/audioUtils';

// Global singletons for audio to prevent re-creation
let inputAudioContext: AudioContext | null = null;
let outputAudioContext: AudioContext | null = null;
let inputNode: GainNode | null = null;
let outputNode: GainNode | null = null;
let nextStartTime = 0;
const activeSources = new Set<AudioBufferSourceNode>();

const App: React.FC = () => {
  const [selectedLang, setSelectedLang] = useState<Language>(DEFAULT_LANGUAGE);
  const [status, setStatus] = useState<AppStatus>(AppStatus.IDLE);
  const [messages, setMessages] = useState<Message[]>([]);
  const [showHistory, setShowHistory] = useState(false);
  const [isBotSpeaking, setIsBotSpeaking] = useState(false);
  
  const currentTranscriptionRef = useRef({ input: '', output: '' });
  const sessionRef = useRef<any>(null);
  const scriptProcessorRef = useRef<ScriptProcessorNode | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);

  const stopConversation = useCallback(async () => {
    if (sessionRef.current) {
      sessionRef.current.close();
      sessionRef.current = null;
    }
    if (scriptProcessorRef.current) {
      scriptProcessorRef.current.disconnect();
      scriptProcessorRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach(track => track.stop());
      mediaStreamRef.current = null;
    }
    
    activeSources.forEach(source => source.stop());
    activeSources.clear();
    nextStartTime = 0;
    
    setStatus(AppStatus.IDLE);
    setIsBotSpeaking(false);
  }, []);

  const startConversation = async () => {
    try {
      setStatus(AppStatus.CONNECTING);
      
      const ai = new GoogleGenAI({ apiKey: process.env.API_KEY || '' });
      
      // Setup Audio Contexts
      if (!inputAudioContext) {
        inputAudioContext = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 16000 });
        inputNode = inputAudioContext.createGain();
      }
      if (!outputAudioContext) {
        outputAudioContext = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 24000 });
        outputNode = outputAudioContext.createGain();
        outputNode.connect(outputAudioContext.destination);
      }

      // Resume context if suspended (browser policy)
      if (inputAudioContext.state === 'suspended') await inputAudioContext.resume();
      if (outputAudioContext.state === 'suspended') await outputAudioContext.resume();

      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;

      const sessionPromise = ai.live.connect({
        model: 'gemini-2.5-flash-native-audio-preview-12-2025',
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Kore' } },
          },
          systemInstruction: selectedLang.instruction,
          inputAudioTranscription: {},
          outputAudioTranscription: {},
        },
        callbacks: {
          onopen: () => {
            setStatus(AppStatus.ACTIVE);
            
            // Microphone streaming
            const source = inputAudioContext!.createMediaStreamSource(stream);
            const scriptProcessor = inputAudioContext!.createScriptProcessor(4096, 1, 1);
            scriptProcessorRef.current = scriptProcessor;

            scriptProcessor.onaudioprocess = (e) => {
              if (status === AppStatus.ACTIVE || true) { // Direct send logic
                const inputData = e.inputBuffer.getChannelData(0);
                const l = inputData.length;
                const int16 = new Int16Array(l);
                for (let i = 0; i < l; i++) {
                  int16[i] = inputData[i] * 32768;
                }
                const pcmBlob = {
                  data: encode(new Uint8Array(int16.buffer)),
                  mimeType: 'audio/pcm;rate=16000',
                };
                
                sessionPromise.then(session => {
                  if (session) session.sendRealtimeInput({ media: pcmBlob });
                });
              }
            };
            source.connect(scriptProcessor);
            scriptProcessor.connect(inputAudioContext!.destination);
          },
          onmessage: async (message: LiveServerMessage) => {
            // Audio Output
            const base64Audio = message.serverContent?.modelTurn?.parts[0]?.inlineData?.data;
            if (base64Audio) {
              setIsBotSpeaking(true);
              nextStartTime = Math.max(nextStartTime, outputAudioContext!.currentTime);
              const audioBuffer = await decodeAudioData(
                decode(base64Audio),
                outputAudioContext!,
                24000,
                1
              );
              const source = outputAudioContext!.createBufferSource();
              source.buffer = audioBuffer;
              source.connect(outputNode!);
              source.addEventListener('ended', () => {
                activeSources.delete(source);
                if (activeSources.size === 0) setIsBotSpeaking(false);
              });
              source.start(nextStartTime);
              nextStartTime += audioBuffer.duration;
              activeSources.add(source);
            }

            // Interrupt Handling
            if (message.serverContent?.interrupted) {
              activeSources.forEach(s => s.stop());
              activeSources.clear();
              nextStartTime = 0;
              setIsBotSpeaking(false);
            }

            // Transcriptions
            if (message.serverContent?.inputTranscription) {
              currentTranscriptionRef.current.input += message.serverContent.inputTranscription.text;
            }
            if (message.serverContent?.outputTranscription) {
              currentTranscriptionRef.current.output += message.serverContent.outputTranscription.text;
            }

            if (message.serverContent?.turnComplete) {
              const { input, output } = currentTranscriptionRef.current;
              if (input || output) {
                setMessages(prev => [
                  ...prev,
                  ...(input ? [{ id: Math.random().toString(), role: 'user' as const, text: input, timestamp: Date.now() }] : []),
                  ...(output ? [{ id: Math.random().toString(), role: 'model' as const, text: output, timestamp: Date.now() }] : [])
                ]);
              }
              currentTranscriptionRef.current = { input: '', output: '' };
            }
          },
          onerror: (e) => {
            console.error('Gemini Live Error:', e);
            setStatus(AppStatus.ERROR);
            stopConversation();
          },
          onclose: () => {
            setStatus(AppStatus.IDLE);
            stopConversation();
          }
        }
      });

      sessionRef.current = await sessionPromise;
    } catch (err) {
      console.error('Failed to start session:', err);
      setStatus(AppStatus.ERROR);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Header />
      
      <main className="flex-1 max-w-5xl mx-auto w-full px-4 sm:px-6 py-8 flex flex-col md:flex-row gap-8">
        {/* Left Section: Controls and Status */}
        <div className="flex-1 flex flex-col gap-6">
          <section className="bg-white p-6 rounded-2xl shadow-sm border border-slate-200">
            <h2 className="text-lg font-bold text-slate-800 mb-4 flex items-center gap-2">
              <Settings2 className="w-5 h-5 text-indigo-500" />
              Configure Lesson
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {LANGUAGES.map(lang => (
                <LanguageCard
                  key={lang.code}
                  language={lang}
                  isSelected={selectedLang.code === lang.code}
                  onSelect={setSelectedLang}
                  disabled={status !== AppStatus.IDLE}
                />
              ))}
            </div>
          </section>

          <section className="bg-white p-8 rounded-2xl shadow-sm border border-slate-200 flex-1 flex flex-col items-center justify-center text-center relative overflow-hidden">
            <div className="absolute top-4 right-4">
              <span className={`flex h-3 w-3 rounded-full ${
                status === AppStatus.ACTIVE ? 'bg-green-500 animate-pulse' : 
                status === AppStatus.CONNECTING ? 'bg-amber-500 animate-pulse' : 'bg-slate-300'
              }`}></span>
            </div>

            <div className="mb-8">
              <div className={`w-32 h-32 rounded-full flex items-center justify-center mb-4 mx-auto transition-all ${
                status === AppStatus.ACTIVE ? 'bg-indigo-600 scale-110 shadow-xl shadow-indigo-200' : 'bg-slate-100'
              }`}>
                {status === AppStatus.ACTIVE ? (
                  <Mic className="w-12 h-12 text-white" />
                ) : (
                  <MicOff className="w-12 h-12 text-slate-400" />
                )}
              </div>
              <h3 className="text-2xl font-bold text-slate-900">
                {status === AppStatus.IDLE && `Ready to practice ${selectedLang.name}?`}
                {status === AppStatus.CONNECTING && 'Connecting to Tutor...'}
                {status === AppStatus.ACTIVE && `Practicing ${selectedLang.name}`}
                {status === AppStatus.ERROR && 'Connection Failed'}
              </h3>
              <p className="text-slate-500 mt-2 max-w-xs mx-auto">
                {status === AppStatus.IDLE && "Click the button below to start your real-time conversation session."}
                {status === AppStatus.ACTIVE && "Speak naturally. Your tutor is listening and will respond instantly."}
              </p>
            </div>

            <Visualizer isActive={status === AppStatus.ACTIVE} isSpeaking={isBotSpeaking} />

            <div className="mt-8 w-full flex flex-col items-center gap-4">
              {status === AppStatus.IDLE || status === AppStatus.ERROR ? (
                <button
                  onClick={startConversation}
                  className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold py-4 px-10 rounded-full transition-all flex items-center gap-2 shadow-lg shadow-indigo-100"
                >
                  Start Practice Session
                </button>
              ) : status === AppStatus.CONNECTING ? (
                <button
                  disabled
                  className="bg-slate-100 text-slate-400 font-bold py-4 px-10 rounded-full flex items-center gap-2 cursor-wait"
                >
                  <Loader2 className="w-5 h-5 animate-spin" />
                  Initialising...
                </button>
              ) : (
                <button
                  onClick={stopConversation}
                  className="bg-red-50 hover:bg-red-100 text-red-600 font-bold py-4 px-10 rounded-full transition-all flex items-center gap-2"
                >
                  End Session
                </button>
              )}
            </div>
          </section>
        </div>

        {/* Right Section: Transcription History */}
        <div className="w-full md:w-80 lg:w-96 flex flex-col gap-6">
          <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-200 flex flex-col h-[500px] md:h-full max-h-[800px]">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-slate-800 flex items-center gap-2">
                <History className="w-5 h-5 text-indigo-500" />
                Transcript
              </h2>
              <button 
                onClick={() => setMessages([])}
                className="text-xs text-slate-400 hover:text-red-500 transition-colors"
              >
                Clear History
              </button>
            </div>
            
            <div className="flex-1 overflow-y-auto pr-2 space-y-4 scroll-smooth">
              {messages.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-slate-400 text-sm italic">
                  <p>Your conversation history will appear here.</p>
                </div>
              ) : (
                messages.map((msg) => (
                  <div key={msg.id} className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}>
                    <span className="text-[10px] text-slate-400 mb-1 uppercase tracking-wider font-semibold">
                      {msg.role === 'user' ? 'You' : `${selectedLang.name} Tutor`}
                    </span>
                    <div className={`p-3 rounded-2xl text-sm max-w-[85%] ${
                      msg.role === 'user' 
                        ? 'bg-indigo-600 text-white rounded-tr-none' 
                        : 'bg-slate-100 text-slate-800 rounded-tl-none'
                    }`}>
                      {msg.text}
                    </div>
                  </div>
                ))
              )}
            </div>
            
            <div className="mt-4 pt-4 border-t border-slate-100">
               <p className="text-[10px] text-slate-400 text-center">
                 Powered by Gemini Native Audio (Live API)
               </p>
            </div>
          </div>
        </div>
      </main>

      <footer className="py-4 bg-slate-50 border-t border-slate-200">
        <div className="max-w-5xl mx-auto px-4 text-center">
          <p className="text-xs text-slate-400">
            &copy; 2024 LingoLive AI - Immersive Language Learning Experiment
          </p>
        </div>
      </footer>
    </div>
  );
};

export default App;
