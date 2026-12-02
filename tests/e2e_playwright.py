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
        browser = p.chromium.launch(executable_path="/usr/bin/google-chrome", headless=True, args=["--disable-dev-shm-usage"])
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

        # 1. Verify Handel #librarySelect isolation, Handel tab isolation & 60s Placement Check (before Unit 1 completion)
        # 1a. Selecting Handel song via #librarySelect in Songs tab -> MUST isolate to Kid (Adult stays 0 takes!)
        page.locator('.main-tab-btn[data-tab="sheet"]').click()
        page.locator("#toggleEditorBtn").click()
        page.locator("#librarySelect").select_option("0")
        page.locator("#clearBtn").click()
        page.locator("#recBtn").click()
        for midi in [60, 64, 67]:
            page.locator(f'#pianoKeys button[data-midi="{midi}"]').click()
            page.wait_for_timeout(100)
        page.locator("#recBtn").click()
        assert page.locator("#coachReviewCard").is_visible()
        page.locator("#recClearBtn").click()

        # 1b. Record a take on Handel tab -> MUST also stay isolated from Adult profile
        page.locator('.main-tab-btn[data-tab="handel"]').click()
        page.locator("#clearBtn").click()
        page.locator("#recBtn").click()
        for midi in [60, 64, 67]:
            page.locator(f'#pianoKeys button[data-midi="{midi}"]').click()
            page.wait_for_timeout(100)
        page.locator("#recBtn").click()
        assert page.locator("#coachReviewCard").is_visible()
        assert len(page.locator("#coachWinText").inner_text().strip()) > 10
        page.locator("#recClearBtn").click()

        # Switch to Course tab -> Adult Skill Profile MUST still have 0 takes!
        page.locator('.main-tab-btn[data-tab="coach"]').click()
        page.locator("#toggleSkillProfileBtn").click()
        assert page.locator("#skillProfileDrawer").is_visible()
        assert "0 takes analyzed" in page.locator("#skillProfileTakesCount").inner_text(), "Handel tab & #librarySelect Handel song must NOT pollute Adult profile"

        # 1c. Run 60-Second Placement Check while sitting on L1U1 (0/24 Units) -> MUST NOT falsely mark L1U1 'done' or desync X/24!
        page.locator("#placementCheckBtn").click()
        assert page.locator("#placementPanel").is_visible()
        page.locator("#placementStartBtn").click()
        for chord in ([60, 64, 67], [59, 62, 67], [60, 64, 69]):
            for midi in chord:
                page.locator(f'#pianoKeys button[data-midi="{midi}"]').click()
            page.wait_for_timeout(200)
            page.locator("#clearBtn").click()
        page.locator("#placementStopBtn").click()
        assert page.locator("#placementResultBox").is_visible(), "Placement result should appear after stopping"
        assert "Placed at Level" in page.locator("#placementHeadline").inner_text()
        assert ".." not in page.locator("#placementReason").inner_text(), "Placement reason must not have double periods"
        assert "0/24 Units" in page.locator("#topStreakPill").inner_text(), "Placement Check must NOT desync topStreakPill"
        assert "0 / 24" in page.locator("#coachProgressText").inner_text(), "Placement Check must NOT desync coachProgressText"
        l1u1_text = page.locator('#level1Grid button[data-unit-id="L1U1"]').text_content() or ""
        assert "L1U1" in l1u1_text and "✓" not in l1u1_text, f"Placement Check must NOT falsely mark L1U1 done, got: {l1u1_text}"
        saved_after_place = page.evaluate("JSON.parse(localStorage.getItem('keysense_coach_v1') || '{}')")
        assert saved_after_place.get("skillProfiles", {}).get("adult", {}).get("unitMastery", {}).get("L1U1", {}).get("status") != "done", "Placement Check must not mark L1U1 done in adult unitMastery"
        assert saved_after_place.get("skillProfiles", {}).get("kid", {}).get("takesAnalyzed", 0) == 2, "Handel tab + #librarySelect Handel takes must route to kid profile"
        page.locator("#placementJumpBtn").click()
        assert page.locator("#placementPanel").is_hidden()
        page.locator("#recClearBtn").click()
        page.locator("#toggleSkillProfileBtn").click()

        # 1d. 4-Level Adaptive Course (24 Units) Roadmap Switching & Unit 1 Play-Through
        page.locator("#toggleRoadmapBtn").click()
        assert page.locator("#level1Grid button").count() == 6, "Level 1 should have 6 units"
        assert page.locator("#level2Grid button").count() == 6, "Level 2 should have 6 units"
        assert page.locator("#level3Grid button").count() == 6, "Level 3 should have 6 units"
        assert page.locator("#level4Grid button").count() == 6, "Level 4 should have 6 units"
        # Switch across levels (L4U1 -> back to L1U1)
        page.locator('#level4Grid button[data-unit-id="L4U1"]').click()
        assert "Level 4" in page.locator("#lessonDayBadge").inner_text()
        page.locator("#toggleRoadmapBtn").click()
        page.locator('#level1Grid button[data-unit-id="L1U1"]').click()
        assert "Finding Home" in page.locator("#lessonTitle").inner_text()

        # Screenshot 1: Coach View
        page.screenshot(path=f"{SCREENSHOT_DIR}/01_coach_desktop.png", full_page=False)

        # Play C4 (60), E4 (64), G4 (67) to pass Unit 1 Step 1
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

        # Play C Major again to complete Unit 1
        page.locator('#pianoKeys button[data-midi="60"]').click()
        page.locator('#pianoKeys button[data-midi="64"]').click()
        page.locator('#pianoKeys button[data-midi="67"]').click()
        page.wait_for_timeout(300)
        assert "1/24 Units" in page.locator("#topStreakPill").inner_text()
        print("  PASS  4-Level / 24-Unit Course roadmap switching & Unit 1 completion")

        # 1e. Record a Course take -> updates Adult Skill Profile + Gut-Check deduplication across #jamSongInput re-analysis
        page.locator("#toggleSkillProfileBtn").click()
        page.locator("#clearBtn").click()
        page.locator("#recBtn").click()
        for midi in [60, 64, 67]:
            page.locator(f'#pianoKeys button[data-midi="{midi}"]').click()
        page.wait_for_timeout(300)
        page.locator("#clearBtn").click()
        for midi in [59, 62, 67]:
            page.locator(f'#pianoKeys button[data-midi="{midi}"]').click()
        page.wait_for_timeout(150)
        page.locator("#recBtn").click()
        assert page.locator("#coachReviewCard").is_visible()
        assert len(page.locator("#coachWinText").inner_text().strip()) > 10, "Win text must remain immediately visible alongside Gut-Check"
        page.locator('.gut-check-btn[data-feel="smooth"]').click()
        assert page.locator("#coachGutFeedback").is_visible()
        assert len(page.locator("#coachGutFeedback").inner_text().strip()) > 10
        assert "2 takes analyzed" in page.locator("#skillProfileTakesCount").inner_text()
        assert "%" in page.locator('#skillPillarsGrid [data-pillar="groove"]').inner_text()
        assert "(1/1)" in page.locator("#skillProfileGutBadge").inner_text() or "(0/1)" in page.locator("#skillProfileGutBadge").inner_text()

        # Re-analyze the same take via #jamSongInput & #jamSongClearBtn -> MUST NOT double-count gutChecks!
        page.locator('.main-tab-btn[data-tab="jam"]').click()
        page.locator("#jamSongInput").fill("Vienna")
        page.locator('.gut-check-btn[data-feel="rushed"]').click()
        page.locator("#jamSongClearBtn").click()
        page.locator('.gut-check-btn[data-feel="fuzzy"]').click()
        page.locator('.main-tab-btn[data-tab="coach"]').click()
        gut_badge_after = page.locator("#skillProfileGutBadge").inner_text()
        assert "/1)" in gut_badge_after, f"Re-analyzing via #jamSongInput must NOT double-count gutChecks, got: {gut_badge_after}"
        page.locator("#recClearBtn").click()

        # Cross-tab Kid Handel take Gut-Check + Kid Reset Progress -> MUST NOT contaminate Adult gutChecks or wipe Adult 1/24 Units!
        page.locator('.main-tab-btn[data-tab="handel"]').click()
        page.locator("#clearBtn").click()
        page.locator("#recBtn").click()
        for midi in [60, 64, 67]:
            page.locator(f'#pianoKeys button[data-midi="{midi}"]').click()
            page.wait_for_timeout(80)
        page.locator("#recBtn").click()
        page.locator('.main-tab-btn[data-tab="coach"]').click()
        page.locator('.gut-check-btn[data-feel="smooth"]').click()
        assert "/1)" in page.locator("#skillProfileGutBadge").inner_text(), "Cross-tab Kid take Gut-Check must NOT credit Adult profile"
        page.locator("#recClearBtn").click()
        page.locator("#toggleToolsBarBtn").click()
        page.locator("#profileToggleBtn").click()
        assert "Profile: Kid" in page.locator("#profileToggleBtn").inner_text()
        assert "0/24 Units" in page.locator("#topStreakPill").inner_text(), "Kid profile must have isolated unit completion count"
        page.locator("#settingsBtn").click()
        page.locator("#resetProgressBtn").click()
        page.locator("#profileToggleBtn").click()
        assert "Profile: Adult" in page.locator("#profileToggleBtn").inner_text()
        assert "1/24 Units" in page.locator("#topStreakPill").inner_text(), "Resetting Kid profile must NOT wipe Adult's 1/24 Units"
        page.locator("#toggleToolsBarBtn").click()
        page.locator("#toggleSkillProfileBtn").click()

        # 1f. Today's Interleaved Session Runner + Audiate First + Adaptive Cue Fading + Course Navigation
        assert not page.locator("#todaySessionBody").is_visible(), "Today's Session should start collapsed so the active lesson fits on tablets"
        page.locator("#toggleSessionCardBtn").click()
        assert page.locator("#todaySessionBody").is_visible(), "Clicking Show should expand Today's Session"
        assert page.locator("#sessionBlocksGrid button").count() == 4, "Interleaved session should show 4 blocks"
        assert page.locator('#sessionBlocksGrid button[data-active="true"]').count() == 0, "No session block should be highlighted before user clicks one"
        page.locator("#lessonAudiateBtn").click()
        assert "Audiate Again" in page.locator("#lessonAudiateBtn").inner_text()
        page.locator("#cueFadeBadge").click()
        assert "Ghost" in page.locator("#cueFadeBadge").inner_text()
        assert "cue-ghost" in (page.locator("#pianoKeys").get_attribute("class") or "")
        page.locator("#cueFadeBadge").click()
        assert "Memory" in page.locator("#cueFadeBadge").inner_text()
        assert "cue-memory" in (page.locator("#pianoKeys").get_attribute("class") or "")
        page.locator("#cueFadeBadge").click()
        assert "Full" in page.locator("#cueFadeBadge").inner_text()
        page.locator('#sessionBlocksGrid button[data-session-block="retrieval"]').click()
        assert page.locator('#sessionBlocksGrid button[data-active="true"]').count() == 1, "Only the clicked session block should be highlighted"
        assert page.locator('#sessionBlocksGrid button[data-session-block="retrieval"]').get_attribute("data-active") == "true"
        assert "Memory" in page.locator("#cueFadeBadge").inner_text(), "Cold Retrieval block should engage Memory cues"
        page.locator("#cueFadeBadge").click()  # restore Full
        page.locator("#toggleSessionCardBtn").click()  # collapse again

        # Verify 1-tap Course navigation: Next Unit, Prev Step across unit boundary, Prev Unit, and Jump to Unit 1
        if not page.locator("#courseFirstUnitBtn").is_disabled():
            page.locator("#courseFirstUnitBtn").click()
        assert "Level 1 · Unit 1" in page.locator("#lessonDayBadge").inner_text()
        assert page.locator("#courseFirstUnitBtn").is_disabled(), "⏮ Unit 1 should be disabled when already on Level 1 · Unit 1 Step 1"
        assert page.locator("#coursePrevUnitBtn").is_disabled(), "← Prev Unit should be disabled on Unit 1"
        page.locator("#courseNextUnitBtn").click()
        assert "Level 1 · Unit 2" in page.locator("#lessonDayBadge").inner_text()
        page.locator("#lessonPrevStepBtn").click()
        assert "Level 1 · Unit 1" in page.locator("#lessonDayBadge").inner_text(), "Prev Step from Step 1 of Unit 2 should step back into Unit 1"
        page.locator("#courseNextUnitBtn").click()
        page.locator("#courseNextUnitBtn").click()
        assert "Level 1 · Unit 3" in page.locator("#lessonDayBadge").inner_text()
        page.locator("#coursePrevUnitBtn").click()
        assert "Level 1 · Unit 2" in page.locator("#lessonDayBadge").inner_text()
        page.locator("#courseFirstUnitBtn").click()
        assert "Level 1 · Unit 1" in page.locator("#lessonDayBadge").inner_text()
        assert page.locator("#courseFirstUnitBtn").is_disabled(), "⏮ Unit 1 should be disabled again at Level 1 · Unit 1 Step 1"
        print("  PASS  Skill Profile, Handel/#librarySelect isolation, 60s Placement, Interleaved Session, Active-only highlight, Course Nav & Cue Fade")

        # 1g. Phase 2: Repertoire Piece Player (Bach Minuet in G, Wait-Mode, Cue Fading, .mid Upload)
        page.locator("#toggleRoadmapBtn").click()
        page.locator('#level2Grid button[data-unit-id="L2U6"]').click()
        assert page.locator("#repertoirePanel").is_visible(), "Repertoire Panel should auto-open on L2U6 (Bach Minuet in G)"
        assert "Minuet in G Major" in page.locator("#repPieceTitle").inner_text()
        assert "3/4" in page.locator("#repPieceMeta").inner_text()
        assert page.locator("#repLoopChips button").count() == 5, "Should show Full Piece + 4 four-bar loop chips"
        assert page.locator("#repSheetMusicWrap").is_visible(), "Grand Staff Sheet Music should be visible by default in Both mode"
        assert page.locator('#repSheetMusicBody [data-sheet-system]').count() == 4, "Full 16-bar Bach Minuet should render 4 systems"

        # Toggle RH, Wait, 75%, Bars 1-4 loop -> Start Wait-Mode Practice
        page.locator('.rep-hand-btn[data-hand="rh"]').click()
        page.locator('.rep-mode-btn[data-mode="wait"]').click()
        page.locator('.rep-speed-btn[data-speed="0.75"]').click()
        page.locator('#repLoopChips button[data-rep-section="0"]').click()
        assert page.locator('#repSheetMusicBody [data-sheet-system]').count() == 1, "Bars 1-4 loop should render 1 clean system"
        assert page.locator('#repSheetMusicBody .sheet-note-label').count() > 0, "Full cue mode should show note letters on sheet music"
        page.locator("#repStartBtn").click()
        assert page.locator("#waterfallWrap").is_visible(), "Wait-Mode Practice should auto-open Waterfall in Both mode"
        assert page.locator('#repSheetMusicBody [data-note-state="active"]').count() >= 1, "Wait-Mode should highlight active target note on staff"
        prompt0 = page.locator("#repLivePrompt").inner_text()
        assert "Slice 1/" in prompt0 and "D5" in prompt0, f"Expected Slice 1 targeting D5, got: {prompt0}"

        # Click exact target key D5 (74) -> advances to Slice 2 (G4 = 67) -> click G4 -> advances to Slice 3 (A4 = 69)
        page.locator('#pianoKeys button[data-midi="74"]').click()
        prompt1 = page.locator("#repLivePrompt").inner_text()
        assert "Slice 2/" in prompt1 and "G4" in prompt1, f"Expected Slice 2 targeting G4 after D5 hit, got: {prompt1}"
        assert page.locator('#repSheetMusicBody [data-note-state="done"]').count() >= 1, "Played note should turn green (done) on staff"
        page.locator('#pianoKeys button[data-midi="67"]').click()
        prompt2 = page.locator("#repLivePrompt").inner_text()
        assert "Slice 3/" in prompt2 and "A4" in prompt2, f"Expected Slice 3 targeting A4 after G4 hit, got: {prompt2}"

        # Verify Adaptive Cue Fading badge cycling (Full -> Ghost -> Memory -> Full) on both piano & sheet music
        page.locator("#repCueFadeBadge").click()
        assert "Ghost" in page.locator("#repCueFadeBadge").inner_text()
        assert "cue-ghost" in (page.locator("#pianoKeys").get_attribute("class") or "")
        page.locator("#repCueFadeBadge").click()
        assert "Memory" in page.locator("#repCueFadeBadge").inner_text()
        assert "cue-memory" in (page.locator("#pianoKeys").get_attribute("class") or "")
        assert page.locator('#repSheetMusicBody .sheet-note-label').count() == 0, "Memory mode should hide all note letters on sheet music"
        page.locator("#repCueFadeBadge").click()
        assert "Full" in page.locator("#repCueFadeBadge").inner_text()
        assert page.locator('#repSheetMusicBody .sheet-note-label').count() > 0, "Full mode should restore note letters on sheet music"

        # Verify Live Theory Connections: Roman numerals on staff, live Bar spotlight, Theory: On/Off toggle & Course Unit jump + Return
        assert page.locator("#repTheoryCard").is_visible(), "Theory card should be visible by default"
        assert "Bar 1" in page.locator("#repTheorySpotlight").inner_text(), "Wait-Mode should spotlight Bar 1 harmony live"
        assert page.locator('#repSheetMusicBody .sheet-theory-tag').count() > 0, "Theory: On must render Roman numerals on Repertoire staff"
        page.locator("#repTheoryToggleBtn").click()
        assert "Theory: Off" in page.locator("#repTheoryToggleBtn").inner_text()
        assert page.locator("#repTheoryCard").is_hidden()
        assert page.locator('#repSheetMusicBody .sheet-theory-tag').count() == 0, "Theory: Off must hide Roman numerals on staff"
        page.locator("#repTheoryToggleBtn").click()
        assert "Theory: On" in page.locator("#repTheoryToggleBtn").inner_text()
        assert page.locator('#repTheoryUnits button').count() >= 3

        # Verify Sheet / Waterfall / Both view toggle
        page.locator('.rep-view-btn[data-view="waterfall"]').click()
        assert page.locator("#repSheetMusicWrap").is_hidden(), "Waterfall-only view should hide sheet music"
        page.locator('.rep-view-btn[data-view="sheet"]').click()
        assert page.locator("#repSheetMusicWrap").is_visible(), "Sheet-only view should show sheet music"
        assert page.locator("#waterfallWrap").is_hidden(), "Sheet-only view should close Waterfall"
        page.locator('.rep-view-btn[data-view="both"]').click()
        assert page.locator("#repSheetMusicWrap").is_visible() and page.locator("#waterfallWrap").is_visible()
        page.locator("#repStartBtn").click()  # stop practice

        # Click a connected Theory Course chip -> jumps to that lesson with 1-tap Back button -> returns to Bach Minuet
        page.locator('#repTheoryUnits button').first.click()
        assert page.locator("#returnToSourceBtn").is_visible(), "Jumping from a piece to a theory lesson should show Back to Piece button"
        assert "Minuet" in page.locator("#returnToSourceBtn").inner_text()
        page.locator("#returnToSourceBtn").click()
        assert page.locator("#repertoirePanel").is_visible() and "Minuet in G Major" in page.locator("#repPieceTitle").inner_text()

        # Verify .mid upload (#repUploadMidInput) with a valid generated SMF Format 0 buffer
        mid_bytes = bytes([
            0x4d, 0x54, 0x68, 0x64, 0x00, 0x00, 0x00, 0x06, 0x00, 0x00, 0x00, 0x01, 0x01, 0xe0,
            0x4d, 0x54, 0x72, 0x6b, 0x00, 0x00, 0x00, 0x1d,
            0x00, 0xff, 0x51, 0x03, 0x07, 0xa1, 0x20,
            0x00, 0x90, 0x3c, 0x58,
            0x83, 0x60, 0x80, 0x3c, 0x00,
            0x00, 0x90, 0x40, 0x5c,
            0x83, 0x60, 0x80, 0x40, 0x00,
            0x00, 0xff, 0x2f, 0x00,
        ])
        page.locator("#repUploadMidInput").set_input_files({"name": "custom_etude.mid", "mimeType": "audio/midi", "buffer": mid_bytes})
        page.wait_for_function("document.querySelector('#repPieceTitle')?.innerText?.includes('custom_etude')", timeout=4000)
        assert "Imported MIDI" in page.locator("#repPieceMeta").inner_text()
        page.screenshot(path=f"{SCREENSHOT_DIR}/01b_repertoire_player.png", full_page=False)

        # Verify imported .mid Flow-Mode run updates Adult Skill Profile WITHOUT polluting active unit L2U6 unitMastery
        before_flow = page.evaluate("""() => {
            const raw = JSON.parse(localStorage.getItem('keysense_coach_v1') || '{}');
            const adult = raw.skillProfiles?.adult || {};
            return {
                takes: adult.takesAnalyzed || 0,
                l2u6Mastery: adult.unitMastery?.L2U6 || null,
            };
        }""")
        page.locator('.rep-hand-btn[data-hand="both"]').click()
        page.locator('.rep-mode-btn[data-mode="flow"]').click()
        page.locator("#repStartBtn").click()
        page.locator('#pianoKeys button[data-midi="60"]').click()
        page.wait_for_timeout(120)
        page.locator('#pianoKeys button[data-midi="64"]').click()
        page.wait_for_timeout(80)
        page.locator("#repStartBtn").click()  # finishes Flow-Mode run (2 notes played)
        after_flow = page.evaluate("""() => {
            const raw = JSON.parse(localStorage.getItem('keysense_coach_v1') || '{}');
            const adult = raw.skillProfiles?.adult || {};
            return {
                takes: adult.takesAnalyzed || 0,
                l2u6Mastery: adult.unitMastery?.L2U6 || null,
            };
        }""")
        assert after_flow["takes"] == before_flow["takes"] + 1, f"Expected Flow-Mode to increment Adult takesAnalyzed: {before_flow} -> {after_flow}"
        assert after_flow["l2u6Mastery"] == before_flow["l2u6Mastery"], f"Imported .mid Flow-Mode must NOT pollute L2U6 unitMastery: {after_flow['l2u6Mastery']}"

        # Verify Wait-Mode clean pass persists repPassCounts across page.reload()
        page.locator('.rep-mode-btn[data-mode="wait"]').click()
        page.locator("#repStartBtn").click()
        page.locator('#pianoKeys button[data-midi="60"]').click()
        page.locator('#pianoKeys button[data-midi="64"]').click()
        saved_passes_before = page.evaluate("JSON.parse(localStorage.getItem('keysense_coach_v1') || '{}').repPassCounts || {}")
        adult_pass_keys = [k for k, v in saved_passes_before.items() if k.startswith("adult:") and v >= 1]
        assert len(adult_pass_keys) >= 1, f"Expected adult repPassCounts entry >= 1, got: {saved_passes_before}"

        page.reload(wait_until="domcontentloaded")
        page.wait_for_selector("#pianoKeys button")
        saved_passes_after = page.evaluate("JSON.parse(localStorage.getItem('keysense_coach_v1') || '{}').repPassCounts || {}")
        for k in adult_pass_keys:
            assert saved_passes_after.get(k) == saved_passes_before.get(k), f"repPassCounts[{k}] did not persist across reload"

        # Verify Kid Reset Progress isolates Adult repPassCounts while resetting Kid cue mode to Full and clearing imported .mid
        page.locator('.main-tab-btn[data-tab="coach"]').click()
        page.locator("#toggleToolsBarBtn").click()
        page.locator("#profileToggleBtn").click()  # switch to Kid
        assert "Kid" in page.locator("#profileToggleBtn").inner_text()
        page.locator("#repUploadMidInput").set_input_files({"name": "kid_etude.mid", "mimeType": "audio/midi", "buffer": mid_bytes})
        page.wait_for_function("document.querySelector('#repPieceTitle')?.innerText?.includes('kid_etude')", timeout=4000)
        page.locator("#repCueFadeBadge").click()  # Full -> Ghost
        assert "Ghost" in page.locator("#repCueFadeBadge").inner_text()
        page.locator("#settingsBtn").click()
        page.locator("#resetProgressBtn").click()
        assert "Full" in page.locator("#cueFadeBadge").inner_text(), "Reset Progress must reset cue mode back to Full"
        assert page.locator("#repertoirePanel").is_hidden(), "Reset Progress must clear imported .mid piece and return to L1U1"
        passes_after_kid_reset = page.evaluate("JSON.parse(localStorage.getItem('keysense_coach_v1') || '{}').repPassCounts || {}")
        for k in adult_pass_keys:
            assert passes_after_kid_reset.get(k) == saved_passes_before.get(k), f"Kid Reset Progress must preserve Adult repPassCounts[{k}]"
        assert not any(k.startswith("kid:") for k in passes_after_kid_reset.keys()), "Kid Reset Progress must clear kid:* repPassCounts"
        page.locator("#profileToggleBtn").click()  # switch back to Adult
        assert "Adult" in page.locator("#profileToggleBtn").inner_text()
        page.locator("#toggleToolsBarBtn").click()  # close Tools bar so downstream tests start clean
        if page.locator("#waterfallWrap").is_visible():
            page.locator("#waterfallCloseBtn").click()
        print("  PASS  Phase 2 Repertoire Piece Player (Bach Minuet Wait-Mode, Cue Fading, .mid upload, reload persistence, Reset Progress isolation)")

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

        # 2b-song. Verify Expressive Two-Hand Song Player, Chords vs Sheet Music Switcher & Gapped Metronome in Stage 4
        page.locator('.song-stage-btn[data-stage="play"]').click()
        assert page.locator("#songPlayBars").is_visible(), "Stage 4 should open cleanly in Chords view"
        assert page.locator("#songSheetMusicWrap").is_hidden(), "Chords view and Sheet Music must NOT stack on top of each other"
        page.locator('.song-view-btn[data-song-view="sheet"]').click()
        assert page.locator("#songSheetMusicWrap").is_visible(), "Sheet Music view should show Grand Staff"
        assert page.locator("#songPlayBars").is_hidden(), "Sheet Music view must hide Chord Chart so they never stack"
        assert page.locator('#songSheetMusicBody [data-sheet-system]').count() >= 1
        page.locator("#songStyleSelect").select_option("arpeggio")
        assert "Arpeggio" in page.locator("#songSheetMeta").inner_text(), "Changing style to Arpeggio should update sheet music header"
        page.locator("#songCueFadeBadge").click()  # Full -> Ghost
        page.locator("#songCueFadeBadge").click()  # Ghost -> Memory
        assert page.locator('#songSheetMusicBody .sheet-note-label').count() == 0, "Memory mode must hide note letters in Song sheet music"
        page.locator("#songCueFadeBadge").click()  # Memory -> Full
        assert page.locator('#songSheetMusicBody .sheet-note-label').count() > 0
        assert page.locator('#songSheetMusicBody .sheet-theory-tag').count() > 0, "Song staff should show Roman numerals when Theory: On"
        assert page.locator('#songPlayTheoryLinks button').count() >= 3, "Song Stage 4 should link to connected Course theory lessons"
        page.locator("#songTheoryToggleBtn").click()
        assert page.locator('#songSheetMusicBody .sheet-theory-tag').count() == 0, "Theory: Off should hide Roman numerals on Song staff"
        page.locator("#songTheoryToggleBtn").click()
        assert page.locator('#songSheetMusicBody .sheet-theory-tag').count() > 0
        page.locator('.song-view-btn[data-song-view="chords"]').click()
        assert page.locator("#songPlayBars").is_visible() and page.locator("#songSheetMusicWrap").is_hidden()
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
        print("  PASS  Expressive Two-Hand Song Player, Grand Staff Sheet Music (styles, Cue Fade, 75% speed) & Gapped Metronome")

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
        page.close()

        # 4c. Phase 3 E2E: AI Today's Custom Session, 4-Bar Micro-Etude JSON Generator & Saved Drills, Level-Matched Song Simplifier
        p3_page = browser.new_page(viewport={"width": 1280, "height": 900})
        p3_page.on("console", lambda msg: errors.append(f"P3 CONSOLE {msg.type}: {msg.text}") if msg.type == "error" else None)
        p3_page.on("pageerror", lambda err: errors.append(f"P3 PAGEERROR: {err}"))
        p3_page.goto(url, wait_until="domcontentloaded")
        p3_page.wait_for_selector("#pianoKeys button")

        # 4c-1: AI Plan without API key shows friendly inline tip (never crashes)
        p3_page.locator('.main-tab-btn[data-tab="coach"]').click()
        p3_page.locator("#aiSessionPlanBtn").click()
        assert p3_page.locator("#aiSessionPlanBox").is_visible()
        no_key_tip = p3_page.locator("#aiSessionPlanText").inner_text()
        assert "Tools" in no_key_tip and "AI Key" in no_key_tip, f"Expected friendly AI Key tip, got: {no_key_tip}"
        p3_page.locator("#aiSessionPlanCloseBtn").click()
        assert p3_page.locator("#aiSessionPlanBox").is_hidden()

        # Configure mocked Gemini 4 Hydrogen route & test API key
        p3_requests = []
        def mock_p3_gemini(route):
            req = route.request
            body = json.loads(req.post_data or "{}")
            p3_requests.append({"url": req.url, "body": body})
            gen_cfg = body.get("generationConfig", {})
            user_text = body.get("contents", [{}])[0].get("parts", [{}])[-1].get("text", "")
            if gen_cfg.get("responseMimeType") == "application/json":
                drill_json = {
                    "title": "Velvet C to G Glide",
                    "goal": "Let the top E4 sing cleanly over a warm C3 bass floor.",
                    "key": "C Major",
                    "bpm": 84,
                    "beatsPerMeasure": 4,
                    "notes": [
                        {"midi": 48, "beat": 0, "dur": 2, "vel": 62, "hand": "lh"},
                        {"midi": 64, "beat": 0, "dur": 1, "vel": 84, "hand": "rh"},
                        {"midi": 67, "beat": 1, "dur": 1, "vel": 86, "hand": "rh"},
                        {"midi": 65, "beat": 2, "dur": 2, "vel": 84, "hand": "rh"},
                        {"midi": 55, "beat": 4, "dur": 4, "vel": 64, "hand": "lh"},
                        {"midi": 62, "beat": 4, "dur": 2, "vel": 82, "hand": "rh"},
                        {"midi": 60, "beat": 6, "dur": 2, "vel": 84, "hand": "rh"},
                    ],
                    "pedal": [{"beat": 0, "value": 127}, {"beat": 3.8, "value": 0}],
                    "chordLabels": [{"beat": 0, "chord": "C"}, {"beat": 4, "chord": "G7"}],
                }
                resp = {
                    "candidates": [{
                        "content": {
                            "parts": [
                                {"thought": True, "text": "SECRET_THOUGHT_DRILL"},
                                {"text": json.dumps(drill_json)},
                            ]
                        }
                    }]
                }
            elif "Simplify this piano chord chart" in user_text:
                simp_reply = "```chordpro\n{title: Autumn Leaves (AI Easy)}\n{artist: Jazz Standard}\n[A Section]\n| Am | D | G | C |\n| F#dim | B | Em | Em |\n```\n\nCOACH_NOTE:\nLet each clean triad ring warmly before stepping to the next root."
                resp = {
                    "candidates": [{
                        "content": {
                            "parts": [
                                {"thought": True, "text": "SECRET_THOUGHT_SIMPLIFY"},
                                {"text": simp_reply},
                            ]
                        }
                    }]
                }
            else:
                plan_reply = "1. Warmup (3 min): Hear F/C → C7 bloom smoothly using voicing E3–G3–Bb3–C4.\n2. Core Skill (6 min): Let C4 ring softly under a singing melody.\n3. Cold Retrieval (6 min): Play Am7 → D7 from ear with calm pulse."
                resp = {
                    "candidates": [{
                        "content": {
                            "parts": [
                                {"thought": True, "text": "SECRET_THOUGHT_PLAN"},
                                {"text": plan_reply},
                            ]
                        }
                    }]
                }
            route.fulfill(status=200, content_type="application/json", body=json.dumps(resp))

        p3_page.route("**/generativelanguage.googleapis.com/**", mock_p3_gemini)

        p3_page.locator("#toggleToolsBarBtn").click()
        p3_page.locator("#settingsBtn").click()
        p3_page.locator("#aiKeyInput").fill("test-p3-gemini-key")
        p3_page.locator("#saveSettingsBtn").click()

        # 4c-2: AI Plan with mocked Gemini 4 Hydrogen -> filters thought, renders interactive music pills
        p3_page.locator("#aiSessionPlanBtn").click()
        p3_page.wait_for_selector('#aiSessionPlanText button[data-pill-type="chord"]', timeout=5000)
        plan_dom_text = p3_page.locator("#aiSessionPlanText").inner_text()
        assert "SECRET_THOUGHT_PLAN" not in plan_dom_text, "Thought parts must never render in AI Plan"
        assert p3_page.locator('#aiSessionPlanText button[data-pill-type="voicing"]').count() >= 1
        assert "/models/gemini-4-hydrogen:generateContent" in p3_requests[0]["url"]
        assert p3_requests[0]["body"]["generationConfig"]["thinkingConfig"]["thinkingLevel"] == "LOW"
        assert "tools" not in p3_requests[0]["body"]
        p3_page.locator('#aiSessionPlanText button[data-pill-type="chord"]').first.click()
        assert "highlighted on piano" in p3_page.locator("#pianoStatus").inner_text()

        # 4c-3: 4-Bar Micro-Etude JSON Generator -> Wait-Mode + Save Drill + Reload + Kid/Adult Isolation
        p3_page.locator("#aiCustomDrillBtn").click()
        p3_page.wait_for_selector("#repertoirePanel:not(.hidden)", timeout=5000)
        assert "Velvet C to G Glide" in p3_page.locator("#repPieceTitle").inner_text()
        assert "E4 sing cleanly" in p3_page.locator("#repAudiateCue").inner_text()
        drill_req = p3_requests[1]
        assert "/models/gemini-4-hydrogen:generateContent" in drill_req["url"]
        assert drill_req["body"]["generationConfig"]["thinkingConfig"]["thinkingLevel"] == "MEDIUM"
        assert drill_req["body"]["generationConfig"].get("responseMimeType") == "application/json"
        assert "tools" not in drill_req["body"], "JSON mode must NEVER send google_search tools"

        # Practice generated 4-bar drill in RH Wait-Mode & verify slice advancement
        p3_page.locator('.rep-hand-btn[data-hand="rh"]').click()
        p3_page.locator("#repStartBtn").click()
        assert "Slice 1/" in p3_page.locator("#repLivePrompt").inner_text()
        p3_page.locator('#pianoKeys button[data-midi="64"]').click()
        assert "Slice 2/" in p3_page.locator("#repLivePrompt").inner_text(), "Wait-Mode should advance to Slice 2 on E4 hit"
        p3_page.locator("#repStartBtn").click()

        # Save drill -> persists across reload -> isolated from Kid profile Reset Progress
        assert p3_page.locator("#repSaveDrillBtn").is_visible()
        p3_page.locator("#repSaveDrillBtn").click()
        assert "Saved" in p3_page.locator("#repSaveDrillBtn").inner_text()
        assert p3_page.locator("#savedDrillsRow").is_visible()
        assert "Velvet C to G Glide" in p3_page.locator("#savedDrillsChips").inner_text()

        p3_page.reload(wait_until="domcontentloaded")
        p3_page.wait_for_selector("#pianoKeys button")
        p3_page.locator('.main-tab-btn[data-tab="coach"]').click()
        assert p3_page.locator("#savedDrillsRow").is_visible(), "Saved AI drill must persist across reload"
        assert "Velvet C to G Glide" in p3_page.locator("#savedDrillsChips").inner_text()
        p3_page.locator('#savedDrillsChips button[data-saved-drill-id]').first.click()
        assert p3_page.locator("#repertoirePanel").is_visible()
        assert "Velvet C to G Glide" in p3_page.locator("#repPieceTitle").inner_text()

        # Switch to Kid profile -> Adult drill hidden; Kid Reset Progress must NOT delete Adult saved drill
        p3_page.locator("#toggleToolsBarBtn").click()
        p3_page.locator("#profileToggleBtn").click()
        assert "Kid" in p3_page.locator("#profileToggleBtn").inner_text()
        assert p3_page.locator("#savedDrillsRow").is_hidden(), "Adult saved drills must stay isolated from Kid profile"
        p3_page.locator("#settingsBtn").click()
        p3_page.locator("#resetProgressBtn").click()
        p3_page.locator("#profileToggleBtn").click()
        assert "Adult" in p3_page.locator("#profileToggleBtn").inner_text()
        assert p3_page.locator("#savedDrillsRow").is_visible(), "Kid Reset Progress must NEVER delete Adult saved drills"
        assert "Velvet C to G Glide" in p3_page.locator("#savedDrillsChips").inner_text()

        # 4c-4: Level-Matched Song Simplifier (Offline dropdown + 1-tap Original restore + AI Simplify)
        p3_page.locator('.main-tab-btn[data-tab="sheet"]').click()
        p3_page.locator("#toggleEditorBtn").click()
        autumn_opt_val = p3_page.evaluate("""() => {
            const sel = document.getElementById('librarySelect');
            const opt = [...sel.options].find(o => o.textContent.includes('Autumn Leaves'));
            return opt ? opt.value : '';
        }""")
        assert autumn_opt_val != "", "Autumn Leaves must exist in librarySelect"
        p3_page.locator("#librarySelect").select_option(autumn_opt_val)
        orig_palette_text = p3_page.locator("#songPaletteGrid").inner_text()
        assert "Gmaj7" in orig_palette_text and "F#m7b5" in orig_palette_text

        # Simplify offline to Level 1 Triads
        p3_page.locator("#songLevelSimplifySelect").select_option("1")
        l1_palette_text = p3_page.locator("#songPaletteGrid").inner_text()
        assert "Gmaj7" not in l1_palette_text and "F#m7b5" not in l1_palette_text, f"Expected Level 1 triads, got: {l1_palette_text}"
        assert "F#dim" in l1_palette_text
        assert p3_page.locator("#songRestoreOriginalBtn").is_visible()
        assert "Level 1" in p3_page.locator("#songSimplifyBadge").inner_text()

        # 1-tap restore to exact Original
        p3_page.locator("#songRestoreOriginalBtn").click()
        restored_palette_text = p3_page.locator("#songPaletteGrid").inner_text()
        assert "Gmaj7" in restored_palette_text and "F#m7b5" in restored_palette_text
        assert p3_page.locator("#songRestoreOriginalBtn").is_hidden()

        # Mocked AI Simplify -> updates lesson + restores cleanly
        p3_page.locator("#songAiSimplifyBtn").click()
        p3_page.wait_for_function("document.querySelector('#songSimplifyBadge')?.innerText?.includes('AI Level')", timeout=5000)
        ai_palette_text = p3_page.locator("#songPaletteGrid").inner_text()
        assert "F#dim" in ai_palette_text and "Gmaj7" not in ai_palette_text
        assert "SECRET_THOUGHT_SIMPLIFY" not in p3_page.locator("#songSimplifyBadge").inner_text()
        assert p3_page.locator("#songRestoreOriginalBtn").is_visible()
        p3_page.locator("#songRestoreOriginalBtn").click()
        assert "Gmaj7" in p3_page.locator("#songPaletteGrid").inner_text()

        p3_page.close()
        print("  PASS  Phase 3: Gemini 4 Hydrogen AI Plan, 4-Bar Micro-Etude Wait-Mode/Saved Drills & Level-Matched Song Simplifier")

        # 5. Verify iPhone 16e Mobile Viewport (390x844) has no horizontal overflow across Handel, Course (incl. drawers & Phase 3), and Songs (incl. Simplifier)
        mobile_page = browser.new_page(viewport={"width": 390, "height": 844})
        mobile_page.on("pageerror", lambda err: errors.append(f"MOBILE PAGEERROR: {err}"))
        mobile_page.goto(url, wait_until="domcontentloaded")
        mobile_page.wait_for_selector("#pianoKeys button")

        overflow_handel = mobile_page.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
        assert overflow_handel <= 2, f"Mobile horizontal overflow on Handel: {overflow_handel}px"

        mobile_page.locator('.main-tab-btn[data-tab="coach"]').click()
        mobile_page.locator("#toggleRoadmapBtn").click()
        mobile_page.locator("#toggleSkillProfileBtn").click()
        mobile_page.locator("#placementCheckBtn").click()
        mobile_page.locator("#aiSessionPlanBtn").click()
        mobile_page.wait_for_timeout(100)
        overflow_coach = mobile_page.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
        assert overflow_coach <= 2, f"Mobile horizontal overflow on Course (open drawers + AI plan): {overflow_coach}px"
        mobile_page.screenshot(path=f"{SCREENSHOT_DIR}/05_iphone16e_mobile.png", full_page=False)

        # Open Repertoire Unit (L2U6 Bach Minuet in G) on 390x844 and assert <=2px overflow
        mobile_page.locator("#placementCancelBtn").click()
        mobile_page.locator("#toggleSkillProfileBtn").click()
        mobile_page.locator('#level2Grid button[data-unit-id="L2U6"]').click()
        assert mobile_page.locator("#repertoirePanel").is_visible()
        mobile_page.wait_for_timeout(100)
        overflow_rep = mobile_page.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
        assert overflow_rep <= 2, f"Mobile horizontal overflow on Repertoire Panel: {overflow_rep}px"

        mobile_page.locator('.main-tab-btn[data-tab="sheet"]').click()
        mobile_page.locator("#songLevelSimplifySelect").select_option("1")
        mobile_page.wait_for_timeout(100)
        overflow_sheet = mobile_page.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
        assert overflow_sheet <= 2, f"Mobile horizontal overflow on Songs (with Simplifier active): {overflow_sheet}px"

        print(f"  PASS  iPhone 16e mobile viewport (390x844) zero overflow (handel={overflow_handel}px, course={overflow_coach}px, repertoire={overflow_rep}px, songs={overflow_sheet}px)")
        mobile_page.close()

        # =====================================================================
        # 12. Blended Course: Interactive Scale Labs (1-5 Fingerings), 6/8 Drill
        #     & 3 New Playable Pieces (12-Bar Blues, Für Elise, Bach Prelude in C)
        # =====================================================================
        bc_page = browser.new_page(viewport={"width": 1180, "height": 820})
        bc_page.on("pageerror", lambda err: errors.append(f"BLENDED PAGEERROR: {err}"))
        bc_page.goto(url, wait_until="domcontentloaded")
        bc_page.wait_for_selector("#pianoKeys button")
        bc_page.locator('.main-tab-btn[data-tab="coach"]').click()
        def open_roadmap_unit(grid_id, unit_id):
            if bc_page.locator("#roadmapGridsWrap").is_hidden():
                bc_page.locator("#toggleRoadmapBtn").click()
            bc_page.locator(f'#{grid_id} button[data-unit-id="{unit_id}"]').click()

        # L1U3: Open C Major Scale Lab with 1-2-3-1-2-3-4-5 fingerings
        open_roadmap_unit("level1Grid", "L1U3")
        assert bc_page.locator("#coachInteractiveCard").is_visible(), "L1U3 should open in interactive card first"
        open_btn = bc_page.locator("#coachOpenPieceBtn")
        assert open_btn.is_visible() and "C Major Scale Lab" in open_btn.inner_text(), f"Expected Scale Lab button on L1U3, got {open_btn.inner_text()}"
        open_btn.click()
        assert bc_page.locator("#repertoirePanel").is_visible(), "Clicking C Major Scale Lab should open Grand Staff player"
        assert "Scale / Reading Drill" in bc_page.locator("#repPieceKindBadge").inner_text()
        finger_count = bc_page.locator("#repSheetMusicBody .sheet-finger-num").count()
        assert finger_count >= 12, f"Expected >=12 fingering numbers on C Major Scale Lab SVG, got {finger_count}"
        bc_page.screenshot(path=f"{SCREENSHOT_DIR}/06_scale_lab_c_major.png", full_page=False)
        # Return cleanly to interactive lesson
        bc_page.locator("#repPrepToggleBtn").click()
        assert bc_page.locator("#coachInteractiveCard").is_visible() and bc_page.locator("#repertoirePanel").is_hidden(), "Back to Lesson must return to interactive card"

        # L2U5: Open 6/8 Compound Time Barcarolle drill
        open_roadmap_unit("level2Grid", "L2U5")
        bc_page.locator("#coachOpenPieceBtn").click()
        assert "6/8" in bc_page.locator("#repPieceMeta").inner_text(), "L2U5 drill meta must display 6/8 time signature"

        # L3U2: Midnight 12-Bar Blues
        open_roadmap_unit("level3Grid", "L3U2")
        assert bc_page.locator("#repertoirePanel").is_visible() and "12-Bar Blues" in bc_page.locator("#repPieceTitle").inner_text()
        assert "12 bars" in bc_page.locator("#repPieceMeta").inner_text()
        assert bc_page.locator("#repTheorySpotlight").is_visible()

        # L3U5: Beethoven Für Elise (Theme A) + tablet screenshot
        open_roadmap_unit("level3Grid", "L3U5")
        assert bc_page.locator("#repertoirePanel").is_visible() and "Für Elise" in bc_page.locator("#repPieceTitle").inner_text()
        assert bc_page.locator("#repSheetMusicBody .sheet-theory-tag").count() >= 4
        bc_page.screenshot(path=f"{SCREENSHOT_DIR}/07_fur_elise_tablet.png", full_page=False)

        # L1U2: Live Interactive Chord Sheet Music directly inside #coachInteractiveCard (tap bar 2 -> jumps to Step 2)
        open_roadmap_unit("level1Grid", "L1U2")
        assert bc_page.locator("#coachStepSheetWrap").is_visible(), "Interactive chord unit must show live Grand Staff sheet music"
        assert bc_page.locator("#coachStepSheetBody .sheet-note-col").count() >= 3, "Chord sheet must engrave note columns"
        assert bc_page.locator("#coachStepSheetBody .sheet-theory-tag").count() >= 3, "Chord sheet must show Roman numerals"
        bc_page.screenshot(path=f"{SCREENSHOT_DIR}/08_chord_lesson_staff.png", full_page=False)
        bc_page.locator('#coachStepSheetBody [data-sheet-bar-hit="2"]').click(force=True)
        assert "Step 2/" in bc_page.locator("#coachStepSheetMeta").inner_text(), "Tapping Bar 2 on live chord sheet must jump to Step 2"
        bc_page.locator("#coachStepSheetToggleBtn").click()
        assert bc_page.locator("#coachStepSheetWrap").is_hidden(), "Staff toggle must hide chord sheet cleanly"
        bc_page.locator("#coachStepSheetToggleBtn").click()
        assert bc_page.locator("#coachStepSheetWrap").is_visible(), "Staff toggle must re-show chord sheet"

        # L1U4: Eighth Notes & Rests drill renders real vector rests (.sheet-rest)
        open_roadmap_unit("level1Grid", "L1U4")
        bc_page.locator("#coachOpenPieceBtn").click()
        assert bc_page.locator("#repSheetMusicBody .sheet-rest").count() >= 2, "L1U4 Rests drill must engrave vector rests"

        # L2U2: Multi-drill unit (F Major -> Staccato Touch with .sheet-staccato-dot dots)
        open_roadmap_unit("level2Grid", "L2U2")
        assert bc_page.locator("#coachExtraDrillsRow").is_visible(), "Multi-drill unit L2U2 must show extra sheet drill chips"
        bc_page.locator('#coachExtraDrillsRow button[data-drill-id="drill_staccato_touch"]').click()
        assert bc_page.locator("#repertoirePanel").is_visible()
        assert bc_page.locator("#repUnitDrillsRow button").count() == 3, "L2U2 drill switcher should show all 3 drills (F Major, D Major, Staccato)"
        assert bc_page.locator("#repSheetMusicBody .sheet-staccato-dot").count() >= 10, "Staccato drill must render staccato dots"
        bc_page.screenshot(path=f"{SCREENSHOT_DIR}/09_staccato_drill.png", full_page=False)

        # L4U5: Bach Prelude in C Major (BWV 846)
        open_roadmap_unit("level4Grid", "L4U5")
        assert bc_page.locator("#repertoirePanel").is_visible() and "Prelude in C Major" in bc_page.locator("#repPieceTitle").inner_text()
        assert bc_page.locator("#repSheetMusicBody .sheet-theory-tag").count() >= 4

        # =====================================================================
        # 13. Jam Studio: Uncluttered 2-Mode Switch, 4 Voicing Flavors,
        #     Bar Editor, Safe Notes Keyboard Guide, Melody Partner & Looper
        # =====================================================================
        bc_page.locator('.main-tab-btn[data-tab="jam"]').click()
        assert bc_page.locator("#jamCompassPane").is_visible() and bc_page.locator("#jamStudioPane").is_hidden()
        bc_page.locator('.jam-sub-btn[data-jam-sub="studio"]').click()
        assert bc_page.locator("#jamStudioPane").is_visible() and bc_page.locator("#jamCompassPane").is_hidden(), "Jam Studio must swap cleanly without stacking over Compass"
        assert bc_page.locator("#jamLoopBarsGrid button").count() == 4, "Jam Studio should display 4 chord bars"

        # Test Voicing Flavors: Pop -> Cadd9 / Fmaj7, Jazz -> Cmaj7 / G7
        bc_page.locator('.jam-flavor-btn[data-flavor="pop"]').click()
        bars_pop_txt = bc_page.locator("#jamLoopBarsGrid").inner_text()
        assert "Cadd9" in bars_pop_txt and "Fmaj7" in bars_pop_txt, f"Pop flavor should upgrade triads, got {bars_pop_txt}"
        bc_page.locator('.jam-flavor-btn[data-flavor="jazz"]').click()
        assert "Cmaj7" in bc_page.locator("#jamLoopBarsGrid").inner_text()

        # Test Safe Notes keyboard highlighting & dock legend switch
        assert bc_page.locator("#hintLegendGreen").inner_text() == "Chord Tone"
        assert bc_page.locator("#hintLegendAmber").inner_text() == "Safe Scale"
        assert bc_page.locator("#pianoKeys button.is-hint-common").count() >= 3

        # Test Inline Bar Chord Editor
        bc_page.locator('#jamLoopBarsGrid button[data-jam-bar="1"]').click()
        assert bc_page.locator("#jamBarEditorRow").is_visible()
        bc_page.locator('#jamBarPaletteChips button[data-palette-chord="Dm"]').click()
        assert bc_page.locator("#jamBarEditorRow").is_hidden()
        assert "Dm7" in bc_page.locator('#jamLoopBarsGrid button[data-jam-bar="1"]').inner_text()

        # Test Custom Melody Vibe Prompt + Quick-Vibe Chips + Generate Melody Partner + Live Grand Staff + Start/Stop Loop
        assert bc_page.locator("#jamMelodyPromptInput").is_visible(), "Melody Vibe Prompt input must be visible in Jam Studio"
        assert bc_page.locator(".jam-vibe-chip").count() == 5, "Expected 5 compact quick-vibe chips"
        bc_page.locator(".jam-vibe-chip").first.click()
        assert bc_page.locator(".jam-vibe-chip").first.get_attribute("data-active") == "true"
        assert "Dreamy" in bc_page.locator("#jamMelodyPromptInput").input_value()
        assert bc_page.locator("#jamMelodyPromptClearBtn").is_visible()
        bc_page.locator("#jamMelodyPromptClearBtn").click()
        assert bc_page.locator("#jamMelodyPromptInput").input_value() == ""
        bc_page.locator("#jamMelodyPromptInput").fill("High sparkling playful fast run")
        bc_page.locator("#jamMelodyPromptInput").press("Enter")
        assert bc_page.locator("#jamClearMelodyBtn").is_visible(), "Clear Melody should appear once melody is generated via Enter"
        assert "High sparkling" in bc_page.locator("#jamMelodyBadge").inner_text()
        assert bc_page.locator("#jamSheetBody .sheet-note-col").count() >= 10
        assert bc_page.locator("#jamSheetBody .sheet-staccato-dot").count() >= 4, "Playful prompt should engrave staccato dots on Grand Staff"
        bc_page.locator("#jamPlayLoopBtn").click()
        assert "Stop Loop" in bc_page.locator("#jamPlayLoopBtn").inner_text()
        bc_page.wait_for_timeout(250)
        bc_page.screenshot(path=f"{SCREENSHOT_DIR}/10_jam_studio_tablet.png", full_page=False)
        bc_page.locator("#jamPlayLoopBtn").click()
        assert "Start Loop" in bc_page.locator("#jamPlayLoopBtn").inner_text()

        # Test Interactive Chord Wheel (Circle of Fifths) sub-tab
        bc_page.locator('.jam-sub-btn[data-jam-sub="wheel"]').click()
        assert bc_page.locator("#jamWheelPane").is_visible() and bc_page.locator("#jamStudioPane").is_hidden()
        assert bc_page.locator("#jamWheelSvgWrap [data-wheel-slice]").count() == 24, "Chord Wheel must render 24 clickable slices (12 major + 12 minor)"
        assert bc_page.locator('#jamWheelSvgWrap [data-wheel-inkey="true"]').count() == 6, "Exactly 6 diatonic slices should highlight in-key"

        # Rotate clockwise -> G Major (1#) & trace 1-5-6-4 geometric shape
        bc_page.locator("#wheelRotCwBtn").click()
        assert "G Major" in bc_page.locator("#wheelKeySummaryTitle").inner_text()
        assert "1♯" in bc_page.locator("#wheelKeySigBadge").inner_text()
        bc_page.locator("#wheelDemo1564Btn").click()
        assert bc_page.locator("#jamWheelSvgWrap .wheel-prog-path").count() == 1, "1-5-6-4 demo must draw geometric progression path on wheel"
        bc_page.screenshot(path=f"{SCREENSHOT_DIR}/11_chord_wheel_tablet.png", full_page=False)

        # Send Chord Wheel shape straight to Jam Studio!
        bc_page.locator("#wheelSendToStudioBtn").click()
        assert bc_page.locator("#jamStudioPane").is_visible() and bc_page.locator("#jamWheelPane").is_hidden()
        assert "Sent from Chord Wheel" in bc_page.locator("#jamStudioTip").inner_text()

        # Verify zero horizontal overflow on mobile 390x844 in Jam Studio (with vibe prompt!) & Chord Wheel
        bc_page.set_viewport_size({"width": 390, "height": 844})
        bc_page.wait_for_timeout(100)
        jam_overflow = bc_page.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
        assert jam_overflow <= 2, f"Mobile horizontal overflow on Jam Studio: {jam_overflow}px"
        bc_page.locator('.jam-sub-btn[data-jam-sub="wheel"]').click()
        bc_page.wait_for_timeout(100)
        wheel_overflow = bc_page.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
        assert wheel_overflow <= 2, f"Mobile horizontal overflow on Chord Wheel: {wheel_overflow}px"
        # Test Recording-Aligned Melody Partner with Custom Melody Vibe Prompt!
        bc_page.set_viewport_size({"width": 1180, "height": 820})
        bc_page.locator('.jam-sub-btn[data-jam-sub="studio"]').click()
        bc_page.locator("#recBtn").click()
        for chord_midis in ([60, 64, 67], [57, 60, 64], [53, 57, 60], [55, 59, 62]):
            for m in chord_midis:
                bc_page.locator(f'#pianoKeys button[data-midi="{m}"]').click()
            bc_page.wait_for_timeout(320)
            bc_page.locator("#clearBtn").click()
        bc_page.locator("#recBtn").click()
        assert bc_page.locator("#recMelodyBtn").is_visible(), "Recorder strip must show ✨ + Melody button after recording"

        bc_page.locator('.jam-source-btn[data-jam-source="recording"]').click()
        assert bc_page.locator("#jamRecTimelineWrap").is_visible() and bc_page.locator("#jamLoopBarsGrid").is_hidden()
        assert bc_page.locator("#jamRecSpansChips span").count() >= 3, "Recording timeline should show detected chord spans"
        bc_page.locator('.jam-vibe-chip').nth(2).click()  # Soulful Blues chip
        assert "blues" in bc_page.locator("#jamMelodyPromptInput").input_value().lower()
        bc_page.locator("#jamGenMelodyBtn").click()
        assert bc_page.locator("#recPlayWithMelodyBtn").is_visible(), "▶ Take + Melody button must appear once recording melody is generated"
        assert "Recording Melody" in bc_page.locator("#jamMelodyBadge").inner_text()
        assert "blues" in bc_page.locator("#jamMelodyBadge").inner_text().lower()
        assert bc_page.locator("#jamSheetBody .sheet-note-col").count() >= 4
        bc_page.screenshot(path=f"{SCREENSHOT_DIR}/12_jam_melody_prompt.png", full_page=False)
        bc_page.locator("#jamPlayLoopBtn").click()
        assert "Stop" in bc_page.locator("#jamPlayLoopBtn").inner_text()
        bc_page.wait_for_timeout(150)
        bc_page.locator("#jamPlayLoopBtn").click()
        bc_page.close()
        print(f"  PASS  Blended Course + Jam Studio + Melody Vibe Prompt + Recording Melody Partner + Chord Wheel (studio={jam_overflow}px, wheel={wheel_overflow}px) verified")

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
