import React, { useState, useEffect, useRef, useCallback } from "react";
import { Play, Square, Volume2, VolumeX, RefreshCw, Music, Check, X, Zap } from "lucide-react";
import { supabase } from "./supabase";

type Difficulty = "easy" | "intermediate" | "hard" | "insane";
type GamePhase = "setup" | "playing" | "won" | "lost";

interface DifficultyConfig {
  label: string;
  seconds: number;
}

interface LeaderboardEntry {
  id: string;
  name: string;
  timeTaken: number;
  difficulty: Difficulty;
  bpm: number;
}

interface AchievementDef {
  id: string;
  title: string;
  description: string;
}

interface AchievementProgress {
  unlocked: string[];
  streak: number;
  wonStyles: string[];
  wonChallengeStyles?: string[];
  hardWins?: number;
}

interface BeatPattern {
  bpm: number;
  styleName: string;
  kickSteps: number[];
  snareSteps: number[];
  hatSteps: number[];
  bassNotes: number[];
  leadNotes: number[];
  bassWave: OscillatorType;
  leadWave: OscillatorType;
  cutoffBase: number;
}

const DIFFICULTIES: Record<Difficulty, DifficultyConfig> = {
  easy: { label: "Easy (60s)", seconds: 60 },
  intermediate: { label: "Intermediate (30s)", seconds: 30 },
  hard: { label: "Hard (10s)", seconds: 10 },
  insane: { label: "Insane (5s)", seconds: 5 },
};

const ACHIEVEMENTS_STORAGE_KEY = "bpm_blitz_achievements_v1";

const ACHIEVEMENTS: AchievementDef[] = [
  { id: "first_win", title: "First Lock-In", description: "Guess your first BPM correctly" },
  { id: "exact_hard", title: "Cybernetic Ear", description: "Nail exact 0-offset BPM on Hard (10s)" },
  { id: "blitz_2_5s", title: "Sub-2.5 Blitz", description: "Win a round in under 2.50s" },
  { id: "streak_5", title: "Untouchable", description: "Win 5 rounds in a row without missing" },
  { id: "dnb_hard", title: "Breakbeat Overdrive", description: "Win Drum & Bass on Hard (10s)" },
  { id: "all_5_styles", title: "Grid Master", description: "Win all 5 styles on Med or Hard" },
];

const SCALES = [
  [0, 3, 5, 7, 10], // minor pentatonic
  [0, 2, 3, 7, 8],  // harmonic/aeolian flavor
  [0, 3, 5, 6, 7, 10],
];

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function generateRandomBeat(): BeatPattern {
  const styles = [
    {
      name: "House Groove",
      minBpm: 118,
      maxBpm: 130,
      kick: [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0],
      snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0],
      hat: [0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 1],
    },
    {
      name: "Peak Techno",
      minBpm: 130,
      maxBpm: 144,
      kick: [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0],
      snare: [0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0],
      hat: [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
    },
    {
      name: "Uplifting Trance",
      minBpm: 134,
      maxBpm: 146,
      kick: [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0],
      snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0],
      hat: [0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0],
    },
    {
      name: "Breakbeat Electro",
      minBpm: 124,
      maxBpm: 138,
      kick: [1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0, 0],
      snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1],
      hat: [1, 0, 1, 0, 1, 0, 1, 1, 1, 0, 1, 0, 1, 0, 1, 0],
    },
    {
      name: "Drum & Bass",
      minBpm: 164,
      maxBpm: 178,
      kick: [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0],
      snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0],
      hat: [1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 1, 1, 0, 1, 0],
    },
  ];

  const chosen = styles[Math.floor(Math.random() * styles.length)];
  const bpm = Math.floor(Math.random() * (chosen.maxBpm - chosen.minBpm + 1)) + chosen.minBpm;
  const rootMidi = 36 + Math.floor(Math.random() * 12); // C2 - B2
  const scale = SCALES[Math.floor(Math.random() * SCALES.length)];

  const bassNotes: number[] = [];
  const leadNotes: number[] = [];
  for (let i = 0; i < 16; i++) {
    const bassTrigger = i % 2 === 0 || Math.random() > 0.65;
    if (bassTrigger) {
      const interval = scale[Math.floor(Math.random() * scale.length)];
      bassNotes.push(midiToFreq(rootMidi + (i % 4 === 0 ? 0 : interval)));
    } else {
      bassNotes.push(0);
    }

    const leadTrigger = Math.random() > 0.45;
    if (leadTrigger) {
      const interval = scale[Math.floor(Math.random() * scale.length)];
      leadNotes.push(midiToFreq(rootMidi + 24 + interval));
    } else {
      leadNotes.push(0);
    }
  }

  const waves: OscillatorType[] = ["sawtooth", "square"];
  return {
    bpm,
    styleName: chosen.name,
    kickSteps: chosen.kick,
    snareSteps: chosen.snare,
    hatSteps: chosen.hat,
    bassNotes,
    leadNotes,
    bassWave: waves[Math.floor(Math.random() * waves.length)],
    leadWave: waves[Math.floor(Math.random() * waves.length)],
    cutoffBase: 600 + Math.floor(Math.random() * 1100),
  };
}

export default function Component() {
  const [displayName, setDisplayName] = useState("");
  const [difficulty, setDifficulty] = useState<Difficulty>("easy");
  const [phase, setPhase] = useState<GamePhase>("setup");
  const [nameError, setNameError] = useState("");

  const [currentBeat, setCurrentBeat] = useState<BeatPattern | null>(null);
  const [timeLeft, setTimeLeft] = useState<number>(60);
  const [guessInput, setGuessInput] = useState("");
  const [timeTaken, setTimeTaken] = useState<number | null>(null);
  const [lastGuess, setLastGuess] = useState<number | null>(null);
  const [isMuted, setIsMuted] = useState(false);
  const [newlyUnlocked, setNewlyUnlocked] = useState<AchievementDef[]>([]);

  const [achievementProgress, setAchievementProgress] = useState<AchievementProgress>(() => {
    try {
      const saved = localStorage.getItem(ACHIEVEMENTS_STORAGE_KEY);
      if (saved) {
        return JSON.parse(saved) as AchievementProgress;
      }
    } catch {
      // ignore storage errors
    }
    return { unlocked: [], streak: 0, wonStyles: [] };
  });

  const hardWins = achievementProgress.hardWins ?? 0;
  const insaneUnlocked = hardWins >= 5;
  const visibleDifficulties = (Object.keys(DIFFICULTIES) as Difficulty[]).filter(
    (key) => key !== "insane" || insaneUnlocked
  );
  const totalSeconds = DIFFICULTIES[difficulty].seconds;

  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [leaderboardTab, setLeaderboardTab] = useState<Difficulty>("easy");

  useEffect(() => {
    const loadScores = async () => {
      const { data, error } = await supabase
        .from("leaderboard")
        .select("id, name, time_taken, difficulty, bpm")
        .eq("difficulty", leaderboardTab)
        .order("time_taken", { ascending: true })
        .limit(25);
       if (error) {
        console.error("Load leaderboard failed:", error.message, error);
        return;
      }
      if (data) {
        setLeaderboard(
          data.map((row) => ({
            id: row.id,
            name: row.name,
            timeTaken: row.time_taken,
            difficulty: row.difficulty as Difficulty,
            bpm: row.bpm,
          }))
        );
      }
    };
    loadScores();
  }, [leaderboardTab]);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const masterGainRef = useRef<GainNode | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const noiseBufferRef = useRef<AudioBuffer | null>(null);
  const schedulerRafRef = useRef<number | null>(null);
  const visualRafRef = useRef<number | null>(null);
  const timerIntervalRef = useRef<number | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const nextNoteTimeRef = useRef<number>(0);
  const currentStepRef = useRef<number>(0);
  const roundStartPerfRef = useRef<number>(0);
  const activeBeatRef = useRef<BeatPattern | null>(null);
  const isPlayingAudioRef = useRef<boolean>(false);

  const saveScoreToDb = useCallback(async (entry: Omit<LeaderboardEntry, "id">) => {
    const { data, error } = await supabase
      .from("leaderboard")
      .insert({
        name: entry.name,
        time_taken: entry.timeTaken,
        difficulty: entry.difficulty,
        bpm: entry.bpm,
      })
      .select()
      .single();
    if (error) {
      console.error("Save score failed:", error.message, error);
      return;
    }

    if (data) {
      const saved: LeaderboardEntry = {
        id: data.id,
        name: data.name,
        timeTaken: data.time_taken,
        difficulty: data.difficulty as Difficulty,
        bpm: data.bpm,
      };
      setLeaderboardTab(saved.difficulty);
      setLeaderboard((prev) =>
        [...prev.filter((e) => e.difficulty === saved.difficulty), saved]
          .sort((a, b) => a.timeTaken - b.timeTaken)
          .slice(0, 25)
      );
    }
  }, []);

  const saveAchievements = useCallback((next: AchievementProgress) => {
    setAchievementProgress(next);
    try {
      localStorage.setItem(ACHIEVEMENTS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage errors
    }
  }, []);

  const ensureAudioEngine = useCallback(() => {
    if (!audioCtxRef.current) {
      const ctx = new AudioContext();
      const masterGain = ctx.createGain();
      masterGain.gain.value = isMuted ? 0 : 0.75;

      const analyser = ctx.createAnalyser();
      analyser.fftSize = 128;

      masterGain.connect(analyser);
      analyser.connect(ctx.destination);

      const sampleRate = ctx.sampleRate;
      const noiseBuf = ctx.createBuffer(1, sampleRate * 0.5, sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < data.length; i++) {
        data[i] = Math.random() * 2 - 1;
      }

      audioCtxRef.current = ctx;
      masterGainRef.current = masterGain;
      analyserRef.current = analyser;
      noiseBufferRef.current = noiseBuf;
    }

    if (audioCtxRef.current.state === "suspended") {
      audioCtxRef.current.resume().catch(() => {});
    }
  }, [isMuted]);

  useEffect(() => {
    if (masterGainRef.current && audioCtxRef.current) {
      masterGainRef.current.gain.setTargetAtTime(
        isMuted ? 0 : 0.75,
        audioCtxRef.current.currentTime,
        0.02
      );
    }
  }, [isMuted]);

  const triggerKick = (ctx: AudioContext, dest: AudioNode, time: number) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(145, time);
    osc.frequency.exponentialRampToValueAtTime(42, time + 0.09);

    gain.gain.setValueAtTime(0.95, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.24);

    osc.connect(gain);
    gain.connect(dest);
    osc.start(time);
    osc.stop(time + 0.25);
  };

  const triggerSnare = (ctx: AudioContext, dest: AudioNode, noiseBuf: AudioBuffer, time: number) => {
    const noise = ctx.createBufferSource();
    noise.buffer = noiseBuf;

    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(1800, time);
    filter.Q.setValueAtTime(0.8, time);

    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(0.45, time);
    noiseGain.gain.exponentialRampToValueAtTime(0.001, time + 0.16);

    noise.connect(filter);
    filter.connect(noiseGain);
    noiseGain.connect(dest);
    noise.start(time);
    noise.stop(time + 0.17);

    const osc = ctx.createOscillator();
    const oscGain = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(190, time);
    osc.frequency.exponentialRampToValueAtTime(85, time + 0.08);
    oscGain.gain.setValueAtTime(0.35, time);
    oscGain.gain.exponentialRampToValueAtTime(0.001, time + 0.1);
    osc.connect(oscGain);
    oscGain.connect(dest);
    osc.start(time);
    osc.stop(time + 0.11);
  };

  const triggerHat = (ctx: AudioContext, dest: AudioNode, noiseBuf: AudioBuffer, time: number, open: boolean) => {
    const noise = ctx.createBufferSource();
    noise.buffer = noiseBuf;

    const filter = ctx.createBiquadFilter();
    filter.type = "highpass";
    filter.frequency.setValueAtTime(7200, time);

    const gain = ctx.createGain();
    const dur = open ? 0.13 : 0.045;
    gain.gain.setValueAtTime(open ? 0.2 : 0.15, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + dur);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(dest);
    noise.start(time);
    noise.stop(time + dur + 0.01);
  };

  const triggerSynth = (
    ctx: AudioContext,
    dest: AudioNode,
    freq: number,
    time: number,
    stepDur: number,
    wave: OscillatorType,
    cutoff: number,
    vol: number
  ) => {
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = wave;
    osc.frequency.setValueAtTime(freq, time);

    filter.type = "lowpass";
    filter.frequency.setValueAtTime(cutoff * 2.1, time);
    filter.frequency.exponentialRampToValueAtTime(Math.max(180, cutoff * 0.45), time + stepDur * 0.9);
    filter.Q.setValueAtTime(3.2, time);

    gain.gain.setValueAtTime(0.001, time);
    gain.gain.linearRampToValueAtTime(vol, time + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, time + stepDur * 0.95);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(dest);
    osc.start(time);
    osc.stop(time + stepDur);
  };

  const stopAudioLoop = useCallback(() => {
    isPlayingAudioRef.current = false;
    if (schedulerRafRef.current !== null) {
      cancelAnimationFrame(schedulerRafRef.current);
      schedulerRafRef.current = null;
    }
    if (timerIntervalRef.current !== null) {
      clearInterval(timerIntervalRef.current);
      timerIntervalRef.current = null;
    }
  }, []);

  const startAudioLoop = useCallback((beat: BeatPattern) => {
    ensureAudioEngine();
    const ctx = audioCtxRef.current;
    const master = masterGainRef.current;
    const noiseBuf = noiseBufferRef.current;
    if (!ctx || !master || !noiseBuf) return;

    activeBeatRef.current = beat;
    currentStepRef.current = 0;
    nextNoteTimeRef.current = ctx.currentTime + 0.05;
    isPlayingAudioRef.current = true;

    const scheduleStep = (step: number, time: number) => {
      const b = activeBeatRef.current;
      if (!b) return;
      const stepDuration = 60 / b.bpm / 4; // 16th note

      if (b.kickSteps[step]) {
        triggerKick(ctx, master, time);
      }
      if (b.snareSteps[step]) {
        triggerSnare(ctx, master, noiseBuf, time);
      }
      if (b.hatSteps[step]) {
        triggerHat(ctx, master, noiseBuf, time, step % 4 === 2);
      }
      const bassFreq = b.bassNotes[step];
      if (bassFreq > 0) {
        triggerSynth(ctx, master, bassFreq, time, stepDuration, b.bassWave, b.cutoffBase, 0.24);
      }
      const leadFreq = b.leadNotes[step];
      if (leadFreq > 0) {
        triggerSynth(ctx, master, leadFreq, time, stepDuration, b.leadWave, b.cutoffBase * 1.8, 0.11);
      }
    };

    const tick = () => {
      if (!isPlayingAudioRef.current || !audioCtxRef.current || !activeBeatRef.current) return;
      const stepDur = 60 / activeBeatRef.current.bpm / 4;
      while (nextNoteTimeRef.current < audioCtxRef.current.currentTime + 0.12) {
        scheduleStep(currentStepRef.current, nextNoteTimeRef.current);
        nextNoteTimeRef.current += stepDur;
        currentStepRef.current = (currentStepRef.current + 1) % 16;
      }
      schedulerRafRef.current = requestAnimationFrame(tick);
    };

    schedulerRafRef.current = requestAnimationFrame(tick);
  }, [ensureAudioEngine]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx2d = canvas.getContext("2d");
    if (!ctx2d) return;

    const draw = () => {
      const dpr = window.devicePixelRatio || 1;
      const rect = canvas.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        const targetW = Math.floor(rect.width * dpr);
        const targetH = Math.floor(rect.height * dpr);
        if (canvas.width !== targetW || canvas.height !== targetH) {
          canvas.width = targetW;
          canvas.height = targetH;
        }
        ctx2d.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx2d.clearRect(0, 0, rect.width, rect.height);

        const analyser = analyserRef.current;
        const barCount = 32;
        const gap = 4;
        const barWidth = (rect.width - gap * (barCount - 1)) / barCount;

        if (analyser && isPlayingAudioRef.current) {
          const data = new Uint8Array(analyser.frequencyBinCount);
          analyser.getByteFrequencyData(data);
          for (let i = 0; i < barCount; i++) {
            const val = data[i % data.length] / 255;
            const barH = Math.max(4, val * (rect.height - 8));
            const x = i * (barWidth + gap);
            const y = rect.height - barH;
            ctx2d.fillStyle = i < 8 ? "#00f0ff" : i < 18 ? "#ff007f" : "#a855f7";
            ctx2d.shadowColor = i < 8 ? "#00f0ff" : "#ff007f";
            ctx2d.shadowBlur = 8;
            ctx2d.beginPath();
            ctx2d.roundRect(x, y, barWidth, barH, 2);
            ctx2d.fill();
            ctx2d.shadowBlur = 0;
          }
        } else {
          for (let i = 0; i < barCount; i++) {
            const x = i * (barWidth + gap);
            ctx2d.fillStyle = "rgba(255, 0, 127, 0.2)";
            ctx2d.beginPath();
            ctx2d.roundRect(x, rect.height - 4, barWidth, 4, 2);
            ctx2d.fill();
          }
        }
      }
      visualRafRef.current = requestAnimationFrame(draw);
    };

    visualRafRef.current = requestAnimationFrame(draw);
    return () => {
      if (visualRafRef.current !== null) {
        cancelAnimationFrame(visualRafRef.current);
      }
    };
  }, [phase]);

  useEffect(() => {
    return () => {
      stopAudioLoop();
      if (audioCtxRef.current) {
        audioCtxRef.current.close().catch(() => {});
      }
    };
  }, [stopAudioLoop]);

  const finishAsLost = useCallback(() => {
    stopAudioLoop();
    setPhase("lost");
    setNewlyUnlocked([]);
    setAchievementProgress((prev) => {
      const next = { ...prev, streak: 0 };
      try {
        localStorage.setItem(ACHIEVEMENTS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, [stopAudioLoop]);

  const handleStartRound = () => {
    const trimmed = displayName.trim();
    if (!trimmed) {
      setNameError("Please enter a display name before starting.");
      return;
    }
    setNameError("");
    stopAudioLoop();

    const beat = generateRandomBeat();
    const limit = DIFFICULTIES[difficulty].seconds;

    setCurrentBeat(beat);
    setTimeLeft(limit);
    setGuessInput("");
    setTimeTaken(null);
    setLastGuess(null);
    setNewlyUnlocked([]);
    setPhase("playing");

    roundStartPerfRef.current = performance.now();
    startAudioLoop(beat);

    timerIntervalRef.current = window.setInterval(() => {
      const elapsed = (performance.now() - roundStartPerfRef.current) / 1000;
      const remaining = Math.max(0, limit - elapsed);
      setTimeLeft(remaining);
      if (remaining <= 0) {
        finishAsLost();
      }
    }, 50);
  };

  const handleStopRound = () => {
    stopAudioLoop();
    setPhase("setup");
  };

  const handleSubmitGuess = (e: React.FormEvent) => {
    e.preventDefault();
    if (phase !== "playing" || !currentBeat) return;

    const parsed = parseInt(guessInput.trim(), 10);
    if (isNaN(parsed) || parsed <= 0) return;

    const elapsed = Number(((performance.now() - roundStartPerfRef.current) / 1000).toFixed(2));
    setLastGuess(parsed);
    stopAudioLoop();

    

    if (Math.abs(parsed - currentBeat.bpm) <= 2) {
      setTimeTaken(elapsed);
      setPhase("won");
      void saveScoreToDb({
        name: displayName.trim(),
        timeTaken: elapsed,
        difficulty,
        bpm: currentBeat.bpm,
      });

      const nextStreak = achievementProgress.streak + 1;
      const nextHardWins = difficulty === "hard" ? hardWins + 1 : hardWins;
      const nextWonStyles = achievementProgress.wonStyles.includes(currentBeat.styleName)
        ? achievementProgress.wonStyles
        : [...achievementProgress.wonStyles, currentBeat.styleName];

      const existingChallengeStyles = achievementProgress.wonChallengeStyles ?? [];
      const qualifiesChallengeStyle = difficulty === "intermediate" || difficulty === "hard";
      const nextChallengeStyles =
        qualifiesChallengeStyle && !existingChallengeStyles.includes(currentBeat.styleName)
          ? [...existingChallengeStyles, currentBeat.styleName]
          : existingChallengeStyles;

      const earnedNow: AchievementDef[] = [];
      const unlockedSet = new Set(achievementProgress.unlocked);
      const tryUnlock = (id: string, condition: boolean) => {
        if (condition && !unlockedSet.has(id)) {
          unlockedSet.add(id);
          const def = ACHIEVEMENTS.find((a) => a.id === id);
          if (def) earnedNow.push(def);
        }
      };

      tryUnlock("first_win", true);
      tryUnlock("exact_hard", parsed === currentBeat.bpm && difficulty === "hard");
      tryUnlock("blitz_2_5s", elapsed < 2.5);
      tryUnlock("streak_5", nextStreak >= 5);
      tryUnlock("dnb_hard", currentBeat.styleName === "Drum & Bass" && difficulty === "hard");
      tryUnlock("all_5_styles", nextChallengeStyles.length >= 5);

      setNewlyUnlocked(earnedNow);
      saveAchievements({
        unlocked: Array.from(unlockedSet),
        streak: nextStreak,
        wonStyles: nextWonStyles,
        wonChallengeStyles: nextChallengeStyles,
        hardWins: nextHardWins,
      });
    } else {
      setPhase("lost");
      setNewlyUnlocked([]);
      saveAchievements({ ...achievementProgress, streak: 0 });
    }
  };

  
  const progressPct = Math.max(0, Math.min(100, (timeLeft / totalSeconds) * 100));

  const titleFontStyle: React.CSSProperties = {
    fontFamily: "'Orbitron', 'Eurostile', 'Bank Gothic', system-ui, sans-serif",
  };
  const bodyFontStyle: React.CSSProperties = {
    fontFamily: "'Rajdhani', 'Space Grotesk', 'Segoe UI', system-ui, sans-serif",
  };

  return (
    <div
      style={{
        ...bodyFontStyle,
        backgroundColor: "#05030d",
        backgroundImage:
          "radial-gradient(circle at 18% 15%, rgba(255, 0, 127, 0.14), transparent 38%), radial-gradient(circle at 82% 85%, rgba(0, 240, 255, 0.14), transparent 40%), linear-gradient(rgba(0, 240, 255, 0.04) 1px, transparent 1px), linear-gradient(90deg, rgba(255, 0, 127, 0.04) 1px, transparent 1px)",
        backgroundSize: "100% 100%, 100% 100%, 28px 28px, 28px 28px",
      }}
      className="relative min-h-screen w-full flex flex-col items-center justify-center text-slate-100 p-4 sm:p-6 font-bold tracking-wide overflow-x-hidden"
    >
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Orbitron:wght@700;900&family=Rajdhani:wght@600;700&display=swap');
        @keyframes cyber-glitch {
          0%, 86%, 100% { transform: translate(0); text-shadow: -2px 0 #ff007f, 2px 0 #00f0ff; }
          88% { transform: translate(-2px, 1px) skewX(-3deg); text-shadow: 3px 0 #ff007f, -3px 0 #00f0ff; }
          90% { transform: translate(2px, -1px) skewX(2deg); text-shadow: -3px 0 #00f0ff, 3px 0 #ff007f; }
          92% { transform: translate(-1px, 0); text-shadow: 2px 0 #ff007f, -2px 0 #00f0ff; }
          94% { transform: translate(0); text-shadow: -2px 0 #ff007f, 2px 0 #00f0ff; }
        }
        @keyframes scan-flicker {
          0%, 96%, 100% { opacity: 0.32; }
          97% { opacity: 0.48; }
          98% { opacity: 0.25; }
        }
        .cyber-glitch-text {
          animation: cyber-glitch 4.5s infinite;
        }
        .cyber-scanlines {
          background-image: repeating-linear-gradient(
            0deg,
            rgba(0, 0, 0, 0.35) 0px,
            rgba(0, 0, 0, 0.35) 1px,
            transparent 1px,
            transparent 3px
          );
          animation: scan-flicker 5s infinite;
        }
        .cyber-panel-texture {
          background-image:
            linear-gradient(135deg, rgba(0, 240, 255, 0.04) 25%, transparent 25%),
            linear-gradient(225deg, rgba(255, 0, 127, 0.04) 25%, transparent 25%),
            repeating-linear-gradient(0deg, rgba(255, 255, 255, 0.015) 0px, rgba(255, 255, 255, 0.015) 1px, transparent 1px, transparent 4px);
          background-size: 24px 24px, 24px 24px, 100% 4px;
        }
        @keyframes rank-1-pulse {
          0%, 100% { transform: scale(1); box-shadow: 0 0 10px #fbbf24, 0 0 20px rgba(251, 191, 36, 0.45); }
          50% { transform: scale(1.1); box-shadow: 0 0 16px #fde047, 0 0 28px rgba(251, 191, 36, 0.8); }
        }
        @keyframes rank-2-pulse {
          0%, 100% { transform: translateY(0); box-shadow: 0 0 8px #00f0ff, 0 0 14px rgba(0, 240, 255, 0.4); }
          50% { transform: translateY(-1.5px) scale(1.06); box-shadow: 0 0 14px #67e8f9, 0 0 22px rgba(0, 240, 255, 0.75); }
        }
        @keyframes rank-3-pulse {
          0%, 100% { transform: scale(1); box-shadow: 0 0 8px #ff007f, 0 0 14px rgba(255, 0, 127, 0.4); }
          50% { transform: scale(1.05); box-shadow: 0 0 14px #f472b6, 0 0 22px rgba(255, 0, 127, 0.75); }
        }
        @keyframes badge-sheen {
          0% { transform: translateX(-140%) skewX(-20deg); }
          45%, 100% { transform: translateX(220%) skewX(-20deg); }
        }
        .badge-rank-1 { animation: rank-1-pulse 1.8s ease-in-out infinite; }
        .badge-rank-2 { animation: rank-2-pulse 2.2s ease-in-out infinite; }
        .badge-rank-3 { animation: rank-3-pulse 2.6s ease-in-out infinite; }
        .badge-sheen::after {
          content: "";
          position: absolute;
          inset: 0;
          width: 60%;
          background: linear-gradient(90deg, transparent, rgba(255, 255, 255, 0.65), transparent);
          animation: badge-sheen 2.8s ease-in-out infinite;
          pointer-events: none;
        }
      `}</style>
      <div className="pointer-events-none fixed inset-0 cyber-scanlines z-20" />
      <div className="relative z-10 w-full max-w-4xl grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 bg-[#0b0718]/92 cyber-panel-texture border border-cyan-500/40 rounded-xl p-6 shadow-[0_0_30px_rgba(0,240,255,0.14),inset_0_0_24px_rgba(255,0,127,0.08)] flex flex-col gap-5 relative overflow-hidden">
          <div className="pointer-events-none absolute top-0 left-0 right-0 h-0.5 bg-linear-to-r from-fuchsia-500 via-cyan-400 to-fuchsia-500" />
          <div className="flex items-center justify-between border-b border-fuchsia-500/30 pb-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-fuchsia-500/15 border border-fuchsia-400/50 shadow-[0_0_12px_rgba(255,0,127,0.3)] flex items-center justify-center text-cyan-300">
                <Music className="w-5 h-5" />
              </div>
              <div>
                <h1
                  style={titleFontStyle}
                  className="text-2xl font-black uppercase tracking-[0.16em] text-white cyber-glitch-text"
                >
                  BPM Blitz
                </h1>
                <p
                  style={titleFontStyle}
                  className="text-xs font-bold uppercase tracking-[0.12em] text-fuchsia-300"
                >
                  Guess the tempo of the live EDM beat
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setIsMuted((m) => !m)}
              aria-label={isMuted ? "Unmute audio" : "Mute audio"}
              className="p-2.5 rounded-lg bg-[#130d26] border border-cyan-500/30 hover:border-fuchsia-400/60 text-slate-300 transition-colors"
            >
              {isMuted ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Volume2 className="w-4 h-4 text-cyan-300" />}
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="display-name"
                style={titleFontStyle}
                className="text-xs font-bold uppercase tracking-widest text-cyan-300"
              >
                Display Name
              </label>
              <input
                id="display-name"
                type="text"
                value={displayName}
                onChange={(e) => {
                  setDisplayName(e.target.value);
                  if (nameError) setNameError("");
                }}
                disabled={phase === "playing"}
                placeholder="Enter your DJ name..."
                maxLength={24}
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#05030d] border border-cyan-500/40 text-white font-bold tracking-wider placeholder-slate-500 focus:outline-none focus:border-fuchsia-400 shadow-[inset_0_0_10px_rgba(0,240,255,0.08)] disabled:opacity-60"
              />
              {nameError && <span className="text-xs font-bold text-rose-400">{nameError}</span>}
            </div>

            <div className="flex flex-col gap-1.5">
              <span
                style={titleFontStyle}
                className="text-xs font-bold uppercase tracking-widest text-cyan-300"
              >
                Difficulty
              </span>
              <div 
                className={`grid gap-1.5 bg-[#05030d] p-1 rounded-lg border border-fuchsia-500/30 ${
                  insaneUnlocked ? "grid-cols-4" : "grid-cols-3"
                }`}
              >
                {visibleDifficulties.map((key) => {
                  const active = difficulty === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      disabled={phase === "playing"}
                      onClick={() => setDifficulty(key)}
                      className={`py-2 px-1 rounded text-xs font-bold uppercase tracking-wider transition-all disabled:opacity-60 ${
                        active
                          ? key === "insane"
                            ? "bg-linear-to-r from-rose-500 to-amber-400 text-slate-950 shadow-[0_0_14px_rgba(244,63,94,0.65)]"
                            : "bg-linear-to-r from-cyan-400 to-fuchsia-500 text-slate-950 shadow-[0_0_12px_rgba(0,240,255,0.45)]"
                          : key === "insane"
                            ? "text-rose-400 hover:text-rose-300"
                            : "text-slate-400 hover:text-cyan-200"
                      }`}
                    >
                      {key === "easy"
                        ? "Easy 60s"
                        : key === "intermediate"
                          ? "Med 30s"
                          : key === "hard"
                            ? "Hard 10s"
                            : "Insane 5s"}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="bg-[#05030d]/95 border border-fuchsia-500/35 rounded-lg p-4 flex flex-col gap-3 shadow-[inset_0_0_18px_rgba(0,240,255,0.08)]">
            <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-slate-300">
              <span>
                {phase === "playing" && currentBeat
                  ? `Now Playing: ${currentBeat.styleName}`
                  : currentBeat
                    ? `Last Beat: ${currentBeat.styleName}`
                    : "Press Start to generate a random EDM beat"}
              </span>
              <span
                style={titleFontStyle}
                className={`font-black text-sm tracking-widest ${timeLeft <= 5 && phase === "playing" ? "text-rose-400 cyber-glitch-text" : "text-cyan-300"}`}
              >
                {phase === "playing" ? `${timeLeft.toFixed(1)}s` : `${DIFFICULTIES[difficulty].seconds}.0s`}
              </span>
            </div>

            <div className="w-full h-2 bg-[#130d26] rounded-sm overflow-hidden border border-cyan-500/20">
              <div
                className={`h-full transition-all duration-75 ${
                  progressPct < 25 ? "bg-rose-500 shadow-[0_0_10px_#f43f5e]" : progressPct < 50 ? "bg-fuchsia-500 shadow-[0_0_10px_#d946ef]" : "bg-cyan-400 shadow-[0_0_10px_#22d3ee]"
                }`}
                style={{ width: phase === "playing" ? `${progressPct}%` : "100%" }}
              />
            </div>

            <canvas ref={canvasRef} className="w-full h-24 rounded" />
          </div>

          {phase === "playing" ? (
            <form onSubmit={handleSubmitGuess} className="flex flex-col sm:flex-row gap-3">
              <div className="flex-1 flex flex-col gap-1">
                <input
                  type="number"
                  min={60}
                  max={240}
                  value={guessInput}
                  onChange={(e) => setGuessInput(e.target.value)}
                  placeholder="Enter BPM (e.g. 128, ±2 tolerance)"
                  autoFocus
                  style={titleFontStyle}
                  className="w-full px-4 py-3 rounded-lg bg-[#05030d] border border-cyan-400/60 text-white text-lg font-black tracking-wider placeholder-slate-500 focus:outline-none focus:border-fuchsia-400 shadow-[0_0_12px_rgba(0,240,255,0.15)]"
                />
              </div>
              <button
                type="submit"
                disabled={!guessInput.trim()}
                style={titleFontStyle}
                className="px-6 py-3 rounded-lg bg-linear-to-r from-emerald-400 to-cyan-400 hover:brightness-110 text-slate-950 font-black uppercase tracking-wider transition-all shadow-[0_0_16px_rgba(52,211,153,0.4)] disabled:opacity-40"
              >
                Lock In BPM
              </button>
              <button
                type="button"
                onClick={handleStopRound}
                aria-label="Cancel round"
                className="px-4 py-3 rounded-lg bg-[#130d26] border border-fuchsia-500/30 hover:border-rose-400 text-slate-300 font-bold flex items-center justify-center gap-2"
              >
                <Square className="w-4 h-4" />
              </button>
            </form>
          ) : (
            <button
              type="button"
              onClick={handleStartRound}
              style={titleFontStyle}
              className="w-full py-3.5 px-6 rounded-lg bg-linear-to-r from-cyan-400 via-sky-400 to-fuchsia-500 hover:brightness-110 text-slate-950 font-black uppercase tracking-[0.14em] text-base flex items-center justify-center gap-2 transition-all shadow-[0_0_24px_rgba(0,240,255,0.35)]"
            >
              {phase === "setup" ? <Play className="w-5 h-5 fill-current" /> : <RefreshCw className="w-5 h-5" />}
              {phase === "setup" ? "Start Beat & Timer" : "Start New Beat"}
            </button>
          )}

          {phase === "won" && currentBeat && (
            <div className="rounded-lg bg-emerald-500/15 border border-emerald-400/50 p-4 flex items-start gap-3 shadow-[0_0_18px_rgba(16,185,129,0.2)]">
              <Check className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
              <div className="flex flex-col gap-1">
                <p style={titleFontStyle} className="font-black tracking-wide text-emerald-300 cyber-glitch-text">
                  congrats, you guessed correctly!
                </p>
                <p className="text-xs font-bold tracking-wider text-emerald-200/90 uppercase">
                  Actual BPM: {currentBeat.bpm} (Your guess: {lastGuess}) • Solved in {timeTaken?.toFixed(2)}s
                </p>
                {newlyUnlocked.length > 0 && (
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {newlyUnlocked.map((ach) => (
                      <span
                        key={ach.id}
                        style={titleFontStyle}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-400/20 border border-amber-400/60 text-[10px] font-black uppercase tracking-wider text-amber-300 shadow-[0_0_10px_rgba(251,191,36,0.3)]"
                      >
                        <Zap className="w-3 h-3" />
                        Unlocked: {ach.title}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {phase === "lost" && currentBeat && (
            <div className="rounded-lg bg-rose-500/15 border border-fuchsia-500/50 p-4 flex items-start gap-3 shadow-[0_0_18px_rgba(244,63,94,0.2)]">
              <X className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
              <div className="flex flex-col gap-1">
                <p style={titleFontStyle} className="font-black tracking-wide text-rose-300 cyber-glitch-text">
                  sorry, you got that one wrong, but you can try again with a new beat!
                </p>
                <p className="text-xs font-bold tracking-wider text-rose-200/90 uppercase">
                  Actual BPM was {currentBeat.bpm}
                  {lastGuess !== null ? ` (Your guess: ${lastGuess})` : " (Time ran out)"}
                </p>
              </div>
            </div>
          )}
        </div>

        <div className="lg:col-span-5 flex flex-col gap-6">
          <div className="bg-[#0b0718]/92 cyber-panel-texture border border-fuchsia-500/40 rounded-xl p-6 shadow-[0_0_30px_rgba(255,0,127,0.14),inset_0_0_24px_rgba(0,240,255,0.06)] flex flex-col gap-4 relative overflow-hidden">
            <div className="pointer-events-none absolute top-0 left-0 right-0 h-0.5 bg-linear-to-r from-cyan-400 via-fuchsia-500 to-cyan-400" />
            <div className="flex items-center justify-between border-b border-cyan-500/30 pb-4">
              <div>
                <h2
                  style={titleFontStyle}
                  className="text-lg font-black uppercase tracking-[0.14em] text-white cyber-glitch-text"
                >
                  Leaderboard
                </h2>
                <p
                  style={titleFontStyle}
                  className="text-xs font-bold uppercase tracking-[0.08em] text-cyan-300"
                >
                  Ranked by fastest guess time
                </p>
              </div>
            </div>
            <div className="grid grid-cols-4 gap-1 bg-[#05030d] p-1 rounded-lg border border-cyan-500/30">
              {(["easy", "intermediate", "hard", "insane"] as Difficulty[]).map((tab) => {
                const active = leaderboardTab === tab;
                return (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setLeaderboardTab(tab)}
                    className={`py-1.5 px-1 rounded text-[11px] font-bold uppercase tracking-wider transition-all ${
                      active
                        ? tab === "insane"
                          ? "bg-linear-to-r from-rose-500 to-amber-400 text-slate-950 shadow-[0_0_10px_rgba(244,63,94,0.5)]"
                          : "bg-linear-to-r from-cyan-400 to-fuchsia-500 text-slate-950 shadow-[0_0_10px_rgba(0,240,255,0.4)]"
                        : "text-slate-400 hover:text-cyan-200"
                    }`}
                  >
                    {tab === "intermediate" ? "Med" : tab}
                  </button>
                );
              })}
            </div>

            {leaderboard.length === 0 ? (
              <div className="py-10 text-center text-sm font-bold tracking-wider uppercase text-slate-400">
                No winning times yet. Guess a beat&apos;s BPM to claim #1!
              </div>
            ) : (
              <div className="flex flex-col gap-2 max-h-64 overflow-y-auto pr-1">
                {leaderboard.map((entry, idx) => (
                  <div
                    key={entry.id}
                    className="flex items-center justify-between px-3.5 py-2.5 rounded-lg bg-[#05030d]/95 border border-cyan-500/25 hover:border-fuchsia-500/50 transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        style={titleFontStyle}
                        className={`relative overflow-hidden w-6 h-6 rounded text-xs font-black flex items-center justify-center shrink-0 ${
                          idx === 0
                            ? "bg-amber-400 text-slate-950 badge-rank-1 badge-sheen"
                            : idx === 1
                              ? "bg-cyan-300 text-slate-950 badge-rank-2 badge-sheen"
                              : idx === 2
                                ? "bg-fuchsia-500 text-white badge-rank-3 badge-sheen"
                                : "bg-[#130d26] text-slate-300 border border-slate-700"
                        }`}
                      >
                        {idx + 1}
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-bold tracking-wide text-white truncate">{entry.name}</p>
                        <p className="text-[11px] font-bold uppercase tracking-wider text-cyan-300/75">
                          {entry.difficulty} • {entry.bpm} BPM
                        </p>
                      </div>
                    </div>
                    <span
                      style={titleFontStyle}
                      className="text-sm font-black tracking-wider text-emerald-400 shrink-0"
                    >
                      {entry.timeTaken.toFixed(2)}s
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-[#0b0718]/92 cyber-panel-texture border border-cyan-500/40 rounded-xl p-5 shadow-[0_0_24px_rgba(0,240,255,0.12),inset_0_0_20px_rgba(255,0,127,0.06)] flex flex-col gap-3.5 relative overflow-hidden">
            <div className="pointer-events-none absolute top-0 left-0 right-0 h-0.5 bg-linear-to-r from-fuchsia-500 via-amber-400 to-cyan-400" />
            <div className="flex items-center justify-between border-b border-fuchsia-500/30 pb-3">
              <div>
                <h2
                  style={titleFontStyle}
                  className="text-base font-black uppercase tracking-[0.14em] text-white cyber-glitch-text"
                >
                  Achievements
                </h2>
                <p
                  style={titleFontStyle}
                  className="text-[11px] font-bold uppercase tracking-[0.08em] text-fuchsia-300"
                >
                  {achievementProgress.unlocked.length}/{ACHIEVEMENTS.length} Unlocked • Streak: {achievementProgress.streak}
                </p>
              </div>
              {achievementProgress.unlocked.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    saveAchievements({ unlocked: [], streak: 0, wonStyles: [], wonChallengeStyles: [], hardWins: achievementProgress.hardWins ?? 0, })
                  }
                  className="text-xs font-bold uppercase tracking-wider text-slate-400 hover:text-fuchsia-400 transition-colors"
                >
                  Reset
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2">
              {ACHIEVEMENTS.map((ach) => {
                const isUnlocked = achievementProgress.unlocked.includes(ach.id);
                return (
                  <div
                    key={ach.id}
                    className={`flex items-center gap-3 px-3 py-2 rounded-lg border transition-all ${
                      isUnlocked
                        ? "bg-[#05030d]/95 border-amber-400/60 shadow-[0_0_12px_rgba(251,191,36,0.18)]"
                        : "bg-[#05030d]/60 border-slate-800 opacity-55"
                    }`}
                  >
                    <div
                      className={`w-7 h-7 rounded flex items-center justify-center shrink-0 ${
                        isUnlocked
                          ? "bg-amber-400 text-slate-950 shadow-[0_0_10px_#fbbf24]"
                          : "bg-[#130d26] text-slate-500 border border-slate-700"
                      }`}
                    >
                      <Zap className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <p
                        style={titleFontStyle}
                        className={`text-xs font-black uppercase tracking-wider truncate ${
                          isUnlocked ? "text-amber-300" : "text-slate-400"
                        }`}
                      >
                        {ach.title}
                      </p>
                      <p className="text-[11px] font-bold text-slate-300/80 truncate">{ach.description}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}