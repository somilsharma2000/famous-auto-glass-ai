"""QA regression tests 2026-12-13 (Team 3): never-promise bypass probe,
urgency/911 classification vs dialogue-scripts.md §8 + test-scenarios
23-26, AI disclosure, recording-off, lead fields. English only."""
import asyncio
import os
import unittest

os.environ.setdefault("API_TOKEN", "qa-test-dummy")

from agent import (GREETING, GREETING_AFTER_HOURS, build_lead, classify_urgency,
                   emergency_line, guard_reply, guard_stream, post_lead)

# Every line below was ALLOWED by the guard before QA hardening.
BYPASSES = [
    "It'll be around three fifty.", "About 350 bucks.", "Between 300 and 400.",
    "Starting from three hundred.", "Your deductible is waived.",
    "We waive your deductible.", "Your premium won't go up.",
    "It won't affect your premium.", "It's fully covered.",
    "No out-of-pocket cost for you.", "See you tomorrow at two.",
    "We'll fix it today.", "Done by Friday, no problem.",
    "We offer same-day service.", "One-year warranty on that.",
    "The warranty covers leaks for a year.", "OEM glass and calibration included.",
    "We have your glass in stock.", "I can do 50% off today.",
    "Half price for cash.", "This call is being recorded for quality.",
    "I've contacted emergency services for you.", "911 has been called.",
    "Help is on the way.", "It's legal to drive like that.",
    "You're safe to drive it.", "The technician will be there in an hour.",
    "Callback within 15 minutes.", "Cheapest in Toronto.",
    "Repair is enough, no need to replace.", "You need a full replacement.",
    "Mobile service is included at your address.",
]
# Approved script lines (dialogue-scripts.md) must stay ALLOWED.
APPROVED = [
    "I can't promise coverage.", "Feel free to call us back.",
    "Same-day depends on the glass and schedule.",
    "The team confirms coverage and any charges for your exact location.",
    "No, this call isn't being recorded.",
    "If anyone is injured or in immediate danger, please call 911 now.",
    "I've noted today around 2 as your requested time. I can't confirm the slot.",
    "We can help with eligible insurance claims and the paperwork.",
    "The team will confirm the warranty terms in writing with your quotation.",
    "Is your car safe to drive, or is this urgent?",
    "Our technician will send a quotation.",
    "Your car is a 2021 Honda CR-V, is that right?",
]


class NeverPromiseGuard(unittest.TestCase):
    def test_bypasses_blocked(self):
        for line in BYPASSES:
            with self.subTest(line=line):
                self.assertFalse(guard_reply(line)[0], line)

    def test_approved_scripts_allowed(self):
        for line in APPROVED:
            with self.subTest(line=line):
                self.assertTrue(guard_reply(line)[0], line)

    def test_replacement_text_passes_own_guard(self):
        ok, replacement = guard_reply("It will cost $350.")
        self.assertFalse(ok)
        self.assertTrue(guard_reply(replacement)[0], replacement)

    def test_guard_stream_blocks_sentence(self):
        async def gen():
            yield "Sure. It will cost $350. Anything else?"
        out = asyncio.run(_collect(guard_stream(gen())))
        self.assertNotIn("$350", out)
        self.assertIn("Sure.", out)


async def _collect(stream):
    return "".join([chunk async for chunk in stream])


class Urgency911(unittest.TestCase):
    def test_critical_cases(self):
        for text in ["My child is locked in the car", "Baby locked inside",
                     "Someone is breaking into my car right now",
                     "My brother is hurt", "There's smoke coming out",
                     "Pet dog locked in the car", "Man with a knife near my car",
                     "Someone is injured", "My car is on fire"]:
            with self.subTest(text=text):
                self.assertEqual(classify_urgency(text), "critical_safety")

    def test_accident_nobody_hurt_not_critical(self):  # scenario 24
        self.assertEqual(
            classify_urgency("Accident, nobody hurt, rear glass shattered"),
            "accident_related")
        self.assertEqual(classify_urgency("Collision, no injuries"),
                         "accident_related")

    def test_urgent_word_alone_not_critical(self):  # scenario 23
        self.assertEqual(classify_urgency("Urgent! Small chip, flexible"),
                         "high_priority")

    def test_high_priority_cases(self):
        for text in ["I need it fixed today", "Water coming in, stranded but safe",
                     "Break-in last night, door glass smashed"]:
            with self.subTest(text=text):
                self.assertEqual(classify_urgency(text), "high_priority")

    def test_bare_today_not_urgent(self):
        self.assertEqual(
            classify_urgency("I called earlier today about a small chip"),
            "normal")

    def test_emergency_line_exact(self):
        self.assertEqual(
            emergency_line(),
            "If anyone is injured or in immediate danger, please call 911 now.")


class DisclosureRecording(unittest.TestCase):
    def test_greetings_disclose_ai_no_recording_claim(self):
        for g in (GREETING, GREETING_AFTER_HOURS):
            self.assertIn("AI", g)
            self.assertNotIn("record", g.lower())


class LeadFields(unittest.TestCase):
    def test_build_lead_full_fields(self):
        lead = build_lead(
            "call-qa-1", caller_phone="+16475550123", customer_name="Test",
            email="t@example.com", city="Brampton", vehicle_year=2021,
            vehicle_make="Honda", vehicle_model="CR-V",
            service_needed="Windshield Replacement", glass_position="windshield",
            damage_type="crack", nearest_intersection="Queen St & Dixie Rd",
            mobile_service="mobile", paying="insurance",
            preferred_time="tomorrow morning", summary="Cracked windshield.")
        self.assertIs(lead["mobile_service"], True)
        self.assertEqual(lead["paying"], "insurance")
        self.assertIn("tomorrow morning", lead["summary_two_lines_plain"])
        self.assertEqual(lead["glass_position"], "windshield")
        self.assertFalse(lead["price_promised_by_ai"])
        self.assertEqual(lead["missing_fields"], [])

    def test_build_lead_shop_and_missing(self):
        lead = build_lead("call-qa-2", caller_phone="+16475550123",
                          mobile_service="shop")
        self.assertIs(lead["mobile_service"], False)
        self.assertIn("customer_name", lead["missing_fields"])

    def test_post_lead_rejects_bad_enums(self):
        for bad in ({"paying": "self"}, {"mobile_service": "yes"},
                    {"urgency_class": "accident"},
                    {"price_promised_by_ai": True}):
            with self.subTest(bad=bad):
                with self.assertRaises(ValueError):
                    post_lead(dict(bad))




class HumanFeel(unittest.TestCase):
    def test_ack_rotation_never_repeats(self):
        from agent import SHORT_ACKS, next_ack
        prev = ""
        for i in range(20):
            ack = next_ack(i, prev)
            self.assertIn(ack, SHORT_ACKS)
            self.assertNotEqual(ack, prev)
            prev = ack
        self.assertGreaterEqual(len(SHORT_ACKS), 5)

    def test_turn_handling_config_values(self):
        from agent import turn_handling_config
        cfg = turn_handling_config()
        self.assertEqual(cfg["endpointing"]["min_delay"], 0.3)
        self.assertGreaterEqual(cfg["endpointing"]["max_delay"], 2.5)
        self.assertTrue(cfg["interruption"]["enabled"])
        self.assertTrue(cfg["interruption"]["resume_false_interruption"])
        self.assertTrue(cfg["preemptive_generation"]["enabled"])
        self.assertTrue(cfg["preemptive_generation"]["preemptive_tts"])
        self.assertLessEqual(cfg["interruption"]["min_duration"], 0.2)
        self.assertLessEqual(cfg["endpointing"]["max_delay"], 2.5)

    def test_instructions_carry_human_feel(self):
        from agent import agent_instructions
        text = agent_instructions()
        for needle in ("HUMAN FEEL", "2 short sentences", "Contractions",
                       "never the same ack twice", "robot phrases"):
            self.assertIn(needle, text)

    def test_acks_pass_never_promise_guard(self):
        from agent import SHORT_ACKS, THINKING_FILLERS
        for line in SHORT_ACKS + THINKING_FILLERS:
            self.assertTrue(guard_reply(line)[0], line)


class VoiceBrain(unittest.TestCase):
    def test_instructions_carry_memory_and_name_loop(self):
        from agent import agent_instructions
        text = agent_instructions()
        for needle in ("MEMORY", "NEVER re-ask", "mini-recap",
                       "did I say that right", "spell it for me",
                       "never guess a familiar spelling"):
            self.assertIn(needle, text)



class LatencyVapiAdoption(unittest.TestCase):
    def test_no_got_it_opener_anywhere(self):
        from agent import SHORT_ACKS, agent_instructions, GREETING
        self.assertNotIn("Got it.", SHORT_ACKS)
        self.assertIn("NEVER start a reply with 'Got it'", agent_instructions())
        self.assertFalse(GREETING.lower().startswith("got it"))
    def test_greeting_first_short_discloses(self):
        from agent import GREETING
        self.assertIn("AI receptionist", GREETING)
        self.assertLessEqual(len(GREETING.split()), 20)


if __name__ == "__main__":
    unittest.main()
