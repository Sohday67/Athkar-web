(() => {
  "use strict";
  const base = new URL("./", location.href);
  const surface = document.querySelector("#surface");
  const away = document.querySelector("#away");
  const grip = document.querySelector("#grip");
  const systemTheme = matchMedia("(prefers-color-scheme: dark)");
  const audio = new Audio();
  let recordingId,
    utterance,
    capture,
    pip,
    inlineMini = false,
    moving = false;
  const emit = (type, ...args) => window.athkarEvent?.(type, ...args);

  function stopCapture() {
    const c = capture;
    capture = null;
    if (!c) return;
    c.worker?.terminate();
    c.node?.disconnect();
    c.source?.disconnect();
    c.stream?.getTracks().forEach((track) => track.stop());
    if (c.context.state !== "closed") c.context.close().catch(() => {});
  }
  function stop() {
    stopCapture();
    recordingId = null;
    audio.onended = audio.onerror = null;
    audio.pause();
    if (utterance) {
      utterance = null;
      window.speechSynthesis?.cancel();
    }
  }
  function finish(id, status) {
    if (id !== recordingId) return;
    recordingId = null;
    utterance = null;
    emit("audio", status, id);
  }
  function recording(file, speed, id) {
    recordingId = id;
    audio.src = new URL("audio/" + encodeURIComponent(file), base).href;
    audio.playbackRate = speed;
    audio.onended = () => finish(id, "ended");
    audio.onerror = () => finish(id, "failed");
    audio.play().catch(() => finish(id, "failed"));
  }
  function speech(text, speed, voice, id) {
    recordingId = id;
    const synth = window.speechSynthesis;
    if (!synth) return finish(id, "unavailable");
    const voices = synth.getVoices();
    const arabic = voices.find(
      (v) => v.lang.startsWith("ar") && (!voice || v.name === voice),
    );
    if (voices.length && !arabic) return finish(id, "unavailable");
    utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = arabic?.lang || "ar";
    if (arabic) utterance.voice = arabic;
    utterance.rate = speed;
    utterance.onend = () => finish(id, "ended");
    utterance.onerror = () => finish(id, "unavailable");
    synth.speak(utterance);
  }
  // Resume the audio context and request permission during the original button tap.
  async function listen() {
    stopCapture();
    if (!navigator.mediaDevices?.getUserMedia || !window.AudioContext)
      return emit("mic", "unsupported");
    let c;
    try {
      c = { context: new AudioContext() };
      capture = c;
      const permission = navigator.mediaDevices
        .getUserMedia({
          audio: {
            channelCount: 1,
            echoCancellation: false,
            noiseSuppression: false,
            autoGainControl: false,
          },
        })
        .then((stream) => {
          if (capture === c) c.stream = stream;
          else stream.getTracks().forEach((track) => track.stop());
        });
      await Promise.all([
        permission,
        c.context.resume(),
        c.context.audioWorklet.addModule(new URL("voice/capture.js", base)),
      ]);
      if (capture !== c) return;
      const failed = (reason = "failed") => {
        if (capture !== c) return;
        stopCapture();
        emit("mic", reason);
      };
      c.worker = new Worker(new URL("voice/recognizer.js", base), {
        type: "module",
      });
      c.worker.onerror = () => failed();
      c.worker.onmessage = ({ data }) => {
        if (capture !== c) return;
        if (data.type === "failed") return failed();
        if (data.type === "phonemes") return emit("phonemes", data.text);
        if (data.type === "ready") {
          c.node = new AudioWorkletNode(c.context, "athkar-capture");
          c.source = c.context.createMediaStreamSource(c.stream);
          c.node.port.onmessage = ({ data: samples }) => {
            if (capture === c)
              c.worker.postMessage({ type: "samples", samples }, [
                samples.buffer,
              ]);
          };
          c.source.connect(c.node);
          c.node.connect(c.context.destination); // Worklet outputs silence.
          emit("mic", "listening");
        }
      };
      c.stream
        .getAudioTracks()[0]
        .addEventListener("ended", () => failed(), { once: true });
      c.worker.postMessage({ type: "init", rate: c.context.sampleRate });
    } catch (error) {
      if (c && capture !== c) return;
      stopCapture();
      emit("mic", error.name === "NotAllowedError" ? "denied" : "failed");
    }
  }

  function updateWindow() {
    emit(
      "environment",
      pip || inlineMini ? "Floating" : "Right",
      String(systemTheme.matches),
      "true",
      recordingId || "",
    );
  }
  function expand() {
    if (surface.ownerDocument !== document) document.body.append(surface);
    const old = pip;
    pip = null;
    inlineMini = false;
    grip.hidden = true;
    surface.classList.remove("floating-card");
    surface.style.removeProperty("left");
    surface.style.removeProperty("top");
    away.hidden = true;
    old?.close();
    updateWindow();
    surface.querySelector('[data-act="move"]')?.focus({ preventScroll: true });
  }
  async function move() {
    if (pip || inlineMini) return expand();
    if (moving) return;
    moving = true;
    try {
      if (window.documentPictureInPicture) {
        const win = await window.documentPictureInPicture.requestWindow({
          width: 360,
          height: 482,
        });
        const doc = win.document;
        doc.documentElement.lang = "ar";
        doc.documentElement.dir = "rtl";
        doc.title = document.title;
        const path = doc.createElement("base");
        path.href = base.href;
        doc.head.append(path);
        const css = doc.createElement("link");
        css.rel = "stylesheet";
        css.href = new URL("athkar.css", base).href;
        doc.head.append(css);
        pip = win;
        doc.body.append(surface);
        win.addEventListener(
          "pagehide",
          () => {
            if (pip === win) expand();
          },
          { once: true },
        );
        doc.addEventListener("keydown", keydown);
      } else startInline();
    } catch {
      startInline();
    } finally {
      moving = false;
    }
    away.hidden = false;
    updateWindow();
  }
  function startInline() {
    inlineMini = true;
    surface.classList.add("floating-card");
    grip.hidden = false;
  }
  let drag;
  function position(x, y) {
    surface.style.left =
      Math.max(0, Math.min(x, innerWidth - surface.offsetWidth)) + "px";
    surface.style.top =
      Math.max(0, Math.min(y, innerHeight - surface.offsetHeight)) + "px";
  }
  grip.addEventListener("pointerdown", (e) => {
    drag = [e.clientX - surface.offsetLeft, e.clientY - surface.offsetTop];
    grip.setPointerCapture(e.pointerId);
  });
  grip.addEventListener("pointermove", (e) => {
    if (drag) position(e.clientX - drag[0], e.clientY - drag[1]);
  });
  grip.addEventListener("lostpointercapture", () => {
    drag = null;
  });
  window.addEventListener("resize", () => {
    if (inlineMini && surface.style.left)
      position(surface.offsetLeft, surface.offsetTop);
  });
  away.querySelector("button").addEventListener("click", expand);
  systemTheme.addEventListener("change", updateWindow);
  function keydown(event) {
    if (event.key !== "Escape" || event.defaultPrevented) return;
    if (pip || inlineMini) expand();
    else emit("back");
  }
  document.addEventListener("keydown", keydown);
  let nestedScreen = false;
  function nested(on) {
    nestedScreen = on;
    if (on && !history.state?.athkarNested)
      history.pushState({ athkarNested: true }, "");
    if (!on && history.state?.athkarNested) history.back();
  }
  window.addEventListener("popstate", () => {
    if (nestedScreen) emit("back");
  });
  window.addEventListener("pagehide", () => {
    window.athkarLeaving?.();
    stop();
  });
  window.AthkarHost = { listen, stop, recording, speech, move, nested };
  window.addEventListener("DOMContentLoaded", () => {
    updateWindow();
    if ("serviceWorker" in navigator)
      navigator.serviceWorker
        .register(new URL("sw.js", base))
        .catch(console.warn);
  });
})();
