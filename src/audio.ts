let context: AudioContext | undefined;
let users = 0;

/** The page's one audio output. Safari limits how many a page may have. */
export function audioContext() {
  if (!context) {
    // Without this, iPhones and iPads treat the music as background noise and
    // silence it whenever they're switched to silent. Older browsers lack it.
    const session = (navigator as { audioSession?: { type: string } }).audioSession;
    if (session) session.type = "playback";
    context = new AudioContext();
  }
  return context;
}

/**
 * Starts sound, or restarts it after a call or a trip to another app. Safari
 * only allows this while handling a tap, so call it straight from the handler:
 * after an `await` is too late.
 */
export function unlockAudio() {
  const audio = audioContext();
  if (audio.state !== "running") audio.resume().catch(() => {});
}

/** Keeps sound available until the returned function is called. */
export function holdAudio() {
  users++;
  const events = ["pointerup", "click", "keydown"] as const;
  const retry = () => unlockAudio();
  for (const event of events) document.addEventListener(event, retry, true);
  return () => {
    users--;
    for (const event of events) document.removeEventListener(event, retry, true);
    // Playing again takes over the output, so only rest it once nobody has.
    setTimeout(() => {
      if (!users) void context?.suspend();
    }, 500);
  };
}
