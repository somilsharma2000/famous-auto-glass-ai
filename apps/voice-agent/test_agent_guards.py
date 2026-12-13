import unittest
from agent import guard_reply, classify_urgency, GREETING, build_lead, guard_stream
class Guards(unittest.TestCase):
    def test_price_blocked(self): self.assertFalse(guard_reply("It will cost $350.")[0])
    def test_insurance_blocked(self): self.assertFalse(guard_reply("Insurance will cover it, $0.")[0])
    def test_slot_blocked(self): self.assertFalse(guard_reply("Your confirmed appointment is tomorrow.")[0])
    def test_safe_ok(self): self.assertTrue(guard_reply("Our technician will send a quotation.")[0])
    def test_urgent_not_critical(self): self.assertEqual(classify_urgency("This is urgent, need it today"), "high_priority")
    def test_accident(self): self.assertEqual(classify_urgency("I had an accident"), "accident_related")
    def test_critical(self): self.assertEqual(classify_urgency("Someone is injured"), "critical_safety")
    def test_worded_price_blocked(self): self.assertFalse(guard_reply("About three hundred dollars.")[0])
    def test_free_blocked(self): self.assertFalse(guard_reply("It is free.")[0])
    def test_guarantee_blocked(self): self.assertFalse(guard_reply("We guarantee same day.")[0])
    def test_greeting_discloses_ai(self): self.assertIn("AI receptionist", GREETING)
class BuildLead(unittest.TestCase):
    def test_full_payload(self):
        lead = build_lead("room-1", caller_phone="+16475550123",
                          customer_name="Demo", city="Toronto",
                          vehicle_year=2022, vehicle_make="Toyota",
                          service_needed="Windshield Replacement",
                          mobile_service="mobile", paying="insurance",
                          preferred_time="tomorrow morning", summary="Crack.")
        self.assertEqual(lead["provider_call_id"], "room-1")
        self.assertIs(lead["mobile_service"], True)
        self.assertEqual(lead["paying"], "insurance")
        self.assertIn("Preferred time: tomorrow morning", lead["summary_two_lines_plain"])
        self.assertIs(lead["price_promised_by_ai"], False)
        self.assertIn("email", lead["missing_fields"])
    def test_phone_as_call_id_rejected(self):
        with self.assertRaises(ValueError):
            build_lead("+16475550123", caller_phone="+16475550123")
    def test_bad_paying_becomes_not_asked(self):
        lead = build_lead("r2", caller_phone="+1", paying="free")
        self.assertEqual(lead["paying"], "not_asked")

class GuardStream(unittest.IsolatedAsyncioTestCase):
    async def test_promise_sentence_replaced_safe_kept(self):
        async def chunks():
            yield "Thanks for calling. It will cost "
            yield "$350 for sure. Our technician will confirm."
        out = "".join([s async for s in guard_stream(chunks())])
        self.assertIn("Thanks for calling.", out)
        self.assertNotIn("$350", out)
        self.assertIn("can't confirm", out)
        self.assertIn("technician will confirm", out)
if __name__ == "__main__": unittest.main()
