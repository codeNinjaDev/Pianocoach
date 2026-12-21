import os
import re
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


def assert_touch_target(locator, label, min_h=43.5):
    box = locator.bounding_box()
    assert box is not None, f"Touch target missing bounding box: {label}"
    assert box["height"] >= min_h, f"Touch target {label} too short: {box['height']:.1f}px < {min_h}px"


def assert_no_overflow(page, label):
    page.wait_for_timeout(80)
    overflow = page.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
    assert overflow <= 2, f"Horizontal overflow on {label}: {overflow}px"
    return overflow


def assert_above_piano_dock(page, locator, label):
    page.wait_for_timeout(60)
    btn_box = locator.bounding_box()
    dock_box = page.locator("#pianoDock").bounding_box()
    assert btn_box is not None and dock_box is not None, f"Missing bounding box for {label} or #pianoDock"
    btn_bottom = btn_box["y"] + btn_box["height"]
    dock_top = dock_box["y"]
    assert btn_bottom <= dock_top, f"{label} clipped by #pianoDock: bottom={btn_bottom:.1f}px > dock.top={dock_top:.1f}px"


def run_tests():
    httpd, port = start_server()
    url = f"http://127.0.0.1:{port}/index.html"
    errors = []

    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path="/usr/bin/google-chrome", headless=True, args=["--disable-dev-shm-usage"])
        context = browser.new_context(viewport={"width": 1280, "height": 800})
        page = context.new_page()
        page.on("pageerror", lambda err: errors.append(f"PAGEERROR: {err}"))
        page.on("console", lambda msg: errors.append(f"CONSOLE ERROR: {msg.text}") if msg.type == "error" else None)

        page.goto(url, wait_until="domcontentloaded")
        page.wait_for_selector("#pianoKeys button")

        # 0. Verify secondary utility bar is hidden by default & Handel Studio works untouched
        assert page.locator("#toolsBar").is_hidden(), "Secondary toolsBar should be hidden by default"
        assert page.locator("#pianoStatusBar").is_hidden(), "Bottom piano status bar should be hidden by default"
        assert page.locator("#handelTricksGrid button").count() == 5, "Should show 5 Handel tricks"

        page.locator('.handel-sub-btn[data-hsub="toys"]').click()
        page.locator("#stairsDownBtn").click()
        page.wait_for_timeout(250)
        assert "Stair" in page.locator("#handelToyStatus").inner_text()

        page.locator('.handel-sub-btn[data-hsub="compose"]').click()
        assert page.locator("#handelBrickSlots select").count() == 4
        page.locator("#playHandelCompBtn").click()
        page.wait_for_timeout(180)

        page.locator('.handel-sub-btn[data-hsub="songs"]').click()
        assert page.locator("#handelSongsGrid button").count() == 4

        page.locator("#toggleToolsBarBtn").click()
        assert page.locator("#toolsBar").is_visible()
        page.locator("#toggleToolsBarBtn").click()
        assert page.locator("#toolsBar").is_hidden()
        print("  PASS  Handel Studio (5 tricks, toys, 4-brick composer, classics) & hidden Tools bar")

        # 1. Verify Handel #librarySelect & Handel tab isolation from Adult Skill Profile
        page.locator('.main-tab-btn[data-tab="sheet"]').click()
        page.locator("#toggleEditorBtn").click()
        page.locator("#librarySelect").select_option("0")
        page.locator("#clearBtn").click()
        page.locator("#recBtn").click()
        for midi in [60, 64, 67]:
            page.locator(f'#pianoKeys button[data-midi="{midi}"]').click()
            page.wait_for_timeout(90)
        page.locator("#recBtn").click()
        assert page.locator("#coachReviewCard").is_visible()
        page.locator("#recClearBtn").click()

        page.locator('.main-tab-btn[data-tab="handel"]').click()
        page.locator("#clearBtn").click()
        page.locator("#recBtn").click()
        for midi in [60, 64, 67]:
            page.locator(f'#pianoKeys button[data-midi="{midi}"]').click()
            page.wait_for_timeout(90)
        page.locator("#recBtn").click()
        assert page.locator("#coachReviewCard").is_visible()
        assert len(page.locator("#coachWinText").inner_text().strip()) > 10
        page.locator("#recClearBtn").click()

        # 2. Switch to Revamped Course Tab -> Verify clean 4-Sub-Tab IA (Zero Mixing on Lessons Map!)
        page.locator('.main-tab-btn[data-tab="coach"]').click()
        assert page.locator("#courseSubNav").is_visible(), "Course 4-sub-tab nav should be visible on Lessons Map"
        assert page.locator(".course-sub-btn").count() == 4, "Expected 4 Course sub-tabs"
        for idx in range(4):
            assert_touch_target(page.locator(".course-sub-btn").nth(idx), f"course-sub-btn[{idx}]")
        assert page.locator("#courseLessonsMap").is_visible(), "Course should open cleanly on Calm Lessons Map"
        assert page.locator("#courseLessonStudio").is_hidden(), "Lesson Studio should stay hidden until user opens a lesson"
        assert page.locator("#todaySessionCard").is_hidden(), "Drills / Today's Practice must NOT mix onto Lessons Map"
        assert page.locator("#drillsLibrarySection").is_hidden(), "Drills Library must NOT mix onto Lessons Map"
        assert page.locator("#placementPanel").is_hidden(), "60s Skill Check must NOT mix onto Lessons Map"
        assert page.locator("#skillProfileDrawer").is_hidden(), "Skill Profile must NOT mix onto Lessons Map"
        assert page.locator("#courseUnitsList button[data-unit-id]").count() == 6, "Only the active level's 6 lessons should show at once"
        assert_touch_target(page.locator("#courseHeroStartBtn"), "courseHeroStartBtn")
        for idx in range(4):
            assert_touch_target(page.locator(".course-level-btn").nth(idx), f"course-level-btn[{idx}]")
        page.screenshot(path=f"{SCREENSHOT_DIR}/r2_lessons_map_desktop.png", full_page=False)

        # Verify Progress sub-tab: always-visible Skill Profile + 60s Skill Check + 4-Level Mastery Breakdown
        page.locator('.course-sub-btn[data-course-sub="progress"]').click()
        assert page.locator("#placementPanel").is_visible(), "60s Skill Check should be always visible in Progress tab"
        assert page.locator("#skillProfileDrawer").is_visible(), "5-Pillar Skill Profile should be always visible in Progress tab"
        assert page.locator("#courseMasteryBreakdown").is_visible(), "4-Level Mastery Breakdown should be visible in Progress tab"
        assert page.locator('#masteryLevelsGrid [data-mastery-level]').count() == 4
        assert "0 takes analyzed" in page.locator("#skillProfileTakesCount").inner_text(), "Handel tab & Handel song must NOT pollute Adult profile"
        page.screenshot(path=f"{SCREENSHOT_DIR}/r2_progress_desktop.png", full_page=False)

        # 2b. Run 60-Second Skill Check -> MUST NOT mark L1U1 done or desync 0/24; Jump opens Focused Lesson Studio
        page.locator("#placementStartBtn").click()
        for chord in ([60, 64, 67], [59, 62, 67], [60, 64, 69]):
            for midi in chord:
                page.locator(f'#pianoKeys button[data-midi="{midi}"]').click()
            page.wait_for_timeout(180)
            page.locator("#clearBtn").click()
        page.locator("#placementStopBtn").click()
        assert page.locator("#placementResultBox").is_visible(), "Placement result should appear after stopping"
        assert "Placed at Level" in page.locator("#placementHeadline").inner_text()
        assert ".." not in page.locator("#placementReason").inner_text(), "Placement reason must not have double periods"
        assert "0/24 Units" in page.locator("#topStreakPill").inner_text(), "Skill Check must NOT desync topStreakPill"
        saved_after_place = page.evaluate("JSON.parse(localStorage.getItem('keysense_coach_v1') || '{}')")
        assert saved_after_place.get("skillProfiles", {}).get("adult", {}).get("unitMastery", {}).get("L1U1", {}).get("status") != "done"
        assert saved_after_place.get("skillProfiles", {}).get("kid", {}).get("takesAnalyzed", 0) == 2
        page.locator("#placementJumpBtn").click()
        assert page.locator("#courseLessonStudio").is_visible(), "Jump to Recommended Lesson must open Focused Lesson Studio"
        assert page.locator("#courseSubNav").is_hidden(), "Focused Lesson Studio must hide #courseSubNav"
        page.locator("#recClearBtn").click()
        page.locator("#lessonBackToMapBtn").click()
        assert page.locator("#courseLessonsMap").is_visible() and page.locator("#courseSubNav").is_visible()

        # Verify View Level button in Progress tab jumps cleanly to Level 2 on Lessons Map
        page.locator('.course-sub-btn[data-course-sub="progress"]').click()
        page.locator('#masteryLevelsGrid button[data-view-level="2"]').click()
        assert page.locator("#courseLessonsMap").is_visible()
        assert page.locator('.course-level-btn[data-course-level="2"]').get_attribute("data-active") == "true"
        assert page.locator('#courseUnitsList button[data-unit-id="L2U1"]').is_visible()

        # 3. Focused Lesson Studio: Learn -> Guided Play Steps -> Interactive Apply It on L1U1!
        page.locator('.course-level-btn[data-course-level="1"]').click()
        assert page.locator('#courseUnitsList button[data-unit-id="L1U1"]').is_visible()
        page.locator('#courseUnitsList button[data-unit-id="L1U1"]').click()
        assert page.locator("#courseLessonStudio").is_visible()
        assert page.locator("#courseSubNav").is_hidden(), "Focused Lesson Studio must hide top Course sub-nav"
        assert page.locator("#lessonConceptCard").is_visible(), "Lesson must open on Learn concept card"
        assert page.locator("#coachInteractiveCard").is_hidden(), "Play card must be hidden during Learn phase"
        assert page.locator("#transferChallengeBox").is_hidden(), "Apply It card must be hidden during Learn phase"
        assert "Finding Home" in page.locator("#lessonTitle").inner_text()
        assert len(page.locator("#lessonGoalText").inner_text().strip()) >= 15
        assert len(page.locator("#lessonWhyMattersText").inner_text().strip()) >= 15
        assert len(page.locator("#lessonHandSetup").inner_text().strip()) >= 10
        assert page.locator("#lessonGlossaryList > div").count() >= 1
        assert_touch_target(page.locator("#lessonBackToMapBtn"), "lessonBackToMapBtn")
        assert_touch_target(page.locator("#lessonStartPlayingBtn"), "lessonStartPlayingBtn")
        page.locator("#lessonAudiateBtn").click()
        assert "Hear Again" in page.locator("#lessonAudiateBtn").inner_text()
        page.evaluate("window.scrollTo(0, 0)")
        page.screenshot(path=f"{SCREENSHOT_DIR}/r2_studio_learn_desktop.png", full_page=False)

        # Transition cleanly to Phase 2: Guided Play Steps
        page.locator("#lessonStartPlayingBtn").click()
        assert page.locator("#coachInteractiveCard").is_visible()
        assert page.locator("#lessonConceptCard").is_hidden()
        assert page.locator("#transferChallengeBox").is_hidden(), "Apply It must stay HIDDEN during Guided Play steps!"
        assert "RH" in page.locator("#lessonHandFingerBadge").inner_text()
        assert page.locator("#coachStepSheetWrap").is_visible()
        assert page.locator("#coachStepSheetBody svg").count() == 1, "5-step L1U1 lesson sheet must render in 1 single Grand Staff system"
        l1u1_sheet_text = page.locator("#coachStepSheetBody").inner_text()
        assert "C + Eb" in l1u1_sheet_text and "C + D#" not in l1u1_sheet_text, f"Expected C + Eb on L1U1 Bar 3, got: {l1u1_sheet_text}"
        assert_touch_target(page.locator("#lessonHearStepBtn"), "lessonHearStepBtn")
        assert_touch_target(page.locator("#cueFadeBadge"), "cueFadeBadge")
        page.evaluate("window.scrollTo(0, 0)")
        assert page.locator("#trailChips button").count() >= 3, "Expected >=3 active chords in #trailChips for desktop Play dock clearance test"
        assert_above_piano_dock(page, page.locator("#lessonHearStepBtn"), "desktop 1280x800 Play #lessonHearStepBtn")
        page.screenshot(path=f"{SCREENSHOT_DIR}/r2_studio_play_desktop.png", full_page=False)

        # Verify Key Guides cycling (Full -> Faint -> Off -> Full)
        page.locator("#cueFadeBadge").click()
        assert "Faint" in page.locator("#cueFadeBadge").inner_text()
        assert "cue-ghost" in (page.locator("#pianoKeys").get_attribute("class") or "")
        page.locator("#cueFadeBadge").click()
        assert "Off" in page.locator("#cueFadeBadge").inner_text()
        assert "cue-memory" in (page.locator("#pianoKeys").get_attribute("class") or "")
        page.locator("#cueFadeBadge").click()
        assert "Full" in page.locator("#cueFadeBadge").inner_text()

        # Verify Grand Staff bar-tap jump + Staff toggle on L1U1
        page.locator("#coachStepSheetWrap").scroll_into_view_if_needed()
        page.locator('#coachStepSheetBody [data-sheet-bar-hit="2"]').click()
        assert "Step 2/" in page.locator("#coachStepSheetMeta").inner_text()
        page.locator("#coachStepSheetToggleBtn").click()
        assert page.locator("#coachStepSheetWrap").is_hidden()
        page.locator("#coachStepSheetToggleBtn").click()
        assert page.locator("#coachStepSheetWrap").is_visible()
        page.locator("#lessonPrevStepBtn").click()  # back to Step 1

        # Verify 620ms auto-advance timer is cleanly cancelled when switching L1U1 -> All Lessons -> L1U2 mid-countdown
        for m in [60, 67]:
            page.locator(f'#pianoKeys button[data-midi="{m}"]').click()
        page.locator("#lessonBackToMapBtn").click()
        page.locator('#courseUnitsList button[data-unit-id="L1U2"]').click()
        page.locator("#lessonStartPlayingBtn").click()
        page.wait_for_timeout(800)
        assert "Step 1 of 5" in page.locator("#lessonStepProgressText").inner_text(), "Stale 620ms L1U1 timer must NOT advance L1U2 Step 1"
        page.locator("#lessonBackToMapBtn").click()
        page.locator('#courseUnitsList button[data-unit-id="L1U1"]').click()
        page.locator("#lessonStartPlayingBtn").click()

        # Play all 5 gentle L1U1 guided steps -> auto-transitions to Phase 3 Apply It!
        for step_notes in ([60, 67], [60, 64, 67], [60, 63], [60, 63, 67], [60, 64, 67]):
            for m in step_notes:
                page.locator(f'#pianoKeys button[data-midi="{m}"]').click()
            page.wait_for_timeout(720)

        # Phase 3: Interactive "Apply It" Stage
        assert page.locator("#transferChallengeBox").is_visible(), "Completing guided steps must open Interactive Apply It stage"
        assert page.locator("#coachInteractiveCard").is_hidden()
        assert page.locator("#transferHintBox").is_hidden(), "Show Keys Hint should be OFF by default"
        assert "0 of 3 played" in page.locator("#transferProgressCount").inner_text()
        assert page.locator("#transferProgressPills span").count() == 3
        assert_touch_target(page.locator("#transferHearBtn"), "transferHearBtn")
        assert_touch_target(page.locator("#transferHintToggleBtn"), "transferHintToggleBtn")
        assert_touch_target(page.locator("#transferDoneBtn"), "transferDoneBtn")
        page.evaluate("window.scrollTo(0, 0)")
        assert page.locator("#trailChips button").count() >= 3, "Expected >=3 active chords in #trailChips for desktop Apply dock clearance test"
        assert_above_piano_dock(page, page.locator("#transferDoneBtn"), "desktop 1280x800 Apply #transferDoneBtn")
        page.screenshot(path=f"{SCREENSHOT_DIR}/r2_studio_apply_desktop.png", full_page=False)

        # Test Show Keys Hint toggle ON/OFF and Hear Example
        page.locator("#transferHintToggleBtn").click()
        assert page.locator("#transferHintBox").is_visible(), "Toggling Show Keys Hint ON must reveal hint box"
        assert page.locator("#pianoKeys button.is-hint-move").count() >= 3, "Show Keys Hint ON must light target keys"
        page.locator("#transferHintToggleBtn").click()
        assert page.locator("#transferHintBox").is_hidden(), "Toggling Show Keys Hint OFF must hide hint box"
        page.locator("#transferHearBtn").click()
        page.wait_for_timeout(200)

        # Play L1U1 Apply It live (C -> Cm -> C) -> marks Unit 1 mastered!
        page.locator("#clearBtn").click()
        for idx, target_notes in enumerate(([60, 64, 67], [60, 63, 67], [60, 64, 67])):
            for m in target_notes:
                page.locator(f'#pianoKeys button[data-midi="{m}"]').click()
            page.wait_for_timeout(120)
            assert f"{idx + 1} of 3 played" in page.locator("#transferProgressCount").inner_text()

        assert "Lesson Mastered" in page.locator("#transferStatusText").inner_text()
        assert "1/24 Units" in page.locator("#topStreakPill").inner_text(), "Completing Apply It must mark L1U1 mastered"
        print("  PASS  Revamped 4-Sub-Tab Course IA & Focused Lesson Studio (Learn -> Play -> Live Apply It)")

        # 3b. Slash-Bass Validator Feedback (L2U3 G/B) & 3-Note Jazz Shell Validator (L4U1)
        page.locator("#lessonBackToMapBtn").click()
        page.locator('.course-level-btn[data-course-level="2"]').click()
        page.locator('#courseUnitsList button[data-unit-id="L2U3"]').click()
        # Jump directly to Step 3 (G/B, 0-indexed stepIdx=2)
        page.locator('#lessonStepDots button[data-step-idx="2"]').click()
        assert "G/B" in page.locator("#lessonStepPrompt").inner_text()
        # Play root-position G (G3=55, B3=59, D4=62) -> MUST reject with bass_mismatch hint!
        for m in [55, 59, 62]:
            page.locator(f'#pianoKeys button[data-midi="{m}"]').click()
        page.wait_for_timeout(150)
        assert page.locator("#lessonBanner").is_visible()
        banner_gb = page.locator("#lessonBanner").inner_text()
        assert "B" in banner_gb and "bass" in banner_gb.lower(), f"Expected slash-bass B hint, got: {banner_gb}"
        # Clear and play G/B with B in bass (B3=59, D4=62, G4=67) -> MUST advance to Step 4!
        page.locator("#clearBtn").click()
        for m in [59, 62, 67]:
            page.locator(f'#pianoKeys button[data-midi="{m}"]').click()
        page.wait_for_timeout(720)
        assert "Step 4 of" in page.locator("#lessonStepProgressText").inner_text(), "Valid G/B inversion must advance from Step 3 to Step 4"

        # L4U1: 6-step lesson renders 1 Grand Staff SVG + 3-note Jazz Shell voicings on Steps 4-6 (Dm7 -> G7 -> Cmaj7)
        page.locator("#lessonBackToMapBtn").click()
        page.locator('.course-level-btn[data-course-level="4"]').click()
        page.locator('#courseUnitsList button[data-unit-id="L4U1"]').click()
        page.locator('#lessonStepDots button[data-step-idx="3"]').click()  # Step 4: Dm7 shell
        assert page.locator("#coachStepSheetBody svg").count() == 1, "6-step L4U1 lesson sheet must render in 1 single Grand Staff system"
        for shell_notes in ([50, 60, 65], [55, 59, 65], [48, 59, 64]):
            for m in shell_notes:
                page.locator(f'#pianoKeys button[data-midi="{m}"]').click()
            page.wait_for_timeout(720)
        assert page.locator("#transferChallengeBox").is_visible(), "L4U1 3-note jazz shells (Steps 4-6) must advance cleanly into Apply It"
        page.locator("#lessonBackToMapBtn").click()
        print("  PASS  Live Slash-Bass feedback (L2U3 G/B) & 3-Note Jazz Shell matching (L4U1)")

        # 4. Verify Skill Profile updates + Gut-Check deduplication + Kid Reset Progress isolation
        page.locator('.course-sub-btn[data-course-sub="progress"]').click()
        page.locator("#clearBtn").click()
        page.locator("#recBtn").click()
        for midi in [60, 64, 67]:
            page.locator(f'#pianoKeys button[data-midi="{midi}"]').click()
        page.wait_for_timeout(280)
        page.locator("#clearBtn").click()
        for midi in [59, 62, 67]:
            page.locator(f'#pianoKeys button[data-midi="{midi}"]').click()
        page.wait_for_timeout(140)
        page.locator("#recBtn").click()
        assert page.locator("#coachReviewCard").is_visible()
        page.locator('.gut-check-btn[data-feel="smooth"]').click()
        assert page.locator("#coachGutFeedback").is_visible()
        assert "2 takes analyzed" in page.locator("#skillProfileTakesCount").inner_text()
        assert "%" in page.locator('#skillPillarsGrid [data-pillar="groove"]').inner_text()
        assert "(1/1)" in page.locator("#skillProfileGutBadge").inner_text() or "(0/1)" in page.locator("#skillProfileGutBadge").inner_text()

        # Re-analyze via #jamSongInput -> must NOT double-count gutChecks
        page.locator('.main-tab-btn[data-tab="jam"]').click()
        page.locator("#jamSongInput").fill("Vienna")
        page.locator('.gut-check-btn[data-feel="rushed"]').click()
        page.locator("#jamSongClearBtn").click()
        page.locator('.gut-check-btn[data-feel="fuzzy"]').click()
        page.locator('.main-tab-btn[data-tab="coach"]').click()
        page.locator('.course-sub-btn[data-course-sub="progress"]').click()
        assert "/1)" in page.locator("#skillProfileGutBadge").inner_text(), "Re-analyzing must NOT double-count gutChecks"
        page.locator("#recClearBtn").click()

        # Cross-tab Kid take Gut-Check + Kid Reset Progress -> preserves Adult 1/24 Units!
        page.locator('.main-tab-btn[data-tab="handel"]').click()
        page.locator("#clearBtn").click()
        page.locator("#recBtn").click()
        for midi in [60, 64, 67]:
            page.locator(f'#pianoKeys button[data-midi="{midi}"]').click()
            page.wait_for_timeout(70)
        page.locator("#recBtn").click()
        page.locator('.main-tab-btn[data-tab="coach"]').click()
        page.locator('.gut-check-btn[data-feel="smooth"]').click()
        assert "/1)" in page.locator("#skillProfileGutBadge").inner_text()
        page.locator("#recClearBtn").click()
        page.locator("#toggleToolsBarBtn").click()
        page.locator("#profileToggleBtn").click()
        assert "Profile: Kid" in page.locator("#profileToggleBtn").inner_text()
        assert "0/24 Units" in page.locator("#topStreakPill").inner_text()
        page.locator("#settingsBtn").click()
        page.locator("#resetProgressBtn").click()
        page.locator("#profileToggleBtn").click()
        assert "Profile: Adult" in page.locator("#profileToggleBtn").inner_text()
        assert "1/24 Units" in page.locator("#topStreakPill").inner_text()
        page.locator("#toggleToolsBarBtn").click()
        print("  PASS  Skill Profile, Handel isolation, Gut-Check dedupe & Kid Reset Progress isolation")

        # 4b. Live L3U5 Apply It legato/overlapping transition regression (Csus4 -> C -> Cadd9 -> D9sus4 -> G with Hold: Off)
        page.locator('.course-sub-btn[data-course-sub="lessons"]').click()
        page.locator('.course-level-btn[data-course-level="3"]').click()
        page.locator('#courseUnitsList button[data-unit-id="L3U5"]').click()
        page.locator('#lessonStepDots button[data-phase="apply"]').click()
        page.locator("#latchBtn").click()
        assert "Hold: Off" in page.locator("#latchBtn").inner_text()
        def key_evt(midi, evt_type):
            page.locator(f'#pianoKeys button[data-midi="{midi}"]').dispatch_event(evt_type)
        # 1. Csus4 ([60, 65, 67])
        for m in [60, 65, 67]:
            key_evt(m, "pointerdown")
        assert "1 of 5 played" in page.locator("#transferProgressCount").inner_text(), "L3U5 Apply It Csus4 should match"
        # 2. Legato Csus4 -> C (keep 60, 67 held; lift 65, press 64)
        page.wait_for_timeout(160)
        key_evt(65, "pointerup")
        key_evt(64, "pointerdown")
        assert "2 of 5 played" in page.locator("#transferProgressCount").inner_text(), "L3U5 legato Csus4 -> C should advance"
        # 3. Legato C -> Cadd9 (keep 60, 64, 67 held; add 62!)
        page.wait_for_timeout(160)
        key_evt(62, "pointerdown")
        assert "3 of 5 played" in page.locator("#transferProgressCount").inner_text(), "L3U5 legato C -> Cadd9 must NOT deadlock"
        # 4. Overlapping legato Cadd9 -> D9sus4 (press LH D3=50 BEFORE lifting 62!)
        page.wait_for_timeout(160)
        key_evt(50, "pointerdown")
        assert "4 of 5 played" in page.locator("#transferProgressCount").inner_text(), "L3U5 overlapping legato Cadd9 -> D9sus4 must NOT deadlock"
        key_evt(62, "pointerup")
        # 5. Legato D9sus4 -> G (keep 67 held; lift 50, 60, 64 and press 55, 59, 62)
        page.wait_for_timeout(160)
        for m in [50, 60, 64]:
            key_evt(m, "pointerup")
        for m in [55, 59, 62]:
            key_evt(m, "pointerdown")
        assert "5 of 5 played" in page.locator("#transferProgressCount").inner_text(), "L3U5 legato D9sus4 -> G should complete Apply It"
        for m in [55, 59, 62, 67]:
            key_evt(m, "pointerup")
        page.locator("#latchBtn").click()
        assert "Hold: On" in page.locator("#latchBtn").inner_text()
        page.locator("#lessonBackToMapBtn").click()
        print("  PASS  L3U5 Apply It continuous legato/overlapping Csus4 -> C -> Cadd9 -> D9sus4 -> G (Hold: Off)")

        # 5. Drills Gym: Expanded Today's Practice, 24-Drill Filter, Drill Studio + Back to Drills, Memory Check
        page.locator('.course-sub-btn[data-course-sub="drills"]').click()
        assert page.locator("#todaySessionCard").is_visible()
        assert page.locator("#sessionBlocksGrid button").count() == 4, "Today's 15-Min Practice should be expanded with 4 blocks"
        assert page.locator("#drillsLibraryGrid [data-drill-card]").count() == 24, "All filter must render all 24 drills"
        page.screenshot(path=f"{SCREENSHOT_DIR}/r2_drills_desktop.png", full_page=False)

        # Test Category Filters: Reading (4), Scales (9), Rhythm (5), Chords (6), All (24)
        for cat, expected in [("reading", 4), ("scales", 9), ("rhythm", 5), ("chords", 6), ("all", 24)]:
            page.locator(f'.drills-filter-btn[data-drills-filter="{cat}"]').click()
            got = page.locator("#drillsLibraryGrid [data-drill-card]").count()
            assert got == expected, f"Drills filter '{cat}' expected {expected}, got {got}"

        # Open C Major Scale Lab -> hides #courseSubNav, shows <- Back to Drills, renders >=12 fingerings
        page.locator('#drillsLibraryGrid button[data-open-drill="drill_c_major_scale"]').click()
        assert page.locator("#repertoirePanel").is_visible()
        assert page.locator("#courseSubNav").is_hidden()
        assert "Back to Drills" in page.locator("#repBackBtn").inner_text()
        assert_touch_target(page.locator("#repBackBtn"), "repBackBtn")
        assert page.locator("#repSheetMusicBody .sheet-finger-num").count() >= 12
        # Verify tapping a Grand Staff bar during Hear Demo cleanly stops demo playback & resets #repDemoBtn
        page.locator("#repDemoBtn").click()
        assert "Stop Demo" in page.locator("#repDemoBtn").inner_text(), "Hear Demo should toggle #repDemoBtn to Stop Demo"
        page.locator('#repSheetMusicBody [data-sheet-bar-hit="2"]').click()
        demo_btn_after_tap = page.locator("#repDemoBtn").inner_text()
        assert "Stop Demo" not in demo_btn_after_tap and "Hear Demo" in demo_btn_after_tap, f"Tapping a bar during Hear Demo must cleanly stop demo, got: {demo_btn_after_tap}"
        page.locator("#repBackBtn").click()
        assert page.locator("#courseDrillsBrowse").is_visible() and page.locator("#courseSubNav").is_visible()

        # Verify Staccato dots, Rests, 6/8 Barcarolle inside Drills Studio
        page.locator('#drillsLibraryGrid button[data-open-drill="drill_staccato_touch"]').click()
        assert page.locator("#repUnitDrillsRow button").count() == 3, "L2U2 related drills switcher should show 3 drills"
        assert page.locator("#repSheetMusicBody .sheet-staccato-dot").count() >= 10
        page.locator("#repBackBtn").click()
        page.locator('#drillsLibraryGrid button[data-open-drill="drill_eighth_rests"]').click()
        assert page.locator("#repSheetMusicBody .sheet-rest").count() >= 2
        page.locator("#repBackBtn").click()
        page.locator('#drillsLibraryGrid button[data-open-drill="drill_compound_68"]').click()
        assert "6/8" in page.locator("#repPieceMeta").inner_text()
        page.locator("#repBackBtn").click()

        # Click Today's Practice Block 4 (Memory Check) -> opens paired Drill in Drill Studio with Key Guides: Off
        page.locator('#sessionBlocksGrid button[data-session-block="retrieval"]').click()
        assert page.locator("#repertoirePanel").is_visible(), "Block 4 Memory Check must open paired drill in Drill Studio"
        assert "Back to Drills" in page.locator("#repBackBtn").inner_text()
        assert "Off" in page.locator("#repCueFadeBadge").inner_text()
        assert "cue-memory" in (page.locator("#pianoKeys").get_attribute("class") or "")
        page.locator("#repCueFadeBadge").click()  # restore Full
        page.locator("#repBackBtn").click()
        assert page.locator("#courseDrillsBrowse").is_visible() and page.locator("#courseSubNav").is_visible()
        print("  PASS  Drills Gym (Today's Practice, 24-Drill Category Filters, Drill Studio, Memory Check)")

        # 6. Pieces Gallery: 7 Graded Pieces, Piece Studio + Back to Pieces, Wait-Mode, Theory Round-Trip, .mid Upload
        page.locator('.course-sub-btn[data-course-sub="repertoire"]').click()
        assert page.locator("#coursePiecesBrowse").is_visible()
        assert page.locator("#piecesGalleryGrid [data-piece-card]").count() == 7, "Expected all 7 graded pieces"
        page.screenshot(path=f"{SCREENSHOT_DIR}/r2_pieces_desktop.png", full_page=False)

        # Open Bach Minuet in G -> Wait-Mode, Cue Guide cycling, Theory Overlay + Theory Lesson round-trip
        page.locator('#piecesGalleryGrid button[data-open-piece="bach_minuet_g"]').click()
        assert page.locator("#repertoirePanel").is_visible()
        assert page.locator("#courseSubNav").is_hidden()
        assert "Back to Pieces" in page.locator("#repBackBtn").inner_text()
        assert "Minuet in G Major" in page.locator("#repPieceTitle").inner_text()
        assert "3/4" in page.locator("#repPieceMeta").inner_text()
        assert page.locator("#repLoopChips button").count() == 5
        assert page.locator('#repSheetMusicBody [data-sheet-system]').count() == 4
        assert_touch_target(page.locator("#repStartBtn"), "repStartBtn")

        page.locator('.rep-hand-btn[data-hand="rh"]').click()
        page.locator('.rep-mode-btn[data-mode="wait"]').click()
        page.locator('.rep-speed-btn[data-speed="0.75"]').click()
        page.locator('#repLoopChips button[data-rep-section="0"]').click()
        assert page.locator('#repSheetMusicBody [data-sheet-system]').count() == 1
        assert page.locator('#repSheetMusicBody .sheet-note-label').count() > 0
        page.locator("#repStartBtn").click()
        assert page.locator("#waterfallWrap").is_visible()
        assert page.locator('#repSheetMusicBody [data-note-state="active"]').count() >= 1
        assert "Slice 1/" in page.locator("#repLivePrompt").inner_text() and "D5" in page.locator("#repLivePrompt").inner_text()

        page.locator('#pianoKeys button[data-midi="74"]').click()
        assert "Slice 2/" in page.locator("#repLivePrompt").inner_text() and "G4" in page.locator("#repLivePrompt").inner_text()
        assert page.locator('#repSheetMusicBody [data-note-state="done"]').count() >= 1
        page.locator('#pianoKeys button[data-midi="67"]').click()
        assert "Slice 3/" in page.locator("#repLivePrompt").inner_text() and "A4" in page.locator("#repLivePrompt").inner_text()

        # Key Guides cycling on Piece Studio & sheet music
        page.locator("#repCueFadeBadge").click()
        assert "Faint" in page.locator("#repCueFadeBadge").inner_text()
        assert "cue-ghost" in (page.locator("#pianoKeys").get_attribute("class") or "")
        page.locator("#repCueFadeBadge").click()
        assert "Off" in page.locator("#repCueFadeBadge").inner_text()
        assert "cue-memory" in (page.locator("#pianoKeys").get_attribute("class") or "")
        assert page.locator('#repSheetMusicBody .sheet-note-label').count() == 0
        page.locator("#repCueFadeBadge").click()
        assert "Full" in page.locator("#repCueFadeBadge").inner_text()
        assert page.locator('#repSheetMusicBody .sheet-note-label').count() > 0

        # Theory Overlay & round-trip to Focused Lesson Studio -> Back to Minuet
        assert page.locator("#repTheoryCard").is_visible()
        assert "Bar 1" in page.locator("#repTheorySpotlight").inner_text()
        assert page.locator('#repSheetMusicBody .sheet-theory-tag').count() > 0
        page.locator("#repTheoryToggleBtn").click()
        assert page.locator("#repTheoryCard").is_hidden()
        assert page.locator('#repSheetMusicBody .sheet-theory-tag').count() == 0
        page.locator("#repTheoryToggleBtn").click()
        assert page.locator("#repTheoryCard").is_visible()

        page.locator('.rep-view-btn[data-view="waterfall"]').click()
        assert page.locator("#repSheetMusicWrap").is_hidden()
        page.locator('.rep-view-btn[data-view="sheet"]').click()
        assert page.locator("#repSheetMusicWrap").is_visible() and page.locator("#waterfallWrap").is_hidden()
        page.locator('.rep-view-btn[data-view="both"]').click()
        assert page.locator("#repSheetMusicWrap").is_visible() and page.locator("#waterfallWrap").is_visible()
        page.locator("#repStartBtn").click()

        page.locator('#repTheoryUnits button').first.click()
        assert page.locator("#courseLessonStudio").is_visible()
        assert page.locator("#lessonContextBanner").is_visible(), "Jumping from Piece Theory must display context banner in Learn phase"
        assert "Minuet" in page.locator("#lessonContextBanner").inner_text()
        assert page.locator("#returnToSourceBtn").is_visible()
        assert "Minuet" in page.locator("#returnToSourceBtn").inner_text()
        page.locator("#returnToSourceBtn").click()
        assert page.locator("#repertoirePanel").is_visible() and "Minuet in G Major" in page.locator("#repPieceTitle").inner_text()

        # Verify .mid upload, Flow-Mode profile feed without unit pollution, Wait-Mode repPassCounts persistence & Kid Reset isolation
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

        before_flow = page.evaluate("""() => {
            const raw = JSON.parse(localStorage.getItem('keysense_coach_v1') || '{}');
            const adult = raw.skillProfiles?.adult || {};
            return { takes: adult.takesAnalyzed || 0, l2u6Mastery: adult.unitMastery?.L2U6 || null };
        }""")
        page.locator('.rep-hand-btn[data-hand="both"]').click()
        page.locator('.rep-mode-btn[data-mode="flow"]').click()
        page.locator("#repStartBtn").click()
        page.locator('#pianoKeys button[data-midi="60"]').click()
        page.wait_for_timeout(120)
        page.locator('#pianoKeys button[data-midi="64"]').click()
        page.wait_for_timeout(80)
        page.locator("#repStartBtn").click()
        after_flow = page.evaluate("""() => {
            const raw = JSON.parse(localStorage.getItem('keysense_coach_v1') || '{}');
            const adult = raw.skillProfiles?.adult || {};
            return { takes: adult.takesAnalyzed || 0, l2u6Mastery: adult.unitMastery?.L2U6 || null };
        }""")
        assert after_flow["takes"] == before_flow["takes"] + 1
        assert after_flow["l2u6Mastery"] == before_flow["l2u6Mastery"]

        page.locator('.rep-mode-btn[data-mode="wait"]').click()
        page.locator("#repStartBtn").click()
        page.locator('#pianoKeys button[data-midi="60"]').click()
        page.locator('#pianoKeys button[data-midi="64"]').click()
        saved_passes_before = page.evaluate("JSON.parse(localStorage.getItem('keysense_coach_v1') || '{}').repPassCounts || {}")
        adult_pass_keys = [k for k, v in saved_passes_before.items() if k.startswith("adult:") and v >= 1]
        assert len(adult_pass_keys) >= 1

        page.reload(wait_until="domcontentloaded")
        page.wait_for_selector("#pianoKeys button")
        saved_passes_after = page.evaluate("JSON.parse(localStorage.getItem('keysense_coach_v1') || '{}').repPassCounts || {}")
        for k in adult_pass_keys:
            assert saved_passes_after.get(k) == saved_passes_before.get(k)

        page.locator('.main-tab-btn[data-tab="coach"]').click()
        page.locator("#toggleToolsBarBtn").click()
        page.locator("#profileToggleBtn").click()  # Kid
        page.locator("#repUploadMidInput").set_input_files({"name": "kid_etude.mid", "mimeType": "audio/midi", "buffer": mid_bytes})
        page.wait_for_function("document.querySelector('#repPieceTitle')?.innerText?.includes('kid_etude')", timeout=4000)
        page.locator("#repCueFadeBadge").click()  # Full -> Faint
        assert "Faint" in page.locator("#repCueFadeBadge").inner_text()
        page.locator("#settingsBtn").click()
        page.locator("#resetProgressBtn").click()
        assert page.locator("#repertoirePanel").is_hidden()
        assert page.locator("#courseLessonsMap").is_visible()
        passes_after_kid_reset = page.evaluate("JSON.parse(localStorage.getItem('keysense_coach_v1') || '{}').repPassCounts || {}")
        for k in adult_pass_keys:
            assert passes_after_kid_reset.get(k) == saved_passes_before.get(k)
        assert not any(k.startswith("kid:") for k in passes_after_kid_reset.keys())
        page.locator("#profileToggleBtn").click()  # Adult
        page.locator("#toggleToolsBarBtn").click()
        if page.locator("#waterfallWrap").is_visible():
            page.locator("#waterfallCloseBtn").click()
        print("  PASS  Pieces Gallery (7 pieces, Bach Minuet Wait-Mode, Theory round-trip, .mid upload, reload & Kid reset isolation)")

        # 7. Song Builder, MIDI Recorder, 88-Key Waterfall, Audio DSP & Jam Compass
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
        page.locator('.song-stage-btn[data-stage="why"]').click()
        assert "Fm" in page.locator("#songInsightsList").inner_text()
        page.locator('.song-stage-btn[data-stage="drills"]').click()
        assert page.locator("#songDrillsList button").count() >= 1
        page.locator('.song-stage-btn[data-stage="play"]').click()
        assert page.locator("#songPlayBars button").count() == 9

        # MIDI Recorder + Positive Coach + Waterfall Replay
        page.locator("#clearBtn").click()
        page.locator("#recBtn").click()
        for midi in [60, 64, 67]:
            page.locator(f'#pianoKeys button[data-midi="{midi}"]').click()
            page.wait_for_timeout(100)
        page.locator("#recBtn").click()
        assert page.locator("#recActions").is_visible()
        assert "Play (3)" in page.locator("#recPlayBtn").inner_text()
        assert page.locator("#coachReviewCard").is_visible()
        page.locator("#coachWatchBtn").click()
        assert page.locator("#waterfallWrap").is_visible()
        page.wait_for_timeout(140)
        page.locator("#recCopyBtn").click()
        page.locator("#recClearBtn").click()
        assert page.locator("#recActions").is_hidden()
        page.locator("#waterfallCloseBtn").click()

        # Expressive Two-Hand Song Player & Grand Staff
        page.locator('.song-view-btn[data-song-view="sheet"]').click()
        assert page.locator("#songSheetMusicWrap").is_visible() and page.locator("#songPlayBars").is_hidden()
        page.locator("#songStyleSelect").select_option("arpeggio")
        assert "Arpeggio" in page.locator("#songSheetMeta").inner_text()
        page.locator("#songCueFadeBadge").click()
        page.locator("#songCueFadeBadge").click()
        assert page.locator('#songSheetMusicBody .sheet-note-label').count() == 0
        page.locator("#songCueFadeBadge").click()
        assert page.locator('#songSheetMusicBody .sheet-theory-tag').count() > 0
        page.locator('.song-view-btn[data-song-view="chords"]').click()
        page.locator("#songSpeedBtn").click()
        assert "75%" in page.locator("#songSpeedBtn").inner_text()
        page.locator("#songMetronomeBtn").click()
        assert "All" in page.locator("#songMetronomeBtn").inner_text()
        page.locator("#songMetronomeBtn").click()
        page.locator("#songMetronomeBtn").click()
        page.locator("#songMetronomeBtn").click()
        assert "Off" in page.locator("#songMetronomeBtn").inner_text()
        page.locator("#songPreviewBtn").click()
        page.wait_for_timeout(140)
        page.locator("#songPreviewBtn").click()

        # 61/88-Key Full-Screen Waterfall
        page.locator("#waterfallBtn").click()
        page.locator("#keyRangeBtn").click()
        assert page.locator("#pianoKeys button").count() == 61
        page.locator("#keyRangeBtn").click()
        assert page.locator("#pianoKeys button").count() == 88
        page.locator("#waterfallFullBtn").click()
        page.wait_for_timeout(120)
        assert "is-waterfall-full" in (page.locator("#pianoDock").get_attribute("class") or "")
        page.locator("#waterfallFullBtn").click()
        page.locator("#keyRangeBtn").click()
        assert page.locator("#pianoKeys button").count() == 29
        page.locator("#waterfallCloseBtn").click()

        # Audio DSP Analyzer & Link Matcher
        page.locator('.main-tab-btn[data-tab="audio"]').click()
        page.locator("#demoPopAudioBtn").click()
        page.wait_for_selector("#audioResultBox:not(.hidden)", timeout=8000)
        assert "C Major" in page.locator("#audioResultStats").inner_text()
        page.locator("#mediaUrlInput").fill("Radiohead Creep")
        page.locator("#analyzeLinkBtn").click()
        page.wait_for_selector("#openMatchedSongBtn", timeout=4000)
        page.locator("#audioToLessonBtn").click()
        assert "Demo Track" in page.locator("#songHeaderTitle").inner_text()

        # Free Jam Compass + Quick Chord Finder
        page.locator('.main-tab-btn[data-tab="jam"]').click()
        page.locator("#clearBtn").click()
        page.locator("#jamSuggestionsGrid button").first.click()
        assert page.locator("#trailChips button").count() >= 1
        page.locator("#jamSongInput").fill("Hey Jude")
        assert 'Coach knows: "Hey Jude"' in page.locator("#jamSongContextBadge").inner_text()
        page.locator("#jamSongClearBtn").click()
        page.locator("#coachAskInput").fill("How do I make this sound jazzier?")
        page.locator("#coachAskBtn").click()
        assert page.locator('#coachAskOutput button[data-pill-type="chord"]').count() >= 2
        page.locator("#toggleToolsBarBtn").click()
        page.locator("#finderToggleBtn").click()
        page.locator('.finder-root[data-pc="3"]').click()
        page.locator('.finder-qual[data-q="m7b5"]').click()
        assert "Ebm7b5" in page.locator("#finderFormula").inner_text()
        page.locator("#finderCloseBtn").click()

        # Grounded Song Lookup (Hey Jude negative-match -> Gemini 4 Hydrogen) & Vision Scanner
        captured_requests = []
        def mock_gemini_route(route):
            req = route.request
            body = json.loads(req.post_data or "{}")
            captured_requests.append({"url": req.url, "body": body})
            is_vision = any("inline_data" in pt for pt in body.get("contents", [{}])[0].get("parts", []))
            if is_vision:
                reply_text = "{title: Scanned Ballad}\n{artist: Songbook}\n{key: G}\n{tempo: 78}\n[Verse]\n| G | D/F# | Em7 | C |\n\nCOACH_NOTE:\nThe bass walks smoothly down from G through F# to E."
                resp = {"candidates": [{"content": {"parts": [{"thought": True, "text": "reading image"}, {"text": reply_text}]}}]}
            else:
                reply_text = "```chordpro\n{title: Hey Jude}\n{artist: The Beatles}\n{key: F}\n{tempo: 74}\n[Verse]\n| F | C | C7 | F |\n[Chorus]\n| Bb | F/A | Gm7 | C7 | F |\n```\n\nCOACH_NOTE:\nSmooth bass walkdown from Bb to F."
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
        page.locator("#settingsBtn").click()
        assert "gemini-helium" in page.locator("#aiProviderSelect").inner_text()
        page.locator("#aiKeyInput").fill("test-gemini-key")
        page.locator("#saveSettingsBtn").click()
        page.locator('.main-tab-btn[data-tab="audio"]').click()
        page.locator("#mediaUrlInput").fill("Hey Jude Beatles")
        page.locator("#analyzeLinkBtn").click()
        page.wait_for_selector("#openAiSongBtn", timeout=5000)
        assert "Google Search Grounded" in page.locator("#linkResultBox").inner_text()
        assert "/models/gemini-helium:generateContent" in captured_requests[0]["url"]
        tiny_png = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=")
        page.locator("#sheetPhotoInput").set_input_files({"name": "chart.png", "mimeType": "image/png", "buffer": tiny_png})
        page.wait_for_function("document.querySelector('#linkResultBox')?.innerText?.includes('Scanned via Vision')", timeout=5000)
        page.locator("#openAiSongBtn").click()
        assert "Scanned Ballad" in page.locator("#songHeaderTitle").inner_text()
        print("  PASS  Songs, MIDI Recorder, 88-Key Waterfall, Audio DSP, Jam Compass & Gemini Helium Lookup/Vision")
        page.close()

        # 8. Phase 3 E2E (inside revamped Drills tab) + keysense_coach_v1 v1->v2 localStorage migration
        p3_page = browser.new_page(viewport={"width": 1280, "height": 800})
        p3_page.on("console", lambda msg: errors.append(f"P3 CONSOLE {msg.type}: {msg.text}") if msg.type == "error" else None)
        p3_page.on("pageerror", lambda err: errors.append(f"P3 PAGEERROR: {err}"))

        # Seed legacy v1 keysense_coach_v1 store before loading -> verify lossless v1->v2 migration!
        p3_page.goto(url, wait_until="domcontentloaded")
        p3_page.evaluate("""() => {
            localStorage.setItem('keysense_coach_v1', JSON.stringify({
                completedDays: [1, 6, 14],
                currentDay: 6,
                savedSongs: [],
                plainOnly: false,
                aiProvider: 'gemini',
                aiKey: ''
            }));
        }""")
        p3_page.reload(wait_until="domcontentloaded")
        p3_page.wait_for_selector("#pianoKeys button")
        p3_page.locator('.main-tab-btn[data-tab="coach"]').click()
        assert "3/24 Lessons" in p3_page.locator("#coachProgressText").inner_text()
        assert "3/24 Units" in p3_page.locator("#topStreakPill").inner_text()
        assert "Level 2 · Lesson 1" in p3_page.locator("#courseHeroBadge").inner_text()
        print("  PASS  keysense_coach_v1 v1->v2 migration verified live on Course Map")

        # AI Plan & 4-Bar Drill live inside revamped Drills tab
        p3_page.locator('.course-sub-btn[data-course-sub="drills"]').click()
        p3_page.locator("#aiSessionPlanBtn").click()
        assert p3_page.locator("#aiSessionPlanBox").is_visible()
        assert "Tools" in p3_page.locator("#aiSessionPlanText").inner_text()
        p3_page.locator("#aiSessionPlanCloseBtn").click()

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
                resp = {"candidates": [{"content": {"parts": [{"thought": True, "text": "SECRET_THOUGHT_DRILL"}, {"text": json.dumps(drill_json)}]}}]}
            elif "Simplify this piano chord chart" in user_text:
                simp_reply = "```chordpro\n{title: Autumn Leaves (AI Easy)}\n{artist: Jazz Standard}\n[A Section]\n| Am | D | G | C |\n| F#dim | B | Em | Em |\n```\n\nCOACH_NOTE:\nLet each clean triad ring warmly."
                resp = {"candidates": [{"content": {"parts": [{"thought": True, "text": "SECRET_THOUGHT_SIMPLIFY"}, {"text": simp_reply}]}}]}
            else:
                plan_reply = "1. Warmup (3 min): Hear F/C → C7 bloom smoothly using voicing E3–G3–Bb3–C4.\n2. Core Skill (6 min): Let C4 ring softly.\n3. Memory Check (6 min): Play Am7 → D7 from ear."
                resp = {"candidates": [{"content": {"parts": [{"thought": True, "text": "SECRET_THOUGHT_PLAN"}, {"text": plan_reply}]}}]}
            route.fulfill(status=200, content_type="application/json", body=json.dumps(resp))

        p3_page.route("**/generativelanguage.googleapis.com/**", mock_p3_gemini)
        p3_page.locator("#toggleToolsBarBtn").click()
        p3_page.locator("#settingsBtn").click()
        p3_page.locator("#aiKeyInput").fill("test-p3-gemini-key")
        p3_page.locator("#saveSettingsBtn").click()

        p3_page.locator("#aiSessionPlanBtn").click()
        p3_page.wait_for_selector('#aiSessionPlanText button[data-pill-type="chord"]', timeout=5000)
        assert "SECRET_THOUGHT_PLAN" not in p3_page.locator("#aiSessionPlanText").inner_text()
        assert "/models/gemini-helium:generateContent" in p3_requests[0]["url"]
        assert p3_requests[0]["body"]["generationConfig"]["thinkingConfig"]["thinkingLevel"] == "LOW"
        assert "tools" not in p3_requests[0]["body"]

        # Generate 4-Bar Drill -> opens Drill Studio cleanly -> Save Drill -> Reload persistence -> Kid isolation
        p3_page.locator("#aiCustomDrillBtn").click()
        p3_page.wait_for_selector("#repertoirePanel:not(.hidden)", timeout=5000)
        assert "Back to Drills" in p3_page.locator("#repBackBtn").inner_text()
        assert "Velvet C to G Glide" in p3_page.locator("#repPieceTitle").inner_text()
        assert p3_requests[1]["body"]["generationConfig"].get("responseMimeType") == "application/json"
        assert "tools" not in p3_requests[1]["body"]

        p3_page.locator('.rep-hand-btn[data-hand="rh"]').click()
        p3_page.locator("#repStartBtn").click()
        p3_page.locator('#pianoKeys button[data-midi="64"]').click()
        assert "Slice 2/" in p3_page.locator("#repLivePrompt").inner_text()
        p3_page.locator("#repStartBtn").click()

        p3_page.locator("#repSaveDrillBtn").click()
        assert "Saved" in p3_page.locator("#repSaveDrillBtn").inner_text()
        p3_page.locator("#repBackBtn").click()
        assert p3_page.locator("#savedDrillsRow").is_visible()
        assert "Velvet C to G Glide" in p3_page.locator("#savedDrillsChips").inner_text()

        p3_page.reload(wait_until="domcontentloaded")
        p3_page.wait_for_selector("#pianoKeys button")
        p3_page.locator('.main-tab-btn[data-tab="coach"]').click()
        p3_page.locator('.course-sub-btn[data-course-sub="drills"]').click()
        assert p3_page.locator("#savedDrillsRow").is_visible()
        p3_page.locator('#savedDrillsChips button[data-saved-drill-id]').first.click()
        assert p3_page.locator("#repertoirePanel").is_visible()
        assert "Velvet C to G Glide" in p3_page.locator("#repPieceTitle").inner_text()
        p3_page.locator("#repBackBtn").click()

        p3_page.locator("#toggleToolsBarBtn").click()
        p3_page.locator("#profileToggleBtn").click()  # Kid
        assert p3_page.locator("#savedDrillsRow").is_hidden()
        p3_page.locator("#settingsBtn").click()
        p3_page.locator("#resetProgressBtn").click()
        p3_page.locator("#profileToggleBtn").click()  # Adult
        p3_page.locator('.course-sub-btn[data-course-sub="drills"]').click()
        assert p3_page.locator("#savedDrillsRow").is_visible()

        # Level-Matched Song Simplifier (Offline + AI + 1-tap Original restore)
        p3_page.locator('.main-tab-btn[data-tab="sheet"]').click()
        p3_page.locator("#toggleEditorBtn").click()
        autumn_opt_val = p3_page.evaluate("""() => {
            const sel = document.getElementById('librarySelect');
            const opt = [...sel.options].find(o => o.textContent.includes('Autumn Leaves'));
            return opt ? opt.value : '';
        }""")
        assert autumn_opt_val != ""
        p3_page.locator("#librarySelect").select_option(autumn_opt_val)
        p3_page.locator("#songLevelSimplifySelect").select_option("1")
        assert "F#dim" in p3_page.locator("#songPaletteGrid").inner_text()
        assert p3_page.locator("#songRestoreOriginalBtn").is_visible()
        p3_page.locator("#songRestoreOriginalBtn").click()
        assert "Gmaj7" in p3_page.locator("#songPaletteGrid").inner_text()
        p3_page.locator("#songAiSimplifyBtn").click()
        p3_page.wait_for_function("document.querySelector('#songSimplifyBadge')?.innerText?.includes('AI Level')", timeout=5000)
        assert "F#dim" in p3_page.locator("#songPaletteGrid").inner_text()
        p3_page.locator("#songRestoreOriginalBtn").click()
        p3_page.close()
        print("  PASS  Phase 3 AI Plan, 4-Bar Drill Studio, Saved Drills reload isolation & Song Simplifier")

        # 9. Tablet Viewport (1180x820): Course Studio Play, Drills Gym, Pieces & Jam Studio + Chord Wheel
        bc_page = browser.new_page(viewport={"width": 1180, "height": 820})
        bc_page.on("pageerror", lambda err: errors.append(f"TABLET PAGEERROR: {err}"))
        bc_page.goto(url, wait_until="domcontentloaded")
        bc_page.wait_for_selector("#pianoKeys button")
        bc_page.locator('.main-tab-btn[data-tab="coach"]').click()
        # Populate 3 chords into #trailChips so tablet Play & Apply dock clearance is verified under realistic active play
        for chord_midis in ([60, 64, 67], [55, 59, 62], [57, 60, 64]):
            for m in chord_midis:
                bc_page.locator(f'#pianoKeys button[data-midi="{m}"]').click()
            bc_page.locator("#clearBtn").click()
        assert bc_page.locator("#trailChips button").count() >= 3, "Expected >=3 chords in #trailChips on tablet"
        bc_page.locator('#courseUnitsList button[data-unit-id="L1U2"]').click()
        bc_page.locator("#lessonStartPlayingBtn").click()
        assert bc_page.locator("#coachStepSheetWrap").is_visible()
        bc_page.evaluate("window.scrollTo(0, 0)")
        assert_above_piano_dock(bc_page, bc_page.locator("#lessonHearStepBtn"), "tablet 1180x820 Play #lessonHearStepBtn")
        bc_page.screenshot(path=f"{SCREENSHOT_DIR}/r2_studio_play_tablet.png", full_page=False)
        bc_page.locator('#lessonStepDots button[data-phase="apply"]').click()
        bc_page.evaluate("window.scrollTo(0, 0)")
        assert_above_piano_dock(bc_page, bc_page.locator("#transferDoneBtn"), "tablet 1180x820 Apply #transferDoneBtn")
        # Verify 1024x768 boundary has 0px horizontal overflow with active #trailChips
        bc_page.set_viewport_size({"width": 1024, "height": 768})
        assert_no_overflow(bc_page, "Tablet 1024x768 Studio Apply with active #trailChips")
        bc_page.set_viewport_size({"width": 1180, "height": 820})
        bc_page.locator("#lessonBackToMapBtn").click()

        bc_page.locator('.course-sub-btn[data-course-sub="drills"]').click()
        bc_page.screenshot(path=f"{SCREENSHOT_DIR}/r2_drills_tablet.png", full_page=False)

        # Verify Midnight 12-Bar Blues, Für Elise, and Bach Prelude in C in Pieces Gallery
        bc_page.locator('.course-sub-btn[data-course-sub="repertoire"]').click()
        for pid_id, expected_title in [
            ("midnight_blues_c", "12-Bar Blues"),
            ("beethoven_fur_elise", "Für Elise"),
            ("bach_prelude_c", "Prelude in C Major"),
        ]:
            bc_page.locator(f'#piecesGalleryGrid button[data-open-piece="{pid_id}"]').click()
            assert expected_title in bc_page.locator("#repPieceTitle").inner_text()
            assert bc_page.locator("#repSheetMusicBody .sheet-theory-tag").count() >= 4
            bc_page.locator("#repBackBtn").click()

        # Jam Studio & Chord Wheel regression
        bc_page.locator('.main-tab-btn[data-tab="jam"]').click()
        bc_page.locator('.jam-sub-btn[data-jam-sub="studio"]').click()
        assert bc_page.locator("#jamLoopBarsGrid button").count() == 4
        bc_page.locator('.jam-flavor-btn[data-flavor="pop"]').click()
        assert "Cadd9" in bc_page.locator("#jamLoopBarsGrid").inner_text()
        bc_page.locator('.jam-flavor-btn[data-flavor="jazz"]').click()
        assert "Cmaj7" in bc_page.locator("#jamLoopBarsGrid").inner_text()
        assert bc_page.locator("#hintLegendGreen").inner_text() == "Chord Tone"
        bc_page.locator("#jamMelodyPromptInput").fill("High sparkling playful fast run")
        bc_page.locator("#jamMelodyPromptInput").press("Enter")
        assert bc_page.locator("#jamSheetBody .sheet-staccato-dot").count() >= 4
        bc_page.locator('.jam-sub-btn[data-jam-sub="wheel"]').click()
        assert bc_page.locator("#jamWheelSvgWrap [data-wheel-slice]").count() == 24
        assert bc_page.locator('#jamWheelSvgWrap [data-wheel-inkey="true"]').count() == 6
        bc_page.locator("#wheelRotCwBtn").click()
        assert "G Major" in bc_page.locator("#wheelKeySummaryTitle").inner_text()
        bc_page.locator("#wheelDemo1564Btn").click()
        assert bc_page.locator("#jamWheelSvgWrap .wheel-prog-path").count() == 1
        bc_page.locator("#wheelSendToStudioBtn").click()
        assert "Sent from Chord Wheel" in bc_page.locator("#jamStudioTip").inner_text()

        # Recording-Aligned Melody Partner
        bc_page.locator("#recBtn").click()
        for chord_midis in ([60, 64, 67], [57, 60, 64], [53, 57, 60], [55, 59, 62]):
            for m in chord_midis:
                bc_page.locator(f'#pianoKeys button[data-midi="{m}"]').click()
            bc_page.wait_for_timeout(240)
            bc_page.locator("#clearBtn").click()
        bc_page.locator("#recBtn").click()
        bc_page.locator('.jam-source-btn[data-jam-source="recording"]').click()
        bc_page.locator('.jam-vibe-chip').nth(2).click()
        bc_page.locator("#jamGenMelodyBtn").click()
        assert bc_page.locator("#recPlayWithMelodyBtn").is_visible()
        bc_page.close()
        print("  PASS  Tablet (1180x820) Course Studio, Pieces, Jam Studio, Recording Melody Partner & Chord Wheel")

        # 10. Mobile iPhone 16e (390x844): Zero Horizontal Overflow across ALL Views + Full Mobile Screenshot Suite!
        mobile_page = browser.new_page(viewport={"width": 390, "height": 844})
        mobile_page.on("pageerror", lambda err: errors.append(f"MOBILE PAGEERROR: {err}"))
        mobile_page.goto(url, wait_until="domcontentloaded")
        mobile_page.wait_for_selector("#pianoKeys button")

        ov = {}
        ov["handel"] = assert_no_overflow(mobile_page, "Handel (390x844)")

        # Course -> Lessons Map
        mobile_page.locator('.main-tab-btn[data-tab="coach"]').click()
        ov["lessons_map"] = assert_no_overflow(mobile_page, "Course Lessons Map (390x844)")
        for idx in range(4):
            assert_touch_target(mobile_page.locator(".course-sub-btn").nth(idx), f"mobile course-sub-btn[{idx}]")
        mobile_page.screenshot(path=f"{SCREENSHOT_DIR}/r2_lessons_map_mobile.png", full_page=False)

        # Focused Lesson Studio: Learn -> Play -> Apply It
        mobile_page.locator('#courseUnitsList button[data-unit-id="L1U1"]').click()
        ov["studio_learn"] = assert_no_overflow(mobile_page, "Lesson Studio Learn (390x844)")
        mobile_page.screenshot(path=f"{SCREENSHOT_DIR}/r2_studio_learn_mobile.png", full_page=False)

        mobile_page.locator("#lessonStartPlayingBtn").click()
        ov["studio_play"] = assert_no_overflow(mobile_page, "Lesson Studio Play (390x844)")
        mobile_page.screenshot(path=f"{SCREENSHOT_DIR}/r2_studio_play_mobile.png", full_page=False)

        mobile_page.locator('#lessonStepDots button[data-phase="apply"]').click()
        ov["studio_apply"] = assert_no_overflow(mobile_page, "Lesson Studio Apply It (390x844)")
        mobile_page.screenshot(path=f"{SCREENSHOT_DIR}/r2_studio_apply_mobile.png", full_page=False)
        mobile_page.locator("#lessonBackToMapBtn").click()

        # Drills Browse + Drill Studio
        mobile_page.locator('.course-sub-btn[data-course-sub="drills"]').click()
        ov["drills_browse"] = assert_no_overflow(mobile_page, "Drills Browse (390x844)")
        mobile_page.screenshot(path=f"{SCREENSHOT_DIR}/r2_drills_mobile.png", full_page=False)
        mobile_page.locator('#drillsLibraryGrid button[data-open-drill="drill_c_major_scale"]').click()
        ov["drill_studio"] = assert_no_overflow(mobile_page, "Drill Studio (390x844)")
        mobile_page.locator("#repBackBtn").click()

        # Pieces Browse + Piece Studio
        mobile_page.locator('.course-sub-btn[data-course-sub="repertoire"]').click()
        ov["pieces_browse"] = assert_no_overflow(mobile_page, "Pieces Browse (390x844)")
        mobile_page.screenshot(path=f"{SCREENSHOT_DIR}/r2_pieces_mobile.png", full_page=False)
        mobile_page.locator('#piecesGalleryGrid button[data-open-piece="bach_minuet_g"]').click()
        ov["piece_studio"] = assert_no_overflow(mobile_page, "Piece Studio (390x844)")
        mobile_page.locator("#repBackBtn").click()

        # Progress
        mobile_page.locator('.course-sub-btn[data-course-sub="progress"]').click()
        ov["progress"] = assert_no_overflow(mobile_page, "Progress Tab (390x844)")
        mobile_page.screenshot(path=f"{SCREENSHOT_DIR}/r2_progress_mobile.png", full_page=False)

        # Songs (with Simplifier) + Jam Studio + Chord Wheel
        mobile_page.locator('.main-tab-btn[data-tab="sheet"]').click()
        mobile_page.locator("#songLevelSimplifySelect").select_option("1")
        ov["songs"] = assert_no_overflow(mobile_page, "Songs Tab (390x844)")

        mobile_page.locator('.main-tab-btn[data-tab="jam"]').click()
        mobile_page.locator('.jam-sub-btn[data-jam-sub="studio"]').click()
        ov["jam_studio"] = assert_no_overflow(mobile_page, "Jam Studio (390x844)")
        mobile_page.locator('.jam-sub-btn[data-jam-sub="wheel"]').click()
        ov["jam_wheel"] = assert_no_overflow(mobile_page, "Chord Wheel (390x844)")

        # Verify 7-tab Mobile Nav Grid (2x3 + full-width Ask AI bar) + Mobile Theory States
        mobile_tabs = mobile_page.locator(".main-tab-btn")
        assert mobile_tabs.count() == 7, f"Expected 7 main nav tabs, got {mobile_tabs.count()}"
        nav_xs, nav_ys = set(), set()
        for idx in range(7):
            tb = mobile_tabs.nth(idx)
            assert_touch_target(tb, f"mobile main-tab-btn[{idx}]")
            box = tb.bounding_box()
            nav_xs.add(round(box["x"] / 10) * 10)
            nav_ys.add(round(box["y"] / 10) * 10)
        assert len(nav_xs) == 3 and len(nav_ys) == 3, f"Expected 3-col x 3-row mobile nav grid, got cols={len(nav_xs)}, rows={len(nav_ys)}"

        # Mobile Theory View 14: theory_lessons
        mobile_page.locator('.main-tab-btn[data-tab="theory"]').click()
        assert mobile_page.locator("#view-theory").is_visible()
        assert not mobile_page.locator("#pianoDock").is_visible(), "#pianoDock should auto-hide on Theory tab (mobile)"
        assert_touch_target(mobile_page.locator('.theory-sub-btn[data-theory-sub="lessons"]'), "mobile theory-sub lessons")
        assert_touch_target(mobile_page.locator('.theory-sub-btn[data-theory-sub="gym"]'), "mobile theory-sub gym")
        assert_touch_target(mobile_page.locator("#theoryPeekPianoBtn"), "mobile #theoryPeekPianoBtn")
        assert_touch_target(mobile_page.locator("#theoryHeroStartBtn"), "mobile #theoryHeroStartBtn")
        ov["theory_lessons"] = assert_no_overflow(mobile_page, "Theory Lessons (390x844)")
        mobile_page.screenshot(path=f"{SCREENSHOT_DIR}/r3_theory_lessons_mobile.png", full_page=False)

        # Mobile Theory View 15: theory_peek_piano
        mobile_page.locator("#theoryPeekPianoBtn").click()
        assert mobile_page.locator("#pianoDock").is_visible(), "Peek Piano should show #pianoDock on mobile"
        ov["theory_peek_piano"] = assert_no_overflow(mobile_page, "Theory Peek Piano (390x844)")
        mobile_page.screenshot(path=f"{SCREENSHOT_DIR}/r3_theory_peek_piano_mobile.png", full_page=False)
        mobile_page.locator("#theoryPeekPianoBtn").click()
        assert not mobile_page.locator("#pianoDock").is_visible()

        # Mobile Theory View 16: theory_studio (Focused Lesson Studio)
        mobile_page.locator('#theoryModulesList button[data-theory-lesson="M1L1"]').click()
        assert mobile_page.locator("#theoryConceptCard").is_visible()
        assert not mobile_page.locator("#theoryBrowseBar").is_visible()
        ov["theory_studio"] = assert_no_overflow(mobile_page, "Theory Studio (390x844)")
        mobile_page.screenshot(path=f"{SCREENSHOT_DIR}/r3_theory_studio_mobile.png", full_page=False)
        mobile_page.locator("#theoryBackBtn").click()

        # Mobile Theory View 17: theory_gym (Practice Gym + Anki Review Deck)
        mobile_page.locator('.theory-sub-btn[data-theory-sub="gym"]').click()
        assert mobile_page.locator("#theoryAnkiDeckCard").is_visible()
        ov["theory_gym"] = assert_no_overflow(mobile_page, "Theory Practice Gym (390x844)")
        mobile_page.screenshot(path=f"{SCREENSHOT_DIR}/r3_theory_gym_mobile.png", full_page=False)

        # Mobile Theory View 18: theory_anki_session (Feedback + Anki SM-2 Bar)
        mobile_page.locator("#theoryStartDueReviewBtn").click()
        assert mobile_page.locator("#theoryQuestionCard").is_visible()
        if mobile_page.locator("#theoryChoiceGrid .theory-choice-btn").count() > 0:
            mobile_page.locator("#theoryChoiceGrid .theory-choice-btn").first.click()
        else:
            mobile_page.locator("#theoryMiniKeysTrack button[data-mini-midi]").first.click()
            mobile_page.locator("#theoryMiniSubmitBtn").click()
        assert mobile_page.locator("#theoryFeedbackBox").is_visible()
        fb_box = mobile_page.locator("#theoryFeedbackBox").bounding_box()
        assert fb_box is not None and fb_box["y"] >= 0 and fb_box["y"] + fb_box["height"] <= 844 + 4, (
            f"Mobile #theoryFeedbackBox must sit cleanly inside 390x844 viewport, got {fb_box}"
        )
        ov["theory_anki_session"] = assert_no_overflow(mobile_page, "Theory Anki Session Feedback (390x844)")
        mobile_page.screenshot(path=f"{SCREENSHOT_DIR}/r3_theory_anki_feedback_mobile.png", full_page=False)
        mobile_page.locator("#theoryBackBtn").click()

        # Mobile Theory View 19: theory_keyboard_builder (Adaptive Inline Mini-Keyboard)
        mobile_page.locator("#theoryGymKeyboardBtn").click()
        assert mobile_page.locator("#theoryMiniKeyboardWrap").is_visible()
        mobile_page.locator("#theoryMiniKeysTrack button[data-mini-midi]").nth(0).click()
        mobile_page.locator("#theoryMiniKeysTrack button[data-mini-midi]").nth(2).click()
        ov["theory_keyboard_builder"] = assert_no_overflow(mobile_page, "Theory Mini-Keyboard Builder (390x844)")
        mobile_page.screenshot(path=f"{SCREENSHOT_DIR}/r3_theory_keyboard_builder_mobile.png", full_page=False)
        mobile_page.locator("#theoryBackBtn").click()

        assert len(ov) == 19, f"Expected 19 mobile overflow checks, got {len(ov)}"
        ov_summary = ", ".join(f"{k}={v}px" for k, v in ov.items())
        print(f"  PASS  iPhone 16e mobile viewport (390x844) zero overflow across ALL {len(ov)} views ({ov_summary})")
        mobile_page.close()

        # 11. Round 3: Dedicated Music Theory & Anki Spaced Repetition Tab (Desktop 1280x800 + Tablet 1180x820)
        th_page = browser.new_page(viewport={"width": 1280, "height": 800})
        th_page.on("pageerror", lambda err: errors.append(f"THEORY PAGEERROR: {err}"))
        th_page.on("console", lambda msg: errors.append(f"THEORY CONSOLE ERROR: {msg.text}") if msg.type == "error" else None)
        th_page.goto(url, wait_until="domcontentloaded")
        th_page.wait_for_selector("#pianoKeys button")

        # 11a. Top Nav order (7 tabs, single row on desktop)
        nav_btns = th_page.locator(".main-tab-btn")
        assert nav_btns.count() == 7
        tab_order = [nav_btns.nth(i).get_attribute("data-tab") for i in range(7)]
        assert tab_order == ["handel", "coach", "theory", "sheet", "audio", "jam", "ask"], f"Unexpected tab order: {tab_order}"
        desktop_nav_ys = {round(nav_btns.nth(i).bounding_box()["y"] / 8) * 8 for i in range(7)}
        assert len(desktop_nav_ys) == 1, f"Expected single-row desktop nav, got rows={len(desktop_nav_ys)}"

        # 11b. Auto-hide #pianoDock on Theory, Peek Piano toggle + live touch audio, auto-restore on other tabs, zero Silent Mode clutter
        th_page.locator('.main-tab-btn[data-tab="theory"]').click()
        assert th_page.locator("#view-theory").is_visible()
        assert not th_page.locator("#pianoDock").is_visible(), "#pianoDock must auto-hide on Theory tab"
        theory_html_lower = th_page.locator("#view-theory").inner_text().lower()
        assert "silent mode" not in theory_html_lower, "Silent Mode toggle must NOT exist in #view-theory"
        assert_touch_target(th_page.locator('.theory-sub-btn[data-theory-sub="lessons"]'), "desktop theory-sub lessons")
        assert_touch_target(th_page.locator('.theory-sub-btn[data-theory-sub="gym"]'), "desktop theory-sub gym")
        assert_touch_target(th_page.locator("#theoryPeekPianoBtn"), "desktop #theoryPeekPianoBtn")
        assert_touch_target(th_page.locator("#theoryHeroStartBtn"), "desktop #theoryHeroStartBtn")
        assert_no_overflow(th_page, "Desktop Theory Lessons (1280x800)")
        th_page.screenshot(path=f"{SCREENSHOT_DIR}/r3_theory_lessons_desktop.png", full_page=False)

        # Toggle Peek Piano open, tap Middle C (MIDI 60), verify live chord readout, screenshot, then close
        th_page.locator("#theoryPeekPianoBtn").click()
        assert th_page.locator("#pianoDock").is_visible()
        assert th_page.locator("#theoryPeekPianoBtn").get_attribute("aria-pressed") == "true"
        th_page.locator('#pianoKeys button[data-midi="60"]').click()
        assert "C" in th_page.locator("#liveChordName").inner_text()
        th_page.screenshot(path=f"{SCREENSHOT_DIR}/r3_theory_peek_piano_desktop.png", full_page=False)
        th_page.locator("#theoryPeekPianoBtn").click()
        assert not th_page.locator("#pianoDock").is_visible()

        # Auto-restore on Coach / Jam / Handel, then auto-hide again on Theory
        for other_tab in ("coach", "jam", "handel"):
            th_page.locator(f'.main-tab-btn[data-tab="{other_tab}"]').click()
            assert th_page.locator("#pianoDock").is_visible(), f"#pianoDock must restore on {other_tab}"
        th_page.locator('.main-tab-btn[data-tab="theory"]').click()
        assert not th_page.locator("#pianoDock").is_visible()

        # 11c. 7 open-access modules & 21 lessons (jump straight to M7L1 to prove open access, then run M1L1)
        assert th_page.locator("#theoryModulesList [data-theory-module]").count() == 7
        assert th_page.locator("#theoryModulesList .theory-lesson-open-btn").count() == 21
        th_page.locator('#theoryModulesList button[data-theory-lesson="M7L1"]').click()
        assert th_page.locator("#theorySessionStage").is_visible()
        assert not th_page.locator("#theoryBrowseBar").is_visible()
        assert "Secondary Dominants" in th_page.locator("#theorySessionTitle").inner_text()
        th_page.locator("#theoryBackBtn").click()
        assert th_page.locator("#theoryBrowseBar").is_visible()

        # Open M1L1 in Focused Lesson Studio
        th_page.locator('#theoryModulesList button[data-theory-lesson="M1L1"]').click()
        assert th_page.locator("#theoryConceptCard").is_visible()
        th_page.locator("#theoryConceptHearBtn").click()
        th_page.locator("#theoryConceptCompareBtnA").click()
        th_page.locator("#theoryConceptCompareBtnB").click()
        th_page.screenshot(path=f"{SCREENSHOT_DIR}/r3_theory_studio_desktop.png", full_page=False)

        # Advance through both Concept Cards into Interactive Checks (4 questions)
        th_page.locator("#theoryConceptNextBtn").click()
        assert "Concept 2 of 2" in th_page.locator("#theoryConceptKicker").inner_text()
        th_page.locator("#theoryConceptNextBtn").click()
        assert th_page.locator("#theoryQuestionCard").is_visible()
        assert "1 / 4" in th_page.locator("#theorySessionStepText").inner_text()

        # Intentionally miss Q1 (M1L1_q1 answer is G4 -> pick E4) -> verify A/B replay + explanation + Again -> re-queue!
        th_page.locator('#theoryChoiceGrid button[data-choice-val="E4"]').click()
        assert th_page.locator("#theoryFeedbackBox").is_visible()
        assert th_page.locator("#theoryReplayPickBtn").is_visible()
        assert th_page.locator("#theoryReplayCorrectBtn").is_visible()
        assert th_page.locator("#theoryReplayCompareBtn").is_visible()
        assert len(th_page.locator("#theoryFeedbackExplain").inner_text().strip()) > 10
        assert th_page.locator("#theoryRateAgainBtn").is_visible()
        assert_touch_target(th_page.locator("#theoryRateAgainBtn"), "desktop #theoryRateAgainBtn")
        th_page.locator("#theoryReplayPickBtn").click()
        th_page.locator("#theoryReplayCorrectBtn").click()
        th_page.locator("#theoryReplayCompareBtn").click()
        th_page.locator("#theoryRateAgainBtn").click()
        assert th_page.locator("#theorySessionRequeueBadge").is_visible()
        assert "1 re-queued" in th_page.locator("#theorySessionRequeueBadge").inner_text()
        assert "2 / 5" in th_page.locator("#theorySessionStepText").inner_text()

        # Pass Q2 (F3) -> verify right-answer SM-2 rating bar (Hard / Good ★ / Easy with interval previews)
        th_page.locator('#theoryChoiceGrid button[data-choice-val="F3"]').click()
        assert th_page.locator("#theoryAnkiRatingRow").is_visible()
        for hint_id in ("#theoryRateHardHint", "#theoryRateGoodHint", "#theoryRateEasyHint"):
            ht = th_page.locator(hint_id).inner_text().strip()
            assert re.search(r"\d+(m|h|d|mo|y)", ht), f"Expected interval preview in {hint_id}, got {ht!r}"
        assert_touch_target(th_page.locator("#theoryRateHardBtn"), "desktop #theoryRateHardBtn")
        assert_touch_target(th_page.locator("#theoryRateGoodBtn"), "desktop #theoryRateGoodBtn")
        assert_touch_target(th_page.locator("#theoryRateEasyBtn"), "desktop #theoryRateEasyBtn")
        th_page.screenshot(path=f"{SCREENSHOT_DIR}/r3_theory_anki_feedback_desktop.png", full_page=False)
        th_page.locator("#theoryRateGoodBtn").click()

        # Pass Q3 (C4)
        th_page.locator('#theoryChoiceGrid button[data-choice-val="C4"]').click()
        th_page.locator("#theoryRateGoodBtn").click()

        # Verify re-queued Q1 returned 2 cards later (right after Q2 & Q3)! Answer G4 cleanly and rate Good
        assert "2nd line" in th_page.locator("#theoryQuestionPrompt").inner_text()
        th_page.locator('#theoryChoiceGrid button[data-choice-val="G4"]').click()
        th_page.locator("#theoryRateGoodBtn").click()

        # Pass Q4 (Inline Mini-Keyboard: C4 [60] & G4 [67], rootMidi === null -> ZERO pre-highlighted .is-root keys!) -> Lesson Complete!
        assert th_page.locator("#theoryMiniKeyboardWrap").is_visible()
        assert th_page.locator("#theoryMiniKeysTrack .is-root").count() == 0, "rootMidi === null must not pre-highlight any key!"
        th_page.locator('#theoryMiniKeysTrack button[data-mini-midi="60"]').click()
        th_page.locator('#theoryMiniKeysTrack button[data-mini-midi="67"]').click()
        th_page.locator("#theoryMiniSubmitBtn").click()
        assert "Spot on" in th_page.locator("#theoryFeedbackHeadline").inner_text()
        th_page.locator("#theoryRateGoodBtn").click()

        assert th_page.locator("#theoryCompleteCard").is_visible()
        assert "Lesson 1.1 Complete" in th_page.locator("#theoryCompleteBadge").inner_text()
        assert "Enrolled 4 new flashcards" in th_page.locator("#theoryCompleteAnkiNote").inner_text()
        assert "Anki Review Deck" in th_page.locator("#theoryCompleteAnkiNote").inner_text()
        assert th_page.locator("#theoryTryOnPianoBtn").is_visible()

        # Click "🎹 Try on Piano →" -> restores #pianoDock, opens linked Course Unit, shows "← Back to Theory"
        th_page.locator("#theoryTryOnPianoBtn").click()
        assert th_page.locator("#view-coach").is_visible()
        assert th_page.locator("#pianoDock").is_visible(), "#pianoDock must restore when jumping Try on Piano"
        assert th_page.locator("#returnToSourceBtn").is_visible()
        assert "Back to Theory" in th_page.locator("#returnToSourceBtn").inner_text()
        th_page.locator("#returnToSourceBtn").click()
        assert th_page.locator("#view-theory").is_visible()
        assert not th_page.locator("#pianoDock").is_visible()
        th_page.locator("#theoryBackBtn").click()

        # Verify completion checkmark & live hero progress on Lessons pane
        assert "1/21 Lessons" in th_page.locator("#theoryProgressText").inner_text()
        assert "4 Anki Cards" in th_page.locator("#theoryProgressText").inner_text()
        assert "✓ Done" in th_page.locator('#theoryModulesList button[data-theory-lesson="M1L1"]').inner_text()

        # 11d. Practice Gym: Anki Review Deck, simulated next-day due review with Again re-queue, reload persistence
        th_page.locator('.theory-sub-btn[data-theory-sub="gym"]').click()
        assert th_page.locator('.theory-sub-btn[data-theory-sub="gym"]').get_attribute("data-active") == "true"
        assert th_page.locator("#theoryAnkiDeckCard").is_visible()
        assert "Enrolled: 4/87" in th_page.locator("#theoryAnkiMetaText").inner_text()
        assert_no_overflow(th_page, "Desktop Theory Gym (1280x800)")
        th_page.screenshot(path=f"{SCREENSHOT_DIR}/r3_theory_gym_desktop.png", full_page=False)

        # Advance clock past dueAt (simulate returning next day) and reload to verify real due deck scheduling
        th_page.evaluate("""() => {
          const store = JSON.parse(localStorage.getItem('keysense_coach_v1'));
          const past = Date.now() - 3600 * 1000;
          Object.values(store.theory.ankiCards).forEach(c => { c.dueAt = past; });
          localStorage.setItem('keysense_coach_v1', JSON.stringify(store));
        }""")
        th_page.reload(wait_until="domcontentloaded")
        th_page.wait_for_selector("#pianoKeys button")
        th_page.locator('.main-tab-btn[data-tab="theory"]').click()
        assert th_page.locator("#theoryHeroReviewBtn").is_visible()
        assert "Review Due (4)" in th_page.locator("#theoryHeroReviewBtn").inner_text()
        th_page.locator('.theory-sub-btn[data-theory-sub="gym"]').click()
        assert th_page.locator("#theoryAnkiDueCount").inner_text().strip() == "4"

        # Run Anki Due Review: miss Card 1 with Again -> verify re-queue -> pass all remaining with Good
        th_page.locator("#theoryStartDueReviewBtn").click()
        assert "1 / 4" in th_page.locator("#theorySessionStepText").inner_text()

        # Helper to answer current M1L1 card (either wrong or right)
        m1l1_answers = {
            "2nd line": ("choice", "G4", "E4"),
            "4th line": ("choice", "F3", "D3"),
            "ledger line": ("choice", "C4", "D4"),
            "two Treble landmark": ("keyboard", [60, 67], [62]),
        }
        def answer_m1l1_card(correct=True):
            prompt_txt = th_page.locator("#theoryQuestionPrompt").inner_text()
            for key, (kind, right_val, wrong_val) in m1l1_answers.items():
                if key in prompt_txt:
                    val = right_val if correct else wrong_val
                    if kind == "choice":
                        th_page.locator(f'#theoryChoiceGrid button[data-choice-val="{val}"]').click()
                    else:
                        for m in val:
                            th_page.locator(f'#theoryMiniKeysTrack button[data-mini-midi="{m}"]').click()
                        th_page.locator("#theoryMiniSubmitBtn").click()
                    return
            raise AssertionError(f"Unexpected M1L1 Anki prompt: {prompt_txt}")

        answer_m1l1_card(correct=False)
        assert th_page.locator("#theoryRateAgainBtn").is_visible()
        th_page.locator("#theoryRateAgainBtn").click()
        assert th_page.locator("#theorySessionRequeueBadge").is_visible()
        assert "2 / 5" in th_page.locator("#theorySessionStepText").inner_text()

        for _ in range(4):
            answer_m1l1_card(correct=True)
            th_page.locator("#theoryRateGoodBtn").click()
        assert th_page.locator("#theoryCompleteCard").is_visible()
        assert "Anki Review Complete" in th_page.locator("#theoryCompleteBadge").inner_text()
        th_page.locator("#theoryCompleteBackBtn").click()
        assert th_page.locator("#theoryAnkiDueCount").inner_text().strip() == "0"

        # Reload persistence check
        th_page.reload(wait_until="domcontentloaded")
        th_page.wait_for_selector("#pianoKeys button")
        th_page.locator('.main-tab-btn[data-tab="theory"]').click()
        th_page.locator('.theory-sub-btn[data-theory-sub="gym"]').click()
        assert th_page.locator("#theoryAnkiDueCount").inner_text().strip() == "0"
        assert "Enrolled: 4/87" in th_page.locator("#theoryAnkiMetaText").inner_text()

        # 11e. Launch ALL focused 10-question category drills & test Inline Mini-Keyboard Builder
        for gym_sel in (
            "#theoryGymEarBtn",
            '.theory-gym-launch-btn[data-gym-cat="ear_intervals"]',
            '.theory-gym-launch-btn[data-gym-cat="ear_chords"]',
            '.theory-gym-launch-btn[data-gym-cat="ear_progressions"]',
            "#theoryGymStaffBtn",
            "#theoryGymRhythmBtn",
            "#theoryGymKeyboardBtn",
        ):
            th_page.locator(gym_sel).click()
            assert "1 / 10" in th_page.locator("#theorySessionStepText").inner_text(), f"Expected 1 / 10 for {gym_sel}"
            assert len(th_page.locator("#theoryQuestionPrompt").inner_text().strip()) > 5
            if gym_sel == "#theoryGymKeyboardBtn":
                assert th_page.locator("#theoryMiniKeyboardWrap").is_visible()
                assert th_page.locator("#theoryMiniKeysTrack .mini-key-white").count() >= 8
                th_page.locator("#theoryMiniKeysTrack .mini-key-white").nth(0).click()
                th_page.locator("#theoryMiniKeysTrack .mini-key-white").nth(2).click()
                th_page.locator("#theoryMiniKeysTrack .mini-key-white").nth(4).click()
                assert th_page.locator("#theoryMiniKeysTrack .is-selected").count() == 3
                th_page.locator("#theoryMiniPlayMineBtn").click()
                th_page.screenshot(path=f"{SCREENSHOT_DIR}/r3_theory_keyboard_builder_desktop.png", full_page=False)
                th_page.locator("#theoryMiniSubmitBtn").click()
                assert th_page.locator("#theoryFeedbackBox").is_visible()
            th_page.locator("#theoryBackBtn").click()

        # 11f. Offline Plane Audio Check: abort external Salamander CDN requests while playing Theory audio & A/B compare
        th_page.route("**/salamander/**", lambda route: route.abort())
        th_page.locator('.theory-gym-launch-btn[data-gym-cat="ear_intervals"]').click()
        th_page.locator("#theoryQuestionPlayBtn").click()
        if th_page.locator("#theoryQuestionSlowBtn").is_visible():
            th_page.locator("#theoryQuestionSlowBtn").click()
        th_page.locator("#theoryChoiceGrid .theory-choice-btn").first.click()
        if th_page.locator("#theoryReplayCompareBtn").is_visible():
            th_page.locator("#theoryReplayCompareBtn").click()
        elif th_page.locator("#theoryReplayCorrectBtn").is_visible():
            th_page.locator("#theoryReplayCorrectBtn").click()
        th_page.wait_for_timeout(500)
        th_page.unroute("**/salamander/**")
        th_page.locator("#theoryBackBtn").click()

        # 11g. Kid Profile Reset Isolation: resetting Kid must NOT wipe Adult Theory completed lessons or Anki cards
        th_page.locator("#toggleToolsBarBtn").click()
        th_page.locator("#profileToggleBtn").click()
        assert "Profile: Kid" in th_page.locator("#profileToggleBtn").inner_text()
        th_page.locator("#settingsBtn").click()
        th_page.locator("#resetProgressBtn").click()
        th_page.locator("#profileToggleBtn").click()
        assert "Profile: Adult" in th_page.locator("#profileToggleBtn").inner_text()
        th_page.locator('.main-tab-btn[data-tab="theory"]').click()
        th_page.locator('.theory-sub-btn[data-theory-sub="lessons"]').click()
        assert "1/21 Lessons" in th_page.locator("#theoryProgressText").inner_text(), "Kid reset must NOT clear Adult Theory lessons!"
        assert "4 Anki Cards" in th_page.locator("#theoryProgressText").inner_text(), "Kid reset must NOT clear Adult Anki cards!"
        th_page.close()

        # 11h. Tablet Viewport (1180x820): Theory Lessons, Gym & Wrong-Answer A/B Feedback screenshots
        th_tab = browser.new_page(viewport={"width": 1180, "height": 820})
        th_tab.on("pageerror", lambda err: errors.append(f"THEORY TABLET PAGEERROR: {err}"))
        th_tab.on("console", lambda msg: errors.append(f"THEORY TABLET CONSOLE ERROR: {msg.text}") if msg.type == "error" else None)
        th_tab.goto(url, wait_until="domcontentloaded")
        th_tab.wait_for_selector("#pianoKeys button")
        tab_nav_ys = {round(th_tab.locator(".main-tab-btn").nth(i).bounding_box()["y"] / 8) * 8 for i in range(7)}
        assert len(tab_nav_ys) == 1, f"Expected single-row tablet nav, got rows={len(tab_nav_ys)}"
        th_tab.locator('.main-tab-btn[data-tab="theory"]').click()
        assert not th_tab.locator("#pianoDock").is_visible()
        assert_no_overflow(th_tab, "Tablet Theory Lessons (1180x820)")
        th_tab.screenshot(path=f"{SCREENSHOT_DIR}/r3_theory_lessons_tablet.png", full_page=False)
        th_tab.locator('.theory-sub-btn[data-theory-sub="gym"]').click()
        assert_no_overflow(th_tab, "Tablet Theory Gym (1180x820)")
        th_tab.screenshot(path=f"{SCREENSHOT_DIR}/r3_theory_gym_tablet.png", full_page=False)
        # Capture wrong-answer Ear-First A/B replay + Anki Again bar on Tablet
        th_tab.locator('.theory-sub-btn[data-theory-sub="lessons"]').click()
        th_tab.locator('#theoryModulesList button[data-theory-lesson="M1L1"]').click()
        th_tab.locator("#theoryConceptNextBtn").click()
        th_tab.locator("#theoryConceptNextBtn").click()
        th_tab.locator('#theoryChoiceGrid button[data-choice-val="E4"]').click()
        assert th_tab.locator("#theoryReplayCompareBtn").is_visible()
        assert th_tab.locator("#theoryRateAgainBtn").is_visible()
        assert_no_overflow(th_tab, "Tablet Theory A/B Feedback (1180x820)")
        th_tab.screenshot(path=f"{SCREENSHOT_DIR}/r3_theory_anki_feedback_tablet.png", full_page=False)
        th_tab.close()

        print("  PASS  Section 11: Dedicated Music Theory & Anki SM-2 Tab (Desktop/Tablet/Mobile, 15 r3_*.png screenshots, Offline Audio & Kid Isolation)")

        # =====================================================================
        # 12. Dedicated Record & Ask AI Tab + Voice Dictation + Collapsible Piano Keys
        # =====================================================================
        ask_page = browser.new_page(viewport={"width": 1180, "height": 820})
        ask_page.on("pageerror", lambda err: errors.append(f"ASK AI PAGEERROR: {err}"))
        ask_page.on("console", lambda msg: errors.append(f"ASK AI CONSOLE ERROR: {msg.text}") if msg.type == "error" else None)

        ask_captured = []
        def mock_ask_gemini(route):
            body = json.loads(route.request.post_data or "{}")
            parts = body.get("contents", [{}])[0].get("parts", [])
            prompt_txt = next((p.get("text", "") for p in parts if "text" in p), "")
            inline_atts = [p.get("inline_data") for p in parts if "inline_data" in p]
            ask_captured.append({
                "url": route.request.url,
                "text": prompt_txt,
                "inline": inline_atts[0] if inline_atts else None,
                "inlines": inline_atts,
            })
            reply = (
                "That melody is the Jurassic Park main theme in Bb Major! Here is the full opening phrase with warm left-hand chords:\n"
                "[DEMO: Jurassic Park Opening (Bb Major) | bpm=84 | notes=Bb4:1, A4:0.5, Bb4:1.5, F4:1, Eb4:1 | chords=Bb:2, Eb:2, F7:1]\n"
                "The next notes continue with F4, G4, and A4 over Bb and F7 (try Bb2–F3–D4)."
            )
            resp = {"candidates": [{"content": {"parts": [{"text": reply}]}}]}
            route.fulfill(status=200, content_type="application/json", body=json.dumps(resp))

        ask_page.route("**/generativelanguage.googleapis.com/**", mock_ask_gemini)
        # Simulate iOS Safari (17+): strict navigator.audioSession throws InvalidStateError if type==='playback' during getUserMedia!
        ask_page.add_init_script("""
          delete window.SpeechRecognition;
          delete window.webkitSpeechRecognition;
          const iosAudioSession = { type: 'auto' };
          Object.defineProperty(navigator, 'audioSession', {
            value: iosAudioSession,
            configurable: true,
          });
          if (!navigator.mediaDevices) {
            Object.defineProperty(navigator, 'mediaDevices', { value: {}, configurable: true });
          }
          navigator.mediaDevices.getUserMedia = async () => {
            if (navigator.audioSession && navigator.audioSession.type === 'playback') {
              const e = new Error('Microphone blocked while audioSession.type is playback');
              e.name = 'InvalidStateError';
              throw e;
            }
            try {
              const AC = window.AudioContext || window.webkitAudioContext;
              const ctx = new AC();
              const dest = ctx.createMediaStreamDestination();
              return dest.stream;
            } catch (_) {
              return { getTracks: () => [{ stop: () => {} }] };
            }
          };
          window.MediaRecorder = class MockIosMediaRecorder {
            static isTypeSupported(t) { return t === 'audio/mp4'; }
            constructor(stream, opts) {
              this.mimeType = (opts && opts.mimeType) || 'audio/mp4';
              this.state = 'inactive';
            }
            start() { this.state = 'recording'; }
            stop() {
              this.state = 'inactive';
              if (this.ondataavailable) {
                this.ondataavailable({ data: new Blob(['fake-ios-m4a-audio-clip'], { type: this.mimeType }) });
              }
              if (this.onstop) this.onstop();
            }
          };
        """)
        ask_page.goto(url, wait_until="domcontentloaded")
        ask_page.wait_for_selector("#pianoKeys button")

        # Tap a piano key FIRST (just like user's iOS Safari screenshot!) so SoundEngine sets audioSession.type = 'playback'
        ask_page.locator('#pianoKeys button[data-midi="60"]').click()
        assert ask_page.evaluate("navigator.audioSession.type") == "playback"

        # Verify Global Acoustic Piano Mic toggle switches iOS audioSession 'playback' -> 'play-and-record' -> 'playback' cleanly (NO InvalidStateError!)
        assert "Mic" in ask_page.locator("#acousticMicBtn").inner_text()
        ask_page.locator("#acousticMicBtn").click()
        ask_page.wait_for_function("() => document.getElementById('acousticMicBtn').textContent.includes('Live')", timeout=3000)
        assert ask_page.locator("#acousticMicBtn").get_attribute("aria-pressed") == "true"
        assert ask_page.evaluate("navigator.audioSession.type") == "play-and-record"
        # Playing a note while mic is live MUST keep audioSession.type === 'play-and-record'
        ask_page.locator('#pianoKeys button[data-midi="64"]').click()
        assert ask_page.evaluate("navigator.audioSession.type") == "play-and-record"
        ask_page.locator("#acousticMicBtn").click()
        ask_page.wait_for_function("() => document.getElementById('acousticMicBtn').textContent.includes('Mic')", timeout=3000)
        assert ask_page.locator("#acousticMicBtn").get_attribute("aria-pressed") == "false"
        assert ask_page.evaluate("navigator.audioSession.type") == "playback"
        ask_page.locator("#clearBtn").click()

        # Test collapsible piano dock (Hide Keys / Show Keys) before opening Settings!
        dock_expanded_h = ask_page.locator("#pianoDock").bounding_box()["height"]
        assert ask_page.locator("#pianoStage").is_visible()
        ask_page.locator("#pianoCollapseBtn").click()
        assert ask_page.locator("#pianoStage").is_hidden(), "#pianoStage must collapse when Hide Keys is clicked"
        assert ask_page.locator("#waterfallBtn").is_hidden(), "Key-specific dock controls should also hide when keys are minimized"
        assert "Show Keys" in ask_page.locator("#pianoCollapseBtn").inner_text()
        dock_collapsed_h = ask_page.locator("#pianoDock").bounding_box()["height"]
        assert dock_collapsed_h < dock_expanded_h - 80, f"Collapsed dock ({dock_collapsed_h}px) must shrink significantly vs expanded ({dock_expanded_h}px)"

        # Open Settings cleanly while keys are collapsed and save Gemini Helium API key
        ask_page.locator("#toggleToolsBarBtn").click()
        ask_page.locator("#settingsBtn").click()
        assert ask_page.locator("#aiKeyInput").is_visible()
        ask_page.locator("#aiKeyInput").fill("test-gemini-key")
        ask_page.locator("#saveSettingsBtn").click()

        # Expand keys back and switch to Ask AI tab
        ask_page.locator("#pianoCollapseBtn").click()
        assert ask_page.locator("#pianoStage").is_visible()
        ask_page.locator('.main-tab-btn[data-tab="ask"]').click()
        assert ask_page.locator("#view-ask").is_visible()

        # Record Jurassic Park opening motif: Bb4 (70) -> A4 (69) -> Bb4 (70) -> F4 (65) -> Eb4 (63)
        ask_page.locator("#askAiRecBtn").click()
        for midi in (70, 69, 70, 65, 63):
            ask_page.locator(f'#pianoKeys button[data-midi="{midi}"]').click()
            ask_page.wait_for_timeout(120)
            ask_page.locator("#clearBtn").click()
        ask_page.locator("#askAiRecBtn").click()
        assert ask_page.locator("#coachReviewCard").is_hidden(), "Coach Review popup must stay hidden on Ask AI tab"
        assert ask_page.locator("#askAiTakeNotesPreview").is_visible()
        assert "-1, +1, -5, -2" in ask_page.locator("#askAiTakeMetaLine").inner_text()

        # Test iOS-compatible Voice Capture via #askAiMicBtn (Tap Speak -> Tap Send -> inline_data audio/mp4 to Gemini Helium!)
        ask_page.locator("#askAiMicBtn").click()
        ask_page.wait_for_function("() => document.getElementById('askAiMicBtn').textContent.includes('Send')", timeout=3000)
        ask_page.locator("#askAiMicBtn").click()
        ask_page.wait_for_selector("#askAiThread .ai-demo-card button[data-ai-demo-play]", timeout=5000)
        assert len(ask_captured) == 1
        assert "/models/gemini-helium:generateContent" in ask_captured[0]["url"]
        assert ask_captured[0]["inline"] is not None, "iOS MIDI Browser mic must send inline_data audio attachment to Gemini Helium"
        assert ask_captured[0]["inline"]["mime_type"] == "audio/mp4"
        assert "-1, +1, -5, -2" in ask_captured[0]["text"]
        assert "Voice question" in ask_page.locator("#askAiThread").inner_text()
        assert "Jurassic Park Opening (Bb Major)" in ask_page.locator("#askAiThread .ai-demo-card").first.inner_text()
        # Click ▶ Play Section and verify live Stop state, then stop cleanly
        play_sec_btn = ask_page.locator("#askAiThread .ai-demo-card button[data-ai-demo-play]").first
        play_sec_btn.click()
        assert "Stop" in play_sec_btn.inner_text()
        ask_page.wait_for_timeout(120)
        play_sec_btn.click()
        assert "Play Section" in play_sec_btn.inner_text()
        ask_page.screenshot(path=f"{SCREENSHOT_DIR}/13_ask_ai_tablet.png", full_page=False)

        # Test Real Acoustic Piano Recording in Ask AI (#askAiAcousticRecBtn -> Gemini Helium direct audio!)
        ask_page.locator("#askAiAcousticRecBtn").click()
        ask_page.wait_for_function("() => document.getElementById('askAiAcousticRecBtn').textContent.includes('Stop Acoustic')", timeout=3000)
        ask_page.wait_for_timeout(120)
        ask_page.locator("#askAiAcousticRecBtn").click()
        ask_page.wait_for_function("() => document.getElementById('askAiTakeBadge').textContent.includes('Acoustic piano')", timeout=3000)
        assert "Play Acoustic" in ask_page.locator("#askAiPlayBtn").inner_text()

        # Test collapsing piano keys right from Ask AI tab + asking Gemini Helium about the acoustic piano recording
        ask_page.locator("#askAiToggleKeysBtn").click()
        assert ask_page.locator("#pianoStage").is_hidden()
        ask_page.locator("#askAiInput").fill("What song did I play on my acoustic piano and what chords go with it?")
        ask_page.locator("#askAiInput").press("Enter")
        ask_page.wait_for_function("() => document.querySelectorAll('#askAiThread > div').length >= 4", timeout=5000)
        assert len(ask_captured) == 2
        assert "/models/gemini-helium:generateContent" in ask_captured[1]["url"]
        assert len(ask_captured[1]["inlines"]) == 1, "Acoustic piano take must attach inline_data audio to Gemini Helium"
        assert ask_captured[1]["inlines"][0]["mime_type"] == "audio/mp4"
        assert "real acoustic piano" in ask_captured[1]["text"]
        assert "What song did I play on my acoustic piano" in ask_captured[1]["text"]
        ask_page.screenshot(path=f"{SCREENSHOT_DIR}/14_ask_ai_collapsed_keys.png", full_page=False)

        # Mobile 390x844 overflow check on Ask AI tab (including header #acousticMicBtn & #askAiAcousticRecBtn)
        ask_page.set_viewport_size({"width": 390, "height": 844})
        ask_page.wait_for_timeout(100)
        ask_mobile_ov = assert_no_overflow(ask_page, "Mobile Ask AI (390x844)")
        ask_page.screenshot(path=f"{SCREENSHOT_DIR}/15_ask_ai_mobile.png", full_page=False)
        ask_page.close()
        print(f"  PASS  Section 12: Gemini Helium + Acoustic Piano Mic + Ask AI Acoustic/Voice Multimodal + Playable Sections (mobile={ask_mobile_ov}px)")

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
