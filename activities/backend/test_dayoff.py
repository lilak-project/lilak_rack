"""dayoff: the holidays the calendar shows. Run: python backend/test_dayoff.py"""
from dayoff import of_year

kr = dict(of_year("KR", 2026, "ko"))
assert kr["2026-10-09"] == "한글날", kr.get("2026-10-09")
assert "2026-02-17" in kr and "2026-09-25" in kr          # 설날, 추석: the lunar ones
assert "2026-10-05" in kr                                  # 개천절 falls on a Saturday: its substitute
assert dict(of_year("KR", 2026, "en"))["2026-10-09"] == "Hangul Day"
assert dict(of_year("JP", 2026, "ko"))["2026-01-01"] == "New Year's Day"     # not a Korean reader's language: English
assert "2026-07-03" in dict(of_year("US", 2026, "en"))     # Independence Day on a Saturday: observed on Friday
assert "2026-02-17" in dict(of_year("CN", 2026, "en"))
assert of_year("FR", 2026, "en") == ()                     # not a country the zones stand for
assert of_year("KR", 1800, "ko") == ()
print("dayoff ok")
