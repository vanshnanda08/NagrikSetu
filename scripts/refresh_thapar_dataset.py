#!/usr/bin/env python3
"""Replace the sample complaints around Thapar Institute, and nothing else.

    check      read only: may this database be refreshed, and what would go?
    apply      replace the old sample complaints in one transaction
    verify     read only: are the sample complaints consistent?
    undo       put back exactly what "apply" removed
    build      local: play the scenario through the real application, write the data file
    rehearse   local: try refusals, a failure half way, two runs and a later day
    age        local: run the live scheduler's work over a stretch of time

Needs Python 3.9 and psycopg 3. "build" and "age" also need a JDK and the backend jar.
See docs/THAPAR_DATASET.md before touching a deployed database.
"""
import argparse, gzip, hashlib, json, os, re, shlex, subprocess, sys, tempfile, time, urllib.request, uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

import psycopg
from psycopg import sql

import thapar_dataset_plan as scenario

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / 'scripts/data'
PAYLOAD = DATA / 'thapar-demo-v3.json'
ASSETS = DATA / 'thapar-demo-v2-assets.json'
LOCAL = ('127.0.0.1', 'localhost')

# Every table that belongs to a complaint, in the order rows can be inserted.
TABLES = ['issues', 'reports', 'issue_status_history', 'issue_reassignments', 'escalation_events', 'verifications',
          'moderation_actions', 'issue_followers', 'issue_messages', 'notifications', 'report_submissions']
# The rows of a table that belong to the complaints %(ids)s.
OWNED = {t: 'issue_id = ANY(%(ids)s)' for t in TABLES}
OWNED['issues'] = 'id = ANY(%(ids)s)'
OWNED['moderation_actions'] = '(issue_id = ANY(%(ids)s) OR related_issue_id = ANY(%(ids)s))'
OWNED['report_submissions'] = "COALESCE(result->>'reportId' IN (SELECT id::text FROM reports WHERE issue_id = ANY(%(ids)s)), false)"

# How each version of the sample data marks its tickets, devices and texts. The
# server issues ticket references, so nobody can obtain a T or D ticket by reporting.
SAMPLE_REF = '^CT-[0-9]{4}-[TD]'
MARKS = [('thapar-demo-v1-%', '[SAMPLE DATA]'), ('thapar-demo-v2-r%', '[THAPAR DEMO V2]'), ('thapar-demo-v3-r%', scenario.LABEL)]
LABELS = ['%' + label + '%' for _, label in MARKS]
V1_IDS = [uuid.UUID(hashlib.md5(('nagriksetu-thapar-demo-v1-issue-%d' % n).encode()).hexdigest()) for n in range(40)]
REPORTER_IDS = [uuid.UUID(r['id']) for r in scenario.REPORTERS]


class Refused(Exception):
    """The database is not in a state this tool may change. Nothing was changed."""


# ---------------------------------------------------------------- connection

def connect(env_file, read_only=False, local_only=False):
    values = {}
    for line in Path(env_file).read_text().splitlines():
        if '=' in line and not line.lstrip().startswith('#'):
            key, value = line.split('=', 1)
            values[key.replace('export ', '').strip()] = (shlex.split(value) or [''])[0]
    url = urlsplit(values['DATABASE_URL'].replace('jdbc:', '', 1))
    if local_only and url.hostname not in LOCAL:
        raise Refused('This command works only on a database on this computer.')
    conn = psycopg.connect(host=url.hostname, port=url.port or 5432, dbname=url.path.lstrip('/'),
                           user=values['DATABASE_USER'], password=values['DATABASE_PASSWORD'],
                           sslmode=parse_qs(url.query).get('sslmode', ['require'])[0], connect_timeout=25)
    conn.isolation_level = psycopg.IsolationLevel.REPEATABLE_READ
    conn.read_only = read_only
    return conn


def require_same_system(conn, api):
    """The credentials file and the public site must belong to the same database."""
    if conn.info.host in LOCAL:
        return
    if not api.startswith('https://'):
        raise Refused('The API address must start with https://')
    with urllib.request.urlopen(api + '/wards', timeout=60) as response:
        wards = json.load(response)
    wards = wards if isinstance(wards, list) else wards.get('items', [])
    if {w['id'] for w in wards} != {str(r[0]) for r in conn.execute('SELECT id FROM wards')}:
        raise Refused('The database in the credentials file is not the one behind ' + api)
    conn.rollback()


def require_backup(path, max_hours=24):
    if not path or not path.is_file():
        raise Refused('Give --backup FILE: a backup made by scripts/backup.sh just before this.')
    with (gzip.open if path.suffix == '.gz' else open)(path, 'rb') as f:
        if f.read(5) != b'PGDMP':
            raise Refused('%s is not a PostgreSQL backup.' % path)
        while f.read(1 << 20):  # reads to the end, so a damaged archive is noticed
            pass
    if time.time() - path.stat().st_mtime > max_hours * 3600:
        raise Refused('%s is older than %d hours. Make a new backup first.' % (path, max_hours))


# ---------------------------------------------------------------- checks before anything changes

def migration(conn):
    if not conn.execute("SELECT to_regclass('public.flyway_schema_history') IS NOT NULL").fetchone()[0]:
        raise Refused('This is not a NagrikSetu database.')
    failed, version = conn.execute("""SELECT count(*) FILTER (WHERE NOT success), max(version::int)
        FROM flyway_schema_history WHERE version ~ '^[0-9]+$'""").fetchone()
    if failed:
        raise Refused('A database migration has failed. Repair that first.')
    return version


def reference(conn):
    """The settings the sample data was worked out with, without ids or display names."""
    queries = dict(
        categories="""SELECT c.code, d.code, c.merge_radius_m, c.default_sla_hours, c.severity_weight, c.reopen_window_days,
            c.max_extent_multiplier::text, c.low_conf_action, c.active FROM categories c LEFT JOIN departments d ON d.id = c.department_id""",
        departments="""SELECT d.code, p.code, u.email FROM departments d LEFT JOIN departments p ON p.id = d.parent_department_id
            LEFT JOIN users u ON u.id = d.head_user_id""",
        wards='SELECT w.ward_number, w.boundary::text, u.email FROM wards w LEFT JOIN users u ON u.id = w.officer_user_id',
        staff="""SELECT u.email, u.role, d.code, w.ward_number, u.active FROM users u LEFT JOIN departments d ON d.id = u.department_id
            LEFT JOIN wards w ON w.id = u.ward_id WHERE u.email LIKE '%@civictrack.example'""")
    return {name: sorted([list(r) for r in conn.execute(q)], key=str) for name, q in queries.items()}


def names(conn):
    """Ids that differ between databases, with the name each goes by in the data file."""
    rows = conn.execute("""SELECT id::text, 'user:' || email FROM users WHERE email LIKE '%@civictrack.example'
        UNION ALL SELECT id::text, 'ward:' || ward_number FROM wards UNION ALL SELECT id::text, 'department:' || code FROM departments""")
    return dict(rows.fetchall())


def require_target(conn, payload):
    version = migration(conn)
    if version != payload['migration']:
        raise Refused('The database is at migration V%s, this sample data is for V%s. Deploy the matching version first.' % (version, payload['migration']))
    now = reference(conn)
    for name, expected in payload['reference'].items():
        if now[name] != expected:
            changed = [r[0] for r in now[name] + expected if (r in now[name]) != (r in expected)]
            raise Refused('The %s are not set up as this sample data expects (%s). Restore those settings, or build the data again for the new ones.'
                          % (name, ', '.join(sorted({str(x) for x in changed}))))
    found = {(r[0], r[1]) for r in conn.execute("SELECT id, email FROM users WHERE id = ANY(%s) AND role = 'CITIZEN' AND active", (REPORTER_IDS,))}
    missing = [r['email'] for r in scenario.REPORTERS if (uuid.UUID(r['id']), r['email']) not in found]
    if missing:
        raise Refused('Sample accounts are missing, renamed or switched off: ' + ', '.join(missing))


def find_sample(conn, discard_staff_actions=False):
    """The ids of all sample complaints, or Refused if anything about them is not ours to delete."""
    ids = [r[0] for r in conn.execute('SELECT id FROM issues WHERE public_ref ~ %s ORDER BY id', (SAMPLE_REF,))]
    args = dict(ids=ids, v1=V1_IDS, people=REPORTER_IDS, labels=LABELS, ref=SAMPLE_REF)
    ours = ' OR '.join("(r.device_id LIKE '%s' AND r.description LIKE '%s%%')" % (d, l) for d, l in MARKS).replace('%', '%%')
    claims = ' OR '.join("r.device_id LIKE '%s' OR r.description LIKE '%s%%'" % (d, l) for d, l in MARKS).replace('%', '%%')
    problems, staff = [], []

    def look(query, message, into=problems):
        for row in conn.execute(query, args):
            into.append(message.format(*row))

    look("""SELECT i.public_ref, to_char(r.created_at, 'YYYY-MM-DD'), i.status FROM reports r JOIN issues i ON i.id = r.issue_id
            WHERE i.id = ANY(%(ids)s) AND (NOT COALESCE({}, false) OR NOT (r.reporter_id IS NULL OR r.reporter_id = ANY(%(people)s)))
            ORDER BY 1, 2""".format('(' + ours + ')'),
         '{0} ({2}) also holds a real report from {1}. To keep that report, sign in as a supervisor, open {0} and split the report '
         'into its own ticket, then run this again with --discard-staff-actions. Splitting works until a repair is waiting for citizens.')
    look("""SELECT DISTINCT i.public_ref FROM reports r JOIN issues i ON i.id = r.issue_id
            WHERE NOT i.id = ANY(%(ids)s) AND ({}) ORDER BY 1""".format(claims),
         '{0} holds a report marked as sample data, but it is not a sample ticket. Check it by hand: merge it back into its sample '
         'complaint, or remove the mark if the report is real.')
    look("""SELECT i.public_ref FROM issues i WHERE i.id = ANY(%(ids)s) AND (
              (i.public_ref ~ '-T' AND NOT i.id = ANY(%(v1)s))
              OR (i.merged_into_id IS NULL AND NOT EXISTS (SELECT 1 FROM reports r WHERE r.issue_id = i.id)))""",
         '{0} has a sample ticket number but is not one of the sample complaints. Check it by hand.')
    look("""SELECT a.public_ref, b.public_ref FROM issues a JOIN issues b ON b.id = a.merged_into_id
            WHERE (a.public_ref ~ %(ref)s) <> (b.public_ref ~ %(ref)s)""",
         '{0} was merged into {1}, and only one of them is sample data. Keep both and leave the sample data as it is, or remove the link by hand.')
    look("""SELECT i.public_ref, x.what, u.full_name FROM (
              SELECT issue_id, citizen_id AS who, 'vote' AS what FROM verifications
              UNION ALL SELECT issue_id, user_id, 'follow' FROM issue_followers
              UNION ALL SELECT m.issue_id, m.author_id, 'message' FROM issue_messages m JOIN users a ON a.id = m.author_id WHERE a.role = 'CITIZEN') x
            JOIN issues i ON i.id = x.issue_id JOIN users u ON u.id = x.who
            WHERE i.id = ANY(%(ids)s) AND NOT x.who = ANY(%(people)s) ORDER BY 1, 2""",
         '{0} has a {1} from {2}, who is not a sample account. A follow can be taken back on the complaint page; a vote or message has to be decided by hand.')
    look("""SELECT DISTINCT i.public_ref, x.what, to_char(x.created_at, 'YYYY-MM-DD') FROM (
              SELECT issue_id, 'status change' AS what, note, created_at FROM issue_status_history WHERE actor_id IS NOT NULL
              UNION ALL SELECT issue_id, 'handover', reason, created_at FROM issue_reassignments
              UNION ALL SELECT issue_id, 'grouping decision', note, created_at FROM moderation_actions
              UNION ALL SELECT related_issue_id, 'grouping decision', note, created_at FROM moderation_actions
              UNION ALL SELECT issue_id, 'hidden description', redaction_reason, redacted_at FROM reports WHERE redacted_by IS NOT NULL
              UNION ALL SELECT m.issue_id, 'staff message', m.body, m.created_at FROM issue_messages m JOIN users a ON a.id = m.author_id WHERE a.role <> 'CITIZEN') x
            JOIN issues i ON i.id = x.issue_id
            WHERE i.id = ANY(%(ids)s) AND NOT COALESCE(x.note LIKE ANY(%(labels)s), false) ORDER BY 1, 3""",
         '{0}: {1} by a staff account on {2}', staff)
    if staff and not discard_staff_actions:
        problems.append('Somebody used a staff account on sample complaints:\n    ' + '\n    '.join(staff)
                        + '\n    If that was only a demonstration, run again with --discard-staff-actions.')
    linked = {(r[0], r[1]) for r in conn.execute("""SELECT conrelid::regclass::text, a.attname FROM pg_constraint c
        JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
        WHERE contype = 'f' AND confrelid IN ('issues'::regclass, 'reports'::regclass)""")}
    unknown = linked - {(t, 'issue_id') for t in TABLES} - {('issues', 'merged_into_id'), ('moderation_actions', 'related_issue_id')}
    if unknown:
        problems.append('This tool does not know these links to complaints: ' + str(sorted(unknown)))
    if problems:
        raise Refused('Nothing was changed. Found:\n  - ' + '\n  - '.join(problems))
    return ids, staff


# ---------------------------------------------------------------- reading and writing rows

def columns(conn, table):
    return conn.execute("""SELECT column_name, udt_name FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = %s ORDER BY ordinal_position""", (table,)).fetchall()


def read_rows(conn, ids, serial_ids):
    """All rows of these complaints, each value as text. Empty values are left out."""
    conn.execute("SET LOCAL TimeZone = 'UTC'")
    result = {}
    for table in TABLES:
        use = [c for c, kind in columns(conn, table) if serial_ids or not (c == 'id' and kind == 'int8')]
        order = 'created_at, id' if any(c == 'id' for c, _ in columns(conn, table)) else 'created_at, 1, 2'
        found = conn.execute(sql.SQL('SELECT {} FROM {} WHERE ' + OWNED[table] + ' ORDER BY ' + order).format(
            sql.SQL(', ').join(sql.SQL('{}::text').format(sql.Identifier(c)) for c in use), sql.Identifier(table)), dict(ids=ids))
        result[table] = [{c: v for c, v in zip(use, row) if v is not None} for row in found]
    return result


def write_rows(conn, tables, shift=timedelta(0)):
    for table in TABLES:
        rows, kinds = tables[table], dict(columns(conn, table))
        use = sorted({c for row in rows for c in row})
        if rows:
            values = [sql.SQL('%s::' + kinds[c] + (' + %s' if kinds[c] == 'timestamptz' else '')) for c in use]
            with conn.cursor() as cursor:
                cursor.executemany(sql.SQL('INSERT INTO {} ({}) VALUES ({})').format(sql.Identifier(table),
                    sql.SQL(', ').join(map(sql.Identifier, use)), sql.SQL(', ').join(values)),
                    [[v for c in use for v in ([row.get(c), shift] if kinds[c] == 'timestamptz' else [row.get(c)])] for row in rows])


def fingerprints(conn, ids):
    """Every table without the rows of these complaints. Equal before and after, or we roll back."""
    result = {'ticket numbers': conn.execute('SELECT last_value, is_called FROM issue_public_ref_seq').fetchone()}
    for (table,) in conn.execute("SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY 1").fetchall():
        where = 'NOT ' + OWNED[table] if table in OWNED else 'true'
        if table == 'notifications':
            where = '(issue_id IS NULL OR %s)' % where
        if table == 'moderation_actions':
            where = 'NOT (issue_id = ANY(%(ids)s) OR COALESCE(related_issue_id = ANY(%(ids)s), false))'
        result[table] = conn.execute(sql.SQL("SELECT count(*), md5(COALESCE(string_agg(t::text, '|' ORDER BY t::text), '')) FROM {} t WHERE " + where)
                                     .format(sql.Identifier(table)), dict(ids=ids)).fetchone()
    return result


def swap(conn, old_ids, new_ids, tables, shift=timedelta(0)):
    """Take the old complaints out and put the new ones in. Returns the rows that were taken out."""
    both = sorted(set(old_ids) | set(new_ids))
    clash = conn.execute('SELECT public_ref FROM issues WHERE NOT id = ANY(%s) AND (id = ANY(%s) OR public_ref = ANY(%s))',
                         (old_ids, new_ids, [r['public_ref'] for r in tables['issues']])).fetchall()
    if clash:
        raise Refused('These tickets already exist and are not sample data: %s' % clash)
    before = fingerprints(conn, both)
    removed = read_rows(conn, old_ids, serial_ids=True)
    for table in ['report_submissions'] + [t for t in reversed(TABLES) if t != 'report_submissions']:
        conn.execute('DELETE FROM ' + table + ' WHERE ' + OWNED[table], dict(ids=old_ids))
    write_rows(conn, tables, shift)
    if fingerprints(conn, both) != before:
        raise RuntimeError('A record that is not sample data changed. Everything is rolled back.')
    return removed


def lock(conn):
    # Before the first query, so that the snapshot of this transaction starts after the locks are held.
    conn.execute("SET LOCAL lock_timeout = '15s'")
    conn.execute("SET LOCAL statement_timeout = '90s'")
    conn.execute('LOCK TABLE ' + ', '.join(TABLES) + ' IN SHARE ROW EXCLUSIVE MODE')
    conn.execute('LOCK TABLE categories, wards, departments IN SHARE MODE')


# ---------------------------------------------------------------- the refresh itself

def fit(conn, payload, now):
    """The prepared rows for this database and this day."""
    # Whole days only: a report made at breakfast stays a report made at breakfast.
    anchor = datetime.fromisoformat(payload['anchor'].replace('Z', '+00:00'))
    shift = timedelta(days=(now - anchor) // timedelta(days=1))
    text = json.dumps(payload['tables'])
    for real, name in names(conn).items():
        text = text.replace('"%s"' % name, '"%s"' % real).replace('\\"%s\\"' % name, '\\"%s\\"' % real)
    for issue in payload['tables']['issues']:
        year = (datetime.fromisoformat(issue['first_reported_at'][:19]) + shift).year
        text = text.replace(issue['public_ref'], 'CT-%d-%s' % (year, issue['public_ref'].rsplit('-', 1)[1]))
    tables = json.loads(text)
    for row in tables['report_submissions']:
        result = json.loads(row['result'])
        due = datetime.fromisoformat(result['dueAt'].replace('Z', '+00:00')) + shift
        result['dueAt'] = due.isoformat().replace('+00:00', 'Z')
        row['result'] = json.dumps(result)
    return tables, shift


def refresh(conn, payload, discard_staff_actions=False, now=None):
    lock(conn)
    require_target(conn, payload)
    old, discarded = find_sample(conn, discard_staff_actions)
    clock = conn.execute('SELECT now()').fetchone()[0]
    tables, shift = fit(conn, payload, now or clock)
    new = [uuid.UUID(r['id']) for r in tables['issues']]
    removed = swap(conn, old, new, tables, shift)
    facts = verify(conn, new, now or clock)
    if facts['statuses'] != scenario.EXPECTED_STATUS or facts['reports'] != scenario.EXPECTED_REPORTS or not 3 <= facts['overdue'] <= 6:
        raise RuntimeError('The new sample data is not as planned: %s' % facts)
    near = conn.execute("""SELECT r.public_ref, s.public_ref FROM issues r JOIN issues s USING (category_code) JOIN categories c ON c.code = r.category_code
        WHERE s.id = ANY(%s) AND NOT r.id = ANY(%s) AND r.status NOT IN ('CLOSED', 'REJECTED') AND s.status NOT IN ('CLOSED', 'REJECTED')
          AND ST_DWithin(r.centroid::geography, s.centroid::geography, 1.5 * (c.merge_radius_m + 30))""", (new, new)).fetchall()
    return dict(removed=removed, summary=dict(
        removedComplaints=len(old), removedReports=len(removed['reports']), discardedStaffActions=discarded, movedByDays=shift.days, **facts,
        realComplaintsKept=conn.execute('SELECT count(*) FROM issues WHERE NOT id = ANY(%s)', (new,)).fetchone()[0],
        realComplaintsCloseToASample=[list(r) for r in near]))


def put_back(conn, removed, discard_staff_actions=False):
    lock(conn)
    if migration(conn) != removed['migration']:
        raise Refused('The database is no longer at migration V%s.' % removed['migration'])
    old, _ = find_sample(conn, discard_staff_actions)
    swap(conn, old, [uuid.UUID(r['id']) for r in removed['tables']['issues']], removed['tables'])
    return dict(removedComplaints=len(old), restoredComplaints=len(removed['tables']['issues']))


# ---------------------------------------------------------------- consistency

OPEN = "('NEW','ACKNOWLEDGED','ASSIGNED','IN_PROGRESS','REOPENED')"
ISSUE_RULES = {  # each finds sample complaints that break the rule
    'last history row is not the status': "i.status IS DISTINCT FROM (SELECT to_status FROM issue_status_history h WHERE h.issue_id = i.id ORDER BY created_at DESC, id DESC LIMIT 1)",
    'history does not start with the first report': "i.first_reported_at IS DISTINCT FROM (SELECT created_at FROM issue_status_history h WHERE h.issue_id = i.id AND from_status IS NULL) AND i.merged_into_id IS NULL",
    'history is not a chain': "EXISTS (SELECT 1 FROM (SELECT from_status, lag(to_status) OVER (ORDER BY created_at, id) AS previous, lag(id) OVER (ORDER BY id) > id AS wrong FROM issue_status_history h WHERE h.issue_id = i.id) x WHERE from_status IS DISTINCT FROM previous OR wrong)",
    'report count': "i.report_count <> (SELECT count(*) FROM reports r WHERE r.issue_id = i.id)",
    'number of people': "i.distinct_reporter_count <> (SELECT count(DISTINCT COALESCE(reporter_id::text, device_id)) FROM reports r WHERE r.issue_id = i.id)",
    'report times': "i.report_count > 0 AND (i.first_reported_at, i.last_reported_at) <> (SELECT min(created_at), max(created_at) FROM reports r WHERE r.issue_id = i.id)",
    'outside the ward': "NOT ST_Covers((SELECT boundary FROM wards w WHERE w.id = i.ward_id), i.centroid) OR EXISTS (SELECT 1 FROM reports r JOIN wards w ON w.id = i.ward_id WHERE r.issue_id = i.id AND NOT ST_Covers(w.boundary, r.location))",
    'category and department': "i.department_id IS DISTINCT FROM (SELECT department_id FROM categories c WHERE c.code = i.category_code) OR EXISTS (SELECT 1 FROM reports r WHERE r.issue_id = i.id AND r.category_code <> i.category_code)",
    'group wider than allowed': "i.max_member_dist_m > (SELECT merge_radius_m * max_extent_multiplier + 0.01 FROM categories c WHERE c.code = i.category_code)",
    'centre of the group': "i.report_count > 0 AND abs(i.sum_w - (SELECT sum(1 / power(greatest(gps_accuracy_m, 3), 2)) FROM reports r WHERE r.issue_id = i.id)) > 1e-8",
    'no worker': "i.status IN ('ASSIGNED','IN_PROGRESS','PENDING_VERIFICATION','REOPENED','RESOLVED') AND i.assigned_to IS NULL",
    'worker is not the last person it was given to': "EXISTS (SELECT 1 FROM issue_reassignments a WHERE a.issue_id = i.id) AND (i.assigned_to, i.assigned_at) <> (SELECT to_user_id, created_at FROM issue_reassignments a WHERE a.issue_id = i.id ORDER BY created_at DESC, id DESC LIMIT 1)",
    'seen or assigned time': "i.acknowledged_at IS DISTINCT FROM (SELECT max(created_at) FROM issue_status_history h WHERE h.issue_id = i.id AND to_status = 'ACKNOWLEDGED')",
    'repair without photo or note': "i.verification_round > 0 AND (i.resolution_photo_url IS NULL OR length(i.resolution_note) < 20 OR i.resolved_by IS NULL)",
    'verification rounds': "i.verification_round <> (SELECT count(*) FROM issue_status_history h WHERE h.issue_id = i.id AND to_status = 'PENDING_VERIFICATION')",
    'reopen count': "i.reopen_count <> (SELECT count(*) FROM issue_status_history h WHERE h.issue_id = i.id AND to_status = 'REOPENED')",
    'clock while waiting for citizens': "i.status = 'PENDING_VERIFICATION' AND i.clock_paused_at IS DISTINCT FROM (SELECT max(created_at) FROM issue_status_history h WHERE h.issue_id = i.id AND to_status = 'PENDING_VERIFICATION')",
    'resolved time': "i.resolved_at IS DISTINCT FROM (SELECT max(created_at) FROM issue_status_history h WHERE h.issue_id = i.id AND to_status = 'RESOLVED') AND i.status IN ('RESOLVED', 'CLOSED')",
    'closed time': "i.status IN ('CLOSED', 'REJECTED') AND i.closed_at IS DISTINCT FROM (SELECT max(created_at) FROM issue_status_history h WHERE h.issue_id = i.id AND to_status = i.status)",
    'resolved without enough votes': """i.status IN ('RESOLVED','CLOSED') AND i.resolved_at IS NOT NULL AND NOT (
        (SELECT count(*) FROM verifications v WHERE v.issue_id = i.id AND v.verification_round = i.verification_round AND verdict = 'FIXED') >= LEAST(3, GREATEST(1, ceil(i.distinct_reporter_count / 2.0)))
        OR i.resolved_at >= i.clock_paused_at + interval '72 hours')""",
    'unconfirmed mark': "i.status IN ('RESOLVED','CLOSED') AND i.resolved_at IS NOT NULL AND i.resolved_without_verification <> NOT EXISTS (SELECT 1 FROM verifications v WHERE v.issue_id = i.id AND v.verification_round = i.verification_round)",
    'escalated person': "i.merged_into_id IS NULL AND i.escalated_to IS DISTINCT FROM (SELECT to_user_id FROM escalation_events e WHERE e.issue_id = i.id AND to_user_id IS NOT NULL ORDER BY level DESC LIMIT 1)",
    'escalation level': "i.escalation_level < (SELECT COALESCE(max(level), 0) FROM escalation_events e WHERE e.issue_id = i.id) OR i.escalation_level > LEAST(4, (SELECT count(*) FROM escalation_events e WHERE e.issue_id = i.id) + i.reopen_count)",
    'escalation went to the wrong person': """EXISTS (SELECT 1 FROM escalation_events e WHERE e.issue_id = i.id AND e.to_user_id IS DISTINCT FROM (CASE e.level
        WHEN 1 THEN (SELECT head_user_id FROM departments d WHERE d.id = i.department_id)
        WHEN 2 THEN (SELECT p.head_user_id FROM departments d JOIN departments p ON p.id = d.parent_department_id WHERE d.id = i.department_id)
        WHEN 3 THEN (SELECT officer_user_id FROM wards w WHERE w.id = i.ward_id)
        ELSE (SELECT id FROM users u WHERE u.role = 'ADMIN' AND u.email = 'commissioner@civictrack.example') END))""",
}
OTHER_RULES = {
    'missing sample label': "SELECT count(*) FROM reports r WHERE issue_id = ANY(%(ids)s) AND NOT r.description LIKE ANY(%(labels)s)",
    'vote by somebody who did not report': "SELECT count(*) FROM verifications v WHERE issue_id = ANY(%(ids)s) AND NOT EXISTS (SELECT 1 FROM reports r WHERE r.issue_id = v.issue_id AND r.reporter_id = v.citizen_id)",
    'vote outside its round': """SELECT count(*) FROM verifications v WHERE issue_id = ANY(%(ids)s) AND v.created_at < (SELECT created_at FROM issue_status_history h
        WHERE h.issue_id = v.issue_id AND to_status = 'PENDING_VERIFICATION' ORDER BY created_at OFFSET v.verification_round - 1 LIMIT 1)""",
    'notification to somebody not involved': """SELECT count(*) FROM notifications n JOIN issues i ON i.id = n.issue_id WHERE i.id = ANY(%(ids)s)
        AND n.user_id IS DISTINCT FROM i.assigned_to AND n.user_id IS DISTINCT FROM i.escalated_to
        AND NOT EXISTS (SELECT 1 FROM reports r WHERE r.issue_id IN (i.id, i.merged_into_id) AND r.reporter_id = n.user_id)
        AND NOT EXISTS (SELECT 1 FROM issue_followers f WHERE f.issue_id = i.id AND f.user_id = n.user_id)
        AND NOT EXISTS (SELECT 1 FROM issue_reassignments a WHERE a.issue_id = i.id AND n.user_id IN (a.from_user_id, a.to_user_id))""",
    'notification names another ticket': "SELECT count(*) FROM notifications n JOIN issues i ON i.id = n.issue_id WHERE i.id = ANY(%(ids)s) AND strpos(n.title, i.public_ref) = 0",
    'notification without its event': """SELECT count(*) FROM notifications n WHERE issue_id = ANY(%(ids)s)
        AND NOT EXISTS (SELECT 1 FROM issue_status_history h WHERE h.issue_id = n.issue_id AND h.created_at = n.created_at)
        AND NOT EXISTS (SELECT 1 FROM issue_messages m WHERE m.issue_id = n.issue_id AND m.created_at = n.created_at)
        AND NOT EXISTS (SELECT 1 FROM issue_reassignments a WHERE a.issue_id = n.issue_id AND a.created_at = n.created_at)""",
}


def verify(conn, ids, now):
    """Raises if any rule is broken, else returns the main figures of the sample complaints alone."""
    args, broken = dict(ids=ids, labels=LABELS, now=now), {}
    for name, rule in ISSUE_RULES.items():
        refs = [r[0] for r in conn.execute('SELECT public_ref FROM issues i WHERE i.id = ANY(%(ids)s) AND (' + rule + ')', args)]
        if refs:
            broken[name] = refs
    for name, query in OTHER_RULES.items():
        n = conn.execute(query, args).fetchone()[0]
        if n:
            broken[name] = n
    for table in TABLES:  # deadlines may be in the future, nothing else
        for column, kind in columns(conn, table):
            if kind == 'timestamptz' and column != 'due_at':
                n = conn.execute(sql.SQL('SELECT count(*) FROM {} WHERE ' + OWNED[table] + ' AND {} > %(now)s').format(sql.Identifier(table), sql.Identifier(column)), args).fetchone()[0]
                if n:
                    broken['in the future: %s.%s' % (table, column)] = n
    if broken:
        raise RuntimeError('The sample data is not consistent: ' + json.dumps(broken))

    def one(query):
        return conn.execute(query, args).fetchone()[0]
    return dict(
        complaints=len(ids), reports=one('SELECT count(*) FROM reports WHERE issue_id = ANY(%(ids)s)'),
        statuses=dict(conn.execute('SELECT status, count(*) FROM issues WHERE id = ANY(%(ids)s) GROUP BY 1', args).fetchall()),
        overdue=one('SELECT count(*) FROM issues WHERE id = ANY(%(ids)s) AND status IN ' + OPEN + ' AND %(now)s > due_at + make_interval(secs => paused_seconds)'),
        withSeveralReports=one('SELECT count(*) FROM issues WHERE id = ANY(%(ids)s) AND report_count > 1'),
        rowsPerTable={t: one('SELECT count(*) FROM ' + t + ' WHERE ' + OWNED[t]) for t in TABLES},
        rulesChecked=len(ISSUE_RULES) + len(OTHER_RULES) + 1)


# ---------------------------------------------------------------- building the data file (local only)

def run_driver(conn, plan, jar):
    """Compile ThaparSampleDriver.java against the backend jar and play the plan. Returns complaint ids by scenario key."""
    java = str(Path(os.environ['JAVA_HOME']) / 'bin') + '/' if os.environ.get('JAVA_HOME') else ''
    with tempfile.TemporaryDirectory(prefix='thapar-sample-') as directory:
        work = Path(directory)
        subprocess.run(['unzip', '-q', str(jar), 'BOOT-INF/*', '-d', directory], check=True)
        libraries = '%s/BOOT-INF/classes:%s/BOOT-INF/lib/*' % (work, work)
        subprocess.run([java + 'javac', '-proc:none', '-parameters', '-cp', libraries, '-d', str(work / 'driver'), str(ROOT / 'scripts/ThaparSampleDriver.java')], check=True)
        (work / 'plan.json').write_text(json.dumps(plan))
        settings = {'spring.profiles.active': 'thapar-sample-driver', 'server.port': 0, 'sample.plan': work / 'plan.json', 'sample.result': work / 'result.json',
                    'civictrack.sla.cron': '-', 'civictrack.verification.cron': '-', 'civictrack.cloudinary.cron': '-',
                    'civictrack.cloudinary.cloud-name': json.loads(ASSETS.read_text())['cloud'], 'logging.level.com.civictrack': 'WARN'}
        info = conn.info
        env = dict(os.environ, DATABASE_URL='jdbc:postgresql://127.0.0.1:%s/%s' % (info.port, info.dbname), DATABASE_USER=info.user, DATABASE_PASSWORD=info.password,
                   JWT_SECRET=uuid.uuid4().hex * 2)
        with open(work / 'log', 'w+') as log:
            process = subprocess.Popen([java + 'java', '-Xmx400m', '-cp', str(work / 'driver') + ':' + libraries, 'com.civictrack.CivicTrackApplication']
                                       + ['--%s=%s' % s for s in settings.items()], cwd=directory, env=env, stdout=log, stderr=subprocess.STDOUT)
            while process.poll() is None and not (work / 'result.json').exists():
                time.sleep(.5)
            time.sleep(.5)
            process.terminate()
            process.wait(60)
            if not (work / 'result.json').exists():
                log.seek(0)
                raise RuntimeError('The driver stopped:\n' + log.read()[-6000:])
        return json.loads((work / 'result.json').read_text())


def build(conn, jar, output):
    if conn.execute("SELECT count(*) FROM pg_tables WHERE schemaname = 'public' AND tablename <> 'spatial_ref_sys'").fetchone()[0]:
        raise Refused('Build in an empty database.')
    conn.rollback()
    assets = json.loads(ASSETS.read_text())['assets']
    plan = scenario.build(assets)
    keys = run_driver(conn, plan, jar)
    ids = sorted(uuid.UUID(x) for x in keys.values())
    anchor = datetime.fromisoformat(plan['anchor'].replace('Z', '+00:00'))
    facts = verify(conn, ids, anchor)
    if facts['statuses'] != scenario.EXPECTED_STATUS or facts['reports'] != scenario.EXPECTED_REPORTS:
        raise RuntimeError('The scenario ended differently than planned: %s' % facts)
    photos = {a['url']: (a['category'], a['repair']) for a in assets.values()}
    for url, category, repair in conn.execute("""SELECT photo_url, category_code, false FROM reports
            UNION ALL SELECT resolution_photo_url, category_code, true FROM issues WHERE resolution_photo_url IS NOT NULL""").fetchall():
        if photos.get(url) != (category, repair):
            raise RuntimeError('Photo does not belong here: ' + url)
    text = json.dumps(read_rows(conn, ids, serial_ids=False))
    for real, name in names(conn).items():
        text = text.replace(real, name)
    # Ticket numbers of their own, so that a link to an older sample ticket never opens a different complaint.
    text = re.sub(r'(CT-\d{4}-D)0(\d{5})', r'\g<1>3\2', text)
    payload = dict(version=plan['version'], anchor=plan['anchor'], migration=migration(conn), reference=reference(conn), tables=json.loads(text))
    # One row per line, so that a change can be read in a diff.
    head = json.dumps({k: v for k, v in payload.items() if k != 'tables'}, indent=1)[:-2]
    body = ',\n'.join(' %s: [\n  %s\n ]' % (json.dumps(t), ',\n  '.join(json.dumps(r, ensure_ascii=False) for r in rows)) for t, rows in payload['tables'].items())
    output.write_text(head + ',\n "tables": {\n' + body + '\n }\n}\n')
    return facts


# ---------------------------------------------------------------- rehearsal (local only)

def rehearse(conn, payload, discard_staff_actions=False):
    """Try everything that must fail and everything that must work. Always rolls back, so the database stays as it is."""
    results, original = {}, fingerprints(conn, [])
    conn.rollback()

    def attempt(name, expected, prepare=None, discard=discard_staff_actions):
        try:
            if prepare:
                prepare()
            refresh(conn, payload, discard)
            outcome = 'was not refused'
        except Refused as refusal:
            outcome = str(refusal)
        finally:
            conn.rollback()
        if expected not in outcome:
            raise RuntimeError('%s: expected "%s", got: %s' % (name, expected, outcome))
        results[name] = 'refused: ' + outcome

    old, _ = find_sample(conn, discard_staff_actions)
    target = conn.execute("SELECT id, public_ref FROM issues WHERE id = ANY(%s) AND status NOT IN ('CLOSED', 'REJECTED') AND report_count > 0 ORDER BY public_ref LIMIT 1", (old,)).fetchone()
    conn.rollback()
    if not target:
        raise Refused('Rehearse on a database that holds sample data.')
    issue, ref = target
    person, real = uuid.uuid4(), uuid.uuid4()

    def add(statement, *values):
        conn.execute("INSERT INTO users(id, email, full_name, role) VALUES (%s, 'rehearsal@example.test', 'Rehearsal Citizen', 'CITIZEN') ON CONFLICT DO NOTHING", (person,))
        conn.execute(statement, values)

    def real_complaint():
        add("""INSERT INTO issues SELECT (jsonb_populate_record(i, jsonb_build_object('id', %s::text, 'public_ref', 'CT-2026-999999', 'merged_into_id', null))).*
               FROM issues i WHERE id = %s""", str(real), issue)

    def report_into(destination, text='Real report', device='a-real-phone'):
        add("""INSERT INTO reports(issue_id, reporter_id, device_id, category_code, location, gps_accuracy_m, description, photo_url, cluster_decision)
               SELECT %s, %s, %s, category_code, centroid, 8, %s, 'https://example.test/x.jpg', 'MERGED' FROM issues WHERE id = %s""", destination, person, device, text, issue)

    attempt('real report grouped into a sample complaint', ref + ' (', lambda: report_into(issue))
    attempt('real vote', ref + ' has a vote', lambda: add("INSERT INTO verifications(issue_id, citizen_id, verdict) VALUES (%s, %s, 'FIXED')", issue, person))
    attempt('real message', ref + ' has a message', lambda: add("INSERT INTO issue_messages(issue_id, author_id, author_role, kind, body) VALUES (%s, %s, 'CITIZEN', 'CITIZEN_REPLY', 'Hello')", issue, person))
    attempt('real follower', ref + ' has a follow', lambda: add('INSERT INTO issue_followers(issue_id, user_id) VALUES (%s, %s)', issue, person))
    attempt('real complaint merged into a sample', 'was merged into ' + ref, lambda: (real_complaint(), add('UPDATE issues SET merged_into_id = %s WHERE id = %s', issue, real)))
    attempt('sample merged into a real complaint', ref + ' was merged into', lambda: (real_complaint(), add('UPDATE issues SET merged_into_id = %s WHERE id = %s', real, issue)))
    attempt('staff handover', ref + ': handover by a staff account', lambda: add("""INSERT INTO issue_reassignments(issue_id, to_user_id, actor_id, actor_role, reason, created_at)
        SELECT %s, id, id, role, 'Handed over during a demonstration', now() FROM users WHERE email = 'head.roads@civictrack.example'""", issue), discard=False)
    attempt('staff status change', ref + ': status change by a staff account', lambda: add("""INSERT INTO issue_status_history(issue_id, to_status, actor_id, actor_role, note)
        SELECT %s, 'ACKNOWLEDGED', id, role, 'Seen' FROM users WHERE email = 'head.roads@civictrack.example'""", issue), discard=False)
    attempt('real ticket marked as sample', 'CT-2026-999999 holds a report marked', lambda: (real_complaint(), report_into(real, scenario.LABEL + ' not really')))
    attempt('sample ticket number on something else', 'is not one of the sample complaints', lambda: (real_complaint(), add("UPDATE issues SET public_ref = 'CT-2026-D999999', merged_into_id = null WHERE id = %s", real)))
    attempt('older database', 'at migration V11', lambda: add("DELETE FROM flyway_schema_history WHERE version IN ('12', '13')"))
    attempt('changed deadline setting', 'categories are not set up', lambda: add("UPDATE categories SET default_sla_hours = 71 WHERE code = 'POTHOLE'"))
    attempt('sample account switched off', 'reporter01', lambda: add('UPDATE users SET active = false WHERE id = %s', REPORTER_IDS[0]))

    # A failure in the middle of writing: the sample complaints are gone, half of the new ones are in.
    broken = dict(payload, tables=dict(payload['tables'], notifications=[dict(payload['tables']['notifications'][0], user_id=str(uuid.uuid4()))]))
    try:
        refresh(conn, broken, discard_staff_actions)
        raise RuntimeError('The broken data was accepted')
    except psycopg.errors.ForeignKeyViolation:
        conn.rollback()
    if fingerprints(conn, []) != original:
        raise RuntimeError('The failed refresh changed something')
    conn.rollback()
    results['failure half way'] = 'rolled back, all %d tables identical' % (len(original) - 1)

    real_complaint()
    report_into(real)
    kept = conn.execute('SELECT md5(i::text), md5(r::text) FROM issues i JOIN reports r ON r.issue_id = i.id WHERE i.id = %s', (real,)).fetchone()
    first = refresh(conn, payload, discard_staff_actions)['summary']
    second = refresh(conn, payload, discard_staff_actions)['summary']
    if conn.execute('SELECT md5(i::text), md5(r::text) FROM issues i JOIN reports r ON r.issue_id = i.id WHERE i.id = %s', (real,)).fetchone() != kept:
        raise RuntimeError('The real complaint changed')
    later = refresh(conn, payload, discard_staff_actions, now=datetime.now(timezone.utc) + timedelta(days=10))['summary']
    conn.rollback()
    if second['removedComplaints'] != first['complaints'] or {k: first[k] for k in ('statuses', 'rowsPerTable')} != {k: second[k] for k in ('statuses', 'rowsPerTable')}:
        raise RuntimeError('The second run differs')
    results.update({'real complaint of its own': 'kept, unchanged', 'first run': first, 'second run': 'same counts, %d replaced' % second['removedComplaints'],
                    'ten days later': 'moved by %d days, %d overdue, all rules hold' % (later['movedByDays'], later['overdue'])})
    if fingerprints(conn, []) != original:
        raise RuntimeError('The rehearsal left something behind')
    conn.rollback()
    return results


# ---------------------------------------------------------------- command line

def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument('command', choices=['check', 'apply', 'verify', 'undo', 'build', 'rehearse', 'age'])
    p.add_argument('--env-file', type=Path, default=ROOT / 'backend/.env.seed', help='DATABASE_URL, DATABASE_USER and DATABASE_PASSWORD')
    p.add_argument('--payload', type=Path, default=PAYLOAD)
    p.add_argument('--backup', type=Path, help='backup made less than 24 hours ago (apply, undo)')
    p.add_argument('--apply-deployed', action='store_true', help='yes, change this database (apply, undo)')
    p.add_argument('--discard-staff-actions', action='store_true', help='also remove what staff accounts did to sample complaints')
    p.add_argument('--removed', type=Path, help='file written by apply (undo)')
    p.add_argument('--api', default='https://civictrack-api.onrender.com/api/v1', help='public API of the same system')
    p.add_argument('--jar', type=Path, help='backend jar (build, age)')
    p.add_argument('--from', dest='start', help='UTC time (age)')
    p.add_argument('--to', dest='end', help='UTC time (age)')
    a = p.parse_args()
    if a.command in ('apply', 'undo'):
        if not a.apply_deployed:
            raise Refused('%s changes the database. Add --apply-deployed if you mean it.' % a.command)
        require_backup(a.backup)
    conn = connect(a.env_file, read_only=a.command in ('check', 'verify'), local_only=a.command in ('build', 'rehearse', 'age'))
    with conn:
        if a.command == 'build':
            result = build(conn, a.jar, a.payload)
        elif a.command == 'age':
            run_driver(conn, dict(version='age', seed=0, start=a.start, anchor=a.end, events=[]), a.jar)
            result = dict(aged=[a.start, a.end])
        elif a.command == 'rehearse':
            result = rehearse(conn, json.loads(a.payload.read_text()), a.discard_staff_actions)
        elif a.command == 'verify':
            ids, _ = find_sample(conn, discard_staff_actions=True)
            result = verify(conn, ids, conn.execute('SELECT now()').fetchone()[0])
        elif a.command == 'check':
            require_same_system(conn, a.api)
            require_target(conn, json.loads(a.payload.read_text()))
            ids, staff = find_sample(conn, a.discard_staff_actions)
            result = dict(ready=True, wouldRemove=len(ids), discardedStaffActions=staff,
                          wouldKeep=[r[0] for r in conn.execute('SELECT public_ref FROM issues WHERE NOT id = ANY(%s) ORDER BY 1 LIMIT 50', (ids,))])
        elif a.command == 'apply':
            require_same_system(conn, a.api)
            done = refresh(conn, json.loads(a.payload.read_text()), a.discard_staff_actions)
            # Written before the commit: if this file cannot be saved, nothing changes.
            saved = a.backup.resolve().parent / ('removed-samples-%s.json' % datetime.now(timezone.utc).strftime('%Y%m%d-%H%M%S'))
            with os.fdopen(os.open(saved, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), 'w') as f:
                json.dump(dict(migration=migration(conn), tables=done['removed']), f)
            result = dict(done['summary'], undoFile=str(saved))
        else:
            if not a.removed:
                raise Refused('Give --removed FILE: the removed-samples file that apply wrote.')
            require_same_system(conn, a.api)
            result = put_back(conn, json.loads(a.removed.read_text()), a.discard_staff_actions)
    print(json.dumps(result, indent=2, default=str))


if __name__ == '__main__':
    try:
        main()
    except Refused as refusal:
        sys.exit('REFUSED. ' + str(refusal))
    except (RuntimeError, psycopg.Error) as failure:
        sys.exit('FAILED, and rolled back. ' + str(failure))
