# KeySense — 2-Week Piano & Music Theory Coach

A self-contained interactive piano and plain-English music theory coach featuring:

* **Handel Kid Composer Lab (Age 7+):** Interactive exploration of George Frideric Handel’s composing secrets — 5 playable tricks, a sparkly **Harpsichord** synth, **Musical Stairs** sequence generator, **Copycat Choir** 2-voice echo toy, **Loud Boat vs. Whisper Boat** dynamics demo, a **4-Brick Compose Like Handel!** builder, and 4 simplified white-key Handel classics (*Hallelujah Chorus*, *Water Music*, *Sarabande*, *Passacaglia*).
* **2-Week Guided Coach (14 Daily Lessons):** Feel-first, jargon-light daily lessons covering musical gravity (Home / Journey / Tension), half-step magnets, shared-note voice leading, inversions, 7th chords, ii–V–I, borrowed black keys, secondary dominants, and transposing.
* **Chord Sheet → 4-Stage Lesson Builder:** Upload `.txt`/`.cho` ChordPro files or paste Ultimate Guitar charts to auto-generate a 4-stage lesson (Chord Palette, Why It Works, Tricky Transition Drills, and Wait-Mode Play-Through).
* **Local MP3 / WAV Audio Analyzer:** Runs a client-side Goertzel harmonic chromagram, Krumhansl-Schmuckler key detector, BPM estimator, and Viterbi chord timeline right in your browser, with slow-down playback and 1-click conversion into a 4-stage lesson.
* **YouTube / Spotify Links + Live Mic Listener:** Match songs from the built-in 16-song library, capture chords live via microphone while playing a track out loud, or plug in an optional personal Gemini/OpenAI API key.
* **Web MIDI + Interactive Piano:** Works with mouse, touch, computer keyboard (`Z–M`, `A–L`), and USB/Bluetooth MIDI keyboards.

## Running Locally (Mac / Windows / Linux)

Because browsers require `http://localhost` or `https://` for Web MIDI and microphone permissions, serve the folder with any static server:

```bash
cd /home/antigravity/piano-coach
python3 -m http.server 8000
```

Then open `http://localhost:8000` in **Chrome**, **Edge**, or **Brave** and click **MIDI** to connect your keyboard.

## Using on an Android Tablet (Chrome + USB MIDI — Easiest!)

1. Deploy the 4 PWA files (`index.html`, `manifest.json`, `icon.svg`, `sw.js` — or drag-and-drop `piano-coach-android.zip`) onto **Netlify Drop** (`https://app.netlify.com/drop`) or **GitHub Pages** to get a free `https://` URL.
2. Plug your keyboard into your Android tablet via USB-C. If Android asks, pull down the notification shade and switch **USB mode → MIDI**.
3. Open your URL in **Chrome** on Android → tap **`⋮` → Install app** for a full-screen offline-ready app!
4. Your MIDI keyboard auto-connects (or tap **MIDI** on the top bar), and you can enable **`Tools ▾ → Low Key = Hear Target`** for hands-free practice.

## Using with an iPhone 16e + USB-C MIDI Keyboard

1. Host `index.html` on any free HTTPS host (e.g., GitHub Pages, Netlify Drop, or Cloudflare Pages).
2. Plug your MIDI keyboard into your iPhone 16e via USB-C (or pair Bluetooth MIDI).
3. Open your hosted URL in **[MIDIWeb Browser](https://apps.apple.com/us/app/midiweb-browser/id6757226617)** (standard iOS Safari/Chrome do not implement Web MIDI) and choose **"Open Site as App"** for a full-screen music-stand experience.

## Development & Tests

```bash
# Run music theory, curriculum, chord sheet, and DSP audio tests
node tests/verify_engine.mjs

# Rebuild standalone index.html from src/
node scripts/build.mjs

# Run end-to-end Playwright browser tests
python3 tests/e2e_playwright.py
```
