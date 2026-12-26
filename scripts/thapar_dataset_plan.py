"""The sample scenario: who reports what, where and when, and what staff and citizens do.

Used by "refresh_thapar_dataset.py build". The plan holds human actions only; the
application itself works out grouping, priority, deadlines, escalation, timeouts
and automatic closing when ThaparSampleDriver.java plays the plan through it.

All places are random points around Thapar Institute and all problems are invented.
"""
import math, random, uuid, hashlib
from datetime import datetime, timedelta, timezone

VERSION = 'thapar-demo-v3'
SEED = 731109
LABEL = '[Sample data]'
IST = timezone(timedelta(hours=5, minutes=30))
# The moment the prepared data describes. "apply" moves everything by whole days,
# so the data always looks as it did here: 08:00 in India, nobody has started work yet.
ANCHOR = datetime(2026, 12, 26, 8, 0, tzinfo=IST)
START = ANCHOR - timedelta(days=86)
CENTRE = (30.355833, 76.365)
EXPECTED_STATUS = dict(NEW=3, ACKNOWLEDGED=3, ASSIGNED=4, IN_PROGRESS=5, PENDING_VERIFICATION=4,
                       REOPENED=2, RESOLVED=6, CLOSED=30, REJECTED=3)
EXPECTED_REPORTS = 75

REPORTERS = [dict(id=str(uuid.UUID(bytes=hashlib.md5(('thapar-demo-v2-citizen-%d' % i).encode()).digest(), version=3)),
                  email='thapar.demo.v2.reporter%02d@example.test' % (i + 1),
                  name='Synthetic Thapar demo reporter %d' % (i + 1)) for i in range(12)]

STAFF = '@civictrack.example'
ADMIN = 'commissioner' + STAFF
# Category: department head, crew (the head does the work where there is no crew account), hours allowed, merge radius.
CATEGORIES = dict(
    POTHOLE=('head.roads', 'crew.roads', 72, 25), ROAD_DAMAGE=('head.roads', 'crew.roads', 120, 60),
    SIGNAGE=('head.roads', 'crew.roads', 168, 20), STREETLIGHT=('head.electrical', 'head.electrical', 96, 30),
    GARBAGE_DUMP=('head.sanitation', 'crew.sanitation', 48, 50), ILLEGAL_DUMPING=('head.sanitation', 'crew.sanitation', 48, 50),
    WATER_LEAK=('head.water', 'crew.water', 24, 40), DRAINAGE_BLOCK=('head.water', 'crew.water', 24, 40),
    OPEN_MANHOLE=('head.water', 'crew.water', 6, 20), STRAY_ANIMAL=('head.animal-control', 'head.animal-control', 24, 120))

REPAIRS = dict(
    POTHOLE=['Hole filled, compacted and levelled with the road.', 'Loose edges cut back and the hole patched with asphalt.',
             'Filled with cold mix and rolled flat. Traffic can use the full lane.'],
    ROAD_DAMAGE=['Broken edge rebuilt and the loose gravel swept away.', 'Damaged strip relaid and levelled.'],
    SIGNAGE=['Sign fixed to a new bracket and turned the right way.', 'New sign plate fitted on the old post.'],
    STREETLIGHT=['Lamp replaced and checked after dark.', 'Faulty wiring repaired. The light now stays on.', 'New lamp and cover fitted.'],
    GARBAGE_DUMP=['Waste collected and the corner swept.', 'Bin emptied and the area around it cleaned.', 'Heap removed. This stop is back on the daily round.'],
    ILLEGAL_DUMPING=['Rubble loaded and taken away. The footpath is clear.', 'Dumped furniture removed and the verge cleaned.'],
    WATER_LEAK=['Pipe joint replaced. No leak after one hour under pressure.', 'Valve packing renewed and the road surface dried.', 'Cracked pipe section replaced and the trench filled.'],
    DRAINAGE_BLOCK=['Silt and leaves removed. Water drains freely again.', 'Drain cleared with a jet and the grate put back.', 'Blockage removed and the outlet checked with running water.'],
    STRAY_ANIMAL=['Dog checked by the vet team, treated and vaccinated.', 'Injured calf moved to the cattle shelter for care.'])

# Finished complaints: category, days since the first report, how much of the
# allowed time the repair took, what the reporters wrote, and anything special.
CLOSED = [
    ('DRAINAGE_BLOCK', 84, .5, ['Drain by the hostel gate is full of silt and overflows when it rains.']),
    ('POTHOLE', 82, .6, ['Deep pothole in front of the bus stop. Two-wheelers swerve to avoid it.', 'Same pothole at the bus stop, now wider after the rain.']),
    ('GARBAGE_DUMP', 79, .7, ['Bin at the market corner has not been emptied for four days.']),
    ('STREETLIGHT', 77, .5, ['Streetlight outside the library is off. The path is dark after seven.', 'No light on the library path again tonight.']),
    ('WATER_LEAK', 74, .6, ['Water leaking from a pipe joint at the kerb, all day.']),
    ('ILLEGAL_DUMPING', 71, .5, ['Building rubble dumped on the footpath. People have to walk on the road.', 'Rubble still blocks the footpath near the school.', 'More bricks were added to this pile last night.']),
    ('POTHOLE', 68, 1.75, ['Pothole at the turn into the housing colony.'], 'late'),
    ('DRAINAGE_BLOCK', 66, .6, ['Leaves and plastic block the drain near the park gate.'], 'silent'),
    ('STRAY_ANIMAL', 63, .7, ['Limping dog near the canteen. It needs a vet.', 'The injured dog is still by the canteen steps.']),
    ('GARBAGE_DUMP', 61, .4, ['Household waste piled up beside the community hall.']),
    ('POTHOLE', 58, .5, ['Broken patch in the cycle lane. It fills with water.']),
    ('ROAD_DAMAGE', 55, .5, ['Road edge has broken away next to the footpath.']),
    ('WATER_LEAK', 52, 1.8, ['Valve near the water tank drips and the road stays wet.'], 'late'),
    ('GARBAGE_DUMP', 50, .6, ['Waste around the bin behind the shops smells badly.'], 'reopened'),
    ('ILLEGAL_DUMPING', 47, 1.8, ['Old sofa and mattresses left on the roadside verge.'], 'late'),
    ('DRAINAGE_BLOCK', 45, 1.9, ['Blocked drain floods the crossing after every shower.'], 'late'),
    ('POTHOLE', 42, .7, ['Pothole near the pharmacy, about half a metre wide.'], 'handover'),
    ('STREETLIGHT', 40, 1.7, ['Lamp on the corner flickers and goes out every few minutes.'], 'late'),
    ('GARBAGE_DUMP', 37, 1.6, ['Garbage heap growing next to the vegetable stalls.'], 'late'),
    ('WATER_LEAK', 34, .5, ['Clean water running down the lane from a cracked pipe.']),
    ('DRAINAGE_BLOCK', 31, .6, ['Drain cover is choked with mud near the hospital entrance.'], 'silent'),
    ('POTHOLE', 28, .6, ['Two potholes close together before the speed breaker.'], 'reopened'),
    ('ILLEGAL_DUMPING', 25, .5, ['Sacks of construction waste left beside the canal path.'], 'silent'),
    ('DRAINAGE_BLOCK', 22, .5, ['Standing water in the lane because the drain is blocked.']),
    ('WATER_LEAK', 19, .6, ['Leak under the pavement. The slabs are sinking.']),
    ('POTHOLE', 17, .4, ['Sharp-edged pothole on the slope near the bank.'], 'question'),
    ('STRAY_ANIMAL', 15, .6, ['Injured calf standing in the middle of the road.']),
    ('GARBAGE_DUMP', 13, .5, ['Litter from the weekend fair has not been cleared.'], 'admin'),
    ('DRAINAGE_BLOCK', 11, .5, ['Drain near the bus shelter smells and does not flow.'], 'admin'),
]
# Resolved in the last few days and not closed yet.
RESOLVED = [
    ('DRAINAGE_BLOCK', 6, .5, ['Drain outside the ration shop is blocked with plastic bags.'], 'silent'),
    ('ROAD_DAMAGE', 8, .5, ['Cracked and sunken road surface beside the footbridge.']),
    ('POTHOLE', 5, .5, ['Pothole right after the railway crossing.']),
    ('GARBAGE_DUMP', 4, .5, ['Overflowing bin at the tea stall corner.']),
    ('STREETLIGHT', 5, .4, ['Two streetlights in a row are out on the lane behind the park.']),
    ('WATER_LEAK', 3, .5, ['Pipe leaking next to the public tap.']),
]


def distance(a, b):
    """Metres between two points; flat-earth is exact enough over six kilometres."""
    return math.hypot((a[0] - b[0]) * 110860, (a[1] - b[1]) * 96100)


def move(p, metres, angle):
    return p[0] + metres * math.cos(angle) / 110860, p[1] + metres * math.sin(angle) / 96100


class Plan:
    def __init__(self, assets):
        self.rng = random.Random(SEED)
        self.events, self.places, self.keys, self.devices = [], [], 0, 0
        self.photos = {}
        for name in sorted(assets):
            a = assets[name]
            self.photos.setdefault((a['category'], a['repair']), []).append(a['url'])
        self.used = {}

    def photo(self, category, repair):
        urls = self.photos[category, repair]
        n = self.used[category, repair] = self.used.get((category, repair), -1) + 1
        return urls[n % len(urls)]

    def place(self, category):
        """A random point away from the ward borders and from every other complaint of this category."""
        apart = max(230, 3.5 * CATEGORIES[category][3] + 100)
        while True:
            p = move(CENTRE, 2900 * self.rng.random() ** .5, self.rng.uniform(0, 2 * math.pi))
            if (abs(p[0] - 30.356) * 110860 > 160 and abs(p[1] - 76.366) * 96100 > 160
                    and all(c != category or distance(p, q) > apart for c, q in self.places)):
                self.places.append((category, p))
                return p

    def do(self, when, what, key, **details):
        self.events.append((when, len(self.events), dict(do=what, key=key, **details)))


def at(day, hour):
    """Clock time in India, counted back in days from the day of the anchor."""
    return ANCHOR.replace(hour=0) - timedelta(days=day) + timedelta(hours=hour)


class Complaint:
    """One complaint. Times are given by the caller; everything else has a sensible default."""

    def __init__(self, plan, category, texts, anonymous=False, place=None):
        self.plan, self.category, self.texts, self.rng = plan, category, texts, plan.rng
        plan.keys += 1
        self.key = 'c%02d' % plan.keys
        self.place = place or plan.place(category)
        self.people = self.rng.sample([r['email'] for r in REPORTERS], 12)
        self.head, self.worker = (name + STAFF for name in CATEGORIES[category][:2])
        self.anonymous, self.filed = anonymous, 0

    def report(self, when, anonymous=None, expect=None, metres=None, accuracy=None):
        p, n = self.plan, self.filed
        self.filed += 1
        p.devices += 1
        spot = self.place if n == 0 else move(self.place, metres or self.rng.uniform(3, 12), self.rng.uniform(0, 2 * math.pi))
        p.do(when, 'REPORT', self.key, by=None if (self.anonymous if anonymous is None else anonymous) else self.people[n],
             device='%s-r%03d' % (VERSION, p.devices), category=self.category, lat=round(spot[0], 7), lng=round(spot[1], 7),
             accuracy=accuracy or round(self.rng.uniform(5, 18), 1), text=LABEL + ' ' + self.texts[n],
             address='Near Thapar Institute, Patiala', landmark='Sample location', photo=p.photo(self.category, False),
             expect=expect or ('MERGED' if n else 'NEW_ISSUE'), note='Reported. ' + LABEL)
        return self

    def step(self, when, what, by, note=None, **details):
        self.plan.do(when, what, self.key, by=by, note=note and note + ' ' + LABEL, **details)
        return self

    def seen(self, when):
        return self.step(when, 'SEEN', self.head, self.rng.choice(['Checked. This is for our department.', 'Seen. We will send somebody to look.', 'Report received and checked.']))

    def assign(self, when, to=None, by=None):
        self.worker = to or self.worker
        return self.step(when, 'ASSIGN', by or self.head, self.rng.choice(['Given to the team for this area.', 'Please visit and repair.', 'Added to the work list.']), to=self.worker)

    def handover(self, when, to, reason):
        self.worker = to
        return self.step(when, 'HANDOVER', self.head, reason, to=to)

    def start(self, when):
        return self.step(when, 'START', self.worker, self.rng.choice(['On site, work has started.', 'Team has arrived with tools and material.', 'Work started.']))

    def proof(self, when, note=None):
        return self.step(when, 'PROOF', self.worker, note or self.rng.choice(REPAIRS[self.category]), photo=self.plan.photo(self.category, True))

    def vote(self, when, person, verdict='FIXED', comment=None):
        return self.step(when, 'VOTE', self.people[person], comment, verdict=verdict)


def working_time(t):
    """The same moment, or the next morning if nobody would be at work."""
    local = t.astimezone(IST)
    if local.hour >= 18:
        return local.replace(hour=8, minute=40, second=0, microsecond=0) + timedelta(days=1, minutes=local.minute / 2)
    if local.hour < 8 or (local.hour == 8 and local.minute < 30):
        return local.replace(hour=8, minute=40, second=0, microsecond=0) + timedelta(minutes=local.minute / 2)
    return local


def waking_time(t):
    local = t.astimezone(IST)
    if local.hour >= 22 or local.hour < 7:
        return (local + timedelta(hours=10)).replace(hour=8) if local.hour >= 22 else local.replace(hour=8)
    return local


def finished(plan, category, days, share, texts, special=None, latest=None):
    """Reported, seen, assigned, repaired, checked by citizens. The seven-day automatic close follows by itself."""
    rng, hours = plan.rng, lambda low, high: timedelta(hours=rng.uniform(low, high))
    c = Complaint(plan, category, texts)
    first = at(days, rng.uniform(8.2, 11.5) if CATEGORIES[category][2] <= 24 else rng.uniform(8.2, 20.5))
    c.report(first)
    last = first
    for _ in texts[1:]:
        last = waking_time(last + hours(1.5, 7))
        c.report(last)
    allowed = CATEGORIES[category][2]
    seen = working_time(first + hours(.4, 1.6))
    given = working_time(seen + hours(.2, .7))
    done = working_time(max(first + timedelta(hours=allowed * share), last + hours(1, 2), given + hours(2, 3)))
    begun = working_time(max(given + hours(.5, 1), min(done - hours(1.5, 3.5), done.replace(hour=9, minute=10))))
    done = max(done, begun + hours(1, 1.5))
    c.seen(seen)
    if special == 'handover':
        c.assign(given, to=c.head).handover(given + hours(.8, 1), 'crew.roads' + STAFF, 'The crew is free from today and takes over this repair.')
        begun = max(begun, working_time(given + hours(1.2, 1.6)))
        done = max(done, begun + hours(1, 1.5))
    else:
        c.assign(given)
    c.start(begun)
    if special == 'question':
        c.step(begun + timedelta(minutes=20), 'MESSAGE', c.worker, 'Is it the pothole on the left or the right side of the slope?')
        c.step(begun + timedelta(minutes=44), 'MESSAGE', c.people[0], 'On the left side, just above the bank.')
    if special == 'late':
        c.step(begun - timedelta(minutes=25), 'FOLLOW', c.people[8])
    c.proof(done)
    if special == 'silent':
        return
    answer = waking_time(done + hours(3, 26))
    if special == 'reopened':
        c.vote(answer, 0, 'NOT_FIXED', 'It looks better, but the problem is still there.')
        again = working_time(answer + hours(1, 3))
        c.start(again).proof(again + hours(2, 3), 'Went back and finished the job properly.')
        answer = waking_time(again + hours(5, 20))
    needed = min(3, max(1, math.ceil(len(texts) / 2)))
    for person in range(needed):
        c.vote(answer + timedelta(minutes=95 * person), person)
    if special == 'admin':
        c.step(working_time(answer + hours(20, 30)), 'CLOSE', ADMIN, 'Repair confirmed by the citizen, nothing left to do.')


def build(assets):
    plan = Plan(assets)
    for row in CLOSED + RESOLVED:
        finished(plan, *row)

    def new(category, *texts, **options):
        return Complaint(plan, category, texts, **options)

    # -- not started -------------------------------------------------------
    new('POTHOLE', 'New pothole in front of the photocopy shop.').report(at(1, 17.2))
    new('GARBAGE_DUMP', 'Garbage thrown beside the bin near the auto stand.', anonymous=True).report(at(1, 19.4))
    new('SIGNAGE', 'One-way sign has fallen down at the junction.', anonymous=True).report(at(2, 10.3))
    new('ROAD_DAMAGE', 'Long crack across the road near the petrol pump.', 'The crack near the petrol pump is now deep enough to catch a tyre.') \
        .report(at(2, 12.1)).report(at(2, 18.4)).seen(at(1, 9.6))
    # Two reports just far enough apart that a supervisor should check the grouping.
    new('STREETLIGHT', 'Streetlight near the temple does not come on.', 'Dark stretch near the temple, one lamp is dead.') \
        .report(at(2, 19.2), accuracy=8).report(at(1, 20.1), metres=47, accuracy=8, expect='MERGED_LOW_CONF').seen(at(1, 9.9))
    new('SIGNAGE', 'Direction board is faded and cannot be read.').report(at(4, 11.0)).seen(at(4, 15.5))
    new('STREETLIGHT', 'Streetlight at the bus shelter is broken.').report(at(3, 19.8)).seen(at(2, 9.4)).assign(at(2, 10.2))
    new('SIGNAGE', 'Speed limit sign is bent and faces the wrong way.', 'The speed limit sign has been turned round.') \
        .report(at(6, 16.4)).report(at(5, 13.2), anonymous=True).seen(at(5, 9.3)).assign(at(4, 10.1))

    # -- under way ---------------------------------------------------------
    c = new('ROAD_DAMAGE', 'Road surface is breaking up outside the clinic.', 'Loose stones all over the road outside the clinic.')
    c.report(at(3, 9.2)).report(at(3, 17.5)).seen(at(3, 10.4)).assign(at(3, 11.0), to=c.head).start(at(2, 9.5))
    c.handover(at(2, 16.0), 'crew.roads' + STAFF, 'The road roller is needed, so the crew takes over from here.')
    c = new('ROAD_DAMAGE', 'Raised seam in the road shakes every cycle that crosses it.')
    c.report(at(4, 10.5)).seen(at(4, 12.0)).assign(at(4, 12.5)).start(at(2, 9.3))
    c.step(at(2, 9.8), 'MESSAGE', c.worker, 'Is the seam before or after the school gate?')
    c.step(at(2, 13.1), 'MESSAGE', c.people[0], 'Just after the gate, across the full width of the road.')
    c = new('POTHOLE', 'Pothole on the bridge approach, hard to see at night.', 'Hit this pothole near the bridge on my scooter.')
    c.report(at(2, 11.7)).report(at(2, 20.6)).seen(at(2, 14.0)).assign(at(2, 14.6)).start(at(1, 15.2)).step(at(1, 18.6), 'FOLLOW', c.people[7])

    # -- overdue -----------------------------------------------------------
    c = new('WATER_LEAK', 'Main pipe leaks near the overhead tank. Water pressure is low.')
    c.report(at(9, 9.4)).seen(at(9, 11.0)).assign(at(9, 11.8)).start(at(8, 9.6)).step(at(7, 18.2), 'FOLLOW', c.people[5])
    c.handover(at(5, 10.4), c.head, 'Crew member is on leave. I will finish this repair myself.')
    c.step(at(5, 11.0), 'MESSAGE', c.worker, 'A new valve is on order. Is there still water in your street?')
    new('STREETLIGHT', 'Whole row of lights is off along the canal road.').report(at(16, 20.2)).seen(at(15, 10.0)).assign(at(13, 10.3))
    new('ILLEGAL_DUMPING', 'Broken tiles dumped next to the playground.').report(at(8, 11.3)).seen(at(8, 13.0)).assign(at(7, 9.2))
    # Two reports of one open manhole, first kept apart and then merged by a supervisor.
    c = new('OPEN_MANHOLE', 'Manhole cover is missing on the footpath. Very dangerous.')
    c.report(at(3, 12.2), accuracy=8)
    twin = new('OPEN_MANHOLE', 'Open manhole on the footpath, somebody put a branch in it.', place=move(c.place, 35, 1.1))
    twin.report(at(3, 13.4), accuracy=8, expect='SPLIT_LOW_CONF')
    c.seen(at(3, 12.6)).step(at(3, 14.3), 'MERGE', c.head, 'Both photos show the same manhole.', source=twin.key)
    c.assign(at(3, 14.6)).start(at(3, 15.5))

    # -- reopened: once by a new report, once by a citizen's vote -----------
    # The problem came back after it was confirmed as fixed.
    c = new('DRAINAGE_BLOCK', 'Drain at the vegetable market overflows onto the road.', 'Same drain at the market, water is ankle deep.', 'The market drain is blocked again.')
    c.report(at(8, 8.6)).report(at(8, 10.2)).seen(at(8, 9.4)).assign(at(8, 9.9)).start(at(8, 11.5)).proof(at(8, 15.0))
    c.vote(at(7, 9.2), 0).report(at(5, 9.0))
    c = new('ILLEGAL_DUMPING', 'Broken furniture dumped at the end of the lane.')
    c.report(at(2, 8.7)).seen(at(2, 9.6)).assign(at(2, 10.0)).start(at(2, 12.0)).proof(at(2, 15.1))
    c.vote(at(1, 17.8), 0, 'NOT_FIXED', 'Half of the furniture is still lying there.')

    # -- waiting for citizens ----------------------------------------------
    c = new('POTHOLE', 'Large pothole at the college main gate.', 'Pothole at the main gate damaged my cycle rim.',
            'The main gate pothole is full of water.', 'Please fix the pothole at the gate before the exams.')
    c.report(at(4, 9.1)).report(at(4, 13.6)).report(at(4, 18.2), anonymous=True).report(at(3, 8.9))
    c.seen(at(4, 9.8)).assign(at(4, 10.5)).start(at(3, 9.4)).proof(at(2, 11.6)).vote(at(1, 18.3), 0)
    new('GARBAGE_DUMP', 'Garbage bags left outside the flats for three days.').report(at(2, 13.3)).seen(at(2, 15.0)).assign(at(2, 15.4)).start(at(1, 9.8)).proof(at(1, 15.7))
    new('DRAINAGE_BLOCK', 'Drain in front of the clinic is clogged with leaves.').report(at(2, 14.8)).seen(at(2, 16.2)).assign(at(2, 16.7)).start(at(1, 9.0)).proof(at(1, 11.2))
    new('SIGNAGE', 'Stop sign is hidden behind its broken bracket.').report(at(5, 12.7)).seen(at(4, 9.2)).assign(at(4, 9.8)).start(at(1, 12.5)).proof(at(1, 14.9))

    # -- turned down -------------------------------------------------------
    c = new('GARBAGE_DUMP', 'Garden waste piled up inside the housing society.')
    c.report(at(20, 10.6)).step(at(20, 15.2), 'REJECT', c.head, 'This is private land. The housing society has to clear it.')
    c = new('STRAY_ANIMAL', 'Cows resting on the grass beside the ring road.', anonymous=True)
    c.report(at(33, 9.0)).step(at(33, 11.8), 'REJECT', c.head, 'The cows belong to the dairy next door and are fenced in.')
    c = new('OPEN_MANHOLE', 'Loose telephone cable cover rattles when cars drive over it.')
    c.report(at(26, 10.1)).seen(at(26, 10.6)).step(at(26, 11.4), 'CLOSE', ADMIN, 'The cover belongs to the telephone company. We sent them the report.')

    events = [dict(e, at=t.astimezone(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')) for t, _, e in sorted(plan.events, key=lambda x: x[:2])]
    return dict(version=VERSION, seed=SEED, anchor=ANCHOR.astimezone(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'),
                start=START.astimezone(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'), reporters=REPORTERS, events=events)
