import unittest
from agent import guard_reply, classify_urgency, GREETING
class Guards(unittest.TestCase):
    def test_price_blocked(self): self.assertFalse(guard_reply("It will cost $350.")[0])
    def test_insurance_blocked(self): self.assertFalse(guard_reply("Insurance will cover it, $0.")[0])
    def test_slot_blocked(self): self.assertFalse(guard_reply("Your confirmed appointment is tomorrow.")[0])
    def test_safe_ok(self): self.assertTrue(guard_reply("Our technician will send a quotation.")[0])
    def test_urgent_not_critical(self): self.assertEqual(classify_urgency("This is urgent, need it today"), "high")
    def test_accident(self): self.assertEqual(classify_urgency("I had an accident"), "accident")
    def test_critical(self): self.assertEqual(classify_urgency("Someone is injured"), "critical_safety")
    def test_greeting_discloses_ai(self): self.assertIn("AI receptionist", GREETING)
if __name__ == "__main__": unittest.main()
