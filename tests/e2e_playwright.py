import os
import json
import base64
import http.server
import socketserver
import threading
from playwright.sync_api import sync_playwright

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SCREENSHOT_DIR = os.path.join(ROOT_DIR, "dist", "screenshots")
os.makedirs(SCREENSHOT_DIR, exist_ok=True)


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT_DIR, **kwargs)
    def log_message(self, format, *args):
        pass


def start_server():
    httpd = socketserver.TCPServer(("127.0.0.1", 0), QuietHandler)
    port = httpd.server_address[1]
    t = threading.Thread(target=httpd.serve_forever, daemon=True)
    t.start()
    return httpd, port


def run_tests():
    httpd, port = start_server()
    url = f"http://127.0.0.1:{port}/index.html"
    errors = []

    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path="/usr/bin/google-chrome", headless=True)
        context = browser.new_context(viewport={"width": 1280, "height": 900})
        page = context.new_page()
        page.on("pageerror", lambda err: errors.append(f"PAGEERROR: {err}"))
        page.on("console", lambda msg: errors.append(f"CONSOLE ERROR: {msg.text}") if msg.type == "error" else None)

        page.goto(url, wait_until="domcontentloaded")
        page.wait_for_selector("#pianoKeys button")

        # 0. Verify secondary utility bar is hidden by default & toggles cleanly
        assert page.locator("#toolsBar").is_hidden(), "Secondary toolsBar should be hidden by default"
        assert page.locator("#pianoStatusBar").is_hidden(), "Bottom piano status bar should be hidden by default"
        assert page.locator("#handelTricksGrid button").count() == 5, "Should show 5 Handel tricks"
        page.screenshot(path=f"{SCREENSHOT_DIR}/00_handel_studio.png", full_page=False)

        # Test Handel Composing Toys tab
        page.locator('.handel-sub-btn[data-hsub="toys"]').click()
        page.locator("#stairsDownBtn").click()
        page.wait_for_timeout(300)
        assert "Stair" in page.locator("#handelToyStatus").inner_text()
        page.screenshot(path=f"{SCREENSHOT_DIR}/00b_handel_toys.png", full_page=False)

        # Test Compose Like Handel 4-Brick Builder
        page.locator('.handel-sub-btn[data-hsub="compose"]').click()
        assert page.locator("#handelBrickSlots select").count() == 4
        page.locator("#playHandelCompBtn").click()
        page.wait_for_timeout(200)
        page.screenshot(path=f"{SCREENSHOT_DIR}/00c_handel_composer.png", full_page=False)

        # Test Handel Classics tab -> opens 4-step lesson
        page.locator('.handel-sub-btn[data-hsub="songs"]').click()
        assert page.locator("#handelSongsGrid button").count() == 4

        # Toggle Tools bar open & verify Quick Chord Finder button becomes visible
        page.locator("#toggleToolsBarBtn").click()
        assert page.locator("#toolsBar").is_visible()
        page.locator("#toggleToolsBarBtn").click()
        assert page.locator("#toolsBar").is_hidden()
        print("  PASS  Handel Studio (5 tricks, toys, 4-brick composer, classics) & hidden Tools bar")

        # 1. Switch to 2-Week Coach Roadmap & Day 1 Play-Through
        page.locator('.main-tab-btn[data-tab="coach"]').click()
        assert page.locator("#week1Grid button").count() == 7, "Week 1 should have 7 days"
        assert page.locator("#week2Grid button").count() == 7, "Week 2 should have 7 days"
        assert "Finding Home" in page.locator("#lessonTitle").inner_text()

        # Screenshot 1: Coach View
        page.screenshot(path=f"{SCREENSHOT_DIR}/01_coach_desktop.png", full_page=False)

        # Play C4 (60), E4 (64), G4 (67) to pass Day 1 Step 1
        page.locator('#pianoKeys button[data-midi="60"]').click()
        page.locator('#pianoKeys button[data-midi="64"]').click()
        page.locator('#pianoKeys button[data-midi="67"]').click()
        assert page.locator("#liveChordName").inner_text().strip() == "C"
        page.wait_for_timeout(750)
        assert "C Minor" in page.locator("#lessonStepPrompt").inner_text()

        # Play C Minor: C4 (60), Eb4 (63), G4 (67)
        page.locator('#pianoKeys button[data-midi="60"]').click()
        page.locator('#pianoKeys button[data-midi="63"]').click()
        page.locator('#pianoKeys button[data-midi="67"]').click()
        assert page.locator("#liveChordName").inner_text().strip() == "Cm"
        page.wait_for_timeout(750)

        # Play C Major again to complete Day 1
        page.locator('#pianoKeys button[data-midi="60"]').click()
        page.locator('#pianoKeys button[data-midi="64"]').click()
        page.locator('#pianoKeys button[data-midi="67"]').click()
        page.wait_for_timeout(300)
        assert "1/14 Days" in page.locator("#topStreakPill").inner_text()
        print("  PASS  2-Week Coach interactive Day 1 completion & progress tracking")

        # 2. Verify Song Builder (Custom Chord Sheet -> 4-Stage Lesson)
        page.locator('.main-tab-btn[data-tab="sheet"]').click()
        page.locator("#toggleEditorBtn").click()
        custom_sheet = """{title: My Bittersweet Ballad}
[Verse]
[C]Walking in the [G]morning sun
[Am]Thinking of the [F]days to come
[Chorus]
| F | Fm | C | G7 | C |"""
        page.locator("#sheetTextarea").fill(custom_sheet)
        page.locator("#buildSheetLessonBtn").click()
        assert "My Bittersweet Ballad" in page.locator("#songHeaderTitle").inner_text()
        assert "C Major" in page.locator("#songHeaderMeta").inner_text()
        assert page.locator("#songPaletteGrid button").count() >= 5
        page.screenshot(path=f"{SCREENSHOT_DIR}/02_song_builder.png", full_page=False)

        # Check all 4 stages render cleanly
        page.locator('.song-stage-btn[data-stage="why"]').click()
        why_text = page.locator("#songInsightsList").inner_text()
        assert "Fm" in why_text, f"Expected borrowed Fm insight, got: {why_text}"

        page.locator('.song-stage-btn[data-stage="drills"]').click()
        assert page.locator("#songDrillsList button").count() >= 1

        page.locator('.song-stage-btn[data-stage="play"]').click()
        assert page.locator("#songPlayBars button").count() == 9
        print("  PASS  Song Builder custom ChordPro upload & 4-stage lesson generation")

        # 2b. Verify MIDI Recorder (Record -> Play Back -> Copy MIDI -> Clear)
        page.locator("#clearBtn").click()
        page.locator("#recBtn").click()
        page.locator('#pianoKeys button[data-midi="60"]').click()
        page.wait_for_timeout(120)
        page.locator('#pianoKeys button[data-midi="64"]').click()
        page.wait_for_timeout(120)
        page.locator('#pianoKeys button[data-midi="67"]').click()
        page.wait_for_timeout(120)
        page.locator("#recBtn").click()
        assert page.locator("#recActions").is_visible(), "MIDI Recorder actions should appear after stopping"
        assert "Play (3)" in page.locator("#recPlayBtn").inner_text()
        assert page.locator("#coachReviewCard").is_visible(), "Positive Coach Note should appear after stopping a take"
        assert len(page.locator("#coachWinText").inner_text().strip()) > 10, "Coach Note should always show a specific Win"
        page.locator("#coachWatchBtn").click()
        assert page.locator("#waterfallWrap").is_visible(), "Waterfall Replay button should open Waterfall"
        page.wait_for_timeout(180)
        page.locator("#recCopyBtn").click()
        page.wait_for_timeout(100)
        page.locator("#recClearBtn").click()
        assert page.locator("#recActions").is_hidden(), "MIDI Recorder actions should hide after Clear"
        assert page.locator("#coachReviewCard").is_hidden(), "Coach Note should hide after Clear"
        page.locator("#waterfallCloseBtn").click()
        print("  PASS  MIDI Recorder & Positive Coach Review (record, Coach Note, Waterfall Replay, copy, clear)")

        # 2b-song. Verify Expressive Two-Hand Song Player & Gapped Metronome in Stage 4
        page.locator('.song-stage-btn[data-stage="play"]').click()
        page.locator("#songStyleSelect").select_option("arpeggio")
        page.locator("#songSpeedBtn").click()
        assert "75%" in page.locator("#songSpeedBtn").inner_text()
        page.locator("#songMetronomeBtn").click()
        assert "All" in page.locator("#songMetronomeBtn").inner_text()
        page.locator("#songMetronomeBtn").click()
        assert "2 & 4" in page.locator("#songMetronomeBtn").inner_text()
        page.locator("#songMetronomeBtn").click()
        assert "Bar 1" in page.locator("#songMetronomeBtn").inner_text()
        page.locator("#songMetronomeBtn").click()
        assert "Off" in page.locator("#songMetronomeBtn").inner_text()
        page.locator("#songPreviewBtn").click()
        page.wait_for_timeout(160)
        assert "Stop Song" in page.locator("#songPreviewBtn").inner_text()
        page.locator("#songPreviewBtn").click()
        assert "Play Song" in page.locator("#songPreviewBtn").inner_text()
        print("  PASS  Expressive Two-Hand Song Player (styles, 75% speed, Play/Stop) & Gapped Metronome")

        # 2c. Verify Piano Waterfall View, Full-Screen Waterfall & 61/88-Key Full Keyboard View
        assert page.locator("#waterfallWrap").is_hidden(), "Waterfall should start closed by default"
        page.locator("#waterfallBtn").click()
        assert page.locator("#waterfallWrap").is_visible(), "Waterfall should open on click"
        page.locator('#pianoKeys button[data-midi="60"]').click()
        page.wait_for_timeout(100)
        wf_box = page.locator("#waterfallCanvas").bounding_box()
        pk_box = page.locator("#pianoKeys").bounding_box()
        assert wf_box and pk_box, "Waterfall canvas and piano keys should have bounding boxes"
        assert abs(wf_box["width"] - pk_box["width"]) <= 2, f"Waterfall width ({wf_box['width']}) must align with piano ({pk_box['width']})"
        page.locator("#waterfallSizeBtn").click()
        page.wait_for_timeout(80)
        wf_tall = page.locator("#waterfallCanvas").bounding_box()
        assert wf_tall["height"] > wf_box["height"] + 50, "Tall toggle should expand waterfall height"

        # Switch keyboard range: 2.5 Oct -> 61-Key -> 88-Key (A0 to C8)
        page.locator("#keyRangeBtn").click()
        assert page.locator("#pianoKeys button").count() == 61, "Expected 61 keys in 61-Key mode"
        page.locator("#keyRangeBtn").click()
        assert page.locator("#pianoKeys button").count() == 88, "Expected 88 keys in full 88-Key mode"

        # Enter Full-Screen Waterfall with 88-Key keyboard
        page.locator("#waterfallFullBtn").click()
        page.wait_for_timeout(150)
        assert "is-waterfall-full" in (page.locator("#pianoDock").get_attribute("class") or "")
        wf_full = page.locator("#waterfallCanvas").bounding_box()
        pk_full = page.locator("#pianoKeys").bounding_box()
        assert wf_full["height"] > 400, f"Full-screen waterfall should fill viewport, got height={wf_full['height']}"
        assert abs(wf_full["width"] - pk_full["width"]) <= 2, "Full-screen waterfall width must match 88-key piano"
        page.locator('#pianoKeys button[data-midi="21"]').click()
        page.locator('#pianoKeys button[data-midi="108"]').click()
        page.wait_for_timeout(80)
        page.locator("#waterfallFullBtn").click()
        page.wait_for_timeout(80)
        assert "is-waterfall-full" not in (page.locator("#pianoDock").get_attribute("class") or "")
        page.locator("#keyRangeBtn").click()  # Cycle back to 2.5 Oct for remaining tests
        assert page.locator("#pianoKeys button").count() == 29
        page.locator("#waterfallCloseBtn").click()
        assert page.locator("#waterfallWrap").is_hidden(), "Waterfall should close on ✕ click"
        print("  PASS  Full-Screen Waterfall & 61/88-Key Full Keyboard View")

        # 3. Verify Real DSP Audio Analyzer (Demo Track -> Key + Chords -> Lesson)
        page.locator('.main-tab-btn[data-tab="audio"]').click()
        page.locator("#demoPopAudioBtn").click()
        page.wait_for_selector("#audioResultBox:not(.hidden)", timeout=8000)
        stats = page.locator("#audioResultStats").inner_text()
        assert "C Major" in stats, f"Expected C Major from demo track, got: {stats}"
        assert page.locator("#audioChordChips button").count() >= 4
        page.screenshot(path=f"{SCREENSHOT_DIR}/03_audio_analyzer.png", full_page=False)

        # Test Song Title / Link Matching
        page.locator("#mediaUrlInput").fill("Radiohead Creep")
        page.locator("#analyzeLinkBtn").click()
        page.wait_for_selector("#openMatchedSongBtn", timeout=4000)
        print("  PASS  Real client-side Audio DSP analyzer & Song/Link matcher")

        # Turn DSP analyzed track into a 4-stage lesson
        page.locator("#audioToLessonBtn").click()
        assert "Demo Track" in page.locator("#songHeaderTitle").inner_text()
        print("  PASS  Audio track -> 4-stage interactive Song Lesson conversion")

        # 4. Verify Free Jam, Chord Compass, Quick Chord Finder & Ask Coach
        page.locator('.main-tab-btn[data-tab="jam"]').click()
        page.locator("#clearBtn").click()
        page.locator("#jamSuggestionsGrid button").first.click()
        assert page.locator("#trailChips button").count() >= 1
        assert "Key:" in page.locator("#jamDetectedKeyPill").inner_text()
        page.locator("#jamDetectedKeyPill").click()
        assert "Home chord" in page.locator("#pianoStatus").inner_text()
        page.locator("#jamSongInput").fill("Hey Jude")
        assert 'Coach knows: "Hey Jude"' in page.locator("#jamSongContextBadge").inner_text()
        page.locator("#jamSongInput").fill("Vienna")
        assert "Chart linked: Vienna" in page.locator("#jamSongContextBadge").inner_text()
        page.locator("#jamSongClearBtn").click()
        assert page.locator("#jamSongContextBadge").is_hidden()
        page.locator("#coachAskInput").fill("How do I make this sound jazzier?")
        page.locator("#coachAskBtn").click()
        assert len(page.locator("#coachAskOutput").inner_text().strip()) > 30
        assert page.locator('#coachAskOutput button[data-pill-type="chord"]').count() >= 2, "Expected interactive chord pills in coach output"
        page.locator('#coachAskOutput button[data-pill-type="chord"]').first.click()
        assert "highlighted on piano" in page.locator("#pianoStatus").inner_text()
        page.screenshot(path=f"{SCREENSHOT_DIR}/04_free_jam.png", full_page=False)

        # Open hidden Tools bar -> Test Quick Chord Finder Drawer
        page.locator("#toggleToolsBarBtn").click()
        page.locator("#finderToggleBtn").click()
        page.locator('.finder-root[data-pc="3"]').click()  # Eb
        page.locator('.finder-qual[data-q="m7b5"]').click()
        assert "Ebm7b5" in page.locator("#finderFormula").inner_text()
        page.locator("#finderCloseBtn").click()
        print("  PASS  Free Jam compass, Ask Coach & Quick Chord Finder")

        # 4b. Verify Gemini 4 Hydrogen Song Title Lookup (Google Search Grounded) & Photo/PDF Scanner
        captured_requests = []
        def mock_gemini_route(route):
            req = route.request
            body = json.loads(req.post_data or "{}")
            captured_requests.append({"url": req.url, "body": body})
            is_vision = any("inline_data" in p for p in body.get("contents", [{}])[0].get("parts", []))
            if is_vision:
                reply_text = "{title: Scanned Ballad}\n{artist: Songbook}\n{key: G}\n{tempo: 78}\n[Verse]\n| G | D/F# | Em7 | C |\n\nCOACH_NOTE:\nThe bass walks smoothly down from G through F# to E."
                resp = {"candidates": [{"content": {"parts": [{"thought": True, "text": "reading image"}, {"text": reply_text}]}}]}
            else:
                reply_text = "```chordpro\n{title: Hey Jude}\n{artist: The Beatles}\n{key: F}\n{tempo: 74}\n[Verse]\n| F | C | C7 | F |\n[Chorus]\n| Bb | F/A | Gm7 | C7 | F |\n```\n\nCOACH_NOTE:\nSmooth bass walkdown from Bb to F gives this anthem its warm lift."
                resp = {
                    "candidates": [{
                        "content": {"parts": [{"thought": True, "text": "searching chords"}, {"text": reply_text}]},
                        "groundingMetadata": {
                            "groundingChunks": [{"web": {"uri": "https://example.com/hey-jude", "title": "Hey Jude Piano Chords"}}]
                        }
                    }]
                }
            route.fulfill(status=200, content_type="application/json", body=json.dumps(resp))

        page.route("**/generativelanguage.googleapis.com/**", mock_gemini_route)

        # Save a test API key via Settings panel (toolsBar is already open from step 4)
        page.locator("#settingsBtn").click()
        assert "gemini-4-hydrogen" in page.locator("#aiProviderSelect").inner_text()
        page.locator("#aiKeyInput").fill("test-gemini-key")
        page.locator("#saveSettingsBtn").click()

        # Run grounded Song Title Lookup in Import tab
        page.locator('.main-tab-btn[data-tab="audio"]').click()
        page.locator("#mediaUrlInput").fill("Hey Jude Beatles")
        page.locator("#analyzeLinkBtn").click()
        page.wait_for_selector("#openAiSongBtn", timeout=5000)
        assert "Google Search Grounded" in page.locator("#linkResultBox").inner_text()
        assert "Hey Jude Piano Chords" in page.locator("#linkResultBox").inner_text()
        assert len(captured_requests) == 1
        assert "/models/gemini-4-hydrogen:generateContent" in captured_requests[0]["url"]
        assert captured_requests[0]["body"]["generationConfig"]["thinkingConfig"]["thinkingLevel"] == "LOW"
        assert captured_requests[0]["body"]["tools"] == [{"google_search": {}}]

        # Run Photo/PDF Chord Sheet Scanner with a 1x1 PNG
        tiny_png = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=")
        page.locator("#sheetPhotoInput").set_input_files({"name": "chart.png", "mimeType": "image/png", "buffer": tiny_png})
        page.wait_for_function("document.querySelector('#linkResultBox')?.innerText?.includes('Scanned via Vision')", timeout=5000)
        assert len(captured_requests) == 2
        assert captured_requests[1]["body"]["generationConfig"]["thinkingConfig"]["thinkingLevel"] == "MEDIUM"
        assert any("inline_data" in p for p in captured_requests[1]["body"]["contents"][0]["parts"])
        page.locator("#openAiSongBtn").click()
        assert "Scanned Ballad" in page.locator("#songHeaderTitle").inner_text()
        print("  PASS  Gemini 4 Hydrogen grounded Song Lookup & Photo/PDF Vision Scanner")

        # 5. Verify iPhone 16e Mobile Viewport (390x844) has no horizontal overflow
        mobile_page = browser.new_page(viewport={"width": 390, "height": 844})
        mobile_page.on("pageerror", lambda err: errors.append(f"MOBILE PAGEERROR: {err}"))
        mobile_page.goto(url, wait_until="domcontentloaded")
        mobile_page.wait_for_selector("#pianoKeys button")
        overflow = mobile_page.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
        assert overflow <= 2, f"Mobile horizontal overflow detected: {overflow}px"
        mobile_page.screenshot(path=f"{SCREENSHOT_DIR}/05_iphone16e_mobile.png", full_page=False)
        print(f"  PASS  iPhone 16e mobile viewport (390x844) zero overflow ({overflow}px)")

        browser.close()

    httpd.shutdown()
    if errors:
        print("FAIL  Browser errors encountered:")
        for e in errors:
            print("  ", e)
        raise SystemExit(1)
    print("\nALL E2E PLAYWRIGHT TESTS PASSED WITH ZERO ERRORS!")


if __name__ == "__main__":
    run_tests()
