#!/usr/bin/env python3
"""Builds data/here-la.json for the Atlas "What happened here?" button (12/24/26).

Source: Los Angeles Police Department crime data on the City of Los Angeles open data site
(data.lacity.org), datasets 63jg-8b9z (2010 to 2019) and 2nrs-mtv8 (2020 to present),
crime code 110, criminal homicide. The police round every location to the block.
We keep: where (block), when (year and month), the kind of place, how, and case status.
We drop: the report number, the exact day and time, and everything about the victim.
Run from the repo root:  python3 tools/build_homicides_la.py
"""
import json, re, urllib.parse, urllib.request

SETS = ["63jg-8b9z", "2nrs-mtv8"]
FIELDS = "date_occ,premis_desc,weapon_desc,status_desc,location,cross_street,lat,lon"

PLACES = ["", "Street", "Sidewalk", "Apartment building", "House", "Parking lot", "Alley", "Park",
          "Driveway", "Vehicle", "Business", "Yard", "Motel or hotel", "Gas station", "Garage",
          "Restaurant or bar", "Store", "Freeway", "Bus stop or station", "Other"]
HOWS = ["", "Shooting", "Stabbing", "Beating", "Vehicle", "Fire", "Other"]
STATUS = ["", "Case open", "Arrest made", "Closed"]


def place(p):
    p = (p or "").upper()
    if not p: return 0
    for key, name in (("STREET", "Street"), ("SIDEWALK", "Sidewalk"), ("MULTI-UNIT", "Apartment building"),
                      ("APARTMENT", "Apartment building"), ("CONDO", "Apartment building"),
                      ("SINGLE FAMILY", "House"), ("PORCH", "House"), ("MOBILE HOME", "House"),
                      ("PARKING", "Parking lot"), ("ALLEY", "Alley"), ("PARK/PLAYGROUND", "Park"),
                      ("DRIVEWAY", "Driveway"), ("VEHICLE", "Vehicle"), ("YARD", "Yard"),
                      ("MOTEL", "Motel or hotel"), ("HOTEL", "Motel or hotel"), ("GAS STATION", "Gas station"),
                      ("GARAGE", "Garage"), ("RESTAURANT", "Restaurant or bar"), ("BAR", "Restaurant or bar"),
                      ("NIGHT CLUB", "Restaurant or bar"), ("FREEWAY", "Freeway"), ("BUS", "Bus stop or station"),
                      ("MTA", "Bus stop or station"), ("TRAIN", "Bus stop or station"),
                      ("STORE", "Store"), ("MARKET", "Store"), ("SHOP", "Store"), ("BUSINESS", "Business")):
        if re.search(r"\b" + re.escape(key), p) and not (key in ("BUS", "BAR", "TRAIN") and not re.search(r"\b" + key + r"\b", p)):
            return PLACES.index(name)
    return PLACES.index("Other")


def how(wp):
    wp = (wp or "").upper()
    if not wp or "UNKNOWN WEAPON" in wp or "VERBAL" in wp: return 0
    if re.search(r"GUN|FIREARM|PISTOL|REVOLVER|RIFLE|SHOTGUN|UZI|ASSAULT WEAPON", wp) and "BB GUN" not in wp: return 1
    if re.search(r"KNIFE|CUTTING|BLADE|DAGGER|MACHETE|SCISSORS|SWORD|RAZOR|ICE PICK|SCREWDRIVER|AXE|GLASS|BOTTLE", wp): return 2
    if re.search(r"STRONG-ARM|BLUNT|PIPE|HAMMER|CLUB|BAT|BOARD|STICK|ROCK|BRICK|CONCRETE|TIRE IRON", wp): return 3
    if "VEHICLE" in wp: return 4
    if "FIRE" in wp or "SCALDING" in wp or "EXPLOS" in wp: return 5
    return 6


def status(s):
    s = (s or "").lower()
    if "arrest" in s: return 2
    if "invest" in s: return 1
    if "other" in s: return 3
    return 0


SMALL = {"AV": "Ave", "BL": "Blvd", "ST": "St", "PL": "Pl", "DR": "Dr", "RD": "Rd", "WY": "Way", "LN": "Ln",
         "CT": "Ct", "TR": "Ter", "HY": "Hwy", "PK": "Pkwy", "CL": "Cir", "FY": "Fwy"}


def street(s):
    words = re.sub(r"\s+", " ", (s or "").strip()).split(" ")
    out = []
    for i, w in enumerate(words):
        if not w: continue
        if i == len(words) - 1 and w.upper() in SMALL: out.append(SMALL[w.upper()])
        elif re.fullmatch(r"\d+(ST|ND|RD|TH)", w.upper()): out.append(w.lower())
        elif w.upper() in ("N", "S", "E", "W"): out.append(w.upper())
        else: out.append(w.capitalize())
    return " ".join(out)


def block(loc, cross):
    a = street(loc)
    # the police publish a block number such as 2200; say so in words
    a = re.sub(r"^(\d+) ", lambda m: m.group(1) + " block of ", a)
    c = street(cross)
    return (a + " and " + c) if c else a


rows, newest = [], ""
for ds in SETS:
    off = 0
    while True:
        q = urllib.parse.urlencode({"$select": FIELDS, "$where": "crm_cd='110'", "$order": "date_occ",
                                    "$limit": 5000, "$offset": off})
        with urllib.request.urlopen("https://data.lacity.org/resource/%s.json?%s" % (ds, q), timeout=120) as r:
            part = json.load(r)
        for x in part:
            try: lat, lon = float(x.get("lat", 0)), float(x.get("lon", 0))
            except ValueError: continue
            if not (33.5 < lat < 34.9 and -119.0 < lon < -117.6): continue   # the data marks a missing location as 0, 0
            d = (x.get("date_occ") or "")[:7]
            if len(d) != 7: continue
            newest = max(newest, d)
            rows.append([round(lat, 4), round(lon, 4), int(d[:4]) * 100 + int(d[5:7]),
                         block(x.get("location"), x.get("cross_street")),
                         place(x.get("premis_desc")), how(x.get("weapon_desc")), status(x.get("status_desc"))])
        if len(part) < 5000: break
        off += 5000

rows.sort(key=lambda r: -r[2])
out = {"city": "Los Angeles", "source": "Los Angeles Police Department, City of Los Angeles open data",
       "source_url": "https://data.lacity.org/Public-Safety/Crime-Data-from-2020-to-Present/2nrs-mtv8",
       "from": 2010, "through": newest, "box": [33.70, -118.67, 34.34, -118.15],
       "places": PLACES, "hows": HOWS, "status": STATUS, "rows": rows}
with open("data/here-la.json", "w") as f:
    json.dump(out, f, separators=(",", ":"), ensure_ascii=False)
print(len(rows), "records through", newest)
