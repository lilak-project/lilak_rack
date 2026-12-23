"""Public holidays of a country, for the calendar tab: red days and their names.

  GET /api/holidays?country=KR&years=2026,2027&lang=ko   → [{ "day": "2026-01-01", "name": "…" }, …]

Worked out by the `holidays` package (lilak_rack/requirements.txt): nothing is asked of
another server. A day a government names during the year (a one-off holiday, an election
day) is there once the package knows it. Where the package is not installed the list is
empty and the calendar simply shows no holidays. (This file is not holidays.py: that
name would hide the package.)
"""
from functools import lru_cache

from fastapi import Depends, FastAPI, HTTPException, Query

from lilak_portal_auth import identity

# The countries the calendar's zones stand for (racklist zone.js COUNTRY), and the language each
# can be named in besides English. A country's own names are used only for a reader of that language.
OWN = {"KR": "ko", "JP": "ja", "CN": "zh_CN", "US": "en_US"}
YEARS = range(1990, 2101)


@lru_cache(maxsize=512)
def of_year(country: str, year: int, lang: str) -> tuple:
    """((day, name), …) of one year, in day order; () for a country not offered or with no package."""
    if country not in OWN or year not in YEARS:
        return ()
    try:
        import holidays
    except ImportError:
        return ()
    language = OWN[country] if OWN[country].split("_")[0] == lang else "en_US"
    got = holidays.country_holidays(country, years=[year], language=language)
    return tuple(sorted((d.isoformat(), name) for d, name in got.items()))


def mount_holidays(app: FastAPI) -> None:
    def signed_in(me: dict = Depends(identity)) -> dict:
        if not me.get("authenticated"):
            raise HTTPException(401, "로그인이 필요합니다.")
        return me

    @app.get("/api/holidays")
    def holidays_of(country: str = Query(..., max_length=2), years: str = Query(..., max_length=40),
                    lang: str = Query("en", max_length=8), _: dict = Depends(signed_in)) -> list:
        ys = [int(y) for y in years.split(",") if y.strip().isdigit()][:5]
        return [{"day": d, "name": n} for y in ys for d, n in of_year(country.upper(), y, lang.split("-")[0].lower())]
