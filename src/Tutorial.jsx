import React, { useEffect, useRef, useState } from "react";
import {
  Volume2,
  Square,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Play,
  Pause,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  steps,
  stepLength,
  stepAt,
  spokenStep,
  vietnameseVoice,
} from "./tutorial.js";

const videoUrl = "./huong-dan.mp4";
const duration = steps.length * stepLength;
const clock = (time) =>
  Math.floor(time / 60) + ":" + String(Math.floor(time % 60)).padStart(2, "0");
const missing =
  "Chưa có giọng tiếng Việt. Trên iPhone, vào Cài đặt → Trợ năng → Nội dung được đọc → Giọng nói để tải giọng tiếng Việt, rồi mở lại trang.";
export function Tutorial({ onReturn, resume }) {
  const player = useRef(null),
    current = useRef(null),
    pending = useRef(null),
    timer = useRef(null);
  const [step, setStep] = useState(0),
    [seconds, setSeconds] = useState(0),
    [playing, setPlaying] = useState(false),
    [reading, setReading] = useState(false),
    [notice, notify] = useState(""),
    [failed, fail] = useState(false);
  const speech = window.speechSynthesis;
  function stopSpeech() {
    if (!current.current) return;
    clearTimeout(timer.current);
    current.current = null;
    speech?.cancel();
    setReading(false);
  }
  useEffect(
    () => () => {
      clearTimeout(timer.current);
      if (current.current) {
        current.current = null;
        speech?.cancel();
      }
    },
    [speech],
  );
  function speak() {
    if (reading) {
      stopSpeech();
      return;
    }
    player.current?.pause();
    notify("");
    if (!speech || !window.SpeechSynthesisUtterance) {
      notify(
        "Trình duyệt này chưa hỗ trợ đọc thành tiếng. Bạn vẫn có thể xem từng bước bên dưới.",
      );
      return;
    }
    try {
      const voices = speech.getVoices();
      const voice = vietnameseVoice(voices);
      if (!voice && voices.length) {
        notify(missing);
        return;
      }
      const utterance = new SpeechSynthesisUtterance(spokenStep(step));
      if (voice) utterance.voice = voice;
      utterance.lang = "vi-VN";
      utterance.rate = 0.94;
      function done(error) {
        if (current.current !== utterance) return;
        clearTimeout(timer.current);
        current.current = null;
        setReading(false);
        if (error) notify(error);
      }
      utterance.onend = () => done();
      utterance.onerror = (e) =>
        done(
          ["language-unavailable", "voice-unavailable"].includes(e.error)
            ? missing
            : "Không đọc được bước này. Kiểm tra âm lượng và giọng tiếng Việt, rồi bấm đọc lại.",
        );
      current.current = utterance;
      setReading(true);
      timer.current = setTimeout(() => {
        if (current.current === utterance) {
          stopSpeech();
          notify(
            "Chưa nghe thấy tiếng? Kiểm tra âm lượng và giọng tiếng Việt trên máy.",
          );
        }
      }, 30000);
      speech.speak(utterance);
    } catch {
      stopSpeech();
      notify(
        "Không bật được giọng đọc. Bạn vẫn có thể xem hướng dẫn bằng chữ.",
      );
    }
  }
  function toggle() {
    const video = player.current;
    if (!video) return;
    if (!video.paused) return video.pause();
    stopSpeech();
    video.play().catch((error) => {
      if (error.name !== "AbortError")
        notify("Chưa phát được video. Thử bấm Mở MP4.");
    });
  }
  function sync(time) {
    setSeconds(time);
    setStep(stepAt(time));
  }
  function seek(time) {
    stopSpeech();
    notify("");
    sync(time);
    const el = player.current;
    if (!el) return;
    el.pause();
    if (el.readyState < 1) {
      pending.current = time;
      return;
    }
    el.currentTime = time;
  }
  function jump(index) {
    seek(index * stepLength);
  }
  return (
    <>
      <DialogHeader>
        <DialogTitle>Video hướng dẫn đo</DialogTitle>
        <DialogDescription className="sr-only">
          Minh họa đo quả quýt bằng hai ảnh. Chọn từng bước để nghe lời hướng
          dẫn.
        </DialogDescription>
      </DialogHeader>
      {!failed ? (
        <div className="lesson-player">
          <video
            ref={player}
            muted
            onClick={toggle}
            playsInline
            preload="metadata"
            poster="./huong-dan.jpg"
            src={videoUrl}
            aria-label="Cách đo bằng camera, từ lúc kê quả đến kiểm tra với thước"
            onError={() => fail(true)}
            onLoadedMetadata={() => {
              if (pending.current !== null) {
                const n = pending.current;
                pending.current = null;
                player.current.currentTime = n;
              }
            }}
            onPlay={() => {
              setPlaying(true);
              stopSpeech();
              notify("");
            }}
            onPause={() => setPlaying(false)}
            onEnded={() => setPlaying(false)}
            onTimeUpdate={(e) => {
              const el = e.currentTarget;
              if (el.readyState && pending.current === null && !el.seeking)
                sync(el.currentTime);
            }}
            onSeeked={(e) => {
              sync(e.currentTarget.currentTime);
            }}
          />
          <div className="timeline">
            <button
              type="button"
              onClick={toggle}
              aria-label={playing ? "Tạm dừng" : "Phát video"}
            >
              {playing ? (
                <Pause size={19} fill="currentColor" />
              ) : (
                <Play size={19} fill="currentColor" />
              )}
            </button>
            <input
              type="range"
              aria-label="Tua video"
              min={0}
              max={duration}
              step={0.1}
              value={seconds}
              aria-valuetext={clock(seconds)}
              onChange={(event) => seek(Number(event.target.value))}
            />
            <span>
              {clock(seconds)} / {clock(duration)}
            </span>
          </div>
        </div>
      ) : (
        <p role="status">
          Video chưa tải được. Chọn từng bước bên dưới để xem hướng dẫn.
        </p>
      )}
      <div className="step-select">
        <Button
          size="icon"
          variant="outline"
          aria-label="Bước trước"
          disabled={!step}
          onClick={() => jump(step - 1)}
        >
          <ChevronLeft />
        </Button>
        <select
          aria-label="Chọn bước hướng dẫn"
          value={step}
          onChange={(e) => jump(Number(e.target.value))}
        >
          {steps.map(([title], i) => (
            <option key={title} value={i}>
              {i + 1}. {title}
            </option>
          ))}
        </select>
        <Button
          size="icon"
          variant="outline"
          aria-label="Bước sau"
          disabled={step === steps.length - 1}
          onClick={() => jump(step + 1)}
        >
          <ChevronRight />
        </Button>
      </div>
      <p className="step-text">{steps[step][1]}</p>
      {notice && (
        <p role="status" className="warning">
          {notice}
        </p>
      )}
      <div className="step-actions">
        <Button variant="outline" onClick={speak}>
          {reading ? <Square /> : <Volume2 />}
          {reading ? "Dừng đọc" : "Đọc bước này"}
        </Button>
        <a href={videoUrl} target="_blank" rel="noopener noreferrer">
          Mở MP4 <ExternalLink size={15} />
        </a>
      </div>
      <Button onClick={onReturn}>
        {resume ? "Tiếp tục lần quét" : "Quay lại"}
      </Button>
    </>
  );
}
